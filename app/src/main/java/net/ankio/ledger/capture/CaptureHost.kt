package net.ankio.ledger.capture

import kotlinx.coroutines.CoroutineScope
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.core.PaymentMatch
import net.ankio.ledger.data.LedgerRecord

/** 两条后端共用的宿主能力。 */
interface CaptureHost {
    val ledgerApp: LedgerApp
    val scope: CoroutineScope
    val engine: CaptureEngine
    /** 识别处理器工厂；测试与运行时可替换。 */
    var processorFactory: () -> CaptureProcessor

    /** 识别反馈。无障碍后端走浮层横幅；特权后端降级为 Toast 与应用内状态 */
    fun feedback(message: String, loading: Boolean = false, recordId: Long? = null)
    fun dismissFeedback()
    /** 主线程同步移除当前横幅；截图前调用，避免遮挡内容。 */
    fun clearBannerNow()

    /** 自动识别是否可立即发起 */
    fun automaticCaptureAvailable(): Boolean

    /** 本宿主是否仍是当前生效宿主。等价于原 ScreenCaptureService.current === this 语义 */
    fun isCurrentHost(): Boolean

    /** 微信支付审核弹层 */
    suspend fun showWechatReview(page: PaymentMatch, taskId: Long, record: LedgerRecord): Boolean

    /** 设备是否前台可交互 */
    fun deviceInteractive(): Boolean

    /** 生效后端是否在运行；无障碍后端复用 CaptureRuntime.running 语义。 */
    fun runtimeRunning(): Boolean = CaptureRuntime.running
}
