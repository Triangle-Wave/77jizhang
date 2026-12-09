package net.ankio.ledger.capture

import android.os.SystemClock
import android.view.accessibility.AccessibilityWindowInfo
import kotlinx.coroutines.*
import net.ankio.ledger.ocr.RecognitionException
import net.ankio.ledger.core.*
import java.util.concurrent.atomic.AtomicBoolean

/** 采集主流程，与宿主后端无关；凭 CaptureHost + CaptureEngine 复用同一套判定与入队。 */
internal class CaptureSession(private val host: CaptureHost, private val monitor: PaymentPageMonitor,
    private val knownWindows: java.util.concurrent.ConcurrentHashMap<Int, String>, private val cacheMode: () -> String) {
    private val busy = AtomicBoolean(false)
    private var job: Job? = null
    @Volatile private var requestId = 0L
    @Volatile private var activeAutomatic: Boolean? = null
    @Volatile private var activePackage: String? = null
    private var lastScreenshotAt = 0L
    private val engine get() = host.engine
    private class PrivacyBlocked(val userMessage: String = "页面暂不可读，请稍后再试") : Exception()
    private val paymentBoot by lazy { runCatching {
        android.provider.Settings.Global.getString(host.ledgerApp.contentResolver, android.provider.Settings.Global.BOOT_COUNT)
            ?.toLongOrNull()?.takeIf { it >= 0 }?.toString()
    }.getOrNull() ?: java.util.UUID.randomUUID().toString() }

    fun captureOnShake() = captureOnShake(ShakeTrigger.now())
    fun captureOnShake(trigger: ShakeTrigger) = capture(trigger)
    fun captureAutomatic(page: PaymentMatch) = capture(ShakeTrigger.now(), page)

    private suspend fun foregroundPackage(trace: (String) -> Unit): String? {
        val snapshot = engine.windows(700)
        val metadata = snapshot.value
        if (metadata == null) { trace("windows=${snapshot.outcome}; cache=${cacheMode()}"); return null }
        val selected = selectCaptureWindow(metadata)
        var detail = "windows=${metadata.size}; selected=${selected?.id}; type=${selected?.type}; focused=${selected?.focused}; active=${selected?.active}; event=${selected?.id?.let { knownWindows[it] }}; cache=${cacheMode()}"
        val owner = lookupCaptureOwner(metadata, knownWindows.toMap()) { windowId ->
            val result = engine.rootOwner(windowId)
            detail += "; root=${result.outcome}; rootWindow=${result.value?.windowId}"
            result.value
        }
        if (selected?.type == AccessibilityWindowInfo.TYPE_APPLICATION && CapturePrivacy.manualPackageAllowed(owner))
            knownWindows[selected.id] = owner!!
        trace("$detail; owner=${owner ?: "unavailable"}")
        return owner
    }

    private suspend fun currentTarget(pkg: String, expectedWindow: Int? = null): CaptureWindow? {
        val metadata = engine.windows().value ?: return null
        val selected = selectCaptureWindow(metadata) ?: return null
        if (selected.type != AccessibilityWindowInfo.TYPE_APPLICATION || !selected.active && !selected.focused) return null
        if (expectedWindow != null && selected.id != expectedWindow) return null
        return selected.takeIf { knownWindows[it.id] == pkg }
    }

    fun isBusy() = busy.get()
    fun cancelAcquisition() {
        requestId++; job?.cancel(); job = null; busy.set(false); activeAutomatic = null; activePackage = null
        host.dismissFeedback()
    }
    fun cancelAutomaticIfNeeded(packageName: String?) {
        if (activeAutomatic == true && (packageName == null || activePackage == packageName)) cancelAcquisition()
    }
    fun cancelManualIfNeeded() { if (activeAutomatic == false) cancelAcquisition() }

    private fun capture(trigger: ShakeTrigger, page: PaymentMatch? = null) {
        val automatic = page != null
        val channel = ChannelSettings.Channel.OCR
        if (!trigger.freshAt(SystemClock.elapsedRealtime())) return
        val enabled = if (automatic) host.ledgerApp.channels.autoAllowed(page!!.packageName) else host.ledgerApp.channels.enabled(channel)
        if (!host.runtimeRunning() || !enabled) return
        if (!automatic && !host.ledgerApp.channels.permitted(channel) &&
            !CaptureBackends.privilegeReady(host.ledgerApp)) { host.ledgerApp.captureHealth.blocked(); return }
        if (!host.ledgerApp.captureQueue.hasCapacity()) { if (!automatic) host.feedback("待识别账单较多，请稍候再摇一摇"); return }
        if (!busy.compareAndSet(false, true)) { if (!automatic) host.feedback("正在获取上一张账单，请稍候"); return }
        activeAutomatic = automatic; activePackage = page?.packageName
        val generation = if (automatic) host.ledgerApp.channels.automaticGeneration(page!!.packageName) else host.ledgerApp.channels.generation(channel)
        val recognitionGeneration = host.ledgerApp.recognitionSession.generation
        val id = ++requestId
        fun allowed() = requestId == id && host.runtimeRunning() &&
            (host.ledgerApp.channels.permitted(channel) || CaptureBackends.privilegeReady(host.ledgerApp)) &&
            host.ledgerApp.recognitionSession.generation == recognitionGeneration &&
            if (automatic) host.ledgerApp.channels.autoAllowed(page!!.packageName) && host.ledgerApp.channels.automaticGeneration(page.packageName) == generation
            else host.ledgerApp.channels.enabled(channel) && host.ledgerApp.channels.generation(channel) == generation
        job = host.scope.launch {
            var task: Long? = null
            var bitmap: android.graphics.Bitmap? = null
            var enqueued = false
            val observations = linkedSetOf<String>()
            val windowDetails = linkedSetOf<String>()
            suspend fun readOwner(): String? = foregroundPackage { windowDetails.add(it) }
            try {
                val startAtMs = SystemClock.elapsedRealtime()
                if (!trigger.freshAt(startAtMs) || !allowed()) throw CancellationException()
                withContext(Dispatchers.Main) { host.clearBannerNow() }
                val pkg = if (automatic) page!!.packageName else {
                    var observed: String? = null
                    resolveCaptureTarget { readOwner().also { observed = it; observations.add(it ?: "unavailable") } }
                        ?: throw RecognitionException(if (observed == null || observed == "com.android.systemui") "暂时无法确认账单窗口，请收起浮层并在账单页重试" else "当前不是已支持的应用，请进入账单详情页重试")
                }
                activePackage = pkg
                val remaining = 400L - (SystemClock.elapsedRealtime() - lastScreenshotAt)
                if (lastScreenshotAt != 0L && remaining > 0) delay(remaining)
                if (!allowed()) throw CancellationException()
                val target = currentTarget(pkg, page?.windowId)
                    ?: throw RecognitionException("页面正在切换，未获取本次截图，可打开账单详情摇一摇补录")
                val manual = if (automatic) null else monitor.manualCheck(pkg, target.id)
                if (manual?.value?.let(CapturePrivacy::sensitive) == true) throw PrivacyBlocked("支付验证页，暂不截图")
                val safe = if (automatic) monitor.confirms(page!!) else manual?.value?.let(CapturePrivacy::manualAllowed) == true
                if (!safe || !allowed() || currentTarget(pkg, target.id) == null) throw PrivacyBlocked()
                task = host.ledgerApp.tasks.create(Source.OCR, if (automatic) "payment_auto:$pkg" else "shake:$pkg")
                if (automatic) host.ledgerApp.tasks.diagnose(task, "payment_identity", "payment_page:$paymentBoot:${page!!.eventIdentity}")
                host.ledgerApp.tasks.diagnose(task, "trigger", (if (automatic) "payment_auto; " else "") + trigger.details(startAtMs))
                host.ledgerApp.changed()
                host.ledgerApp.tasks.diagnose(task, "stage", "screenshot")
                host.ledgerApp.tasks.diagnose(task, "window", "$pkg; id=${target.id}; automatic=$automatic")
                lastScreenshotAt = SystemClock.elapsedRealtime()
                bitmap = withTimeoutOrNull(4_000) { engine.screenshot(if (android.os.Build.VERSION.SDK_INT >= 34) target.id else null) }
                    ?: throw RecognitionException("系统截图响应超时，请检查无障碍状态后重试")
                if (!allowed()) throw CancellationException()
                if (android.os.Build.VERSION.SDK_INT < 34 && currentTarget(pkg, target.id) == null)
                    throw RecognitionException("页面已经切换，本次截图未发送，可打开详情摇一摇补录")
                if (automatic) host.ledgerApp.tasks.diagnose(task, "capture_context", "payment_success_result:${System.currentTimeMillis()}")
                host.ledgerApp.tasks.diagnose(task, "timing", "captured_age_ms=${SystemClock.elapsedRealtime() - trigger.eventAtMs}")
                val image = withContext(Dispatchers.Default) { host.ledgerApp.recognizer.prepareScreenshot(bitmap!!) }
                if (!allowed()) throw CancellationException()
                host.ledgerApp.tasks.diagnose(task, "window_details", windowDetails.toList().takeLast(2).joinToString(" | "))
                val feedbackTask = task
                enqueued = synchronized(host.ledgerApp.captureQueue) {
                    if (!host.ledgerApp.tasks.queued(task, image)) throw CancellationException("识别记录已删除")
                    host.ledgerApp.captureQueue.enqueue(task, pkg, automatic, host.processorFactory,
                        onWechatReview = { record -> page != null && host.showWechatReview(page, feedbackTask, record) }
                    ) { message, loading ->
                        host.feedback(message, loading, if (!loading && InteractiveCapsuleModel.isPostedBillFeedback(message)) host.ledgerApp.tasks.recordId(feedbackTask) else null)
                    }
                }
                if (!enqueued) throw RecognitionException("识别任务较多，请稍后重新摇一摇补录")
                host.ledgerApp.changed()
            } catch (blocked: PrivacyBlocked) {
                if (page != null) monitor.rejectFrame(page)
                task?.let(host.ledgerApp.tasks::delete)
                host.ledgerApp.executionLog.event(if (automatic) "payment_auto" else "ocr", "capture", "privacy_skipped")
                if (!automatic && allowed()) host.feedback(blocked.userMessage)
            } catch (blocked: CaptureScreenshotBlocked) {
                if (page != null) monitor.rejectFrame(page)
                task?.let(host.ledgerApp.tasks::delete)
                host.ledgerApp.executionLog.event(if (automatic) "payment_auto" else "ocr", "capture", "privacy_skipped")
                if (!automatic && allowed()) host.feedback(blocked.userMessage)
            } catch (cancelled: CancellationException) {
                if (page != null && !enqueued) monitor.rejectFrame(page)
                if (!enqueued) task?.let { host.ledgerApp.tasks.update(it, "CANCELLED", "识别已停止，未新增账单"); host.ledgerApp.changed() }
            } catch (error: Exception) {
                if (page != null && !enqueued) monitor.rejectFrame(page)
                val message = (error as? RecognitionException)?.userMessage ?: "获取截图失败，请在账单详情页重试"
                host.ledgerApp.executionLog.event(if (automatic) "payment_auto" else channel.key, "capture", "failed", org.json.JSONObject().put("message", message).put("errorType", error.javaClass.simpleName))
                task?.let {
                    host.ledgerApp.tasks.diagnose(it, "window", observations.joinToString(" → "))
                    host.ledgerApp.tasks.diagnose(it, "window_details", windowDetails.toList().takeLast(2).joinToString(" | "))
                    host.ledgerApp.tasks.update(it, "FAILED", message); host.ledgerApp.changed()
                }
                if (allowed()) host.feedback(message)
            } finally {
                bitmap?.recycle()
                if (requestId == id) { busy.set(false); activeAutomatic = null; activePackage = null; job = null; monitor.schedule() }
            }
        }
    }
}
