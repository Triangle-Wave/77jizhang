package net.ankio.ledger.ui.theme.second

import android.app.AlertDialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import net.ankio.ledger.R
import net.ankio.ledger.ui.theme.NativeAppearance
import net.ankio.ledger.ui.theme.NativePanelId

internal object ThemeTwoAppearance : NativeAppearance {
    override val id = "theme-2"
    override val windowStyle = R.style.ThemeTwoAppTheme
    override val canvas = Color.rgb(247, 242, 233)
    override val systemBar = Color.rgb(247, 242, 233)
    override val darkSystemIcons = true

    override fun panel(context: Context, surface: NativePanelId, title: String, subtitle: String) = ThemeTwoPanel(context, title, subtitle)

    override fun recognitionBanner(context: Context, message: String, loading: Boolean): View {
        val density = context.resources.displayMetrics.density
        fun dp(value: Int) = (value * density).toInt()
        return LinearLayout(context).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(18), dp(12), dp(18), dp(12))
            background = GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                intArrayOf(0xffe06748.toInt(), 0xffb94d33.toInt()),
            ).apply { cornerRadius = dp(28).toFloat() }
            elevation = dp(8).toFloat()
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            if (loading) addView(ProgressBar(context).apply {
                indeterminateTintList = ColorStateList.valueOf(Color.WHITE)
            }, LinearLayout.LayoutParams(dp(20), dp(20)).apply { rightMargin = dp(10) })
            addView(TextView(context).apply {
                text = message
                textSize = 14f
                setTextColor(Color.WHITE)
                setSingleLine(true)
                ellipsize = TextUtils.TruncateAt.END
                maxWidth = context.resources.displayMetrics.widthPixels - dp(104)
            }, LinearLayout.LayoutParams(-2, -2))
        }
    }

    override fun backupConfirmation(context: Context) = AlertDialog.Builder(ContextThemeWrapper(context, R.style.ThemeTwoAlertDialog))
}
