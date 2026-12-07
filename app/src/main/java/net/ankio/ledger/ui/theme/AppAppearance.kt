package net.ankio.ledger.ui.theme

import android.app.AlertDialog
import android.app.Dialog
import android.content.Context
import android.graphics.RectF
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.theme.classic.ClassicAppearance
import net.ankio.ledger.ui.theme.second.ThemeTwoAppearance
import net.ankio.ledger.ui.theme.third.ThemeThreeAppearance

internal interface NativeAppearance {
    val id: String
    val windowStyle: Int
    val canvas: Int
    val systemBar: Int
    val darkSystemIcons: Boolean
    val capsulePalette: net.ankio.ledger.capture.InteractiveCapsulePalette
    val isExtended: Boolean get() = id == "theme-2" || id == "theme-3"
    val isVipTheme: Boolean get() = id == "theme-3"
    fun panel(context: Context, surface: NativePanelId, title: String, subtitle: String): NativePanel
    fun recognitionBanner(context: Context, message: String, loading: Boolean): View
    fun backupConfirmation(context: Context): AlertDialog.Builder
}

internal enum class NativePanelId {
    DEBUG_CONNECTION, CSV_IMPORT, DISABLE_RECOGNITION, SHAKE_STATUS, WECHAT_RECOGNITION,
    PRIVACY, DIAGNOSTICS, ABOUT, LICENSES, OFFLINE_NOTICE
}

internal enum class PanelTone {
    WELL, SURFACE, PEACH, MINT, SKY, BUTTER, LAVENDER, DANGER
}

internal interface NativePanel {
    val dialog: Dialog
    val content: LinearLayout
    val ink: Int
    val muted: Int
    val accent: Int
    val isThemeTwo: Boolean get() = false
    fun fixedActions(vararg actions: View)
    fun dismiss()
    fun onPageDismiss(listener: () -> Unit)
    fun showEmbedded(activity: MainActivity, origin: RectF?, originRadius: Float? = null, pageTag: String = "embedded-panel-page")
    fun dp(value: Int): Int
    fun text(value: String, size: Int = 14, color: Int = ink, bold: Boolean = false): TextView
    fun label(value: String, parent: LinearLayout = content)
    fun button(value: String, primary: Boolean = false): Button
    fun action(value: String, primary: Boolean = false, click: () -> Unit): Button
    fun card(tone: PanelTone = PanelTone.WELL, parent: LinearLayout = content, block: LinearLayout.() -> Unit): LinearLayout {
        val box = LinearLayout(parent.context).apply { orientation = LinearLayout.VERTICAL }
        box.block()
        parent.addView(box, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) })
        return box
    }
    fun badge(value: String, tone: PanelTone = PanelTone.PEACH): TextView = text(value, 12, muted, true)
    fun badgeRow(items: List<Pair<String, PanelTone>>, parent: LinearLayout = content) {
        if (items.isNotEmpty()) {
            parent.addView(
                text(items.joinToString(" · ") { it.first }, 12, muted, true).apply {
                    setPadding(0, dp(2), 0, dp(4))
                },
                LinearLayout.LayoutParams(-1, -2),
            )
        }
    }
    fun optionRow(value: String, selected: Boolean = false, parent: LinearLayout = content, click: () -> Unit): Button =
        button(value, false).apply {
            parent.addView(this, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })
            setOnClickListener { click() }
        }
    fun show()
}

internal data class NewcomerThemeTrial(
    val used: Boolean,
    val active: Boolean,
    val eligible: Boolean,
    val themeId: String?,
    val expiresAtMs: Long,
    val remainingHours: Int,
)

internal object AppAppearance {
    private const val PREFS = "appearance"
    private const val KEY = "theme_id"
    private const val KEY_TRIAL_THEME = "first_use_trial_theme_id"
    private const val KEY_TRIAL_EXPIRES_AT = "first_use_trial_expires_at"
    private const val KEY_TRIAL_USED = "first_use_trial_used"
    const val NEWCOMER_TRIAL_DAYS = 3
    const val NEWCOMER_TRIAL_DURATION_MS = NEWCOMER_TRIAL_DAYS * 24L * 60L * 60L * 1000L
    const val HIDDEN_LEGACY_THEME_ID = "classic"
    const val HIDDEN_LEGACY_THEME_ALIAS = "theme-0"
    const val DEFAULT_THEME_ID = "theme-2"
    private val hiddenThemeIds = setOf(HIDDEN_LEGACY_THEME_ID, HIDDEN_LEGACY_THEME_ALIAS)
    private val numericThemePattern = Regex("^theme-(\\d+)$")

    private val themeFactories: List<Pair<String, () -> NativeAppearance>> = listOf(
        "classic" to { ClassicAppearance },
        "theme-2" to { ThemeTwoAppearance },
        "theme-3" to { ThemeThreeAppearance },
    )

    private val factoryMap: Map<String, () -> NativeAppearance> = themeFactories.toMap()

    private val orderedVisibleIds: List<String> = themeFactories
        .map { it.first }
        .filterNot { it in hiddenThemeIds }
        .withIndex()
        .sortedWith(
            compareBy<IndexedValue<String>>(
                { if (numericThemePattern.matches(it.value)) 0 else 1 },
                { numericThemePattern.matchEntire(it.value)?.groupValues?.get(1)?.toInt() ?: Int.MAX_VALUE },
                { it.index },
            ),
        )
        .map { it.value }

    private val themeOrders: Map<String, Int> = buildMap {
        put(HIDDEN_LEGACY_THEME_ID, 0)
        put(HIDDEN_LEGACY_THEME_ALIAS, 0)
        orderedVisibleIds.forEachIndexed { index, id ->
            put(id, index + 1)
        }
    }

    fun isHidden(id: String?): Boolean = id != null && id in hiddenThemeIds

    fun themeOrder(id: String?): Int = if (id == null) -1 else (themeOrders[id] ?: -1)

    fun visibleThemeIds(): List<String> = orderedVisibleIds

    fun resolveThemeId(storedId: String?): String {
        if (storedId == null || isHidden(storedId)) return DEFAULT_THEME_ID
        return if (storedId in factoryMap) storedId else DEFAULT_THEME_ID
    }

    fun resolveStoredThemeId(
        storedId: String?,
        trialThemeId: String?,
        trialExpiresAtMs: Long,
        isVipActive: Boolean,
        nowMs: Long = System.currentTimeMillis(),
    ): String {
        val normalized = resolveThemeId(storedId)
        if (
            !isVipActive &&
            !trialThemeId.isNullOrBlank() &&
            normalized == trialThemeId &&
            trialExpiresAtMs > 0L &&
            nowMs >= trialExpiresAtMs
        ) {
            return DEFAULT_THEME_ID
        }
        return normalized
    }

    fun isSelectable(id: String?): Boolean = id != null && !isHidden(id) && id in factoryMap

    fun isVipRequired(id: String): Boolean = isSelectable(id) && (factoryMap[id]?.invoke()?.isVipTheme == true)

    fun trialState(
        context: Context,
        isVipActive: Boolean = false,
        nowMs: Long = System.currentTimeMillis(),
    ): NewcomerThemeTrial {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val used = prefs.getBoolean(KEY_TRIAL_USED, false)
        val trialTheme = prefs.getString(KEY_TRIAL_THEME, null)?.takeIf { isSelectable(it) }
        val expiresAt = prefs.getLong(KEY_TRIAL_EXPIRES_AT, 0L)
        val active = !isVipActive && trialTheme != null && expiresAt > nowMs
        val remainingHours = if (active) {
            (((expiresAt - nowMs) + 3_599_999L) / 3_600_000L).toInt().coerceAtLeast(1)
        } else {
            0
        }
        return NewcomerThemeTrial(
            used = used,
            active = active,
            eligible = !isVipActive && !used,
            themeId = if (active) trialTheme else null,
            expiresAtMs = if (active) expiresAt else 0L,
            remainingHours = remainingHours,
        )
    }

    fun canStartNewcomerTrial(
        context: Context,
        id: String,
        isVipActive: Boolean,
        nowMs: Long = System.currentTimeMillis(),
    ): Boolean {
        if (isVipActive || !isSelectable(id) || !isVipRequired(id)) return false
        val state = trialState(context, isVipActive = false, nowMs = nowMs)
        return state.eligible || (state.active && state.themeId == id)
    }

    fun selectForNewcomerTrial(
        context: Context,
        id: String,
        nowMs: Long = System.currentTimeMillis(),
    ): NewcomerThemeTrial? {
        if (!isSelectable(id) || !isVipRequired(id)) return null
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val used = prefs.getBoolean(KEY_TRIAL_USED, false)
        val existingTheme = prefs.getString(KEY_TRIAL_THEME, null)
        val existingExpires = prefs.getLong(KEY_TRIAL_EXPIRES_AT, 0L)
        if (!used) {
            val nextExpires = nowMs + NEWCOMER_TRIAL_DURATION_MS
            val committed = prefs.edit()
                .putString(KEY, id)
                .putBoolean(KEY_TRIAL_USED, true)
                .putString(KEY_TRIAL_THEME, id)
                .putLong(KEY_TRIAL_EXPIRES_AT, nextExpires)
                .commit()
            if (!committed) return null
            return trialState(context, isVipActive = false, nowMs = nowMs)
        }
        if (existingTheme == id && existingExpires > nowMs) {
            if (!prefs.edit().putString(KEY, id).commit()) return null
            return trialState(context, isVipActive = false, nowMs = nowMs)
        }
        return null
    }

    /**
     * Synchronizes a newcomer local theme trial with VIP status and clock expiry.
     * Returns true if an expired trial just reverted the active theme back to DEFAULT_THEME_ID.
     */
    fun syncTrialWithEntitlement(
        context: Context,
        isVipActive: Boolean,
        nowMs: Long = System.currentTimeMillis(),
    ): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val trialTheme = prefs.getString(KEY_TRIAL_THEME, null)
        val expiresAt = prefs.getLong(KEY_TRIAL_EXPIRES_AT, 0L)
        if (trialTheme.isNullOrBlank() && expiresAt <= 0L) return false
        if (isVipActive) {
            prefs.edit()
                .remove(KEY_TRIAL_THEME)
                .remove(KEY_TRIAL_EXPIRES_AT)
                .commit()
            return false
        }
        if (expiresAt > 0L && nowMs < expiresAt) return false
        val stored = resolveThemeId(prefs.getString(KEY, null))
        val shouldRevert = stored == trialTheme
        val editor = prefs.edit()
            .remove(KEY_TRIAL_THEME)
            .remove(KEY_TRIAL_EXPIRES_AT)
        if (shouldRevert) editor.putString(KEY, DEFAULT_THEME_ID)
        editor.commit()
        return shouldRevert
    }

    fun current(context: Context): NativeAppearance {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val id = resolveThemeId(prefs.getString(KEY, null))
        val effectiveId = if (!net.ankio.ledger.BuildConfig.DEBUG && !ThemePackManager.isReady(context, id)) {
            ThemePackManager.prefetchAsync(context, id)
            DEFAULT_THEME_ID
        } else {
            id
        }
        return factoryMap.getValue(effectiveId).invoke()
    }

    fun select(context: Context, id: String): Boolean {
        if (!isSelectable(id)) return false
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY, id)
            .remove(KEY_TRIAL_THEME)
            .remove(KEY_TRIAL_EXPIRES_AT)
            .commit()
    }
}
