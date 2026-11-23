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

internal interface NativeAppearance {
    val id: String
    val windowStyle: Int
    val canvas: Int
    val systemBar: Int
    val darkSystemIcons: Boolean
    fun panel(context: Context, surface: NativePanelId, title: String, subtitle: String): NativePanel
    fun recognitionBanner(context: Context, message: String, loading: Boolean): View
    fun backupConfirmation(context: Context): AlertDialog.Builder
}

internal enum class NativePanelId {
    DEBUG_CONNECTION, CSV_IMPORT, DISABLE_RECOGNITION, SHAKE_STATUS, WECHAT_RECOGNITION,
    PRIVACY, DIAGNOSTICS, ABOUT, LICENSES, OFFLINE_NOTICE
}

internal interface NativePanel {
    val dialog: Dialog
    val content: LinearLayout
    val ink: Int
    val muted: Int
    val accent: Int
    fun fixedActions(vararg actions: View)
    fun dismiss()
    fun onPageDismiss(listener: () -> Unit)
    fun showEmbedded(activity: MainActivity, origin: RectF?, originRadius: Float? = null, pageTag: String = "embedded-panel-page")
    fun dp(value: Int): Int
    fun text(value: String, size: Int = 14, color: Int = ink, bold: Boolean = false): TextView
    fun label(value: String, parent: LinearLayout = content)
    fun button(value: String, primary: Boolean = false): Button
    fun action(value: String, primary: Boolean = false, click: () -> Unit): Button
    fun show()
}

internal object AppAppearance {
    private const val PREFS = "appearance"
    private const val KEY = "theme_id"
    private val themes = listOf(ClassicAppearance, ThemeTwoAppearance).associateBy(NativeAppearance::id)

    fun current(context: Context): NativeAppearance {
        val id = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
        return if (id == null) ClassicAppearance else themes.getValue(id)
    }

    fun select(context: Context, id: String): Boolean {
        if (id !in themes) return false
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, id).commit()
    }
}
