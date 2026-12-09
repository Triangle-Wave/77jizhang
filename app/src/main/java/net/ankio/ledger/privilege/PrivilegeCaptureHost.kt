package net.ankio.ledger.privilege

import android.content.Context
import android.os.PowerManager
import android.widget.Toast
import kotlinx.coroutines.CoroutineScope
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.capture.CaptureEngine
import net.ankio.ledger.capture.CaptureHost
import net.ankio.ledger.capture.CaptureProcessor
import net.ankio.ledger.capture.CaptureBackends
import net.ankio.ledger.capture.ScreenCaptureService
import net.ankio.ledger.core.CaptureBackend
import net.ankio.ledger.core.PaymentMatch
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.ledger

/** 特权后端宿主：无 TYPE_ACCESSIBILITY_OVERLAY，反馈降级为 Toast 与应用内状态。 */
internal class PrivilegeCaptureHost(private val context: Context) : CaptureHost {
    override val ledgerApp: LedgerApp get() = context.ledger
    override val scope: CoroutineScope get() = context.ledger.scope
    override val engine: CaptureEngine get() = PrivilegeRuntime.engine(context)
    override var processorFactory: () -> CaptureProcessor = { CaptureProcessor(context.ledger) }

    override fun feedback(message: String, loading: Boolean, recordId: Long?) {
        ledgerApp.channels.status(message)
        ledgerApp.changed()
        if (!loading) runCatching { Toast.makeText(context, message, Toast.LENGTH_SHORT).show() }
    }

    override fun dismissFeedback() = Unit
    override fun clearBannerNow() = Unit

    override fun automaticCaptureAvailable(): Boolean = runCatching {
        ScreenCaptureService.current?.automaticCaptureAvailable() ?: true
    }.getOrDefault(false) && !PrivilegeRuntime.get(context).isBusy() && ledgerApp.captureQueue.hasCapacity()

    override fun isCurrentHost(): Boolean = runCatching {
        PrivilegeRuntime.running && CaptureBackends.resolve(ledgerApp) == CaptureBackend.PRIVILEGE
    }.getOrDefault(false)

    override suspend fun showWechatReview(page: PaymentMatch, taskId: Long, record: LedgerRecord): Boolean = false

    override fun runtimeRunning(): Boolean = runCatching {
        CaptureBackends.resolve(ledgerApp) == CaptureBackend.PRIVILEGE && PrivilegeRuntime.running
    }.getOrDefault(false)

    override fun deviceInteractive(): Boolean = runCatching {
        context.getSystemService(PowerManager::class.java).isInteractive
    }.getOrDefault(false)
}
