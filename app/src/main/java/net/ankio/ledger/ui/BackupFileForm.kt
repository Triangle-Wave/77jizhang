package net.ankio.ledger.ui

import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.theme.NativePanel
import net.ankio.ledger.ui.theme.NativePanelId

/** File forms use the existing theme widgets, but theme two navigates within the Activity window. */
internal class BackupFileForm(
    private val activity: MainActivity,
    private val title: String,
    private val subtitle: String = "",
    private val widgets: NativePanel = MintDialog(activity, NativePanelId.CSV_IMPORT, title, subtitle),
) : NativePanel by widgets {
    private var screen: LinearLayout? = null
    private lateinit var heading: TextView
    private lateinit var fields: ScrollView
    private var choices: ScrollView? = null
    private var returnFocus: View? = null

    override fun show() {
        activity.backupFileForm?.dismiss()
        activity.backupFileForm = this
        if (!isThemeTwo) {
            widgets.dialog.setOnDismissListener { if (activity.backupFileForm === this) activity.backupFileForm = null }
            widgets.show()
            return
        }
        val host = activity.pageHost
        val body = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(AppAppearance.current(activity).canvas)
            setOnApplyWindowInsetsListener { view, insets ->
                val top = insets.getInsets(WindowInsets.Type.statusBars() or WindowInsets.Type.displayCutout()).top
                view.setPadding(0, (top - host.paddingTop).coerceAtLeast(0), 0, 0)
                insets
            }
        }
        screen = body
        heading = text(title, 18, ink, true).apply {
            gravity = Gravity.CENTER
            isAccessibilityHeading = true
        }
        val header = FrameLayout(activity).apply {
            addView(heading, FrameLayout.LayoutParams(-1, -1).apply { marginStart = dp(52); marginEnd = dp(52) })
            addView(button("‹", false).apply {
                textSize = 28f
                setPadding(0, 0, 0, 0)
                background = null
                contentDescription = "返回"
                setOnClickListener { back() }
            }, FrameLayout.LayoutParams(dp(52), -1, Gravity.START))
        }
        body.addView(header, LinearLayout.LayoutParams(-1, dp(52)))
        (content.parent as? ViewGroup)?.removeView(content)
        if (subtitle.isNotBlank()) content.addView(text(subtitle, 14, muted), 0)
        fields = ScrollView(activity).apply { addView(content) }
        body.addView(fields, LinearLayout.LayoutParams(-1, 0, 1f))
        // Insert below the privacy lock, not on top of it.
        host.addView(body, host.indexOfChild(activity.webView) + 1, FrameLayout.LayoutParams(-1, -1))
        activity.webView.visibility = View.INVISIBLE
        body.requestApplyInsets()
        heading.announceForAccessibility(title)
    }

    fun choose(label: String, options: List<String>, selected: Int, picked: (Int) -> Unit) {
        if (!isThemeTwo) {
            AppAppearance.current(activity).backupConfirmation(activity).setTitle(label)
                .setItems(options.toTypedArray()) { _, index -> picked(index) }.show()
            return
        }
        val body = checkNotNull(screen)
        returnFocus = body.findFocus()
        val list = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(8), dp(18), dp(20))
        }
        options.forEachIndexed { index, option ->
            optionRow(option, index == selected, list) { picked(index); back() }
        }
        fields.visibility = View.GONE
        heading.text = label
        choices = ScrollView(activity).apply { addView(list) }.also {
            body.addView(it, LinearLayout.LayoutParams(-1, 0, 1f))
        }
        heading.announceForAccessibility(label)
    }

    fun back() {
        val list = choices
        if (list == null) { dismiss(); return }
        screen?.removeView(list)
        choices = null
        fields.visibility = View.VISIBLE
        heading.text = title
        returnFocus?.requestFocus()
        returnFocus = null
    }

    override fun dismiss() {
        if (!isThemeTwo) { widgets.dismiss(); return }
        screen?.let(activity.pageHost::removeView)
        screen = null
        if (activity.backupFileForm === this) {
            activity.backupFileForm = null
            activity.webView.visibility = View.VISIBLE
            activity.webView.requestFocus()
        }
    }
}
