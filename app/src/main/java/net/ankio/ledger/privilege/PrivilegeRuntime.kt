package net.ankio.ledger.privilege

import android.app.UiAutomation
import android.content.Context
import android.view.accessibility.AccessibilityEvent
import net.ankio.ledger.capture.CaptureEngine
import net.ankio.ledger.core.PrivilegeState

/** 特权后端生命周期；本批不接入宿主，只负责自身的连接状态。 */
internal class PrivilegeRuntime(private val context: Context) : AutoCloseable {
    @Volatile var state: PrivilegeState = PrivilegeState.NOT_INSTALLED; private set
    @Volatile var running: Boolean = false; private set
    @Volatile var onEvent: ((AccessibilityEvent) -> Unit)? = null
    private var automation: PrivilegeAutomation? = null
    @Volatile private var userService: IPrivilegeUserService? = null
    val engine: CaptureEngine by lazy {
        PrivilegeEngine(context, { automation?.automation }) {
            userService ?: ShizukuBridge.userService(context).also { userService = it }
        }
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
            ui.setOnAccessibilityEventListener(listener?.let { callback -> UiAutomation.OnAccessibilityEventListener { callback(it) } })
        } }
        running = true
        return true
    }

    fun stop() {
        running = false
        userService = null
        automation?.let { candidate ->
            val ui = candidate.automation
            if (ui != null) runCatching { ui.setOnAccessibilityEventListener(null) }
            runCatching { candidate.close() }
        }
        automation = null
    }

    override fun close() {
        stop()
        runCatching { ShizukuBridge.removeBinderDeadListener(deadListener) }
    }
}
