package net.ankio.ledger.ui

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.CancellationSignal
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.theme.NativePanelId
import org.json.JSONObject

/**
 * Pure local biometric/device-credential privacy lock and FLAG_SECURE recents shield.
 * Uses Android platform BiometricPrompt (API 30+) without adding external Gradle dependencies.
 */
internal class AppPrivacyLock(private val context: Context) {
    enum class LockTimeout(val key: String, val delayMs: Long, val label: String) {
        IMMEDIATE("IMMEDIATE", 0L, "离开即锁"),
        AFTER_1M("AFTER_1M", 60_000L, "离开 1 分钟后"),
        AFTER_5M("AFTER_5M", 300_000L, "离开 5 分钟后"),
        ;

        companion object {
            fun fromKey(key: String?): LockTimeout =
                entries.firstOrNull { it.key == key } ?: IMMEDIATE
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private var hostActivity: MainActivity? = null
    private var overlayView: FrameLayout? = null
    private var lastBackgroundAtMs = 0L
    private var transientBypassUntilMs = 0L
    private var promptActive = false
    private var promptCancel: CancellationSignal? = null
    private var coldStartChecked = false
    private val pendingUnlockActions = mutableListOf<() -> Unit>()

    var isLocked: Boolean = false
        private set

    var lockEnabled: Boolean
        get() = prefs.getBoolean(KEY_LOCK_ENABLED, false)
        private set(value) {
            prefs.edit().putBoolean(KEY_LOCK_ENABLED, value).apply()
        }

    var lockTimeout: LockTimeout
        get() = LockTimeout.fromKey(prefs.getString(KEY_LOCK_TIMEOUT, LockTimeout.IMMEDIATE.key))
        private set(value) {
            prefs.edit().putString(KEY_LOCK_TIMEOUT, value.key).apply()
        }

    var recentsShieldEnabled: Boolean
        get() = prefs.getBoolean(KEY_RECENTS_SHIELD, false)
        private set(value) {
            prefs.edit().putBoolean(KEY_RECENTS_SHIELD, value).apply()
        }

    fun canAuthenticate(): Boolean {
        val manager = context.getSystemService(BiometricManager::class.java) ?: return false
        return manager.canAuthenticate(ALLOWED_AUTHENTICATORS) == BiometricManager.BIOMETRIC_SUCCESS
    }

    fun snapshotJson(): JSONObject = JSONObject()
        .put("enabled", lockEnabled)
        .put("timeout", lockTimeout.key)
        .put("timeoutLabel", lockTimeout.label)
        .put("recentsShieldEnabled", recentsShieldEnabled)
        .put("canAuthenticate", canAuthenticate())

    fun applyWindowFlags() {
        val activity = hostActivity ?: return
        if (lockEnabled || recentsShieldEnabled) {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        } else {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }

    fun attachOverlay(activity: MainActivity, host: FrameLayout) {
        hostActivity = activity
        val existing = overlayView
        if (existing != null && existing.parent === host) return
        (existing?.parent as? android.view.ViewGroup)?.removeView(existing)

        val appearance = AppAppearance.current(activity)
        val density = activity.resources.displayMetrics.density
        fun dp(value: Int) = (value * density).toInt()

        val cardInk = if (appearance.id == "theme-2") 0xFF2C1A13.toInt() else 0xFF101421.toInt()
        val cardMuted = if (appearance.id == "theme-2") 0xFF695849.toInt() else 0xFF69768B.toInt()
        val accentColor = if (appearance.id == "theme-2") 0xFFB94D33.toInt() else 0xFF176B52.toInt()

        val container = FrameLayout(activity).apply {
            setBackgroundColor(appearance.canvas)
            isClickable = true
            isFocusable = true
            visibility = View.GONE
            elevation = dp(24).toFloat()
        }
        val column = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(28), dp(24), dp(28), dp(24))
        }
        val badge = TextView(activity).apply {
            text = "已锁定"
            textSize = 12f
            setTextColor(accentColor)
            setTypeface(typeface, Typeface.BOLD)
            setPadding(dp(12), dp(5), dp(12), dp(5))
            background = GradientDrawable().apply {
                setColor(if (appearance.id == "theme-2") 0xFFF0E8D8.toInt() else 0xFFE3F3EF.toInt())
                cornerRadius = dp(99).toFloat()
            }
        }
        val titleView = TextView(activity).apply {
            text = "77记账 · 隐私保护"
            textSize = 21f
            setTextColor(cardInk)
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(0, dp(16), 0, dp(8))
        }
        val subtitleView = TextView(activity).apply {
            text = "请验证指纹、面容或锁屏密码以继续查看账本、资产与截图"
            textSize = 14f
            setTextColor(cardMuted)
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dp(22))
        }
        val unlockButton = TextView(activity).apply {
            text = "立即验证解锁"
            textSize = 15f
            setTextColor(0xFFFFFFFF.toInt())
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(28), dp(13), dp(28), dp(13))
            isClickable = true
            isFocusable = true
            background = GradientDrawable().apply {
                setColor(accentColor)
                cornerRadius = dp(14).toFloat()
            }
            setOnClickListener { triggerPromptIfNeeded() }
        }
        column.addView(badge, LinearLayout.LayoutParams(-2, -2))
        column.addView(titleView, LinearLayout.LayoutParams(-1, -2))
        column.addView(subtitleView, LinearLayout.LayoutParams(-1, -2))
        column.addView(unlockButton, LinearLayout.LayoutParams(-2, -2))
        container.addView(
            column,
            FrameLayout.LayoutParams(-1, -2, Gravity.CENTER).apply {
                marginStart = dp(20)
                marginEnd = dp(20)
            },
        )
        host.addView(container, FrameLayout.LayoutParams(-1, -1))
        overlayView = container
        applyWindowFlags()
        if (lockEnabled && !coldStartChecked) {
            coldStartChecked = true
            if (canAuthenticate()) {
                lockNow(triggerPrompt = false)
            } else {
                lockEnabled = false
                applyWindowFlags()
            }
        }
    }

    fun markTransientSystemPicker(nowMs: Long = System.currentTimeMillis()) {
        transientBypassUntilMs = nowMs + SYSTEM_PICKER_BYPASS_MS
    }

    fun onPause(nowMs: Long = System.currentTimeMillis()) {
        lastBackgroundAtMs = nowMs
        promptCancel?.cancel()
        promptCancel = null
        promptActive = false
    }

    fun onResume(nowMs: Long = System.currentTimeMillis()) {
        val activity = hostActivity ?: return
        applyWindowFlags()
        if (lockEnabled && !canAuthenticate()) {
            // Device removed screen lock credentials; degrade safely so the user is never locked out
            lockEnabled = false
            unlockNow()
            applyWindowFlags()
            return
        }
        val shouldLock = shouldLockOnResume(
            lockEnabled = lockEnabled,
            currentlyLocked = isLocked,
            lastBackgroundAtMs = lastBackgroundAtMs,
            nowMs = nowMs,
            timeout = lockTimeout,
            transientBypassUntilMs = transientBypassUntilMs,
        )
        if (shouldLock && !isLocked) {
            lockNow(triggerPrompt = false)
        }
        if (isLocked && !activity.isFinishing && !activity.isDestroyed) {
            triggerPromptIfNeeded()
        }
    }

    fun runWhenUnlocked(action: () -> Unit) {
        if (!isLocked) {
            action()
        } else {
            pendingUnlockActions.add(action)
        }
    }

    fun showSettingsDialog(activity: MainActivity, onChanged: () -> Unit) {
        val enabledNow = lockEnabled
        val recentsNow = recentsShieldEnabled
        val authReady = canAuthenticate()
        val sheet = MintDialog(
            activity,
            NativePanelId.PRIVACY,
            "隐私锁与后台防窥",
            "保护账单明细、净资产、自由跑道与原始截图",
        )
        sheet.content.addView(
            sheet.text(
                when {
                    !authReady -> "当前设备尚未设置锁屏密码、指纹或面容，请先在系统设置中开启设备解锁方式。"
                    enabledNow -> "已开启验证解锁（${lockTimeout.label}），切出多任务时自动启用防窥遮罩。"
                    else -> "开启后，进入或从后台超时返回 77记账需验证指纹、面容或锁屏密码。"
                },
                14,
                sheet.muted,
            ),
        )

        if (authReady) {
            sheet.action(if (enabledNow) "关闭隐私锁（需验证）" else "开启指纹 / 面容 / 密码锁", true) {
                sheet.dismiss()
                authenticateAction(
                    activity = activity,
                    title = if (enabledNow) "关闭隐私锁" else "开启隐私锁",
                    subtitle = if (enabledNow) "请验证身份以关闭隐私锁" else "请验证指纹、面容或锁屏密码以启用",
                ) {
                    lockEnabled = !enabledNow
                    if (!lockEnabled) unlockNow()
                    applyWindowFlags()
                    onChanged()
                    activity.message(if (lockEnabled) "已开启隐私锁" else "已关闭隐私锁")
                }
            }
        }

        if (enabledNow) {
            sheet.label("后台超时锁定")
            val currentTimeout = lockTimeout
            for (option in LockTimeout.entries) {
                val active = option == currentTimeout
                sheet.action(if (active) "✓ ${option.label}" else option.label, false) {
                    lockTimeout = option
                    sheet.dismiss()
                    onChanged()
                    activity.message("已设为：${option.label}")
                }
            }
        }

        sheet.label("多任务后台防窥（FLAG_SECURE）")
        sheet.action(
            if (recentsNow || enabledNow) {
                if (enabledNow) "后台防窥已随隐私锁开启" else "关闭多任务卡片防窥遮罩"
            } else {
                "开启多任务卡片防窥遮罩"
            },
            false,
        ) {
            if (enabledNow) {
                activity.message("开启隐私锁期间已自动保护最近任务界面")
                return@action
            }
            recentsShieldEnabled = !recentsNow
            applyWindowFlags()
            sheet.dismiss()
            onChanged()
            activity.message(if (recentsShieldEnabled) "已开启多任务防窥遮罩" else "已关闭多任务防窥遮罩")
        }
        sheet.action("完成") { sheet.dismiss() }
        sheet.show()
    }

    private fun lockNow(triggerPrompt: Boolean) {
        isLocked = true
        val activity = hostActivity
        overlayView?.visibility = View.VISIBLE
        activity?.webView?.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        if (triggerPrompt) triggerPromptIfNeeded()
    }

    private fun unlockNow() {
        isLocked = false
        promptActive = false
        promptCancel = null
        overlayView?.visibility = View.GONE
        hostActivity?.webView?.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
        val queued = pendingUnlockActions.toList()
        pendingUnlockActions.clear()
        queued.forEach { runCatching { it() } }
    }

    private fun triggerPromptIfNeeded() {
        val activity = hostActivity ?: return
        if (!isLocked || promptActive || activity.isFinishing || activity.isDestroyed) return
        if (!canAuthenticate()) {
            lockEnabled = false
            unlockNow()
            applyWindowFlags()
            return
        }
        authenticateAction(
            activity = activity,
            title = "解锁 77记账",
            subtitle = "验证指纹、面容或锁屏密码以继续",
            onSuccess = { unlockNow() },
            onFinished = {
                promptActive = false
                promptCancel = null
            },
        )?.let { signal ->
            promptActive = true
            promptCancel = signal
        }
    }

    private fun authenticateAction(
        activity: MainActivity,
        title: String,
        subtitle: String,
        onFinished: () -> Unit = {},
        onSuccess: () -> Unit,
    ): CancellationSignal? {
        if (activity.isFinishing || activity.isDestroyed) {
            onFinished()
            return null
        }
        val signal = CancellationSignal()
        val prompt = BiometricPrompt.Builder(activity)
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(ALLOWED_AUTHENTICATORS)
            .build()
        prompt.authenticate(
            signal,
            activity.mainExecutor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) {
                    onFinished()
                    onSuccess()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
                    onFinished()
                }

                override fun onAuthenticationFailed() = Unit
            },
        )
        return signal
    }

    companion object {
        private const val PREFS_NAME = "ledger_privacy_lock"
        private const val KEY_LOCK_ENABLED = "lock_enabled"
        private const val KEY_LOCK_TIMEOUT = "lock_timeout"
        private const val KEY_RECENTS_SHIELD = "recents_shield"
        private const val SYSTEM_PICKER_BYPASS_MS = 120_000L
        private const val ALLOWED_AUTHENTICATORS =
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.BIOMETRIC_WEAK or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL

        internal fun shouldLockOnResume(
            lockEnabled: Boolean,
            currentlyLocked: Boolean,
            lastBackgroundAtMs: Long,
            nowMs: Long,
            timeout: LockTimeout,
            transientBypassUntilMs: Long,
        ): Boolean {
            if (!lockEnabled) return false
            if (currentlyLocked) return true
            if (transientBypassUntilMs > 0L && nowMs <= transientBypassUntilMs) return false
            if (lastBackgroundAtMs <= 0L) return true
            val elapsed = (nowMs - lastBackgroundAtMs).coerceAtLeast(0L)
            return elapsed >= timeout.delayMs
        }
    }
}
