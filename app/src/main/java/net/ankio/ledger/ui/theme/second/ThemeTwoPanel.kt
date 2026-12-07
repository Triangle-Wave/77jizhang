package net.ankio.ledger.ui.theme.second

import android.app.Dialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import net.ankio.ledger.ui.EmbeddedModelPage
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.theme.NativePanel
import net.ankio.ledger.ui.theme.NativePanelId
import net.ankio.ledger.ui.theme.PanelTone

internal class ThemeTwoPanel(
    private val context: Context,
    title: String,
    subtitle: String,
    private val surface: NativePanelId = NativePanelId.WECHAT_RECOGNITION,
    private val palette: net.ankio.ledger.capture.InteractiveCapsulePalette? = null,
) : NativePanel {
    override val ink = palette?.ink ?: Color.rgb(34, 27, 24)
    override val muted = palette?.muted ?: Color.rgb(140, 128, 121)
    override val accent = palette?.bookSelectedInk ?: Color.rgb(234, 94, 68)
    override val isThemeTwo = true
    private val pale = palette?.wellBg ?: Color.rgb(247, 244, 241)
    private val paper = palette?.surface ?: Color.WHITE
    private val secondaryInk = palette?.inkSecondary ?: Color.rgb(94, 83, 77)
    private val hairline = palette?.divider ?: Color.rgb(242, 236, 231)
    private val handleColor = palette?.surfaceBorder ?: Color.rgb(229, 221, 215)
    private val scrimColor = 0x5C261C18
    private var embedded: EmbeddedModelPage? = null
    private var embeddedDismiss: (() -> Unit)? = null

    override val dialog: Dialog = object : Dialog(context) {
        override fun dismiss() {
            if (!isShowing || window?.decorView?.isAttachedToWindow != true) return
            super.dismiss()
        }
    }

    override val content = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(22), dp(12), dp(22), dp(20))
    }

    private var keyboardInset = 0
    private val root = object : LinearLayout(context) {
        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            val screen = resources.displayMetrics.heightPixels
            val available = if (embedded != null) {
                minOf((screen * .92f).toInt(), MeasureSpec.getSize(heightMeasureSpec))
            } else {
                minOf((screen * .88f).toInt(), screen - keyboardInset - dp(64)).coerceAtLeast(dp(140))
            }
            super.onMeasure(
                widthMeasureSpec,
                MeasureSpec.makeMeasureSpec(minOf(MeasureSpec.getSize(heightMeasureSpec), available), MeasureSpec.AT_MOST),
            )
        }
    }.apply {
        orientation = LinearLayout.VERTICAL
        background = shape(paper, 28).also { shape -> palette?.let { shape.setStroke(dp(1), it.surfaceBorder, dp(4).toFloat(), dp(3).toFloat()) } }
        setPadding(0, dp(10), 0, 0)
        elevation = dp(12).toFloat()
        outlineAmbientShadowColor = palette?.shadowColor ?: 0x24583426
        outlineSpotShadowColor = palette?.shadowColor ?: 0x24583426
    }

    private val handleView = View(context).apply {
        background = shape(handleColor, 2)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    private val heading = LinearLayout(context).apply {
        tag = "mint-heading"
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(22), dp(2), dp(14), dp(10))
    }

    private val headerDivider = View(context).apply {
        setBackgroundColor(hairline)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    init {
        root.addView(
            handleView,
            LinearLayout.LayoutParams(dp(38), dp(4)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = dp(8)
            },
        )
        val titleColumn = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
        }
        val titleRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        if (title.isNotEmpty()) {
            titleRow.addView(
                View(context).apply {
                    background = shape(surfaceDotColor(surface), 4)
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                },
                LinearLayout.LayoutParams(dp(8), dp(8)).apply { marginEnd = dp(8) },
            )
        }
        titleRow.addView(
            text(title, 19, ink, true).apply {
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            },
            LinearLayout.LayoutParams(0, -2, 1f),
        )
        titleColumn.addView(titleRow, LinearLayout.LayoutParams(-1, -2))
        if (subtitle.isNotEmpty()) {
            titleColumn.addView(
                text(subtitle, 13, muted).apply {
                    setPadding(if (title.isNotEmpty()) dp(16) else 0, dp(3), 0, 0)
                },
                LinearLayout.LayoutParams(-1, -2),
            )
        }
        heading.addView(titleColumn, LinearLayout.LayoutParams(0, -2, 1f))
        heading.addView(
            closePillButton().apply { setOnClickListener { dismiss() } },
            LinearLayout.LayoutParams(-2, dp(48)).apply { marginStart = dp(10) },
        )
        root.addView(heading, LinearLayout.LayoutParams(-1, -2))
        if (title.isEmpty()) headerDivider.visibility = View.GONE
        root.addView(
            headerDivider,
            LinearLayout.LayoutParams(-1, dp(1).coerceAtLeast(1)).apply {
                marginStart = dp(22)
                marginEnd = dp(22)
            },
        )
        val scroll = ScrollView(context).apply {
            isFillViewport = false
            isVerticalScrollBarEnabled = false
            addView(content)
        }
        root.addView(scroll, LinearLayout.LayoutParams(-1, -2, 1f))
        root.setOnApplyWindowInsetsListener { _, insets ->
            if (embedded != null) return@setOnApplyWindowInsetsListener insets
            val next = insets.getInsets(WindowInsets.Type.ime()).bottom
            if (next != keyboardInset) {
                keyboardInset = next
                root.requestLayout()
            }
            insets
        }
        dialog.setContentView(root)
        dialog.window?.apply {
            setBackgroundDrawableResource(android.R.color.transparent)
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            setDimAmount(.36f)
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        }
    }

    fun paymentOverlay(header: View, notice: View) {
        heading.removeAllViews()
        heading.setPadding(0, 0, 0, 0)
        heading.addView(header, LinearLayout.LayoutParams(-1, -2))
        headerDivider.visibility = View.GONE
        handleView.layoutParams = (handleView.layoutParams as LinearLayout.LayoutParams).apply {
            width = dp(42)
            height = dp(4)
            bottomMargin = dp(5)
        }
        root.setPadding(0, dp(7), 0, 0)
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
    override fun fixedActions(vararg actions: View) {
        root.addView(
            View(context).apply {
                setBackgroundColor(hairline)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            },
            LinearLayout.LayoutParams(-1, dp(1).coerceAtLeast(1)),
        )
        val footer = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(22), dp(10), dp(22), dp(18))
        }
        actions.forEachIndexed { index, action ->
            (action.parent as? ViewGroup)?.removeView(action)
            footer.addView(
                action,
                LinearLayout.LayoutParams(0, dp(48), 1f).apply {
                    if (index > 0) marginStart = dp(10)
                },
            )
        }
        root.addView(footer, LinearLayout.LayoutParams(-1, -2))
    }

    override fun dismiss() {
        embedded?.dismiss() ?: dialog.dismiss()
    }

    override fun onPageDismiss(listener: () -> Unit) {
        embeddedDismiss = listener
    }

    override fun showEmbedded(activity: MainActivity, origin: RectF?, originRadius: Float?, pageTag: String) {
        (root.parent as? ViewGroup)?.removeView(root)
        root.tag = pageTag
        handleView.layoutParams = (handleView.layoutParams as LinearLayout.LayoutParams).apply {
            width = dp(34)
            height = dp(4)
            bottomMargin = dp(6)
        }
        val corner = dp(28).toFloat()
        (root.background as GradientDrawable).cornerRadii = floatArrayOf(corner, corner, corner, corner, 0f, 0f, 0f, 0f)
        root.setOnApplyWindowInsetsListener(null)
        embedded = EmbeddedModelPage(
            activity = activity,
            page = root,
            origin = origin,
            originRadius = originRadius,
            surfaceColor = paper,
            scrimColor = scrimColor,
        ) {
            embedded = null
            embeddedDismiss?.invoke()
        }
        activity.modelPage = embedded
        embedded!!.show()
    }

    override fun dp(value: Int) = (value * context.resources.displayMetrics.density).toInt()

    private fun shape(color: Int, radius: Int = 12, border: Int? = null) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
        border?.let { setStroke(dp(1).coerceAtLeast(1), it) }
    }

    override fun text(value: String, size: Int, color: Int, bold: Boolean) = TextView(context).apply {
        text = value
        textSize = size.toFloat()
        setTextColor(color)
        if (bold) setTypeface(typeface, Typeface.BOLD)
        setLineSpacing(dp(3).toFloat(), 1f)
    }

    override fun label(value: String, parent: LinearLayout) {
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(14), 0, dp(7))
            addView(
                View(context).apply {
                    background = shape(0xFFFA6552.toInt(), 2)
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                },
                LinearLayout.LayoutParams(dp(3), dp(12)).apply { marginEnd = dp(7) },
            )
            addView(text(value, 13, secondaryInk, true))
        }
        parent.addView(row, LinearLayout.LayoutParams(-1, -2))
    }

    override fun card(tone: PanelTone, parent: LinearLayout, block: LinearLayout.() -> Unit): LinearLayout {
        val box = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(13), dp(16), dp(13))
            background = if (palette != null && tone == PanelTone.PEACH) shape(palette.bookSelectedBg, 20, palette.surfaceBorder) else cardBackground(tone)
        }
        box.block()
        parent.addView(box, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })
        return box
    }

    override fun badge(value: String, tone: PanelTone): TextView {
        val (bg, inkColor, edge) = badgeColors(tone)
        return TextView(context).apply {
            text = value
            textSize = 12f
            setTextColor(inkColor)
            setTypeface(typeface, Typeface.BOLD)
            setSingleLine(true)
            setPadding(dp(10), dp(4), dp(10), dp(4))
            background = shape(bg, 99, edge)
        }
    }

    override fun badgeRow(items: List<Pair<String, PanelTone>>, parent: LinearLayout) {
        if (items.isEmpty()) return
        val hGap = dp(6)
        val vGap = dp(6)
        val flow = object : ViewGroup(context) {
            override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
                val maxWidth = MeasureSpec.getSize(widthMeasureSpec)
                val childWidthSpec = if (MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.UNSPECIFIED) {
                    MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                } else {
                    MeasureSpec.makeMeasureSpec(maxWidth, MeasureSpec.AT_MOST)
                }
                val childHeightSpec = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
                var x = 0
                var y = 0
                var lineHeight = 0
                var usedWidth = 0
                for (i in 0 until childCount) {
                    val child = getChildAt(i)
                    child.measure(childWidthSpec, childHeightSpec)
                    val w = child.measuredWidth
                    val h = child.measuredHeight
                    if (x > 0 && maxWidth > 0 && x + w > maxWidth) {
                        x = 0
                        y += lineHeight + vGap
                        lineHeight = 0
                    }
                    x += w + hGap
                    lineHeight = maxOf(lineHeight, h)
                    usedWidth = maxOf(usedWidth, x - hGap)
                }
                val totalHeight = y + lineHeight
                val finalWidth = if (MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.EXACTLY) maxWidth else usedWidth
                setMeasuredDimension(finalWidth, totalHeight)
            }

            override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
                val maxWidth = r - l
                var x = 0
                var y = 0
                var lineHeight = 0
                for (i in 0 until childCount) {
                    val child = getChildAt(i)
                    val w = child.measuredWidth
                    val h = child.measuredHeight
                    if (x > 0 && x + w > maxWidth) {
                        x = 0
                        y += lineHeight + vGap
                        lineHeight = 0
                    }
                    child.layout(x, y, x + w, y + h)
                    x += w + hGap
                    lineHeight = maxOf(lineHeight, h)
                }
            }
        }
        items.forEach { (label, tone) -> flow.addView(badge(label, tone)) }
        parent.addView(
            flow,
            LinearLayout.LayoutParams(-1, -2).apply {
                topMargin = dp(4)
                bottomMargin = dp(2)
            },
        )
    }

    override fun optionRow(value: String, selected: Boolean, parent: LinearLayout, click: () -> Unit): Button {
        val rowBg = if (selected) {
            shape(palette?.bookSelectedBg ?: 0xFFFFF0EA.toInt(), 18, palette?.bookSelectedBorder ?: 0x52FA765C)
        } else {
            shape(paper, 18, 0x1832231C)
        }
        val trailingColor = if (selected) (palette?.bookSelectedInk ?: 0xFFD94F35.toInt()) else muted
        return Button(context).apply {
            text = value
            textSize = 14f
            isAllCaps = false
            gravity = Gravity.START or Gravity.CENTER_VERTICAL
            minHeight = dp(50)
            minimumHeight = dp(50)
            setPadding(dp(16), dp(12), dp(14), dp(12))
            setTextColor(if (selected) (palette?.bookSelectedInk ?: 0xFFD94F35.toInt()) else ink)
            setTypeface(typeface, Typeface.BOLD)
            background = RippleDrawable(ColorStateList.valueOf(0x20FA6552), rowBg, shape(Color.WHITE, 18))
            backgroundTintList = null
            stateListAnimator = null
            compoundDrawablePadding = dp(10)
            setCompoundDrawablesRelativeWithIntrinsicBounds(null, null, trailingGlyphDrawable(selected, trailingColor), null)
            setOnClickListener { click() }
            parent.addView(this, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })
        }
    }

    override fun button(value: String, primary: Boolean) = Button(context).apply {
        text = value
        textSize = if (primary) 15f else 14f
        setTypeface(typeface, Typeface.BOLD)
        isAllCaps = false
        minHeight = dp(48)
        minimumHeight = dp(48)
        setPadding(dp(16), dp(10), dp(16), dp(10))
        setTextColor(if (primary) Color.WHITE else secondaryInk)
        val bg = if (primary) {
            GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                intArrayOf(palette?.selectedCatStart ?: 0xffffa062.toInt(), palette?.selectedCatEnd ?: 0xfffa6552.toInt()),
            ).apply { cornerRadius = dp(24).toFloat() }
        } else {
            shape(pale, 24)
        }
        background = RippleDrawable(
            ColorStateList.valueOf(palette?.rippleColor ?: 0x22fa6552),
            bg,
            shape(Color.WHITE, 24),
        )
        backgroundTintList = null
        stateListAnimator = null
        if (primary) {
            elevation = dp(3).toFloat()
            outlineAmbientShadowColor = palette?.shadowColor ?: 0x55FA6552
            outlineSpotShadowColor = palette?.shadowColor ?: 0x55FA6552
        }
    }

    override fun action(value: String, primary: Boolean, click: () -> Unit): Button = button(value, primary).apply {
        content.addView(this, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) })
        setOnClickListener { click() }
    }

    override fun show() {
        dialog.show()
        dialog.window?.apply {
            setGravity(Gravity.BOTTOM)
            val width = minOf(context.resources.displayMetrics.widthPixels - dp(16), dp(480))
            setLayout(width, WindowManager.LayoutParams.WRAP_CONTENT)
            attributes = attributes.apply { y = dp(12) }
            decorView.post {
                val max = (context.resources.displayMetrics.heightPixels * .88f).toInt()
                if (decorView.height > max) setLayout(width, max)
            }
        }
    }

    private fun closePillButton() = Button(context).apply {
        text = "关闭"
        textSize = 13f
        isAllCaps = false
        setTypeface(typeface, Typeface.BOLD)
        setTextColor(secondaryInk)
        minHeight = dp(48)
        minimumHeight = dp(48)
        minWidth = dp(56)
        minimumWidth = dp(56)
        setPadding(dp(14), 0, dp(14), 0)
        val pillInset = InsetDrawable(shape(pale, 18), dp(2), dp(7), dp(2), dp(7))
        val pillMask = InsetDrawable(shape(Color.WHITE, 18), dp(2), dp(7), dp(2), dp(7))
        background = RippleDrawable(ColorStateList.valueOf(0x1FFA6552), pillInset, pillMask)
        backgroundTintList = null
        stateListAnimator = null
    }

    private fun surfaceDotColor(id: NativePanelId): Int = when (id) {
        NativePanelId.ABOUT, NativePanelId.DISABLE_RECOGNITION, NativePanelId.WECHAT_RECOGNITION -> 0xFFFA6552.toInt()
        NativePanelId.PRIVACY -> 0xFF2F69A6.toInt()
        NativePanelId.DIAGNOSTICS, NativePanelId.SHAKE_STATUS -> 0xFF237855.toInt()
        NativePanelId.LICENSES, NativePanelId.OFFLINE_NOTICE -> 0xFF6C48A3.toInt()
        NativePanelId.CSV_IMPORT -> 0xFF965F14.toInt()
        NativePanelId.DEBUG_CONNECTION -> 0xFFF25A55.toInt()
    }

    private fun cardBackground(tone: PanelTone): Drawable = when (tone) {
        PanelTone.WELL -> shape(pale, 20, 0x0F32231C)
        PanelTone.SURFACE -> shape(paper, 20, 0x1432231C)
        PanelTone.PEACH -> GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(0xFFFFF5E6.toInt(), 0xFFFFEAE8.toInt()),
        ).apply {
            cornerRadius = dp(20).toFloat()
            setStroke(dp(1).coerceAtLeast(1), 0x2EFA765C)
        }
        PanelTone.MINT -> shape(0xFFEFFAF5.toInt(), 20, 0x3658B98E)
        PanelTone.SKY -> shape(0xFFF0F7FF.toInt(), 20, 0x3872A9E8)
        PanelTone.BUTTER -> shape(0xFFFFF8E6.toInt(), 20, 0x42EBBC5C)
        PanelTone.LAVENDER -> shape(0xFFF6F1FF.toInt(), 20, 0x38A486DA)
        PanelTone.DANGER -> shape(0xFFFFF2F1.toInt(), 20, 0x3DF25A55)
    }

    private fun badgeColors(tone: PanelTone): Triple<Int, Int, Int?> = when (tone) {
        PanelTone.WELL -> Triple(pale, secondaryInk, 0x1232231C)
        PanelTone.SURFACE -> Triple(paper, secondaryInk, 0x1832231C)
        PanelTone.PEACH -> Triple(palette?.bookSelectedBg ?: 0xFFFFE4DE.toInt(), palette?.bookSelectedInk ?: 0xFFC84B36.toInt(), palette?.bookSelectedBorder ?: 0x45EB8A78)
        PanelTone.MINT -> Triple(0xFFDCF5EA.toInt(), 0xFF237855.toInt(), 0x4558B98E)
        PanelTone.SKY -> Triple(0xFFE0EFFF.toInt(), 0xFF2F69A6.toInt(), 0x4572A9E8)
        PanelTone.BUTTER -> Triple(0xFFFFF0C7.toInt(), 0xFF965F14.toInt(), 0x52EBBC5C)
        PanelTone.LAVENDER -> Triple(0xFFEFE6FF.toInt(), 0xFF6C48A3.toInt(), 0x45A486DA)
        PanelTone.DANGER -> Triple(0xFFFFEAE9.toInt(), 0xFFCC3833.toInt(), 0x45F25A55)
    }

    private fun trailingGlyphDrawable(selected: Boolean, color: Int): Drawable {
        val size = dp(14)
        val stroke = dp(2).coerceAtLeast(2).toFloat()
        return object : Drawable() {
            private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                this.color = color
                style = Paint.Style.STROKE
                strokeWidth = stroke
                strokeCap = Paint.Cap.ROUND
                strokeJoin = Paint.Join.ROUND
            }
            private val path = Path()

            override fun getIntrinsicWidth() = size
            override fun getIntrinsicHeight() = size

            override fun draw(canvas: Canvas) {
                val b = bounds
                val w = b.width().toFloat()
                val h = b.height().toFloat()
                path.reset()
                if (selected) {
                    path.moveTo(b.left + w * .18f, b.top + h * .52f)
                    path.lineTo(b.left + w * .42f, b.top + h * .76f)
                    path.lineTo(b.left + w * .84f, b.top + h * .26f)
                } else {
                    path.moveTo(b.left + w * .34f, b.top + h * .22f)
                    path.lineTo(b.left + w * .68f, b.top + h * .50f)
                    path.lineTo(b.left + w * .34f, b.top + h * .78f)
                }
                canvas.drawPath(path, paint)
            }

            override fun setAlpha(alpha: Int) {
                paint.alpha = alpha
            }

            override fun setColorFilter(colorFilter: ColorFilter?) {
                paint.colorFilter = colorFilter
            }

            @Deprecated("Deprecated in Java")
            override fun getOpacity() = PixelFormat.TRANSLUCENT
        }
    }
}
