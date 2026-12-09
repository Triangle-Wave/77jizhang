package net.ankio.ledger.privilege

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.UiAutomation
import android.content.Context
import android.os.Binder
import android.os.Build
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import android.view.accessibility.AccessibilityEvent
import net.ankio.ledger.ledger
import org.json.JSONObject
import rikka.shizuku.ShizukuBinderWrapper
import rikka.shizuku.SystemServiceHelper
import java.lang.reflect.Method
import java.lang.reflect.Proxy

/**
 * 以 shell 身份注册测试用无障碍服务并构造 UiAutomation。
 * 隐藏接口只在运行时按类名解析，反射点彼此独立；任一失败都记录并返回 false。
 */
internal class PrivilegeAutomation(private val context: Context) : AutoCloseable {
    private val thread = HandlerThread("ledger-privilege-automation")
    private var owner: Binder? = null
    private var client: IBinder? = null
    @Volatile private var connection: Any? = null
    @Volatile private var instance: UiAutomation? = null
    @Volatile private var linked = false

    val automation: UiAutomation? get() = instance
    val connected: Boolean get() = linked && instance != null

    private fun fail(stage: String, error: Throwable) {
        runCatching {
            context.ledger.executionLog.event("system", "privilege_automation", stage,
                JSONObject().put("errorType", error.javaClass.simpleName).put("reason", error.message?.take(120).orEmpty()))
        }
    }

    private fun intField(owner: Class<*>, name: String, fallback: Int): Int = runCatching {
        owner.getDeclaredField(name).apply { isAccessible = true }.getInt(null)
    }.getOrDefault(fallback)

    fun connect(): Boolean {
        if (linked) return true
        val connectionClass = runCatching { Class.forName("android.app.IUiAutomationConnection") }
            .getOrElse { fail("connection_class_missing", it); return false }
        val registerCode = runCatching {
            Class.forName("android.view.accessibility.IAccessibilityManager\$Stub")
                .getDeclaredField("TRANSACTION_registerUiTestAutomationService").apply { isAccessible = true }.getInt(null)
        }.getOrElse { fail("transaction_code_missing", it); return false }
        val manager = runCatching {
            val binder = SystemServiceHelper.getSystemService(Context.ACCESSIBILITY_SERVICE)
                ?: error("accessibility_service_binder_missing")
            ShizukuBinderWrapper(binder)
        }.getOrElse { fail("manager_binder_missing", it); return false }
        val info = runCatching { serviceInfo() }.getOrElse { fail("service_info_failed", it); return false }
        val ownerBinder = Binder().also { owner = it }
        val proxy = Proxy.newProxyInstance(connectionClass.classLoader, arrayOf(connectionClass)) { _, method, args ->
            invoke(manager, registerCode, ownerBinder, info, method, args)
        }
        connection = proxy
        runCatching { thread.start() }
        val flags = runCatching {
            UiAutomation::class.java.getDeclaredField("FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES")
                .apply { isAccessible = true }.getInt(null)
        }.getOrDefault(1)
        val created = runCatching {
            val constructor = UiAutomation::class.java.getDeclaredConstructor(Looper::class.java, connectionClass)
            constructor.isAccessible = true
            constructor.newInstance(thread.looper, proxy) as UiAutomation
        }.getOrElse { fail("constructor_failed", it); return false }
        val connected = runCatching {
            val method = UiAutomation::class.java.getDeclaredMethod("connect", Int::class.javaPrimitiveType)
            method.isAccessible = true
            method.invoke(created, flags)
        }.isSuccess
        if (!connected) {
            fail("connect_failed", IllegalStateException("UiAutomation.connect returned unsuccessfully"))
            return false
        }
        instance = created
        linked = true
        return true
    }

    private fun serviceInfo(): AccessibilityServiceInfo {
        val info = AccessibilityServiceInfo().apply {
            eventTypes = AccessibilityEvent.TYPES_ALL_MASK
            feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
            flags = AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS or
                AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS or
                AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
            packageNames = null
        }
        val capability = intField(AccessibilityServiceInfo::class.java, "CAPABILITY_CAN_RETRIEVE_WINDOW_CONTENT", 1)
        val setter = AccessibilityServiceInfo::class.java.getDeclaredMethod("setCapabilities", Int::class.javaPrimitiveType)
        setter.isAccessible = true
        setter.invoke(info, capability)
        return info
    }

    private fun invoke(manager: IBinder, code: Int, owner: Binder, info: AccessibilityServiceInfo, method: Method, args: Array<out Any?>?): Any? = when (method.name) {
        "connect" -> {
            val target = args?.getOrNull(0) as? IBinder ?: throw IllegalArgumentException("client_missing")
            val flags = args?.getOrNull(1) as? Int ?: 0
            register(manager, code, owner, target, info, flags)
            client = target
            null
        }
        "disconnect", "shutdown" -> { unregister(manager); null }
        else -> defaultValue(method.returnType)
    }

    private fun register(manager: IBinder, code: Int, owner: Binder, target: IBinder, info: AccessibilityServiceInfo, flags: Int) {
        val data = Parcel.obtain(); val reply = Parcel.obtain()
        try {
            data.writeInterfaceToken("android.view.accessibility.IAccessibilityManager")
            data.writeStrongBinder(owner)
            data.writeStrongBinder(target)
            info.writeToParcel(data, 0)
            if (Build.VERSION.SDK_INT >= 34) data.writeInt(userId())
            data.writeInt(flags)
            manager.transact(code, data, reply, 0)
            reply.readException()
        } finally { reply.recycle(); data.recycle() }
    }

    private fun unregister(manager: IBinder) {
        val target = client ?: return
        client = null
        val code = runCatching {
            Class.forName("android.view.accessibility.IAccessibilityManager\$Stub")
                .getDeclaredField("TRANSACTION_unregisterUiTestAutomationService").apply { isAccessible = true }.getInt(null)
        }.getOrElse { fail("unregister_code_missing", it); return }
        val data = Parcel.obtain(); val reply = Parcel.obtain()
        try {
            data.writeInterfaceToken("android.view.accessibility.IAccessibilityManager")
            data.writeStrongBinder(target)
            manager.transact(code, data, reply, 0)
            reply.readException()
        } catch (error: Throwable) { fail("unregister_failed", error) }
        finally { reply.recycle(); data.recycle() }
    }

    private fun userId(): Int = runCatching {
        Class.forName("android.os.UserHandle").getDeclaredMethod("myUserId").invoke(null) as Int
    }.getOrDefault(0)

    private fun defaultValue(type: Class<*>): Any? = when (type) {
        java.lang.Boolean.TYPE -> false
        java.lang.Integer.TYPE -> 0
        java.lang.Long.TYPE -> 0L
        java.lang.Float.TYPE -> 0f
        java.lang.Double.TYPE -> 0.0
        else -> null
    }

    override fun close() {
        instance?.let { automation -> runCatching { automation.setOnAccessibilityEventListener(null) } }
        val manager = runCatching {
            val binder = SystemServiceHelper.getSystemService(Context.ACCESSIBILITY_SERVICE)
                ?: error("accessibility_service_binder_missing")
            ShizukuBinderWrapper(binder)
        }.getOrNull()
        if (manager != null && client != null) unregister(manager)
        val connected = instance
        if (connected != null) runCatching {
            val method = UiAutomation::class.java.getDeclaredMethod("disconnect")
            method.isAccessible = true
            method.invoke(connected)
        }.onFailure { fail("disconnect_failed", it) }
        instance = null; connection = null; client = null; linked = false
        runCatching { thread.quit() }
    }
}
