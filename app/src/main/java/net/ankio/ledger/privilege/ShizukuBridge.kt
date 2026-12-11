package net.ankio.ledger.privilege

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.IBinder
import kotlinx.coroutines.suspendCancellableCoroutine
import net.ankio.ledger.core.PrivilegeState
import org.json.JSONObject
import rikka.shizuku.Shizuku
import kotlin.coroutines.resume

/** Shizuku 状态与能力门面。任何调用失败都降级为明确的非 READY 状态。 */
object ShizukuBridge {
    private const val MANAGER = "moe.shizuku.privileged.api"
    private const val REQUEST_CODE = 77
    private val deadListeners = java.util.concurrent.ConcurrentHashMap<() -> Unit, Shizuku.OnBinderDeadListener>()

    fun state(context: Context): PrivilegeState {
        if (!isInstalled(context)) return PrivilegeState.NOT_INSTALLED
        if (!runCatching { Shizuku.pingBinder() }.getOrDefault(false)) return PrivilegeState.NOT_RUNNING
        val version = version()
        if (version < 11) return PrivilegeState.UNSUPPORTED
        val permitted = runCatching { Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED }
            .getOrDefault(false)
        return if (permitted) PrivilegeState.READY else PrivilegeState.NO_PERMISSION
    }

    /** 特权后端授权门面；ChannelSettings 只依赖本方法，避免 privilege 与 capture 包循环依赖。 */
    fun permitted(context: Context): Boolean = state(context) == PrivilegeState.READY

    /** 特权后端诊断快照；只输出状态与版本等元数据，不含任何账单内容。 */
    fun snapshot(context: Context): JSONObject {
        val state = state(context)
        val message = when (state) {
            PrivilegeState.NOT_INSTALLED -> "未安装 Shizuku，安装后可用特权识别"
            PrivilegeState.NOT_RUNNING -> "Shizuku 未运行，请在无线调试中启动"
            PrivilegeState.UNSUPPORTED -> "Shizuku 版本过低，请升级后再使用特权识别"
            PrivilegeState.NO_PERMISSION -> "需要在 Shizuku 中授权 77记账"
            PrivilegeState.READY -> "特权识别已就绪"
            PrivilegeState.CONNECTING -> "特权识别正在连接"
            PrivilegeState.FAILED -> "特权识别连接失败，已回退无障碍"
        }
        return runCatching {
            JSONObject().put("state", state.name).put("installed", isInstalled(context))
                .put("running", runCatching { Shizuku.pingBinder() }.getOrDefault(false))
                .put("supported", state != PrivilegeState.UNSUPPORTED)
                .put("permitted", state == PrivilegeState.READY)
                .put("uid", uid()).put("version", version()).put("message", message)
        }.getOrElse { JSONObject().put("state", PrivilegeState.FAILED.name).put("message", message) }
    }

    fun isInstalled(context: Context): Boolean = runCatching {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(MANAGER, 0) != null
    }.getOrDefault(false)

    fun requestPermission() { runCatching { Shizuku.requestPermission(REQUEST_CODE) } }

    fun openManager(context: Context): Boolean = runCatching {
        val intent = context.packageManager.getLaunchIntentForPackage(MANAGER)
            ?: return false
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    }.getOrDefault(false)

    fun uid(): Int = runCatching { Shizuku.getUid() }.getOrDefault(-1)
    fun version(): Int = runCatching { Shizuku.getVersion() }.getOrDefault(-1)

    suspend fun userService(context: Context): IPrivilegeUserService? = suspendCancellableCoroutine { continuation ->
        val connection = object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
                if (continuation.isActive) continuation.resume(runCatching { IPrivilegeUserService.Stub.asInterface(service) }.getOrNull())
            }
            override fun onServiceDisconnected(name: ComponentName?) { if (continuation.isActive) continuation.resume(null) }
        }
        val args = Shizuku.UserServiceArgs(ComponentName(context, PrivilegeUserService::class.java))
            // version 必须随 AIDL 变化递增：Shizuku 据此决定是否重建 UserService 进程，
            // 版本不变会连到旧进程，新增方法调用抛 NoSuchMethodError。
            .daemon(false).version(2).tag("ledger-privilege")
        continuation.invokeOnCancellation { runCatching { Shizuku.unbindUserService(args, connection, false) } }
        runCatching { Shizuku.bindUserService(args, connection) }
            .onFailure { if (continuation.isActive) continuation.resume(null) }
    }

    fun addBinderDeadListener(listener: () -> Unit) {
        val wrapped = Shizuku.OnBinderDeadListener { listener() }
        deadListeners[listener] = wrapped
        runCatching { Shizuku.addBinderDeadListener(wrapped) }
    }

    fun removeBinderDeadListener(listener: () -> Unit) {
        val wrapped = deadListeners.remove(listener) ?: return
        runCatching { Shizuku.removeBinderDeadListener(wrapped) }
    }
}
