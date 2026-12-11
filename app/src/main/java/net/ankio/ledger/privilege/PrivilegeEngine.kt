package net.ankio.ledger.privilege

import android.app.UiAutomation
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.ParcelFileDescriptor
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import net.ankio.ledger.capture.*
import net.ankio.ledger.core.*
import net.ankio.ledger.ledger
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/** API 33 起 recycle() 废弃（对象池移除）；保留旧版兼容，失败不影响采集。 */
@Suppress("DEPRECATION")
private fun AccessibilityWindowInfo.recycleCompat() { runCatching { recycle() } }
@Suppress("DEPRECATION")
private fun AccessibilityNodeInfo.recycleCompat() { runCatching { recycle() } }

/** 特权后端：只提供读取能力，判定与业务入队仍由 CaptureSession 负责。 */
internal class PrivilegeEngine(
    private val context: Context,
    private val automation: () -> UiAutomation?,
    private val userService: suspend () -> IPrivilegeUserService?,
) : CaptureEngine {
    override val backendId: String get() = "privilege"
    private val activities = ConcurrentHashMap<Int, String>()
    private val packages = ConcurrentHashMap<Int, String>()
    private val windowProbe = CaptureProbe(); private val rootProbe = CaptureProbe(); private val pageProbe = CaptureProbe()
    @Volatile private var details = JSONObject()

    override suspend fun windows(timeout: Long): CaptureProbeResult<List<CaptureWindow>> = windowProbe.readResult(timeout) {
        val available = automation()?.windows ?: return@readResult null
        try { available.map { CaptureWindow(it.id, it.type, it.isActive, it.isFocused, it.layer, null, it.isInPictureInPictureMode) } }
        finally { available.forEach { it.recycleCompat() } }
    }

    override suspend fun rootOwner(windowId: Int?): CaptureProbeResult<CaptureRoot> = rootProbe.readResult(700) {
        val available = automation()?.windows ?: return@readResult null
        try {
            val selected = if (windowId == null) null else available.firstOrNull { it.id == windowId }
            val current = selected ?: selectCaptureWindow(available.map { CaptureWindow(it.id, it.type, it.isActive, it.isFocused, it.layer, null, it.isInPictureInPictureMode) })
                ?.let { choice -> available.firstOrNull { it.id == choice.id } }
            val root = current?.let { if (Build.VERSION.SDK_INT >= 33) it.getRoot(0) else it.root }
            root?.let { try { CaptureRoot(it.windowId, it.packageName?.toString()) } finally { it.recycleCompat() } }
        } finally { available.forEach { it.recycleCompat() } }
    }

    override suspend fun readPage(
        expectedPackage: String?, expectedWindow: Int?, timeout: Long, automatic: Boolean, onLateResult: (() -> Unit)?,
    ): CaptureProbeResult<PaymentPage> = pageProbe.readResult(timeout, onLateResult) {
        val detail = JSONObject().put("stage", "windows").put("at", System.currentTimeMillis())
        fun missing(stage: String): PaymentPage? { details = JSONObject(detail.toString()).put("stage", stage); return null }
        val available = automation()?.windows ?: return@readResult missing("windows_unavailable")
        detail.put("windowCount", available.size)
        val root = try {
            val selected = selectCaptureWindow(available.map { CaptureWindow(it.id, it.type, it.isActive, it.isFocused, it.layer, null, it.isInPictureInPictureMode) })
                ?: return@readResult missing("no_selected_window")
            detail.put("selectedWindow", selected.id).put("selectedType", selected.type)
            if (selected.type != AccessibilityWindowInfo.TYPE_APPLICATION) return@readResult missing("not_application_window")
            val activity = activities[selected.id].orEmpty()
            val pkg = packages[selected.id] ?: if (!automatic) expectedPackage.orEmpty() else ""
            detail.put("cachedPackage", pkg).put("cachedActivity", activity)
            if (expectedWindow != null && selected.id != expectedWindow || expectedPackage != null && pkg != expectedPackage)
                return@readResult missing("target_changed")
            if (automatic && !context.ledger.channels.autoAllowed(pkg)) return@readResult missing("application_not_selected")
            if (!automatic && !CapturePrivacy.manualPackageAllowed(pkg)) return@readResult missing("activity_not_eligible")
            available.firstOrNull { it.id == selected.id }?.let { if (Build.VERSION.SDK_INT >= 33) it.getRoot(0) else it.root }
        } finally { available.forEach { it.recycleCompat() } } ?: return@readResult missing("root_unavailable")
        val pkg = root.packageName?.toString().orEmpty()
        detail.put("rootPackage", pkg).put("rootWindow", root.windowId)
        if (root.windowId != detail.optInt("selectedWindow", -1) ||
            !CapturePrivacy.manualPackageAllowed(pkg) || expectedPackage != null && pkg != expectedPackage ||
            automatic && (!context.ledger.channels.autoAllowed(pkg) || pkg != detail.optString("cachedPackage"))) {
            root.recycleCompat(); return@readResult missing("root_package_mismatch")
        }
        val window = root.windowId
        val activity = activities[window].orEmpty()
        if (automatic && (PaymentVisits.isNavigation(pkg, activity) || !PaymentPageDetector.eligibleActivity(pkg, activity))) {
            root.recycleCompat(); details = JSONObject(detail.toString()).put("stage", "navigation_metadata")
            return@readResult PaymentPage(pkg, window, activity, emptyList())
        }
        val page = readPageTree(root, pkg, window, activity, detail)
        details = JSONObject(detail.toString()).put("stage", if (page == null) "tree_limit" else "page_read")
        page
    }

    override suspend fun screenshot(windowId: Int?): Bitmap = withContext(Dispatchers.IO) {
        val service = userService() ?: throw CaptureScreenshotBlocked("特权服务未就绪，请重新授权 Shizuku")
        val pfd = runCatching { service.screencap() }.getOrNull()
            ?: throw CaptureScreenshotBlocked("特权截图失败，请使用账单截图导入")
        val full = runCatching {
            ParcelFileDescriptor.AutoCloseInputStream(pfd).use { BitmapFactory.decodeStream(it) }
        }.getOrNull() ?: throw CaptureScreenshotBlocked("特权截图解码失败，请使用账单截图导入")
        val bounds = windowId?.let { id ->
            automation()?.windows?.let { available ->
                try {
                    available.firstOrNull { it.id == id }?.let { window ->
                        android.graphics.Rect().also { window.getBoundsInScreen(it) }
                    }
                } finally { available.forEach { it.recycleCompat() } }
            }
        }
        val rect = bounds?.takeIf { it.width() > 0 && it.height() > 0 } ?: return@withContext full
        val left = rect.left.coerceAtLeast(0); val top = rect.top.coerceAtLeast(0)
        val width = (rect.right.coerceAtMost(full.width) - left).coerceAtLeast(0)
        val height = (rect.bottom.coerceAtMost(full.height) - top).coerceAtLeast(0)
        if (width <= 0 || height <= 0) return@withContext full
        val cropped = try { Bitmap.createBitmap(full, left, top, width, height) } catch (_: Exception) { full }
        if (cropped !== full) full.recycle()
        cropped
    }

    override fun serviceFlags(): Int = runCatching { automation()?.serviceInfo?.flags ?: 0 }.getOrDefault(0)
    override fun subscribedPackages(): Set<String>? = runCatching { automation()?.serviceInfo?.packageNames?.toSet() }.getOrNull()
    override fun probeDetails(): JSONObject = details
    override fun noteActivity(windowId: Int, activity: String, packageName: String) {
        activities[windowId] = activity; packages[windowId] = packageName
    }
    override fun forgetActivity(windowId: Int) { activities.remove(windowId); packages.remove(windowId) }
    override fun runGlobalAction(action: Int): Boolean = false

    /** 收起快捷面板：shell 身份执行 cmd statusbar collapse，只折叠面板，不注入点击或按键。 */
    override suspend fun collapseStatusBar(): Boolean = withContext(Dispatchers.IO) {
        val service = userService() ?: return@withContext false
        runCatching { service.collapseStatusBar() }.getOrDefault(false)
    }
}
