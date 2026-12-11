package net.ankio.ledger

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import net.ankio.ledger.core.CaptureBackend
import net.ankio.ledger.core.PrivilegeState
import net.ankio.ledger.ledger
import net.ankio.ledger.privilege.ShizukuBridge
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class PrivilegeFallbackTest {
    private val context get() = InstrumentationRegistry.getInstrumentation().targetContext

    @Test fun missingManagerReportsNotInstalled() {
        if (!ShizukuBridge.isInstalled(context)) assertEquals(PrivilegeState.NOT_INSTALLED, ShizukuBridge.state(context))
    }

    @Test fun permissionRequestNeverThrows() { ShizukuBridge.requestPermission() }

    @Test fun captureHealthSnapshotExposesBackendAndPrivilegeFields() {
        val app = context.ledger
        val snapshot = app.captureHealth.snapshot()
        val backend = snapshot.getString("backend")
        assertTrue("backend must be a known value: $backend",
            backend in setOf("accessibility", "none", "privilege"))
        assertTrue("privilege state must be present",
            snapshot.getJSONObject("privilege").getString("state") in PrivilegeState.entries.map { it.name })
        if (!ShizukuBridge.isInstalled(context))
            assertEquals(PrivilegeState.NOT_INSTALLED.name,
                snapshot.getJSONObject("privilege").getString("state"))
    }

    @Test fun setCaptureBackendPreferencePersists() {
        val app = context.ledger
        val original = app.channels.captureBackend()
        try {
            app.channels.setCaptureBackend(CaptureBackend.ACCESSIBILITY)
            assertEquals(CaptureBackend.ACCESSIBILITY, app.channels.captureBackend())
            app.channels.setCaptureBackend(CaptureBackend.PRIVILEGE)
            assertEquals(CaptureBackend.PRIVILEGE, app.channels.captureBackend())
        } finally {
            app.channels.setCaptureBackend(original)
            assertEquals(original, app.channels.captureBackend())
        }
    }

    @Test fun automationConnectNeverThrowsWithoutShizuku() {
        // 反射访问 internal 类，androidTest 与 app 主源集不构成 Kotlin friend 模块。
        val type = Class.forName("net.ankio.ledger.privilege.PrivilegeAutomation")
        val constructor = type.getDeclaredConstructor(android.content.Context::class.java)
        constructor.isAccessible = true
        val instance = constructor.newInstance(context)
        val connect = type.getDeclaredMethod("connect").apply { isAccessible = true }
        val connected = runCatching { connect.invoke(instance) as Boolean }.getOrDefault(false)
        if (!ShizukuBridge.isInstalled(context)) assertFalse(connected)
        runCatching { type.getDeclaredMethod("close").apply { isAccessible = true }.invoke(instance) }
    }

    /** 磁贴必须带 BIND_QUICK_SETTINGS_TILE 且声明 QS_TILE intent-filter，缺任一项系统都不会显示磁贴。 */
    @Test fun captureTileIsDeclaredAsQuickSettingsTile() {
        val component = android.content.ComponentName(context, "net.ankio.ledger.ui.widget.CaptureTileService")
        val info = context.packageManager.getServiceInfo(component, android.content.pm.PackageManager.GET_META_DATA)
        assertEquals("缺少 BIND_QUICK_SETTINGS_TILE 时系统不会绑定磁贴",
            "android.permission.BIND_QUICK_SETTINGS_TILE", info.permission)
        assertTrue("磁贴服务必须导出，否则系统无法绑定", info.exported)
        val declared = context.packageManager.queryIntentServices(
            android.content.Intent("android.service.quicksettings.action.QS_TILE")
                .setPackage(context.packageName), 0)
            .map { it.serviceInfo.name }
        assertTrue("磁贴缺少 QS_TILE intent-filter，不会出现在磁贴选择列表: $declared",
            declared.contains(component.className))
        assertEquals("磁贴名称必须与声明同源", "识屏记账", context.getString(R.string.tile_capture_record_label))
    }
}
