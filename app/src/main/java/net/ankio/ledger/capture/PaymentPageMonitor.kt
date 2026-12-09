package net.ankio.ledger.capture

import android.app.KeyguardManager
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import net.ankio.ledger.core.*
import org.json.JSONObject

/** Automatic reads require a selected payment activity; explicit shakes preflight the user's current app. */
internal class PaymentPageMonitor(private val host: CaptureHost, private val capture: (PaymentMatch) -> Unit) : AutoCloseable {
    private val readLock = Mutex()
    private val engine get() = host.engine
    private val app get() = host.ledgerApp
    private val claims = PaymentGate()
    private val visits = PaymentVisits(host.ledgerApp)
    private val rejectedEvents = java.util.concurrent.ConcurrentHashMap<String, Long>()
    private var check: Job? = null
    private val checks = Channel<Unit>(Channel.CONFLATED)
    @Volatile private var checking = false
    @Volatile private var checkRequests = 0L
    @Volatile private var checkPasses = 0L
    private var lateWakeEventAt = -1L
    @Volatile private var lastEventAt = 0L
    @Volatile private var lastActivity = ""
    @Volatile private var observation = JSONObject()
    @Volatile private var probeDetails = JSONObject()
    private var lastReason = ""
    private var lastTraceProbe = ""
    private val recent = java.util.ArrayDeque<JSONObject>()
    private fun trace(value: JSONObject) = synchronized(recent) {
        recent.addLast(value.put("at", System.currentTimeMillis()))
        while (recent.size > 32) recent.removeFirst()
    }
    @Volatile private var receivedEvents = 0L
    @Volatile private var selectedEvents = 0L
    @Volatile private var windowEvents = 0L
    @Volatile private var lastEventPackage = ""
    fun ready() = app.channels.automaticEnabled() && CaptureRuntime.running &&
        host.deviceInteractive() && !host.ledgerApp.getSystemService(KeyguardManager::class.java).isKeyguardLocked

    fun event(event: AccessibilityEvent) {
        receivedEvents++
        lastEventPackage = event.packageName?.toString().orEmpty()
        if (lastEventPackage in ScreenCaptureService.PACKAGES || event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED && event.packageName == null)
            trace(JSONObject().put("kind", "event").put("type", event.eventType).put("window", event.windowId)
                .put("changes", event.windowChanges).put("package", lastEventPackage).put("class", event.className?.toString().orEmpty().take(180)))
        if (event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED && event.windowChanges and AccessibilityEvent.WINDOWS_CHANGE_REMOVED != 0) {
            engine.forgetActivity(event.windowId)
        }
        if (event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED) {
            windowEvents++
            if (event.packageName == null) {
                lastEventAt = SystemClock.elapsedRealtime()
                schedule()
                return
            }
        }
        val pkg = event.packageName?.toString() ?: return
        if (!CapturePrivacy.manualPackageAllowed(pkg)) return
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            val name = event.className?.toString().orEmpty()
            if (name.contains('.') && !name.startsWith("android.") && !name.startsWith("com.android.") &&
                runCatching { host.ledgerApp.packageManager.getActivityInfo(android.content.ComponentName(pkg, name), 0) }.isSuccess) {
                lastActivity = name
                engine.noteActivity(event.windowId, name, pkg)
            }
        }
        if (!app.channels.autoAllowed(pkg)) return
        selectedEvents++
        lastEventAt = SystemClock.elapsedRealtime()
        schedule()
    }
    @Synchronized fun schedule() {
        if (!ready()) return
        checkRequests++; checks.trySend(Unit)
        if (check?.isActive == true) return
        check = host.scope.launch(start = CoroutineStart.LAZY) {
            for (request in checks) {
                if (!ready()) continue
                checking = true; checkPasses++
                try { inspectCurrentPage() } finally { checking = false }
            }
        }
        check!!.start()
    }
    private suspend fun inspectCurrentPage() {
        repeat(8) {
            if (!ready()) return
            val match = readMatch()
            if (match != null && host.automaticCaptureAvailable()) {
                val key = "${match.windowId}|${match.activity}"
                if ((rejectedEvents[key] ?: -1L) < lastEventAt && claims.observe(match) && claims.claim(match)) {
                    app.executionLog.event("payment_auto", "detection", "matched", diagnostics())
                    capture(match); return
                }
            }
            delay(120)
        }
    }
    @Synchronized private fun lateProbeReady() {
        if (!host.isCurrentHost() || !ready() || lateWakeEventAt == lastEventAt) return
        lateWakeEventAt = lastEventAt
        trace(JSONObject().put("kind", "late_probe_ready"))
        schedule()
    }
    /** A rejected preflight is not a completed visit. Retry on a later UI event,
     * without turning a quiet nonpayment screen into an endless screenshot polling loop. */
    fun rejectFrame(match: PaymentMatch) {
        val key = "${match.windowId}|${match.activity}"
        rejectedEvents[key] = lastEventAt; claims.release(match)
    }
    suspend fun readMatch(): PaymentMatch? = readLock.withLock {
        if (!ready()) return@withLock null
        val result = readPage()
        val allowIncome = app.channels.incomeAutoCaptureEnabled()
        val match = result.value?.takeIf { app.channels.autoAllowed(it.packageName) }?.let { visits.detect(it, allowIncome) }
        val reason = if (match != null) "matched" else "not_completed_single_payment:${result.outcome}"
        observation = JSONObject().put("activity", match?.activity ?: lastActivity).put("package", match?.packageName.orEmpty())
            .put("outcome", reason).put("observedAt", System.currentTimeMillis())
        if (reason != lastReason) { lastReason = reason; app.executionLog.event("payment_auto", "page_probe", reason, diagnostics()) }
        val traceKey = "$reason:${probeDetails.optString("stage")}:${probeDetails.optInt("selectedWindow", -1)}"
        if (traceKey != lastTraceProbe) {
            lastTraceProbe = traceKey
            trace(JSONObject().put("kind", "probe").put("outcome", reason).put("probe", JSONObject(probeDetails.toString())))
        }
        match
    }
    /** Query again at the acquisition boundary. Old matches never authorize a new frame. */
    suspend fun confirms(match: PaymentMatch): Boolean = readLock.withLock {
        val page = readPage(match.packageName, match.windowId).value ?: return@withLock false
        val allowIncome = app.channels.incomeAutoCaptureEnabled()
        visits.detect(page, allowIncome)?.let { it.activity == match.activity && it.signature == match.signature && it.eventIdentity == match.eventIdentity } == true
    }
    suspend fun manualCheck(pkg: String, window: Int): CaptureProbeResult<PaymentPage> = readLock.withLock {
        val result = readManualCapturePage { readPage(pkg, window, 700, automatic = false) }
        val accepted = result.value?.let(CapturePrivacy::manualAllowed) == true
        app.executionLog.event("ocr", "preflight", if (accepted) "accepted" else "blocked",
            JSONObject().put("package", pkg).put("window", window).put("probeOutcome", result.outcome).put("probe", JSONObject(probeDetails.toString())))
        result
    }
    private suspend fun readPage(expectedPackage: String? = null, expectedWindow: Int? = null, timeout: Long = 180, automatic: Boolean = true): CaptureProbeResult<PaymentPage> {
        val result = engine.readPage(expectedPackage, expectedWindow, timeout, automatic, ::lateProbeReady)
        probeDetails = engine.probeDetails()
        return result
    }
    fun diagnostics() = JSONObject(observation.toString()).put("enabled", app.channels.automaticEnabled())
        .put("probe", JSONObject(probeDetails.toString())).put("flags", engine.serviceFlags())
        .put("serviceRunning", CaptureRuntime.running).put("receivedEvents", receivedEvents).put("selectedEvents", selectedEvents)
        .put("windowEvents", windowEvents)
        .put("lastEventPackage", lastEventPackage).put("eventPackages", org.json.JSONArray(engine.subscribedPackages()?.toList().orEmpty()))
        .put("applications", org.json.JSONArray(app.channels.selectedAutoPackages().toList()))
        .put("recent", synchronized(recent) { org.json.JSONArray(recent.map { JSONObject(it.toString()) }) })
        .put("lastActivity", lastActivity)
        .put("checking", checking).put("checkRequests", checkRequests).put("checkPasses", checkPasses)
        .put("lastEventAgoMs", if (lastEventAt == 0L) -1 else SystemClock.elapsedRealtime() - lastEventAt)
    @Synchronized fun stop() { check?.cancel(); check = null; while (checks.tryReceive().isSuccess) Unit; claims.reset(); rejectedEvents.clear() }
    override fun close() { stop(); checks.close() }
}
