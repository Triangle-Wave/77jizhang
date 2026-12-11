package net.ankio.ledger.privilege

import android.app.UiAutomation
import android.content.Context
import android.view.accessibility.AccessibilityEvent
import net.ankio.ledger.capture.CaptureEngine
import net.ankio.ledger.capture.CaptureHost
import net.ankio.ledger.capture.CaptureSession
import net.ankio.ledger.capture.PaymentPageMonitor
import net.ankio.ledger.core.PrivilegeState
import net.ankio.ledger.ledger

/** 特权后端生命周期：持有采集主流程，把 UiAutomation 事件转给 PaymentPageMonitor。 */
internal class PrivilegeRuntime private constructor(private val context: Context) : AutoCloseable {
    @Volatile var state: PrivilegeState = PrivilegeState.NOT_INSTALLED; private set
    @Volatile var onEvent: ((AccessibilityEvent) -> Unit)? = null
    private var automation: PrivilegeAutomation? = null
    @Volatile private var userService: IPrivilegeUserService? = null
    val engine: CaptureEngine by lazy {
        PrivilegeEngine(context, { automation?.automation }) {
            userService ?: ShizukuBridge.userService(context).also { userService = it }
        }
    }
    private val host: CaptureHost by lazy { PrivilegeCaptureHost(context) }
    private val knownWindows = java.util.concurrent.ConcurrentHashMap<Int, String>()
    private val monitor: PaymentPageMonitor by lazy {
        monitorInitialized = true
        PaymentPageMonitor(host) { session.captureAutomatic(it) }
    }
    private val session: CaptureSession by lazy {
        sessionInitialized = true
        CaptureSession(host, monitor, knownWindows) { "privilege_default" }
    }
    private val deadListener: () -> Unit = { stop(); state = PrivilegeState.FAILED }

    init { runCatching { ShizukuBridge.addBinderDeadListener(deadListener) } }

    fun refresh(): PrivilegeState {
        state = ShizukuBridge.state(context)
        if (!state.ready) stop()
        return state
    }

    fun start(): Boolean {
        refresh()
        if (!state.ready || running) return false
        val candidate = PrivilegeAutomation(context)
        val connected = runCatching { candidate.connect() }.getOrDefault(false) && candidate.connected
        if (!connected) { state = PrivilegeState.FAILED; runCatching { candidate.close() }; return false }
        automation?.let { runCatching { it.close() } }
        automation = candidate
        val listener = onEvent
        candidate.automation?.let { ui -> runCatching {
            ui.setOnAccessibilityEventListener(UiAutomation.OnAccessibilityEventListener { event ->
                runCatching { monitor.event(event) }
                listener?.let { runCatching { it(event) } }
            })
        } }
        setRunning(true)
        // 连接成功后显式触发 session：其 lazy 块引用 monitor，二者标记随之为 true，
        // 使 captureOnShake() 与 isBusy() 在 start 后可用。
        runCatching { session }
        return true
    }

    fun isBusy(): Boolean = if (!sessionInitialized) false else runCatching { session.isBusy() }.getOrDefault(false)

    fun stop() {
        setRunning(false)
        userService = null
        automation?.let { candidate ->
            val ui = candidate.automation
            if (ui != null) runCatching { ui.setOnAccessibilityEventListener(null) }
            runCatching { candidate.close() }
        }
        automation = null
        if (monitorInitialized) monitor.stop()
        if (sessionInitialized) session.cancelAcquisition()
    }

    @Volatile private var monitorInitialized = false
    @Volatile private var sessionInitialized = false

    fun captureOnShake() { if (sessionInitialized) runCatching { session.captureOnShake() } }
    fun cancelRecognition() {
        if (sessionInitialized) runCatching { session.cancelAcquisition() }
        runCatching { context.ledger.captureQueue.cancelAll() }
    }

    override fun close() {
        stop()
        runCatching { ShizukuBridge.removeBinderDeadListener(deadListener) }
    }

    companion object {
        @Volatile var running: Boolean = false; private set
        internal fun setRunning(value: Boolean) { running = value }
        @Volatile private var instance: PrivilegeRuntime? = null

        fun get(context: Context): PrivilegeRuntime = instance ?: synchronized(this) {
            instance ?: PrivilegeRuntime(context.applicationContext).also { instance = it }
        }
        fun engine(context: Context): CaptureEngine = get(context).engine
        fun state(context: Context): PrivilegeState = get(context).state
        fun refresh(context: Context): PrivilegeState = get(context).refresh()
        fun start(context: Context): Boolean = get(context).start()
        fun stop() { instance?.stop() }
        fun captureOnShake(context: Context) { runCatching { get(context).captureOnShake() } }
        fun cancelRecognition(context: Context) { runCatching { get(context).cancelRecognition() } }
    }
}
