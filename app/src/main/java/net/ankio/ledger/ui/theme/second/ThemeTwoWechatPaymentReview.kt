package net.ankio.ledger.ui.theme.second

import android.app.AlertDialog
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.text.InputFilter
import android.text.InputType
import android.text.Spannable
import android.text.SpannableString
import android.text.TextUtils
import android.text.style.RelativeSizeSpan
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.Switch
import android.widget.TextView
import net.ankio.ledger.R
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.MerchantNames
import net.ankio.ledger.data.SubcategoryCatalog
import net.ankio.ledger.ledger
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

internal data class WechatPaymentEdits(
    val cents: Long,
    val category: String,
    val note: String,
    val remember: Boolean,
    val subCategory: String = "",
)

internal class ThemeTwoWechatPaymentReview(
    service: Context,
    private val record: LedgerRecord,
    private val categories: List<String>,
    private val subcategoriesByParent: Map<String, List<String>> = emptyMap(),
    private val onConfirm: (WechatPaymentEdits) -> Unit,
    private val onIgnore: () -> Unit,
    onDismiss: () -> Unit,
) {
    private val appearance = net.ankio.ledger.ui.theme.AppAppearance.current(service)
    private val isThemeThree = appearance.id == "theme-3"
    private val milk = appearance.capsulePalette.takeIf { appearance.id in net.ankio.ledger.ui.objectSkinReviewAndLockIds }
    private val context = ContextThemeWrapper(
        service,
        appearance.windowStyle,
    )
    private val iconBook = context.ledger.store.databaseName
    private val panel = ThemeTwoPanel(context, "", "", palette = milk)
    private val warmInk = milk?.bookSelectedInk ?: if (isThemeThree) 0xff0e7490.toInt() else 0xffd94f35.toInt()
    private val muted = milk?.muted ?: if (isThemeThree) 0xff668792.toInt() else 0xff8c8079.toInt()
    private val expense = milk?.expenseInk ?: if (isThemeThree) 0xff1593a8.toInt() else 0xffea5e44.toInt()
    private val line = milk?.divider ?: if (isThemeThree) 0xffd8ecef.toInt() else 0xfff0eae5.toInt()
    private val warmTones = milk?.let { intArrayOf(it.selectedCatStart, it.selectedCatEnd) } ?: if (isThemeThree) intArrayOf(0xff4ad2cf.toInt(), 0xff168ca3.toInt()) else intArrayOf(0xffffa062.toInt(), 0xfffa6552.toInt())
    private val softTintBg = milk?.bookSelectedBg ?: if (isThemeThree) 0xffdff7fa.toInt() else 0xfffff0ea.toInt()
    private val softTintEdge = milk?.bookSelectedBorder ?: if (isThemeThree) 0xff26aec0.toInt() else 0xfffa7a5c.toInt()
    private val wellSurface = milk?.wellBg ?: if (isThemeThree) 0xffe6f4f7.toInt() else 0xfff7f4f1.toInt()
    private val rememberAvailable = MerchantNames.key(record.bill.merchant) != null
    private var cents = requireNotNull(record.bill.amountCents)
    private var category = record.bill.category
    private var subCategory = SubcategoryCatalog.sanitizeOptional(record.subCategory)
    private var note = record.note
    private var child: AlertDialog? = null
    private var working = false
    private val cards = mutableMapOf<String, Pair<LinearLayout, TextView>>()
    private val shortcuts = HorizontalScrollView(context).apply { isHorizontalScrollBarEnabled = false }
    private val subShortcuts = HorizontalScrollView(context).apply { isHorizontalScrollBarEnabled = false }
    private val amount = panel.text("", 30, expense, true)
    private val noteValue = panel.text("", 14, muted)
    private val reminder = panel.text("", 15)
    private val remember = Switch(context).apply {
        minHeight = dp(48)
        switchMinWidth = dp(48)
        splitTrack = false
        trackDrawable = shape(Color.WHITE, 14).apply {
            setSize(dp(48), dp(24))
            setPadding(dp(3), dp(2), dp(3), dp(2))
        }
        trackTintList = states(warmTones[1], if (isThemeThree) 0xffcbd5e1.toInt() else 0xffe5ddd7.toInt())
        thumbDrawable = InsetDrawable(shape(Color.WHITE, 12, if (isThemeThree) 0xffcbd5e1.toInt() else 0xffe8dfd9.toInt()).apply {
            setSize(dp(20), dp(20))
        }, 0, dp(2), 0, dp(2))
    }
    private val notice = panel.text("不扣减资产余额", 13, warmInk).apply {
        gravity = Gravity.CENTER
        setPadding(dp(14), dp(4), dp(14), dp(4))
        background = shape(softTintBg, 22)
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
    }
    private val confirm = panel.button("确认入账", true).apply {
        textSize = 19f
        setTypeface(typeface, Typeface.BOLD)
        background = ripple(GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, warmTones).apply {
            cornerRadius = dp(26).toFloat()
        }, 26)
        elevation = dp(3).toFloat()
        outlineAmbientShadowColor = warmTones[1]
        outlineSpotShadowColor = warmTones[1]
        setOnClickListener {
            if (!working) onConfirm(WechatPaymentEdits(cents, category, note, remember.isChecked, subCategory))
        }
    }

    init {
        val footerNote = FrameLayout(context).apply {
            setPadding(dp(20), dp(4), dp(20), dp(2))
            addView(notice, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
        }
        panel.paymentOverlay(header(), footerNote)
        panel.dialog.setOnDismissListener { child?.dismiss(); onDismiss() }
        add(summary(), bottom = 12)
        add(row(panel.text("智能匹配分类", 17, panel.ink, true), action("全部 ›") { chooseCategory() }))
        add(shortcuts, bottom = 8)
        add(subShortcuts, bottom = 12)
        divider()
        add(row(panel.text("账单备注", 16), noteValue.apply {
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
        }).apply { setOnClickListener { editNote() } })
        divider()
        if (rememberAvailable) {
            add(row(reminder, remember).apply { setOnClickListener { remember.isChecked = !remember.isChecked } })
            divider()
        }
        panel.fixedActions(confirm)
        renderAmount()
        renderNote()
        renderCategory()
    }

    fun show() = panel.showPaymentOverlay()
    fun dismiss() = panel.dismiss()

    fun setWorking(value: Boolean) {
        working = value
        confirm.isEnabled = !value
    }

    fun showError(message: String) {
        setWorking(false)
        notice.text = message
        notice.setTextColor(milk?.undoInk ?: 0xffea5e44.toInt())
    }

    private fun header(): View {
        val title = panel.text("微信支付自动识别", 17, panel.ink, true)
        val time = SimpleDateFormat("HH:mm", Locale.ROOT).format(Date(record.capture.receivedAt))
        val badge = panel.text(if (System.currentTimeMillis() - record.capture.receivedAt < 60_000) "刚刚 · $time" else time,
            10, 0xff237855.toInt()).apply {
            background = shape(0xffdcf5ea.toInt(), 6)
            setPadding(dp(5), dp(3), dp(5), dp(3))
            setSingleLine(true)
        }
        val titleGroup = object : LinearLayout(context) {
            override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
                title.measure(0, 0)
                badge.measure(0, 0)
                val inline = title.measuredWidth + badge.measuredWidth + dp(5) <= MeasureSpec.getSize(widthMeasureSpec)
                orientation = if (inline) HORIZONTAL else VERTICAL
                (badge.layoutParams as LayoutParams).leftMargin = if (inline) dp(5) else 0
                super.onMeasure(widthMeasureSpec, heightMeasureSpec)
            }
        }.apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(title, LinearLayout.LayoutParams(-2, -2))
            addView(badge, LinearLayout.LayoutParams(-2, -2))
        }
        return LinearLayout(context).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), 0, dp(5), 0)
            addView(ImageView(context).apply {
                setImageResource(R.drawable.ic_wechat_payment)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(dp(25), dp(25)).apply { marginEnd = dp(7) })
            addView(titleGroup, LinearLayout.LayoutParams(0, -2, 1f))
            addView(action("忽略此笔") { if (!working) onIgnore() })
            addView(FrameLayout(context).apply {
                contentDescription = "关闭"
                setOnClickListener { dismiss() }
                addView(panel.text("×", 21, (milk?.inkSecondary ?: 0xff5e534d.toInt())).apply {
                    includeFontPadding = false
                    gravity = Gravity.CENTER
                    background = shape(milk?.wellBg ?: 0xfff7f4f1.toInt(), 14)
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                }, FrameLayout.LayoutParams(dp(26), dp(26), Gravity.CENTER))
            }, LinearLayout.LayoutParams(dp(48), dp(48)))
        }
    }

    private fun summary(): View {
        val details = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            addView(panel.text(record.bill.merchant, 20, panel.ink, true).apply {
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            })
            addView(panel.text("微信支付 · 支出", 14, (milk?.inkSecondary ?: 0xff5e534d.toInt())))
        }
        val stacked = context.resources.configuration.fontScale >= 1.25f
        return LinearLayout(context).apply {
            orientation = if (stacked) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(15), dp(11), dp(15), dp(11))
            background = shape(milk?.surface ?: 0xfff9f6f3.toInt(), 17)
            addView(details, if (stacked) LinearLayout.LayoutParams(-1, -2) else LinearLayout.LayoutParams(0, -2, 1f))
            addView(amount.apply {
                gravity = Gravity.END or Gravity.CENTER_VERTICAL
                minHeight = dp(48)
                setPadding(dp(4), 0, 0, 0)
                setOnClickListener { editAmount() }
            }, LinearLayout.LayoutParams(if (stacked) -1 else -2, -2))
        }
    }

    private fun action(label: String, click: () -> Unit) = panel.button(label).apply {
        textSize = 13f
        minimumWidth = dp(48)
        minWidth = dp(48)
        setPadding(dp(4), 0, dp(4), 0)
        setTextColor(muted)
        background = ripple(shape(Color.TRANSPARENT, 10), 10)
        setOnClickListener { click() }
    }

    private fun row(label: View, trailing: View) = LinearLayout(context).apply {
        minimumHeight = dp(48)
        gravity = Gravity.CENTER_VERTICAL
        addView(label, LinearLayout.LayoutParams(0, -2, 1f))
        val isNote = trailing === noteValue
        addView(trailing, LinearLayout.LayoutParams(if (isNote) 0 else -2, -2, if (isNote) 1f else 0f))
    }

    private fun add(view: View, bottom: Int = 0) {
        panel.content.addView(view, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(bottom) })
    }

    private fun divider() = add(View(context).apply {
        setBackgroundColor(line)
        minimumHeight = dp(1)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    })

    private fun rebuildCategoryCards() {
        cards.clear()
        shortcuts.removeAllViews()
        val row = LinearLayout(context)
        val mainCards = listOf("餐饮", "购物", "娱乐", "日用")
        val slots = if (category in mainCards) mainCards else listOf(category) + mainCards.take(3)
        val width = ((context.resources.displayMetrics.widthPixels - dp(32 + 3 * 7)) / 4)
            .coerceAtLeast(dp(if (context.resources.configuration.fontScale >= 1.25f) 94 else 74))
        for ((index, name) in slots.withIndex()) {
            val label = panel.text(name, 14, panel.ink, true).apply {
                gravity = Gravity.CENTER
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            }
            val card = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                minimumHeight = dp(99)
                setPadding(dp(4), dp(9), dp(4), dp(7))
                addView(ImageView(context).apply {
                    background = shape(Color.TRANSPARENT, 30)
                    clipToOutline = true
                    val padding = dp(4)
                    setPadding(padding, padding, padding, padding)
                    scaleType = ImageView.ScaleType.FIT_CENTER
                    setImageDrawable(context.ledger.categoryIcons.drawable(iconBook, Direction.EXPENSE, name))
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                }, LinearLayout.LayoutParams(dp(53), dp(53)))
                addView(label, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(5) })
                setOnClickListener {
                    if (category != name) {
                        category = name
                        subCategory = ""
                    }
                    renderCategory()
                }
            }
            cards[name] = card to label
            row.addView(card, LinearLayout.LayoutParams(width, -1).apply { if (index > 0) marginStart = dp(7) })
        }
        shortcuts.addView(row)
    }

    private fun renderSubCategoryStrip() {
        subShortcuts.removeAllViews()
        val subs = subcategoriesByParent[category].orEmpty()
        if (subs.isEmpty()) {
            subShortcuts.visibility = View.GONE
            return
        }
        subShortcuts.visibility = View.VISIBLE
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val options = listOf("" to "不选直入大类") + subs.map { it to it }
        options.forEachIndexed { idx, (subVal, subText) ->
            val selected = subCategory == subVal
            val pill = panel.text(subText, 12, if (selected && subVal.isNotEmpty()) warmInk else panel.ink, selected).apply {
                setSingleLine(true)
                gravity = Gravity.CENTER
                minimumHeight = dp(29)
                setPadding(dp(11), dp(4), dp(11), dp(4))
                background = ripple(
                    shape(
                        color = if (selected) softTintBg else wellSurface,
                        radius = 999,
                        stroke = if (selected) softTintEdge else line,
                        weight = 1,
                    ),
                    999,
                )
                setOnClickListener {
                    subCategory = subVal
                    renderCategory()
                }
            }
            row.addView(pill, LinearLayout.LayoutParams(-2, -2).apply { if (idx > 0) marginStart = dp(7) })
        }
        subShortcuts.addView(row)
    }

    private fun renderCategory() {
        if (category !in cards) rebuildCategoryCards()
        cards.forEach { (name, views) ->
            val (card, label) = views
            val selected = name == category
            card.isSelected = selected
            card.background = ripple(shape(if (selected) softTintBg else Color.WHITE, 16,
                if (selected) softTintEdge else line, if (selected) 2 else 1), 16)
            label.text = if (selected) "$name ✓" else name
            label.setTextColor(if (selected) warmInk else panel.ink)
        }
        renderSubCategoryStrip()
        if (rememberAvailable) {
            val fullCategory = if (subCategory.isNotEmpty()) "$category · $subCategory" else category
            reminder.text = "记住该商户默认归入「$fullCategory」"
            remember.contentDescription = reminder.text
        }
    }

    private fun renderAmount() {
        val formatted = "-¥${Money.format(cents)}"
        amount.text = withPencil(formatted, .52f)
        amount.contentDescription = "修改金额，$formatted"
    }

    private fun renderNote() {
        noteValue.text = withPencil(note.ifBlank { "添加备注" })
    }

    private fun withPencil(value: String, scale: Float = .70f) = SpannableString("$value  ✎").apply {
        setSpan(RelativeSizeSpan(scale), length - 1, length, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
    }

    private fun chooseCategory() {
        val picker = AlertDialog.Builder(context).setTitle("选择支出分类")
            .setSingleChoiceItems(categories.toTypedArray(), categories.indexOf(category)) { dialog, index ->
                if (category != categories[index]) {
                    category = categories[index]
                    subCategory = ""
                }
                renderCategory()
                dialog.dismiss()
            }.setNegativeButton("取消", null).create()
        openChild(picker, false)
    }

    private fun editAmount() = edit("修改金额", Money.format(cents), true) { input ->
        val value = Money.parseCents(input)
        if (value == null || value <= 0) "请输入大于零的有效金额"
        else { cents = value; renderAmount(); null }
    }

    private fun editNote() = edit("账单备注", note, false) { input ->
        note = input.trim()
        renderNote()
        null
    }

    private fun edit(title: String, initial: String, decimal: Boolean, save: (String) -> String?) {
        val input = object : EditText(context) {
            private var requestedIme = false
            override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
                super.onWindowFocusChanged(hasWindowFocus)
                if (hasWindowFocus && !requestedIme) {
                    requestedIme = true
                    requestFocus()
                    windowInsetsController?.show(WindowInsets.Type.ime())
                }
            }
        }.apply {
            setText(initial)
            inputType = if (decimal) InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            setSingleLine(true)
            filters = arrayOf(InputFilter.LengthFilter(if (decimal) 18 else 500))
            setSelection(text.length)
            setSelectAllOnFocus(decimal)
        }
        val errorLabel = panel.text("", 13, 0xffcc3833.toInt()).apply {
            visibility = View.GONE
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        val form = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(7), dp(24), dp(4))
            addView(input, LinearLayout.LayoutParams(-1, -2))
            addView(errorLabel, LinearLayout.LayoutParams(-1, -2))
        }
        val editor = AlertDialog.Builder(context).setTitle(title).setView(form)
            .setNegativeButton("取消", null).setPositiveButton("完成", null).create()
        input.requestFocus()
        openChild(editor, true)
        editor.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val error = save(input.text.toString())
            if (error == null) editor.dismiss()
            else { errorLabel.text = error; errorLabel.visibility = View.VISIBLE }
        }
    }

    private fun openChild(dialog: AlertDialog, keyboard: Boolean) {
        dialog.window?.apply {
            setType(WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY)
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or
                (if (keyboard) WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE
                 else WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN))
        }
        child = dialog
        dialog.setOnDismissListener { if (child === dialog) child = null }
        dialog.show()
    }

    private fun dp(value: Int) = panel.dp(value)

    private fun shape(color: Int, radius: Int, stroke: Int? = null, weight: Int = 1) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
        stroke?.let { setStroke(dp(weight), it) }
    }

    private fun ripple(background: Drawable, radius: Int) = RippleDrawable(
        ColorStateList.valueOf(0x22fa6552), background, shape(Color.WHITE, radius),
    )

    private fun states(on: Int, off: Int) = ColorStateList(
        arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(on, off),
    )
}
