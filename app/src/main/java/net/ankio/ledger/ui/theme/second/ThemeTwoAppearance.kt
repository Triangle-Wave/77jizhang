package net.ankio.ledger.ui.theme.second

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.AlertDialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.View
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import net.ankio.ledger.R
import net.ankio.ledger.ui.theme.NativeAppearance
import net.ankio.ledger.ui.theme.NativePanelId

internal object ThemeTwoAppearance : NativeAppearance {
    override val id = "theme-2"
    override val windowStyle = R.style.ThemeTwoAppTheme
    override val canvas = Color.rgb(255, 251, 246)
    override val systemBar = Color.rgb(255, 251, 246)
    override val darkSystemIcons = true
    override val capsulePalette = net.ankio.ledger.capture.InteractiveCapsulePalette.themeTwo

    override fun panel(context: Context, surface: NativePanelId, title: String, subtitle: String) =
        ThemeTwoPanel(context, title, subtitle, surface)

    override fun recognitionBanner(context: Context, message: String, loading: Boolean): View {
        val density = context.resources.displayMetrics.density
        fun dp(value: Int) = (value * density).toInt()
        val display = if (loading && message.startsWith("正在识别")) "正在本机识别实付金额…" else message
        val isPositive = !loading && (message.startsWith("已记") || message.startsWith("✓") || "已撤销" in message)
        val strokeColor = if (loading) 0x3DFA765C else 0x1632231C

        return LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(38)
            setPadding(dp(12), dp(7), dp(14), dp(7))
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(999).toFloat()
                setStroke(dp(1).coerceAtLeast(1), strokeColor)
            }
            elevation = dp(10).toFloat()
            outlineAmbientShadowColor = 0x299E6C56
            outlineSpotShadowColor = 0x299E6C56
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE

            if (loading) {
                val aura = FrameLayout(context).apply {
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(0x33FA6552)
                    }
                    val dot = View(context).apply {
                        background = GradientDrawable().apply {
                            shape = GradientDrawable.OVAL
                            setColor(0xFFEA5E44.toInt())
                        }
                    }
                    addView(dot, FrameLayout.LayoutParams(dp(7), dp(7), Gravity.CENTER))
                }
                if (ValueAnimator.areAnimatorsEnabled()) {
                    val pulse = ObjectAnimator.ofPropertyValuesHolder(
                        aura,
                        PropertyValuesHolder.ofFloat(View.SCALE_X, 0.9f, 1.15f),
                        PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.9f, 1.15f),
                        PropertyValuesHolder.ofFloat(View.ALPHA, 0.65f, 1f),
                    ).apply {
                        duration = 750L
                        repeatCount = ValueAnimator.INFINITE
                        repeatMode = ValueAnimator.REVERSE
                        interpolator = AccelerateDecelerateInterpolator()
                    }
                    aura.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
                        override fun onViewAttachedToWindow(v: View) { pulse.start() }
                        override fun onViewDetachedFromWindow(v: View) { pulse.cancel() }
                    })
                }
                addView(aura, LinearLayout.LayoutParams(dp(14), dp(14)).apply { marginEnd = dp(8) })
            } else {
                val dot = View(context).apply {
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(if (isPositive) 0xFF2B9B6D.toInt() else 0xFFEA5E44.toInt())
                    }
                }
                addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)).apply { marginEnd = dp(8) })
            }

            addView(
                TextView(context).apply {
                    text = display
                    textSize = 12.5f
                    setTypeface(typeface, Typeface.BOLD)
                    fontFeatureSettings = "tnum"
                    setTextColor(0xFF221B18.toInt())
                    setSingleLine(true)
                    ellipsize = TextUtils.TruncateAt.END
                    maxWidth = context.resources.displayMetrics.widthPixels - dp(96)
                },
                LinearLayout.LayoutParams(-2, -2),
            )
        }
    }

    override fun backupConfirmation(context: Context) = AlertDialog.Builder(ContextThemeWrapper(context, R.style.ThemeTwoAlertDialog))
}
