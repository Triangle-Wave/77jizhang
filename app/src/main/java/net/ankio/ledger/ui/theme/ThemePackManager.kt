package net.ankio.ledger.ui.theme

import android.content.Context
import android.util.Base64
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import net.ankio.ledger.BuildConfig
import net.ankio.ledger.security.SecurityGuard
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.zip.ZipInputStream

/**
 * Manages on-demand downloading, SHA-256 verification against the sealed APK manifest,
 * atomic extraction, and local serving of extended theme packs.
 */
object ThemePackManager {
    private const val MANIFEST_ASSET_PATH = "web/themes/pack-manifest.json"
    private const val READY_MARKER = ".pack-sha256"
    private val BUNDLED_IDS = setOf("classic", "theme-0", "theme-2", "theme-3")
    private val THEME_REL_REGEX = Regex("^web/themes/(theme-[a-z0-9-]+)/(.+)$")
    private val SAFE_THEME_ID_REGEX = Regex("^theme-[a-z0-9-]{1,64}$")

    // Valid 1x1 transparent PNG so native Drawable/Bitmap decoders never crash if an asset is absent.
    private val TRANSPARENT_1X1_PNG: ByteArray by lazy {
        Base64.decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=",
            Base64.DEFAULT,
        )
    }

    data class PackMeta(
        val themeId: String,
        val zipSha256: String,
        val zipBytes: Long,
        val fileCount: Int,
        val files: Map<String, String>,
    )

    private class InFlightDownload(
        val deferred: CompletableDeferred<Unit> = CompletableDeferred(),
        val listeners: CopyOnWriteArrayList<(Int) -> Unit> = CopyOnWriteArrayList(),
        @Volatile var lastPercent: Int = 0,
    )

    private val bgScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val inFlight = ConcurrentHashMap<String, InFlightDownload>()
    @Volatile private var cachedManifest: Map<String, PackMeta>? = null

    fun isBundled(themeId: String): Boolean = themeId in BUNDLED_IDS

    private fun rootDir(context: Context): File = File(context.applicationContext.filesDir, "theme-packs")

    private fun packDir(context: Context, themeId: String): File = File(rootDir(context), themeId)

    fun loadManifest(context: Context): Map<String, PackMeta> {
        cachedManifest?.let { return it }
        synchronized(this) {
            cachedManifest?.let { return it }
            val appCtx = context.applicationContext
            val rawBytes = SecurityGuard.openVerifiedWebAsset(appCtx, MANIFEST_ASSET_PATH)
                ?: runCatching { appCtx.assets.open(MANIFEST_ASSET_PATH).use { it.readBytes() } }.getOrNull()
            if (rawBytes == null || rawBytes.isEmpty()) {
                val empty = emptyMap<String, PackMeta>()
                cachedManifest = empty
                return empty
            }
            val parsed = runCatching {
                val root = JSONObject(rawBytes.toString(Charsets.UTF_8))
                val packsObj = root.optJSONObject("packs") ?: JSONObject()
                val out = HashMap<String, PackMeta>(packsObj.length())
                val keys = packsObj.keys()
                while (keys.hasNext()) {
                    val tid = keys.next()
                    val item = packsObj.optJSONObject(tid) ?: continue
                    val filesObj = item.optJSONObject("files") ?: JSONObject()
                    val fileMap = HashMap<String, String>(filesObj.length())
                    val fKeys = filesObj.keys()
                    while (fKeys.hasNext()) {
                        val rel = fKeys.next()
                        fileMap[rel] = filesObj.optString(rel, "").lowercase()
                    }
                    out[tid] = PackMeta(
                        themeId = tid,
                        zipSha256 = item.optString("zipSha256", "").lowercase(),
                        zipBytes = item.optLong("zipBytes", 0L),
                        fileCount = item.optInt("fileCount", fileMap.size),
                        files = fileMap,
                    )
                }
                out.toMap()
            }.getOrDefault(emptyMap())
            cachedManifest = parsed
            return parsed
        }
    }

    fun isReady(context: Context, themeId: String): Boolean {
        if (themeId.isBlank() || isBundled(themeId)) return true
        if (!SAFE_THEME_ID_REGEX.matches(themeId)) return false
        val manifest = loadManifest(context)
        val meta = manifest[themeId] ?: return true
        val marker = File(packDir(context, themeId), READY_MARKER)
        if (!marker.isFile) return false
        val recorded = runCatching { marker.readText(Charsets.UTF_8).trim().lowercase() }.getOrDefault("")
        return recorded.isNotEmpty() && recorded == meta.zipSha256
    }

    fun statusJson(context: Context, themeId: String): JSONObject {
        val clean = themeId.trim()
        val bundled = isBundled(clean)
        val meta = if (bundled) null else loadManifest(context)[clean]
        val ready = isReady(context, clean)
        val flight = inFlight[clean]
        return JSONObject()
            .put("ok", true)
            .put("themeId", clean)
            .put("bundled", bundled)
            .put("ready", ready)
            .put("downloading", flight != null)
            .put("progress", if (ready) 100 else (flight?.lastPercent ?: 0))
            .put("zipBytes", meta?.zipBytes ?: 0L)
    }

    fun prefetchAsync(context: Context, themeId: String) {
        val clean = themeId.trim()
        if (clean.isEmpty() || isBundled(clean) || !SAFE_THEME_ID_REGEX.matches(clean)) return
        if (isReady(context, clean) || inFlight.containsKey(clean)) return
        val appCtx = context.applicationContext
        bgScope.launch {
            runCatching { ensureDownloaded(appCtx, clean) }
        }
    }

    private fun resolvePackBaseUrl(): String {
        val explicit = runCatching { BuildConfig.THEME_PACK_BASE_URL.trim().trimEnd('/') }.getOrDefault("")
        if (explicit.isNotEmpty()) {
            val uri = URI(explicit)
            if (!BuildConfig.DEBUG) {
                require(uri.scheme.equals("https", ignoreCase = true)) { "主题资源地址必须使用 HTTPS" }
            }
            return explicit
        }
        val supa = BuildConfig.SUPABASE_URL.trim().trimEnd('/')
        require(supa.isNotEmpty()) { "主题下载服务尚未配置" }
        val uri = URI(supa)
        if (!BuildConfig.DEBUG) {
            require(uri.scheme.equals("https", ignoreCase = true)) { "主题下载服务必须使用 HTTPS" }
        }
        return "$supa/api/v1/theme-packs"
    }

    suspend fun ensureDownloaded(
        context: Context,
        themeId: String,
        onProgress: ((Int) -> Unit)? = null,
    ) = withContext(Dispatchers.IO) {
        val clean = themeId.trim()
        require(SAFE_THEME_ID_REGEX.matches(clean)) { "无效的主题编号" }
        if (isReady(context, clean)) {
            onProgress?.invoke(100)
            return@withContext
        }
        val meta = loadManifest(context)[clean]
            ?: throw IOException("未找到该主题的资源清单")

        var createdOwner = false
        val flight = inFlight.computeIfAbsent(clean) {
            createdOwner = true
            InFlightDownload()
        }
        if (onProgress != null) {
            flight.listeners.add(onProgress)
            onProgress(flight.lastPercent)
        }
        if (!createdOwner) {
            flight.deferred.await()
            return@withContext
        }

        val appCtx = context.applicationContext
        try {
            performDownloadAndExtract(appCtx, meta) { pct ->
                val bounded = pct.coerceIn(0, 100)
                if (bounded != flight.lastPercent) {
                    flight.lastPercent = bounded
                    for (cb in flight.listeners) runCatching { cb(bounded) }
                }
            }
            flight.deferred.complete(Unit)
        } catch (err: Throwable) {
            flight.deferred.completeExceptionally(err)
            throw err
        } finally {
            inFlight.remove(clean, flight)
        }
    }

    private fun performDownloadAndExtract(
        context: Context,
        meta: PackMeta,
        reportProgress: (Int) -> Unit,
    ) {
        val baseRoot = rootDir(context).apply { mkdirs() }
        val tmpRoot = File(baseRoot, ".tmp").apply { mkdirs() }
        val token = UUID.randomUUID().toString()
        val tmpZip = File(tmpRoot, "${meta.themeId}-$token.zip")
        val stageDir = File(tmpRoot, "${meta.themeId}-$token-stage")

        try {
            reportProgress(2)
            val downloadUrl = "${resolvePackBaseUrl()}/${meta.themeId}.zip"
            val conn = (URL(downloadUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 15_000
                readTimeout = 45_000
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/zip")
            }
            val code = try {
                conn.responseCode
            } catch (e: IOException) {
                throw IOException("网络连接异常，无法下载主题包", e)
            }
            if (code != HttpURLConnection.HTTP_OK) {
                conn.disconnect()
                throw IOException(if (code == 404) "云端主题包尚未同步（HTTP 404）" else "下载主题包失败（HTTP $code）")
            }

            val totalExpected = meta.zipBytes.takeIf { it > 0L } ?: conn.contentLengthLong.takeIf { it > 0L } ?: 0L
            val zipDigest = MessageDigest.getInstance("SHA-256")
            var downloaded = 0L

            conn.inputStream.use { input ->
                FileOutputStream(tmpZip).use { output ->
                    val buf = ByteArray(32 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        if (n == 0) continue
                        downloaded += n
                        if (downloaded > 64L * 1024L * 1024L) {
                            throw IOException("主题包体积超出安全上限")
                        }
                        zipDigest.update(buf, 0, n)
                        output.write(buf, 0, n)
                        if (totalExpected > 0L) {
                            val pct = (2 + ((downloaded * 86L) / totalExpected).toInt()).coerceIn(2, 88)
                            reportProgress(pct)
                        }
                    }
                }
            }
            conn.disconnect()

            val actualZipSha = toHex(zipDigest.digest())
            if (actualZipSha != meta.zipSha256) {
                throw IOException("主题包完整性校验失败，请稍后重试")
            }

            reportProgress(90)
            stageDir.mkdirs()
            val stageCanonical = stageDir.canonicalPath + File.separator
            val seenFiles = HashSet<String>(meta.files.size)

            FileInputStream(tmpZip).use { fis ->
                ZipInputStream(fis).use { zis ->
                    val buf = ByteArray(32 * 1024)
                    while (true) {
                        val entry = zis.nextEntry ?: break
                        if (entry.isDirectory) {
                            zis.closeEntry()
                            continue
                        }
                        val rel = entry.name.replace('\\', '/')
                        if (rel.startsWith("/") || rel.contains("..")) {
                            throw IOException("主题包包含非法路径")
                        }
                        val expectedFileSha = meta.files[rel]
                            ?: throw IOException("主题包包含未授权资源：$rel")

                        val outFile = File(stageDir, rel)
                        outFile.parentFile?.mkdirs()
                        if (!outFile.canonicalPath.startsWith(stageCanonical)) {
                            throw IOException("主题包解压路径越界")
                        }

                        val fileDigest = MessageDigest.getInstance("SHA-256")
                        var entryBytes = 0L
                        FileOutputStream(outFile).use { fos ->
                            while (true) {
                                val n = zis.read(buf)
                                if (n < 0) break
                                if (n == 0) continue
                                entryBytes += n
                                if (entryBytes > 24L * 1024L * 1024L) {
                                    throw IOException("单张主题资源超出安全上限")
                                }
                                fileDigest.update(buf, 0, n)
                                fos.write(buf, 0, n)
                            }
                        }
                        if (toHex(fileDigest.digest()) != expectedFileSha) {
                            throw IOException("主题资源校验失败：$rel")
                        }
                        seenFiles.add(rel)
                        zis.closeEntry()
                    }
                }
            }

            if (seenFiles.size != meta.files.size) {
                throw IOException("主题包资源不完整（${seenFiles.size}/${meta.files.size}）")
            }

            reportProgress(97)
            File(stageDir, READY_MARKER).writeText(meta.zipSha256, Charsets.UTF_8)

            val finalDir = packDir(context, meta.themeId)
            val backupDir = File(tmpRoot, "${meta.themeId}-$token-old")
            if (finalDir.exists()) {
                finalDir.renameTo(backupDir)
            }
            if (!stageDir.renameTo(finalDir)) {
                finalDir.deleteRecursively()
                stageDir.copyRecursively(finalDir, overwrite = true)
                stageDir.deleteRecursively()
            }
            backupDir.deleteRecursively()
            reportProgress(100)
        } finally {
            tmpZip.delete()
            if (stageDir.exists()) stageDir.deleteRecursively()
        }
    }

    /**
     * Serves verified non-code theme pack assets to MainActivity's WebView interceptor.
     */
    fun openVerifiedPackAsset(context: Context, webRelPath: String): ByteArray? {
        val clean = webRelPath.trimStart('/')
        val m = THEME_REL_REGEX.matchEntire(clean) ?: return null
        val themeId = m.groupValues[1]
        val subPath = m.groupValues[2]
        if (isBundled(themeId) || subPath.contains("..")) return null
        if (subPath.endsWith(".js", true) || subPath.endsWith(".css", true) || subPath.endsWith(".html", true)) {
            return null
        }
        val meta = loadManifest(context)[themeId] ?: return null
        if (!meta.files.containsKey(subPath) || !isReady(context, themeId)) return null

        val dir = packDir(context, themeId)
        val file = File(dir, subPath)
        if (!file.isFile) return null
        val dirCanonical = runCatching { dir.canonicalPath + File.separator }.getOrNull() ?: return null
        val fileCanonical = runCatching { file.canonicalPath }.getOrNull() ?: return null
        if (!fileCanonical.startsWith(dirCanonical)) return null
        return runCatching { file.readBytes() }.getOrNull()
    }

    /**
     * Opens a theme asset InputStream for native Kotlin callers (CategoryIcons, Widgets, NativeAppearance, PrivacyLock).
     * Prefers installed theme pack files -> APK bundled assets -> graceful theme-2 fallback.
     */
    @JvmStatic
    fun openThemeStream(context: Context, assetPath: String): InputStream {
        val clean = assetPath.trimStart('/')
        val m = THEME_REL_REGEX.matchEntire(clean)
        if (m != null) {
            val themeId = m.groupValues[1]
            val subPath = m.groupValues[2]
            if (!isBundled(themeId) && !subPath.contains("..") && isReady(context, themeId)) {
                val file = File(packDir(context, themeId), subPath)
                if (file.isFile) {
                    runCatching { return FileInputStream(file) }
                }
            }
        }

        runCatching { return context.assets.open(clean) }

        // Graceful fallback to theme-2 equivalent so widgets/icons never crash before a pack is downloaded
        if (m != null) {
            val subPath = m.groupValues[2]
            val candidates = buildList {
                add("web/themes/theme-2/$subPath")
                if (subPath.endsWith(".webp")) {
                    add("web/themes/theme-2/${subPath.removeSuffix(".webp")}.png")
                } else if (subPath.endsWith(".png")) {
                    add("web/themes/theme-2/${subPath.removeSuffix(".png")}.webp")
                }
                add("web/themes/theme-2/assets/about-purse-clay.webp")
            }
            for (fallback in candidates) {
                runCatching { return context.assets.open(fallback) }
            }
        }
        return ByteArrayInputStream(TRANSPARENT_1X1_PNG)
    }

    private fun toHex(bytes: ByteArray): String {
        val chars = CharArray(bytes.size * 2)
        val hex = "0123456789abcdef"
        for (i in bytes.indices) {
            val v = bytes[i].toInt() and 0xff
            chars[i * 2] = hex[v ushr 4]
            chars[i * 2 + 1] = hex[v and 0x0f]
        }
        return String(chars)
    }
}
