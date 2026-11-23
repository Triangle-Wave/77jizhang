package net.ankio.ledger.ui.theme.second

import android.app.Dialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.*
import net.ankio.ledger.ui.EmbeddedModelPage
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.theme.NativePanel

internal class ThemeTwoPanel(private val context: Context, title: String, subtitle: String) : NativePanel {
    override val ink = Color.rgb(44, 26, 19)
    override val muted = Color.rgb(105, 88, 73)
    override val accent = Color.rgb(185, 77, 51)
    private val pale = Color.rgb(240, 232, 216)
    private val paper = Color.rgb(252, 248, 239)
    private val secondaryInk = Color.rgb(92, 68, 50)
    private var embedded: EmbeddedModelPage? = null
    private var embeddedDismiss: (() -> Unit)? = null
    override val dialog: Dialog = object:Dialog(context) {
        override fun dismiss() {
            if(!isShowing || window?.decorView?.isAttachedToWindow!=true)return
            super.dismiss()
        }
    }
    override val content = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(22),dp(8),dp(22),dp(20)) }
    private var keyboardInset = 0
    private val root = object : LinearLayout(context) {
        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            val screen = resources.displayMetrics.heightPixels
            val available = if(embedded!=null) minOf((screen*.92f).toInt(),MeasureSpec.getSize(heightMeasureSpec)) else minOf((screen*.88f).toInt(),screen-keyboardInset-dp(64)).coerceAtLeast(dp(140))
            super.onMeasure(widthMeasureSpec,MeasureSpec.makeMeasureSpec(minOf(MeasureSpec.getSize(heightMeasureSpec),available),MeasureSpec.AT_MOST))
        }
    }.apply {
        orientation = LinearLayout.VERTICAL
        background = shape(paper, 26, Color.rgb(232, 220, 203))
        setPadding(0,dp(12),0,0)
    }
    private val heading = LinearLayout(context).apply { tag="mint-heading";gravity = Gravity.CENTER_VERTICAL; setPadding(dp(22),0,dp(12),0) }
    init {
        heading.addView(text(title, 21, ink, true), LinearLayout.LayoutParams(0,-2,1f))
        heading.addView(button("关闭", false).apply { setOnClickListener { dismiss() } }, LinearLayout.LayoutParams(dp(64),dp(48)))
        root.addView(heading)
        if (subtitle.isNotEmpty()) root.addView(text(subtitle,13,muted).apply { setPadding(dp(22),0,dp(22),dp(12)) })
        val scroll = ScrollView(context).apply { isFillViewport = false; addView(content) }
        root.addView(scroll, LinearLayout.LayoutParams(-1,-2,1f))
        root.setOnApplyWindowInsetsListener { _, insets ->
            if(embedded!=null)return@setOnApplyWindowInsetsListener insets
            val next = insets.getInsets(WindowInsets.Type.ime()).bottom
            if(next != keyboardInset) { keyboardInset=next; root.requestLayout() }
            insets
        }
        dialog.setContentView(root)
        dialog.window?.apply {
            setBackgroundDrawableResource(android.R.color.transparent)
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            setDimAmount(.35f)
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        }
    }
    fun paymentOverlay(header: View, notice: View) {
        heading.removeAllViews()
        heading.setPadding(0, 0, 0, 0)
        heading.addView(header, LinearLayout.LayoutParams(-1, -2))
        root.setPadding(0, dp(7), 0, 0)
        root.addView(View(context).apply {
            background = shape(Color.rgb(216, 201, 182), 3)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, 0, LinearLayout.LayoutParams(dp(42), dp(4)).apply { gravity = Gravity.CENTER_HORIZONTAL; bottomMargin = dp(5) })
        val corner = dp(24).toFloat()
        (root.background as GradientDrawable).cornerRadii = floatArrayOf(corner, corner, corner, corner, 0f, 0f, 0f, 0f)
        content.setPadding(dp(16), dp(4), dp(16), dp(8))
        root.addView(notice, LinearLayout.LayoutParams(-1, -2))
    }
    fun showPaymentOverlay() {
        dialog.setCanceledOnTouchOutside(true)
        dialog.window?.apply {
            setType(WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY)
            setGravity(Gravity.BOTTOM)
            setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
            setDimAmount(.72f)
        }
        dialog.show()
    }
    /** Secondary privacy actions stay reachable while the disclosure body scrolls. */
    override fun fixedActions(vararg actions:View) {
        val footer=LinearLayout(context).apply { orientation=LinearLayout.HORIZONTAL;setPadding(dp(22),dp(8),dp(22),dp(16)) }
        actions.forEachIndexed { index,action ->
            (action.parent as? android.view.ViewGroup)?.removeView(action)
            footer.addView(action,LinearLayout.LayoutParams(0,dp(48),1f).apply { if(index>0)leftMargin=dp(8) })
        }
        root.addView(footer,LinearLayout.LayoutParams(-1,-2))
    }
    override fun dismiss() { embedded?.dismiss() ?: dialog.dismiss() }
    override fun onPageDismiss(listener:()->Unit) { embeddedDismiss=listener }
    override fun showEmbedded(activity:MainActivity,origin:RectF?,originRadius:Float?,pageTag:String) {
        (root.parent as? android.view.ViewGroup)?.removeView(root)
        root.tag=pageTag
        root.addView(View(context).apply { background=shape(Color.rgb(216,201,182),2);importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO },0,LinearLayout.LayoutParams(dp(30),dp(4)).apply { gravity=Gravity.CENTER_HORIZONTAL;bottomMargin=dp(8) })
        (root.background as GradientDrawable).cornerRadii=floatArrayOf(dp(30).toFloat(),dp(30).toFloat(),dp(30).toFloat(),dp(30).toFloat(),0f,0f,0f,0f)
        root.setOnApplyWindowInsetsListener(null)
        embedded=EmbeddedModelPage(activity,root,origin,originRadius,surfaceColor = paper) { embedded=null;embeddedDismiss?.invoke() }
        activity.modelPage=embedded
        embedded!!.show()
    }
    override fun dp(value: Int) = (value * context.resources.displayMetrics.density).toInt()
    private fun shape(color: Int, radius: Int = 12, border: Int? = null) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat(); border?.let { setStroke(dp(1),it) }
    }
    override fun text(value: String, size: Int, color: Int, bold: Boolean) = TextView(context).apply {
        text = value; textSize = size.toFloat(); setTextColor(color)
        if (bold) setTypeface(typeface,Typeface.BOLD)
        setLineSpacing(dp(3).toFloat(),1f)
    }
    override fun label(value: String, parent: LinearLayout) {
        parent.addView(text(value,13,muted,true).apply { setPadding(0,dp(14),0,dp(7)) })
    }
    override fun button(value: String, primary: Boolean) = Button(context).apply {
        text = value; textSize = 14f; isAllCaps = false; minHeight = dp(48); minimumHeight = dp(48)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        setTextColor(if (primary) Color.WHITE else secondaryInk)
        val fill = if (primary) accent else pale
        val stroke = if (primary) null else Color.rgb(226, 211, 190)
        background = RippleDrawable(
            ColorStateList.valueOf(0x20b94d33),
            shape(fill, 24, stroke),
            shape(Color.WHITE, 24),
        )
        backgroundTintList = null
        stateListAnimator = null
    }
    override fun action(value: String, primary: Boolean, click: () -> Unit): Button = button(value,primary).apply {
        content.addView(this, LinearLayout.LayoutParams(-1,-2).apply { topMargin=dp(12) })
        setOnClickListener { click() }
    }
    override fun show() {
        dialog.show()
        dialog.window?.apply {
            setGravity(Gravity.BOTTOM)
            val width = minOf(context.resources.displayMetrics.widthPixels - dp(16),dp(480))
            setLayout(width,WindowManager.LayoutParams.WRAP_CONTENT)
            attributes = attributes.apply { y=dp(8) }
            decorView.post {
                val max = (context.resources.displayMetrics.heightPixels*.88f).toInt()
                if (decorView.height > max) setLayout(width,max)
            }
        }
    }
}
