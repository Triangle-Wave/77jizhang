package net.ankio.ledger.ui.widget

import android.app.PendingIntent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.widget.Toast
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.R
import net.ankio.ledger.capture.CaptureBackends
import net.ankio.ledger.capture.CaptureRuntime
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.capture.ScreenCaptureService
import net.ankio.ledger.core.CaptureBackend
import net.ankio.ledger.core.CaptureTileAction
import net.ankio.ledger.core.CaptureTilePolicy
import net.ankio.ledger.ledger
import net.ankio.ledger.privilege.PrivilegeRuntime
import org.json.JSONObject

/**
 * 「识屏记账」快捷磁贴：按钮式，点一次触发一次识别，无开关状态、不展示 ON/OFF。
 * 点击时按当前后端直接采集，不依赖加速度传感器，也不需要常驻后台服务。
 */
class CaptureTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        runCatching {
            qsTile?.apply {
                state = Tile.STATE_INACTIVE
                label = getString(R.string.tile_capture_record_label)
                subtitle = getString(R.string.tile_capture_record_subtitle)
                updateTile()
            }
        }
    }

    override fun onClick() {
        super.onClick()
        val app = runCatching { applicationContext.ledger }.getOrNull()
        if (app == null) {
            toast("识屏记账无法启动，请打开应用后重试")
            return
        }
        val action = runCatching { decide(app) }.getOrNull()
        if (action == null || action == CaptureTileAction.NEEDS_CHANNEL || action == CaptureTileAction.NEEDS_PERMISSION) {
            unavailable(action)
            return
        }
        // 特权后端启动要跨进程注册 UiAutomation，放到后台线程，避免阻塞快捷面板。
        app.scope.launch {
            runCatching { execute(app, action) }.onFailure { error ->
                log("capture_record_failed", JSONObject().put("errorType", error.javaClass.simpleName))
                onMain { toast("识屏记账触发失败，请重试") }
            }
        }
    }

    /**
     * 后端或通道不可用：提示并打开应用的权限引导。
     * startActivityAndCollapse 只在 onClick 期间有效，服务解绑后调用会失效，因此必须同步调用。
     */
    private fun unavailable(action: CaptureTileAction?) {
        toast(if (action == CaptureTileAction.NEEDS_CHANNEL) "识屏识别未开启，请先在应用内开启"
        else "识屏不可用，请先授权并开启识屏服务")
        log("capture_record_unavailable", JSONObject().put("action", action?.name ?: "none"))
        openPermissionGuide()
    }

    private fun decide(app: LedgerApp): CaptureTileAction = CaptureTilePolicy.decide(
        channelEnabled = app.channels.enabled(ChannelSettings.Channel.OCR),
        backend = CaptureBackends.resolve(app),
        privilegeRunning = PrivilegeRuntime.running,
    )

    private suspend fun execute(app: LedgerApp, action: CaptureTileAction) {
        when (action) {
            CaptureTileAction.CAPTURE_PRIVILEGE -> capturePrivilege(app)
            CaptureTileAction.START_PRIVILEGE -> {
                CaptureRuntime.refreshActive(app)
                if (PrivilegeRuntime.running) capturePrivilege(app) else needsPermission(action)
            }
            CaptureTileAction.CAPTURE_ACCESSIBILITY -> {
                val service = ScreenCaptureService.current
                if (service != null) captureAccessibility(app, service) else needsPermission(action)
            }
            // 两种「需授权」动作已在 onClick 同步处理，这里只为穷尽枚举。
            CaptureTileAction.NEEDS_CHANNEL, CaptureTileAction.NEEDS_PERMISSION -> needsPermission(action)
        }
    }

    private suspend fun capturePrivilege(app: LedgerApp) {
        if (!dismissShadeBeforeCapture(app)) { shadeBlocked(); return }
        PrivilegeRuntime.captureOnShake(app)
        succeeded(CaptureTileAction.CAPTURE_PRIVILEGE, CaptureBackend.PRIVILEGE)
    }

    private suspend fun captureAccessibility(app: LedgerApp, service: ScreenCaptureService) {
        if (!dismissShadeBeforeCapture(app)) { shadeBlocked(); return }
        service.captureOnShake()
        succeeded(CaptureTileAction.CAPTURE_ACCESSIBILITY, CaptureBackend.ACCESSIBILITY)
    }

    /** 面板收起失败：采集只会读到面板本身，直接提示用户手动收起，不做无效采集。 */
    private suspend fun shadeBlocked() {
        onMain { toast("请先滑掉通知栏再点一次") }
    }

    /**
     * 点磁贴时快捷面板仍展开并遮挡账单页，此时采集只会读到 systemui。
     * 只在顶层窗口是系统面板或读不到窗口时收起，避免折叠用户正在浏览的页面。
     * @return 面板是否已收起；返回 false 表示面板仍遮挡，采集会失败。
     */
    private suspend fun dismissShadeBeforeCapture(app: LedgerApp): Boolean {
        val engine = runCatching { CaptureBackends.activeEngine(app) }.getOrNull() ?: return false
        val topPackage = runCatching { engine.rootOwner(null).value?.packageName }.getOrNull()
        if (!CaptureTilePolicy.needsShadeDismissal(topPackage)) return true
        val collapsed = runCatching { engine.collapseStatusBar() }.getOrDefault(false)
        if (!collapsed) {
            log("capture_record_collapse_failed")
            return false
        }
        // 面板收起有系统动画，立即采集仍可能读到残留的 systemui 窗口。
        delay(SHADE_DISMISS_DELAY_MS)
        return true
    }

    private suspend fun succeeded(action: CaptureTileAction, backend: CaptureBackend?) {
        log("capture_record", JSONObject().put("backend", backend?.name ?: "none").put("action", action.name))
        onMain { toast("已触发识屏识别") }
    }

    /** 后端不可用：提示并记录，面板已在 onClick 收起并跳转。 */
    private suspend fun needsPermission(action: CaptureTileAction) {
        log("capture_record_unavailable", JSONObject().put("action", action.name))
        onMain { toast("识屏不可用，请先授权并开启识屏服务") }
    }

    private suspend fun onMain(block: () -> Unit) = withContext(Dispatchers.Main) { block() }

    private fun log(outcome: String, details: JSONObject = JSONObject()) {
        runCatching { applicationContext.ledger.executionLog.event("system", "qs_tile", outcome, details) }
    }

    private fun toast(message: String) {
        runCatching { Toast.makeText(applicationContext, message, Toast.LENGTH_SHORT).show() }
    }

    private fun openPermissionGuide() {
        val launchIntent = runCatching { applicationContext.ledger.captureHealth.repairIntent() }.getOrNull() ?: return
        runCatching {
            if (Build.VERSION.SDK_INT >= 34) {
                val pendingIntent = PendingIntent.getActivity(
                    this,
                    REQUEST_CODE_QS_CAPTURE_RECORD,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                startActivityAndCollapse(pendingIntent)
            } else {
                @Suppress("DEPRECATION")
                @android.annotation.SuppressLint("StartActivityAndCollapseDeprecated")
                startActivityAndCollapse(launchIntent)
            }
        }
    }

    companion object {
        const val REQUEST_CODE_QS_CAPTURE_RECORD = 3202
        /** 面板收起动画的等待时长；过短会读到残留的 systemui 窗口。 */
        private const val SHADE_DISMISS_DELAY_MS = 350L
    }
}
