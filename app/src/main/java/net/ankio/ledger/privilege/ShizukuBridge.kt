package net.ankio.ledger.privilege

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.IBinder
import kotlinx.coroutines.suspendCancellableCoroutine
import net.ankio.ledger.core.PrivilegeState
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
            .daemon(false).version(1).tag("ledger-privilege")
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
