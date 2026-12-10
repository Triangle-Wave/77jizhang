import org.gradle.api.tasks.PathSensitivity
import java.util.Properties
import java.net.URI
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

plugins { id("com.android.application"); kotlin("android") }

val ledgerAbi = providers.gradleProperty("ledgerAbi").getOrElse("arm64-v8a")
require(ledgerAbi in listOf("arm64-v8a", "x86_64")) { "Unsupported ledger ABI" }
val ledgerCloudProperties = Properties().apply {
    val file = rootProject.file("backend/.env")
    if (file.exists()) file.inputStream().use(::load)
}
fun cloudValue(property: String, environment: String) = providers.gradleProperty(property)
    .orElse(providers.environmentVariable(environment)).getOrElse(ledgerCloudProperties.getProperty(environment, ""))
val ledgerCloudUrl = cloudValue("ledgerSupabaseUrl", "SUPABASE_PUBLIC_URL")
val ledgerCloudKey = cloudValue("ledgerSupabaseAnonKey", "ANON_KEY")
val ledgerThemePackBaseUrl = cloudValue("ledgerThemePackBaseUrl", "THEME_PACK_BASE_URL").trim()
val ledgerPins = cloudValue("ledgerSupabaseSpkiPin", "SUPABASE_SPKI_PIN").trim().let {
    if (it.isEmpty()) emptyList() else it.split(Regex("[,\\s]+")).map { pin ->
        require(pin.startsWith("sha256/")) { "SPKI pins must use sha256/Base64" }
        val b64 = pin.removePrefix("sha256/")
        require(Base64.getDecoder().decode(b64).size == 32 && b64.matches(Regex("[A-Za-z0-9+/]{43}="))) { "Invalid SPKI SHA-256" }
        b64
    }.also { pins -> require(pins.size in 1..2 && pins.distinct().size == pins.size) { "Supply one or two distinct SPKI pins" } }
}
val ledgerPinHost = if (ledgerPins.isEmpty()) "" else URI(ledgerCloudUrl).let {
    require(it.scheme == "https" && !it.host.isNullOrEmpty()) { "SPKI pins require an HTTPS Supabase origin" }
    it.host
}
val ledgerKeystoreProperties = Properties().apply {
    val candidates = listOf(
        rootProject.file("keystore.properties"),
        rootProject.file(".gradle/ledger-security/keystore.properties"),
    )
    val found = candidates.firstOrNull { it.isFile }
    if (found != null) found.inputStream().use(::load)
}
fun signingValue(property: String, env: String, propKey: String): String =
    providers.gradleProperty(property)
        .orElse(providers.environmentVariable(env))
        .getOrElse(ledgerKeystoreProperties.getProperty(propKey, ""))
        .trim()

val releaseStorePath = signingValue("ledgerStoreFile", "LEDGER_KEYSTORE_FILE", "storeFile")
val releaseStoreFile = releaseStorePath.takeIf { it.isNotEmpty() }?.let { rootProject.file(it) }?.takeIf { it.isFile }
val releaseStorePassword = signingValue("ledgerStorePassword", "LEDGER_KEYSTORE_PASSWORD", "storePassword")
val releaseKeyAlias = signingValue("ledgerKeyAlias", "LEDGER_KEY_ALIAS", "keyAlias")
val releaseKeyPassword = signingValue("ledgerKeyPassword", "LEDGER_KEY_PASSWORD", "keyPassword").ifEmpty { releaseStorePassword }
val hasReleaseSigning = releaseStoreFile != null && releaseStorePassword.isNotEmpty() && releaseKeyAlias.isNotEmpty()

fun deriveCertSha256Hex(ksFile: java.io.File, ksPass: String, alias: String): String {
    val ks = KeyStore.getInstance(KeyStore.getDefaultType())
    ksFile.inputStream().use { ks.load(it, ksPass.toCharArray()) }
    val cert = requireNotNull(ks.getCertificate(alias)) { "Alias '$alias' not found in release keystore" }
    return MessageDigest.getInstance("SHA-256").digest(cert.encoded).joinToString("") { "%02x".format(it) }
}

val explicitReleaseCertSha256 = cloudValue("ledgerReleaseCertSha256", "RELEASE_CERT_SHA256")
    .replace(":", "").trim().lowercase()
val ledgerReleaseCertSha256 = explicitReleaseCertSha256.ifEmpty {
    if (hasReleaseSigning) deriveCertSha256Hex(releaseStoreFile!!, releaseStorePassword, releaseKeyAlias) else ""
}
require(ledgerReleaseCertSha256.isEmpty() || Regex("^[0-9a-f]{64}$").matches(ledgerReleaseCertSha256)) {
    "ledgerReleaseCertSha256 must be a 64-character SHA-256 hex digest"
}

val webProtectionDirectory = rootProject.layout.projectDirectory.dir("tools/web-protection")
val assetMaterial = rootProject.layout.projectDirectory.file(".gradle/ledger-security/asset-material.bin")
val prepareLedgerMaterial by tasks.registering {
    outputs.file(assetMaterial)
    doLast {
        val file = assetMaterial.asFile
        if (!file.exists()) {
            file.parentFile.mkdirs()
            file.writeBytes(ByteArray(64).also { SecureRandom().nextBytes(it) })
        }
        require(file.length() == 64L) { "Invalid local release asset material" }
    }
}
tasks.configureEach {
    if (name.startsWith("configureCMakeRel") || name.startsWith("buildCMakeRel")) {
        dependsOn(prepareLedgerMaterial)
        inputs.file(assetMaterial)
    }
}

abstract class LedgerPinResources : DefaultTask() {
    @get:Input abstract val host: Property<String>
    @get:Input abstract val pins: ListProperty<String>
    @get:OutputDirectory abstract val outputDir: DirectoryProperty
    @TaskAction fun generate() {
        val xml = outputDir.file("xml/ledger_cloud_pins.xml").get().asFile
        xml.parentFile.mkdirs()
        val entries = pins.get().joinToString("") { "<pin digest=\"SHA-256\">$it</pin>" }
        xml.writeText("""<network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="system"/></trust-anchors></base-config><domain-config><domain>${host.get()}</domain><pin-set>$entries</pin-set></domain-config></network-security-config>""")
    }
}
val installReleaseWebTools by tasks.registering(Exec::class) {
    description = "Installs the locked, build-time-only JavaScript protection tool."
    inputs.files(webProtectionDirectory.file("package.json"), webProtectionDirectory.file("package-lock.json"))
    outputs.dir(webProtectionDirectory.dir("node_modules"))
    workingDir(webProtectionDirectory)
    if (System.getProperty("os.name").startsWith("Windows")) {
        commandLine("cmd", "/c", "npm.cmd", "ci", "--ignore-scripts", "--no-audit", "--no-fund")
    } else {
        commandLine("npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund")
    }
}

abstract class PrepareLedgerAssets : DefaultTask() {
    @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sourceAssets: DirectoryProperty
    @get:Internal
    abstract val protectionTools: DirectoryProperty
    @get:InputFiles @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val protectionSources: ConfigurableFileCollection
    @get:Input abstract val protectJavaScript: Property<Boolean>
    @get:Optional @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val material: RegularFileProperty
    @get:Optional @get:OutputFile abstract val plainDigests: RegularFileProperty
    @get:Input abstract val targetAbi: Property<String>
    @get:Input abstract val runtimeCoordinates: ListProperty<String>
    @get:InputFiles @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val v6Inputs: ConfigurableFileCollection
    @get:OutputDirectory abstract val outputDirectory: DirectoryProperty

    @TaskAction fun prepare() {
        project.exec {
            commandLine("node", protectionTools.file("prepare-assets.cjs").get().asFile.absolutePath,
                sourceAssets.get().asFile.absolutePath, outputDirectory.get().asFile.absolutePath,
                if (protectJavaScript.get()) "release" else "debug")
            if (protectJavaScript.get()) args(material.get().asFile, plainDigests.get().asFile)
        }
        run {
            val coordinates = temporaryDir.resolve("coordinates.txt")
            coordinates.writeText(runtimeCoordinates.get().joinToString("\n"))
            project.exec {
                commandLine(project.providers.gradleProperty("ledgerPython").getOrElse("python"),
                    project.rootProject.file("scripts/prepare-ledger-v6-assets.py"),
                    "--output", outputDirectory.get().asFile, "--abi", targetAbi.get(), "--coordinates", coordinates)
            }
        }
    }
}
android {
    namespace = "net.ankio.ledger"
    compileSdk = 36
    ndkVersion = "27.1.12297006"
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }
    defaultConfig {
        applicationId = "app.jizhang77.ledger"
        minSdk = 30
        targetSdk = 36
        versionCode = 102
        versionName = "1.0.2"
        manifestPlaceholders["ledgerNetworkConfig"] = "@xml/network_security_config"
        buildConfigField("String", "LOCAL_OCR_ENGINE", "\"paddle-v6-tiny\"")
        buildConfigField("String", "LOCAL_OCR_LABEL", "\"PaddleOCR V6 Tiny\"")
        buildConfigField("String", "SUPABASE_URL", "\"${ledgerCloudUrl}\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"${ledgerCloudKey}\"")
        buildConfigField("String", "THEME_PACK_BASE_URL", "\"${ledgerThemePackBaseUrl}\"")
        testInstrumentationRunner = providers.gradleProperty("ledgerTestRunner").getOrElse("androidx.test.runner.AndroidJUnitRunner")
        ndk { abiFilters += ledgerAbi }
        externalNativeBuild {
            cmake {
                arguments(
                    "-DANDROID_STL=c++_static",
                    "-DLEDGER_EXPECTED_CERT_SHA256=${ledgerReleaseCertSha256}",
                )
            }
        }
    }
    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }
    packaging {
        resources {
            excludes += setOf(
                "DebugProbesKt.bin",
                "kotlin-tooling-metadata.json",
                "META-INF/*.version",
                "META-INF/kotlin-project-structure-metadata.json",
                "META-INF/com/android/build/gradle/**",
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
    kotlinOptions { jvmTarget = "21" }
    buildFeatures { buildConfig = true; aidl = true }
    // Every variant consumes one generated copy: no duplicate asset overlays and no source rewriting.
    sourceSets.getByName("main").assets.setSrcDirs(emptyList<String>())
    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = releaseStoreFile
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }
    buildTypes {
        release {
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            externalNativeBuild.cmake.arguments += "-DLEDGER_ASSET_MATERIAL=${assetMaterial.asFile.invariantSeparatorsPath}"
            if (ledgerPins.isNotEmpty()) manifestPlaceholders["ledgerNetworkConfig"] = "@xml/ledger_cloud_pins"
            isDebuggable = false
            isJniDebuggable = false
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}

androidComponents {
    onVariants { variant ->
        val protected = variant.buildType == "release"
        if (protected && ledgerPins.isNotEmpty()) {
            val resources = tasks.register<LedgerPinResources>("generateLedgerReleasePins") {
                host.set(ledgerPinHost)
                pins.set(ledgerPins)
                outputDir.set(layout.buildDirectory.dir("generated/ledgerPins/release"))
            }
            variant.sources.res?.addGeneratedSourceDirectory(resources, LedgerPinResources::outputDir)
        }
        val assetsTask = tasks.register<PrepareLedgerAssets>("prepare${variant.name.replaceFirstChar { it.uppercase() }}LedgerAssets") {
            sourceAssets.set(layout.projectDirectory.dir("src/main/assets"))
            protectionTools.set(webProtectionDirectory)
            protectionSources.from(webProtectionDirectory.file("prepare-assets.cjs"),
                rootProject.file("scripts/package-theme-packs.py"),
                rootProject.file("LICENSE"),
                webProtectionDirectory.file("package.json"), webProtectionDirectory.file("package-lock.json"),
                webProtectionDirectory.file("LICENSE.javascript-obfuscator.BSD"))
            protectJavaScript.set(protected)
            targetAbi.set(ledgerAbi)
            runtimeCoordinates.set(providers.provider {
                configurations.getByName("${variant.name}RuntimeClasspath").incoming.resolutionResult.allComponents
                    .mapNotNull { it.moduleVersion?.let { id -> "${id.group}:${id.name}:${id.version}" } }.distinct()
            })
            v6Inputs.from(rootProject.file("scripts/prepare-ledger-v6-assets.py"),
                rootProject.file("third_party/ocr-runtime/config/upstream-lock.json"), rootProject.file("third_party/ocr-runtime/config/ledger-v6-runtime-lock.json"),
                rootProject.fileTree("third_party/ocr-runtime/licenses"),
                rootProject.fileTree(".tools/ocr-ab/sdk/src/main"), rootProject.file(".tools/ocr-ab/sdk/LICENSE"),
                rootProject.file(".tools/ocr-ab/sdk/proguard-rules.pro"),
                rootProject.fileTree(".tools/ocr-ab/v6-assets"), rootProject.fileTree(".tools/ocr-native") { include("*-$ledgerAbi.aar") })
            outputDirectory.set(layout.buildDirectory.dir("generated/ledgerAssets/${variant.name}"))
            if (protected) {
                dependsOn(installReleaseWebTools, prepareLedgerMaterial)
                material.set(assetMaterial)
                plainDigests.set(layout.buildDirectory.file("intermediates/ledgerProtection/release/plain-sha256.json"))
            }
        }
        variant.sources.assets?.addGeneratedSourceDirectory(assetsTask, PrepareLedgerAssets::outputDirectory)
    }
}
dependencies {
    implementation(project(":core"))
    implementation(project(":paddle-ocr-sdk"))
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("net.lingala.zip4j:zip4j:2.11.5")
    implementation("dev.rikka.shizuku:api:13.1.5")
    implementation("dev.rikka.shizuku:provider:13.1.5")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
