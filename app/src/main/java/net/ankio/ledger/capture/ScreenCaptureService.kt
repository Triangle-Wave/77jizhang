package net.ankio.ledger.capture

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Intent
import android.graphics.Bitmap
import android.os.Build
import android.os.SystemClock
import android.view.Display
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityWindowInfo
import kotlinx.coroutines.*
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.ocr.RecognitionException
import net.ankio.ledger.core.*
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.RecognitionTasks
import net.ankio.ledger.data.isWechatPaymentDraft
import net.ankio.ledger.ledger
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.theme.second.ThemeTwoWechatPaymentReview
import net.ankio.ledger.ui.theme.second.WechatPaymentEdits
import kotlin.coroutines.resumeWithException

/** Acquire a validated frame first; local recognition continues independently of the foreground page. */
open class ScreenCaptureService : AccessibilityService(), CaptureEngine, CaptureHost {
    private var connectionRestore: Job? = null
    private val banner by lazy { RecognitionBanner(this) }
    private data class WechatReview(val windowId: Int, val taskId: Long, val record: LedgerRecord,
        val store: LedgerStore, val tasks: RecognitionTasks, val sheet: ThemeTwoWechatPaymentReview)
    @Volatile private var wechatReview: WechatReview? = null
    private var reviewWindowCheck: Job? = null
    private val knownWindows = java.util.concurrent.ConcurrentHashMap<Int, String>()
    private val windowProbe = CaptureProbe()
    private val rootProbe = CaptureProbe()
    private val pageProbe = CaptureProbe()
    private val activities = java.util.concurrent.ConcurrentHashMap<Int, String>()
    private val packages = java.util.concurrent.ConcurrentHashMap<Int, String>()
    @Volatile private var probeDetails = org.json.JSONObject()
    private val paymentMonitor: PaymentPageMonitor by lazy { PaymentPageMonitor(this) { session.captureAutomatic(it) } }
    private val session: CaptureSession by lazy { CaptureSession(this, paymentMonitor, knownWindows) { cacheMode } }
    @Volatile private var cacheMode = "platform_default"
    @Volatile private var runtimeRestoreAt = -1L
    @Volatile private var runtimeRestoreNotBefore = 0L
    @Volatile private var runtimeRestoreAttempts = 0L
    @Volatile private var runtimeRestoreOutcome = "not_requested"
    @Volatile internal var screenshotRequests = 0L; private set

    override val ledgerApp: LedgerApp get() = ledger
    override val scope: CoroutineScope get() = ledger.scope
    override val engine: CaptureEngine get() = this
    override var processorFactory: () -> CaptureProcessor = { CaptureProcessor(ledger) }
    override val backendId: String get() = "accessibility"

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || !ledger.channels.captureEnabled()) return
        ledger.captureHealth.recordEventHeartbeat()
        if (event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED) checkWechatReviewWindow(event)
        if (event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED && event.windowChanges and AccessibilityEvent.WINDOWS_CHANGE_REMOVED != 0)
            knownWindows.remove(event.windowId)
        if (event.eventType in setOf(AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED, AccessibilityEvent.TYPE_WINDOWS_CHANGED)) {
            val pkg = event.packageName?.toString()
            if (CapturePrivacy.manualPackageAllowed(pkg) && event.windowId >= 0) {
                if (knownWindows.size > 64) knownWindows.clear()
                knownWindows[event.windowId] = pkg!!
            }
        }
        val eventPackage = event.packageName?.toString()
        if (CapturePrivacy.manualPackageAllowed(eventPackage) &&
            (ledger.channels.autoAllowed(eventPackage!!) || ledger.channels.enabled(ChannelSettings.Channel.OCR)))
            restoreEnabledRuntime("payment_event")
        paymentMonitor.event(event)
    }
    private fun restoreEnabledRuntime(reason: String) {
        if (current !== this || CaptureRuntime.running || !ledger.channels.captureEnabled()) return
        val now = SystemClock.elapsedRealtime()
        if (now < runtimeRestoreNotBefore) return
        if (!ledger.channels.permitted(ChannelSettings.Channel.OCR)) return
        runtimeRestoreAt = now; runtimeRestoreNotBefore = now + 2_000; runtimeRestoreAttempts++
        runCatching { CaptureRuntime.refreshHealth() }
            .onSuccess {
                runtimeRestoreOutcome = "requested:$reason"
                ledger.executionLog.event("system", "capture_service", "runtime_restore_requested",
                    org.json.JSONObject().put("reason", reason).put("attempt", runtimeRestoreAttempts))
            }.onFailure {
                runtimeRestoreOutcome = "failed:${it.javaClass.simpleName}"
                ledger.executionLog.event("system", "capture_service", "runtime_restore_failed",
                    org.json.JSONObject().put("reason", reason).put("errorType", it.javaClass.simpleName))
                ledger.channels.status("识别运行服务未恢复，请检查后台运行设置"); ledger.changed()
            }
    }
    override fun onServiceConnected() {
        knownWindows.clear()
        serviceInfo = serviceInfo.apply {
            flags = flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS or
                AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS
            eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or AccessibilityEvent.TYPE_WINDOWS_CHANGED or AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
        }
        refreshScope()
        if (Build.VERSION.SDK_INT >= 33) cacheMode = if (runCatching { setCacheEnabled(false) }.getOrDefault(false)) "disabled" else "disable_failed"
        current = this
        ledger.captureHealth.recordConnected()
        CaptureRuntime.attach(this)
        CaptureRuntime.refreshHealth()
        runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(this) }
        connectionRestore?.cancel()
        connectionRestore = ledger.scope.launch(Dispatchers.Main.immediate) {
            repeat(12) {
                if (current !== this@ScreenCaptureService || !ledger.channels.captureEnabled()) return@launch
                if (ledger.channels.permitted(ChannelSettings.Channel.OCR)) {
                    restoreEnabledRuntime("accessibility_reconnected")
                    ledger.captureQueue.resume()
                    ledger.executionLog.event("system", "capture_service", "accessibility_reconnected")
                    return@launch
                }
                delay(250)
            }
        }
        ledger.captureQueue.resume()
        ledger.changed()
    }

    // ---- CaptureEngine 实现 ----
    override suspend fun windows(timeout: Long): CaptureProbeResult<List<CaptureWindow>> = windowProbe.readResult(timeout) {
        val available = windows
        try { available.map { CaptureWindow(it.id, it.type, it.isActive, it.isFocused, it.layer, null, it.isInPictureInPictureMode) } }
        finally { available.forEach { it.recycle() } }
    }

    override suspend fun rootOwner(windowId: Int?): CaptureProbeResult<CaptureRoot> = rootProbe.readResult(700) {
        val node = if (windowId == null) {
            if (Build.VERSION.SDK_INT >= 33) getRootInActiveWindow(0) else rootInActiveWindow
        } else {
            val available = windows
            try {
                available.firstOrNull { it.id == windowId }?.let { if (Build.VERSION.SDK_INT >= 33) it.getRoot(0) else it.root }
            } finally { available.forEach { it.recycle() } }
        }
        node?.let { try { CaptureRoot(it.windowId, it.packageName?.toString()) } finally { it.recycle() } }
    }

    override suspend fun readPage(
        expectedPackage: String?, expectedWindow: Int?, timeout: Long, automatic: Boolean, onLateResult: (() -> Unit)?,
    ): CaptureProbeResult<PaymentPage> = pageProbe.readResult(timeout, onLateResult) {
        val detail = org.json.JSONObject().put("stage", "windows").put("at", System.currentTimeMillis())
        fun missing(stage: String): PaymentPage? { probeDetails = org.json.JSONObject(detail.toString()).put("stage", stage); return null }
        val available = windows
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
            if (automatic && !ledger.channels.autoAllowed(pkg)) return@readResult missing("application_not_selected")
            if (!automatic && !CapturePrivacy.manualPackageAllowed(pkg)) return@readResult missing("activity_not_eligible")
            available.firstOrNull { it.id == selected.id }?.let { if (Build.VERSION.SDK_INT >= 33) it.getRoot(0) else it.root }
        } finally { available.forEach { it.recycle() } } ?: return@readResult missing("root_unavailable")
        val pkg = root.packageName?.toString().orEmpty()
        detail.put("rootPackage", pkg).put("rootWindow", root.windowId)
        if (root.windowId != detail.optInt("selectedWindow", -1) ||
            !CapturePrivacy.manualPackageAllowed(pkg) || expectedPackage != null && pkg != expectedPackage ||
            automatic && (!ledger.channels.autoAllowed(pkg) || pkg != detail.optString("cachedPackage"))) {
            root.recycle(); return@readResult missing("root_package_mismatch")
        }
        val window = root.windowId
        val activity = activities[window].orEmpty()
        if (automatic && (PaymentVisits.isNavigation(pkg, activity) || !PaymentPageDetector.eligibleActivity(pkg, activity))) {
            root.recycle(); probeDetails = org.json.JSONObject(detail.toString()).put("stage", "navigation_metadata")
            return@readResult PaymentPage(pkg, window, activity, emptyList())
        }
        val page = readPageTree(root, pkg, window, activity, detail)
        probeDetails = org.json.JSONObject(detail.toString()).put("stage", if (page == null) "tree_limit" else "page_read")
        page
    }

    override suspend fun screenshot(windowId: Int?): Bitmap = suspendCancellableCoroutine { continuation ->
        screenshotRequests++
        val callback = object : TakeScreenshotCallback {
            override fun onSuccess(result: ScreenshotResult) {
                val buffer = result.hardwareBuffer
                val image = try {
                    Bitmap.wrapHardwareBuffer(buffer, result.colorSpace)?.let { hardware ->
                        try { hardware.copy(Bitmap.Config.ARGB_8888, false) } finally { hardware.recycle() }
                    }
                } catch (_: Exception) { null } finally { buffer.close() }
                if (!continuation.isActive) { image?.recycle(); return }
                if (image == null) continuation.resumeWithException(RecognitionException("无法读取截图，请尝试导入截图"))
                else continuation.resume(image) { _, value, _ -> value.recycle() }
            }
            override fun onFailure(errorCode: Int) {
                if (continuation.isActive) continuation.resumeWithException(
                    if (errorCode == ERROR_TAKE_SCREENSHOT_SECURE_WINDOW) CaptureScreenshotBlocked("当前页面受系统保护，未获取截图；请使用账单截图导入")
                    else RecognitionException("当前页面无法截图（系统代码 $errorCode），请尝试导入截图"))
            }
        }
        try {
            if (Build.VERSION.SDK_INT >= 34 && windowId != null) takeScreenshotOfWindow(windowId, mainExecutor, callback)
            else takeScreenshot(Display.DEFAULT_DISPLAY, mainExecutor, callback)
        } catch (_: Exception) {
            if (continuation.isActive) continuation.resumeWithException(RecognitionException("无法获取截图，请检查无障碍状态"))
        }
    }
    override fun serviceFlags(): Int = serviceInfo?.flags ?: 0
    override fun subscribedPackages(): Set<String>? = serviceInfo?.packageNames?.toSet()
    override fun probeDetails(): org.json.JSONObject = probeDetails
    override fun noteActivity(windowId: Int, activity: String, packageName: String) {
        activities[windowId] = activity; packages[windowId] = packageName
    }
    override fun forgetActivity(windowId: Int) { activities.remove(windowId); packages.remove(windowId) }
    override fun runGlobalAction(action: Int): Boolean = runCatching { performGlobalAction(action) }.getOrDefault(false)

    /**
     * 收起快捷面板：API 31 起用系统为此提供的专用动作，不发送返回键，避免账单页被退回。
     * API 30 没有该动作，返回 false 由调用方提示用户手动收起。
     */
    override suspend fun collapseStatusBar(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
        return withContext(Dispatchers.Default) {
            runCatching { performGlobalAction(AccessibilityService.GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE) }
                .getOrDefault(false)
        }
    }

    // ---- CaptureHost 实现 ----
    override fun feedback(message: String, loading: Boolean, recordId: Long?) {
        ledger.channels.status(message); ledger.changed()
        if (current === this) banner.show(message, loading, recordId = recordId)
    }
    override fun dismissFeedback() { banner.close() }
    override fun clearBannerNow() { banner.removeNow() }
    override fun isCurrentHost(): Boolean = current === this
    override fun deviceInteractive(): Boolean = getSystemService(android.os.PowerManager::class.java).isInteractive
    override suspend fun showWechatReview(page: PaymentMatch, taskId: Long, record: LedgerRecord): Boolean {
        if (!paymentMonitor.confirms(page)) return false
        return presentWechatReview(page.windowId, taskId, record)
    }

    fun cancelRecognition() { session.cancelAcquisition(); closeWechatReview(); ledger.captureQueue.cancelAll() }
    fun cancelAutomaticRecognition(packageName: String? = null) {
        session.cancelAutomaticIfNeeded(packageName)
        if (packageName == null || packageName == PaymentApps.WECHAT) closeWechatReview()
        ledger.captureQueue.cancelAutomatic(packageName)
        paymentMonitor.stop()
        refreshScope()
    }
    fun cancelChannel(channel: ChannelSettings.Channel) {
        if (channel == ChannelSettings.Channel.OCR) {
            session.cancelManualIfNeeded()
            ledger.captureQueue.cancelShake()
            refreshScope()
        }
    }
    /** Connection teardown must not discard already acquired, queued frames. */
    fun captureServiceStopped() {
        runtimeRestoreNotBefore = 0L
        session.cancelAcquisition(); closeWechatReview(); paymentMonitor.stop()
    }
    fun refreshScope() {
        serviceInfo = serviceInfo.apply { packageNames = null }
    }
    fun checkPaymentPages() { refreshScope(); paymentMonitor.schedule() }
    override fun automaticCaptureAvailable() = wechatReview == null && !session.isBusy() && ledger.captureQueue.hasCapacity()
    fun paymentDiagnostics() = paymentMonitor.diagnostics()
        .put("feedback", banner.diagnostics())
        .put("captureBusy", session.isBusy()).put("queueSize", ledger.captureQueue.size())
        .put("runtimeRestore", org.json.JSONObject().put("attempts", runtimeRestoreAttempts)
            .put("outcome", runtimeRestoreOutcome)
            .put("lastAttemptAgoMs", if (runtimeRestoreAt < 0) -1 else SystemClock.elapsedRealtime() - runtimeRestoreAt))
    /** ADB can inspect the running listener without bringing MainActivity forward. */
    override fun dump(fd: java.io.FileDescriptor, writer: java.io.PrintWriter, args: Array<out String>?) {
        super.dump(fd, writer, args)
        writer.println("ZhiyuCapture=" + paymentDiagnostics().toString())
    }
    fun revoke() {
        ledger.channels.setAutomaticEnabled(false)
        ledger.channels.set(ChannelSettings.Channel.OCR, false)
        cancelRecognition(); CaptureRuntime.stopSafely(); disableSelf(); ledger.changed()
    }
    fun captureOnShake() = session.captureOnShake()
    internal fun captureOnShake(trigger: ShakeTrigger) = session.captureOnShake(trigger)
    internal fun captureAutomatic(page: PaymentMatch) = session.captureAutomatic(page)
    internal fun showReadinessFeedback(message: String) { if (current === this) banner.show(message) }
    /** Also used by disk-backed jobs resumed without a new foreground capture callback. */
    internal fun showQueuedFeedback(message: String, loading: Boolean, recordId: Long?) = feedback(message, loading, recordId)

    private fun checkWechatReviewWindow(event: AccessibilityEvent) {
        val review = wechatReview ?: return
        val changes = event.windowChanges
        if (changes and AccessibilityEvent.WINDOWS_CHANGE_REMOVED != 0 && event.windowId == review.windowId) {
            review.sheet.dismiss()
        } else if (changes and (AccessibilityEvent.WINDOWS_CHANGE_ADDED or AccessibilityEvent.WINDOWS_CHANGE_ACTIVE or
                AccessibilityEvent.WINDOWS_CHANGE_FOCUSED) != 0 && reviewWindowCheck?.isActive != true) {
            reviewWindowCheck = ledger.scope.launch(Dispatchers.Main.immediate) {
                val foreground = windows().value?.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
                    ?.maxByOrNull { it.layer }
                if (wechatReview === review && foreground != null && foreground.id != review.windowId) review.sheet.dismiss()
            }
        }
    }
    private fun closeWechatReview() {
        if (wechatReview == null) return
        ledger.scope.launch(Dispatchers.Main.immediate) { wechatReview?.sheet?.dismiss() }
    }
    internal suspend fun presentWechatReview(windowId: Int, taskId: Long, record: LedgerRecord): Boolean {
        val store = ledger.store
        val tasks = ledger.tasks
        if (tasks.recordId(taskId) != record.id || store.get(record.id)?.isWechatPaymentDraft != true) return false
        val categories = store.wechatExpenseCategories()
        val subcategories = store.subcategoriesMap(Direction.EXPENSE)
        return withContext(Dispatchers.Main.immediate) {
            val activeAppearance = AppAppearance.current(this@ScreenCaptureService)
            if (current !== this@ScreenCaptureService || wechatReview != null || ledger.store !== store ||
                !activeAppearance.isExtended || !ledger.channels.autoAllowed(PaymentApps.WECHAT)) return@withContext false
            lateinit var review: WechatReview
            val sheet = ThemeTwoWechatPaymentReview(this@ScreenCaptureService, record, categories, subcategories,
                onConfirm = { edits -> decideWechatReview(review, edits) },
                onIgnore = { decideWechatReview(review, null) },
                onDismiss = {
                    if (wechatReview === review) { wechatReview = null; paymentMonitor.schedule() }
                })
            review = WechatReview(windowId, taskId, record, store, tasks, sheet)
            banner.removeNow()
            try {
                sheet.show(); wechatReview = review
                ledger.channels.status("请确认微信支付账单")
                true
            } catch (error: WindowManager.BadTokenException) {
                ledger.executionLog.event("payment_auto", "confirmation", "window_unavailable",
                    org.json.JSONObject().put("errorType", error.javaClass.simpleName))
                false
            }
        }
    }
    private fun decideWechatReview(review: WechatReview, edits: WechatPaymentEdits?) {
        review.sheet.setWorking(true)
        ledger.scope.launch(Dispatchers.Main.immediate) {
            try {
                val message = withContext(Dispatchers.IO) {
                    val record = synchronized(ledger.channels) {
                        check(ledger.store === review.store && AppAppearance.current(this@ScreenCaptureService).isExtended) {
                            "当前账本或主题已切换，请关闭弹层"
                        }
                        check(ledger.channels.autoAllowed(PaymentApps.WECHAT) &&
                            ledger.channels.permitted(ChannelSettings.Channel.OCR)) { "微信支付自动识别已关闭" }
                        if (edits == null) {
                            review.store.ignoreWechatPayment(review.record.id); null
                        } else review.store.confirmWechatPayment(review.record.id, edits.cents, edits.category, edits.note, edits.remember, edits.subCategory)
                    }
                    val text = if (record == null) "已忽略" else "已记账 ¥${Money.format(requireNotNull(record.bill.amountCents))}"
                    review.tasks.update(review.taskId, if (record == null) "SKIPPED" else "SUCCEEDED", text, record?.id,
                        unlinkRecord = record == null)
                    if (record != null && ledger.store === review.store) ledger.captureHealth.successful(record.id, PaymentApps.WECHAT)
                    ledger.changed()
                    text
                }
                if (wechatReview === review) {
                    review.sheet.dismiss()
                    feedback(message, recordId = review.record.id.takeIf { edits != null })
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                ledger.executionLog.event("payment_auto", "confirmation", "failed",
                    org.json.JSONObject().put("errorType", error.javaClass.simpleName))
                val message = when (error) {
                    is IllegalArgumentException, is IllegalStateException -> error.message
                    else -> null
                } ?: if (edits == null) "忽略失败，请重试" else "保存失败，请重试"
                review.sheet.showError(message)
            }
        }
    }
    override fun onInterrupt() { session.cancelAcquisition(); closeWechatReview() }
    private fun releaseConnection() {
        connectionRestore?.cancel(); connectionRestore = null
        captureServiceStopped(); knownWindows.clear()
        ledger.captureHealth.suspendForMissingPermission()
        CaptureRuntime.detach(this)
        if (current === this) current = null
        runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(this) }
        ledger.changed()
    }
    override fun onUnbind(intent: Intent?): Boolean { releaseConnection(); return super.onUnbind(intent) }
    override fun onDestroy() { releaseConnection(); paymentMonitor.close(); windowProbe.close(); rootProbe.close(); pageProbe.close(); super.onDestroy() }
    companion object {
        val PACKAGES = PaymentApps.entries.map { it.packageName }.toSet()
        @Volatile var current: ScreenCaptureService? = null; private set
    }
}
