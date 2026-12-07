package net.ankio.ledger.security

import android.content.Context
import android.os.Process
import net.ankio.ledger.BuildConfig
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.system.exitProcess

/**
 * Native-backed anti-repackaging, anti-debug, anti-Frida, and WebView asset seal guard.
 *
 * Intentionally avoids flagging standard Root / Magisk / KernelSU environments so
 * power users are never locked out; strictly enforces APK/signature integrity,
 * packaged web asset HMAC seals, and blocks active dynamic debuggers / Frida injection
 * in Release builds.
 */
object SecurityGuard {
    private val nativeReady = AtomicBoolean(false)
    private val sealInitialized = AtomicBoolean(false)
    @Volatile private var sealTrusted = false
    private val sealedAssetMacs = ConcurrentHashMap<String, String>()
    @Volatile private var lastRuntimeAuditMs = 0L

    init {
        if (!BuildConfig.DEBUG) runCatching {
            System.loadLibrary("ledger_guard")
            nativeReady.set(true)
        }
    }

    @JvmStatic
    private external fun n0(context: Context, isDebug: Boolean, apkPath: String): Int

    @JvmStatic
    private external fun n1(sealBytes: ByteArray): Boolean

    @JvmStatic
    private external fun n2(relPath: String, content: ByteArray, expectedHex: String): Boolean

    @JvmStatic
    private external fun n3(relPath: String, content: ByteArray, expectedHex: String): ByteArray?

    fun enforceProcessIntegrity(context: Context) {
        if (BuildConfig.DEBUG) return
        if (!nativeReady.get()) {
            terminateCompromisedProcess()
            return
        }
        val flags = runCatching { n0(context, false, context.applicationInfo.sourceDir) }.getOrDefault(-1)
        if (flags != 0) {
            terminateCompromisedProcess()
            return
        }
        if (!ensureWebSealLoaded(context)) {
            terminateCompromisedProcess()
        }
    }

    fun verifyRuntime(context: Context, throttleMs: Long = 10_000L): Boolean {
        if (BuildConfig.DEBUG) return true
        val now = System.currentTimeMillis()
        if (lastRuntimeAuditMs > 0L && now - lastRuntimeAuditMs < throttleMs) {
            return sealTrusted
        }
        lastRuntimeAuditMs = now
        if (!nativeReady.get()) {
            terminateCompromisedProcess()
            return false
        }
        val flags = runCatching { n0(context, false, context.applicationInfo.sourceDir) }.getOrDefault(-1)
        if (flags != 0 || !ensureWebSealLoaded(context)) {
            terminateCompromisedProcess()
            return false
        }
        return true
    }

    fun openVerifiedWebAsset(context: Context, relPath: String): ByteArray? {
        val bytes = runCatching { context.assets.open(relPath).use { it.readBytes() } }.getOrNull() ?: return null
        if (BuildConfig.DEBUG) return bytes
        if (!ensureWebSealLoaded(context)) {
            terminateCompromisedProcess()
            return null
        }
        val expectedHex = sealedAssetMacs[relPath]
        if (expectedHex == null) {
            terminateCompromisedProcess()
            return null
        }
        val verified = n3(relPath, bytes, expectedHex)
        if (verified == null) terminateCompromisedProcess()
        return verified
    }

    private fun ensureWebSealLoaded(context: Context): Boolean {
        if (BuildConfig.DEBUG) return true
        if (sealInitialized.get()) return sealTrusted
        synchronized(this) {
            if (sealInitialized.get()) return sealTrusted
            val ok = runCatching {
                val raw = context.assets.open("web/asset-seal.manifest").use { it.readBytes() }
                if (!n1(raw)) return@runCatching false
                val text = raw.toString(Charsets.UTF_8)
                val parsed = HashMap<String, String>(256)
                val lines = text.lineSequence().iterator()
                if (!lines.hasNext()) return@runCatching false
                val header = lines.next()
                if (!header.startsWith("#77SEAL1 ")) return@runCatching false
                while (lines.hasNext()) {
                    val line = lines.next().trimEnd('\r')
                    if (line.isEmpty()) continue
                    if (line.length < 66 || line[64] != ' ') return@runCatching false
                    val mac = line.substring(0, 64)
                    val path = line.substring(65)
                    parsed[path] = mac
                }
                // Verify critical entry points exist and match their HMACs immediately on boot
                for (critical in CRITICAL_WEB_ASSETS) {
                    val expected = parsed[critical] ?: return@runCatching false
                    val bytes = context.assets.open(critical).use { it.readBytes() }
                    if (!n2(critical, bytes, expected)) return@runCatching false
                }
                sealedAssetMacs.putAll(parsed)
                true
            }.getOrDefault(false)
            sealTrusted = ok
            sealInitialized.set(true)
            return ok
        }
    }

    private fun terminateCompromisedProcess() {
        Process.killProcess(Process.myPid())
        exitProcess(1)
    }

    private val CRITICAL_WEB_ASSETS = setOf(
        "web/index.html",
        "web/app.js",
        "web/cloud.js",
        "web/vip.js",
        "web/permission.js",
    )
}
