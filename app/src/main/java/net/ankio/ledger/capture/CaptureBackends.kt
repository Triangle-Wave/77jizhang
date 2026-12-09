package net.ankio.ledger.capture

import net.ankio.ledger.LedgerApp
import net.ankio.ledger.core.CaptureBackend
import net.ankio.ledger.core.CaptureBackendPolicy
import net.ankio.ledger.core.PrivilegeState
import net.ankio.ledger.privilege.ShizukuBridge

/** 后端选择器：就绪判定与偏好解析的唯一入口，任何后端查询失败都优雅降级为不可用。 */
internal object CaptureBackends {
    /** 当前生效后端；null 表示都不可用。 */
    fun resolve(app: LedgerApp): CaptureBackend? = runCatching {
        CaptureBackendPolicy.resolve(app.channels.captureBackend(), privilegeReady(app), accessibilityReady(app))
    }.getOrNull()

    /** 无障碍后端是否就绪（已授权且服务已连接）。 */
    fun accessibilityReady(app: LedgerApp): Boolean = runCatching {
        app.channels.permitted(ChannelSettings.Channel.OCR) && ScreenCaptureService.current != null
    }.getOrDefault(false)

    /** 特权后端是否就绪（Shizuku 已授权）。 */
    fun privilegeReady(app: LedgerApp): Boolean = runCatching {
        ShizukuBridge.state(app) == PrivilegeState.READY
    }.getOrDefault(false)

    /** 当前生效后端的 engine；供 CaptureSession 使用。 */
    fun activeEngine(app: LedgerApp): CaptureEngine? = when (resolve(app)) {
        CaptureBackend.PRIVILEGE -> net.ankio.ledger.privilege.PrivilegeRuntime.engine(app)
        CaptureBackend.ACCESSIBILITY -> ScreenCaptureService.current
        // resolve 只返回 PRIVILEGE / ACCESSIBILITY / null；AUTO 分支用于穷尽枚举。
        CaptureBackend.AUTO, null -> null
    }
}
