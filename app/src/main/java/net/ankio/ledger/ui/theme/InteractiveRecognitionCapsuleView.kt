package net.ankio.ledger.ui.theme

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.text.SpannableString
import android.text.Spanned
import android.text.TextUtils
import android.text.style.ForegroundColorSpan
import android.text.style.RelativeSizeSpan
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.isNotEmpty
import net.ankio.ledger.capture.InteractiveCapsuleData
import net.ankio.ledger.capture.InteractiveCapsuleModel
import net.ankio.ledger.capture.InteractiveCapsulePalette
import net.ankio.ledger.core.Direction

@SuppressLint("ViewConstructor")
internal class InteractiveRecognitionCapsuleView(
    context: Context,
    private val palette: InteractiveCapsulePalette,
    initialData: InteractiveCapsuleData,
    private val merchantIconBitmap: Bitmap?,
    private val categoryIconProvider: (Direction, String) -> Drawable?,
    private val onExpandRequested: () -> Unit,
    private val onCollapseRequested: () -> Unit,
    private val onOutsideTouch: () -> Unit,
    private val onUserInteraction: () -> Unit,
    private val onSelectCategory: (String) -> Unit,
    private val onSelectSubCategory: (String) -> Unit = {},
    private val onSelectBook: (String?) -> Unit,
    private val onToggleReimburse: () -> Unit,
    private val onUndo: () -> Unit,
    private val onOpenDetails: () -> Unit,
) : FrameLayout(context) {
    private val density = context.resources.displayMetrics.density
    private var data: InteractiveCapsuleData = initialData
    var isExpanded: Boolean = false
        private set

    private val collapsedIconBox = FrameLayout(context)
    private val collapsedIconContainer = FrameLayout(context)
    private val collapsedMerchantText = TextView(context)
    private val collapsedAmountText = TextView(context)
    private val collapsedCategoryPill = TextView(context)
    private val collapsedTimerBar = View(context)
    private val collapsedView: FrameLayout

    private var expandedCard: TicketStubCardLayout? = null
    private var expandedIconContainer: FrameLayout? = null
    private var expandedMerchantText: TextView? = null
    private var expandedSubText: TextView? = null
    private var expandedAmountText: TextView? = null
    private var categoryScrollRow: HorizontalScrollView? = null
    private var subCategoryScrollRow: HorizontalScrollView? = null
    private var subCategoryStrip: LinearLayout? = null
    private val categoryTiles = linkedMapOf<String, StickerTileRefs>()
    private val bookChips = linkedMapOf<String?, TextView>()
    private var bentoStripRow: LinearLayout? = null
    private var bentoSpacer: View? = null
    private var bookToggleButton: TextView? = null
    private var bookDrawerScroll: HorizontalScrollView? = null
    private var bookDrawerExpanded: Boolean = false
    private var reimburseButton: TextView? = null
    private var statusHintText: TextView? = null
    private var undoButton: TextView? = null
    private var hasEditedSaved = false

    private data class StickerTileRefs(
        val tile: FrameLayout,
        val badge: View,
        val label: TextView,
    )

    init {
        clipChildren = false
        clipToPadding = false
        collapsedView = buildCollapsedView()
        addView(collapsedView, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL))
        render(initialData)
    }

    override fun onDetachedFromWindow() {
        stopCollapsedCountdown()
        super.onDetachedFromWindow()
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (isExpanded && (ev.actionMasked == MotionEvent.ACTION_DOWN ||
                ev.actionMasked == MotionEvent.ACTION_MOVE ||
                ev.actionMasked == MotionEvent.ACTION_UP)
        ) {
            onUserInteraction()
        }
        return super.dispatchTouchEvent(ev)
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (isExpanded && event.actionMasked == MotionEvent.ACTION_OUTSIDE) {
            onOutsideTouch()
            return false
        }
        return super.onTouchEvent(event)
    }

    override fun performClick(): Boolean {
        super.performClick()
        if (!isExpanded) {
            onExpandRequested()
        }
        return true
    }

    fun setExpanded(expanded: Boolean, animate: Boolean) {
        if (isExpanded == expanded) return
        isExpanded = expanded
        if (expanded) {
            stopCollapsedCountdown()
            hasEditedSaved = false
            bookDrawerExpanded = false
            val card = expandedCard ?: buildExpandedView().also {
                expandedCard = it
                addView(it, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
            }
            renderExpanded(data)
            collapsedView.visibility = View.GONE
            card.visibility = View.VISIBLE
            if (animate) {
                card.alpha = 0f
                card.scaleX = 0.96f
                card.scaleY = 0.94f
                card.pivotY = 0f
                card.animate()
                    .alpha(1f)
                    .scaleX(1f)
                    .scaleY(1f)
                    .setDuration(180)
                    .setInterpolator(PathInterpolator(0.2f, 0.8f, 0.2f, 1f))
                    .start()
            } else {
                card.alpha = 1f
                card.scaleX = 1f
                card.scaleY = 1f
            }
        } else {
            bookDrawerExpanded = false
            expandedCard?.visibility = View.GONE
            collapsedView.visibility = View.VISIBLE
            renderCollapsed(data)
        }
    }

    fun startCollapsedCountdown(durationMs: Long) {
        stopCollapsedCountdown()
        if (isExpanded || durationMs <= 0L) return
        collapsedTimerBar.scaleX = 1f
        collapsedTimerBar.post {
            if (isExpanded || !isAttachedToWindow) return@post
            collapsedTimerBar.pivotX = 0f
            collapsedTimerBar.animate()
                .scaleX(0f)
                .setDuration(durationMs)
                .setInterpolator(LinearInterpolator())
                .start()
        }
    }

    fun stopCollapsedCountdown() {
        collapsedTimerBar.animate().cancel()
    }

    fun markEditedSaved() {
        hasEditedSaved = true
        statusHintText?.text = "已更新 · 轻触收起 ▴"
    }

    fun setStatusHint(text: String) {
        hasEditedSaved = false
        statusHintText?.text = text
    }

    fun render(next: InteractiveCapsuleData) {
        data = next
        renderCollapsed(next)
        if (expandedCard != null) {
            renderExpanded(next)
        }
    }

    fun setUndoWorking(working: Boolean) {
        undoButton?.apply {
            isEnabled = !working
            alpha = if (working) 0.55f else 1f
        }
    }

    fun clearOwnedImages() {
        stopCollapsedCountdown()
        collapsedIconContainer.removeAllViews()
        expandedIconContainer?.removeAllViews()
    }

    private fun buildCollapsedView(): FrameLayout {
        val shell = FrameLayout(context).apply {
            minimumHeight = dp(44)
            background = ripple(pillShape(palette.surface, 1, palette.surfaceBorder), 999)
            elevation = dp(10).toFloat()
            outlineAmbientShadowColor = palette.shadowColor
            outlineSpotShadowColor = palette.shadowColor
            outlineProvider = ViewOutlineProvider.BACKGROUND
            clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            setOnClickListener {
                if (!isExpanded) onExpandRequested()
            }
        }

        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(44)
            setPadding(dp(7), dp(6), dp(8), dp(6))
        }

        collapsedIconBox.addView(collapsedIconContainer, LayoutParams(dp(30), dp(30)))
        collapsedIconBox.addView(
            CheckBadgeView(context, palette.okBadgeBg),
            LayoutParams(dp(12), dp(12), Gravity.BOTTOM or Gravity.END),
        )
        row.addView(collapsedIconBox, LinearLayout.LayoutParams(dp(30), dp(30)))

        collapsedMerchantText.apply {
            textSize = 13f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(palette.ink)
            setSingleLine(true)
            maxWidth = dp(116)
            ellipsize = TextUtils.TruncateAt.END
        }
        row.addView(
            collapsedMerchantText,
            LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(8) },
        )

        collapsedAmountText.apply {
            textSize = 14.5f
            setTypeface(typeface, Typeface.BOLD)
            fontFeatureSettings = "tnum"
            setSingleLine(true)
        }
        row.addView(
            collapsedAmountText,
            LinearLayout.LayoutParams(-2, -2).apply {
                marginStart = dp(7)
                marginEnd = dp(8)
            },
        )

        collapsedCategoryPill.apply {
            textSize = 11.5f
            setTypeface(typeface, Typeface.BOLD)
            setSingleLine(true)
            maxWidth = dp(136)
            ellipsize = TextUtils.TruncateAt.END
            gravity = Gravity.CENTER
            minHeight = dp(26)
            setPadding(dp(10), dp(4), dp(10), dp(4))
        }
        row.addView(collapsedCategoryPill, LinearLayout.LayoutParams(-2, -2))

        shell.addView(row, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT))

        val timerTrack = FrameLayout(context).apply {
            setBackgroundColor(palette.divider)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        collapsedTimerBar.background = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(palette.timerStart, palette.timerEnd),
        ).apply { cornerRadius = dp(999).toFloat() }
        timerTrack.addView(collapsedTimerBar, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        shell.addView(
            timerTrack,
            LayoutParams(LayoutParams.MATCH_PARENT, dp(2).coerceAtLeast(2), Gravity.BOTTOM).apply {
                marginStart = dp(18)
                marginEnd = dp(18)
            },
        )

        return shell
    }

    private fun buildExpandedView(): TicketStubCardLayout {
        lateinit var seamHeaderRef: View
        val card = TicketStubCardLayout(context, { seamHeaderRef.bottom.toFloat() }).apply {
            orientation = LinearLayout.VERTICAL
            elevation = dp(14).toFloat()
            outlineAmbientShadowColor = palette.shadowColor
            outlineSpotShadowColor = palette.shadowColor
            outlineProvider = object : ViewOutlineProvider() {
                override fun getOutline(view: View, outline: Outline) {
                    outline.setRoundRect(0, 0, view.width, view.height, dp(26).toFloat())
                    outline.alpha = 0.92f
                }
            }
            clipToOutline = false
            isClickable = true
        }

        val iconBox = FrameLayout(context).also { expandedIconContainer = it }
        val avatarCushion = FrameLayout(context).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.WHITE)
                setStroke(dp(1).coerceAtLeast(1), palette.divider)
            }
            addView(iconBox, LayoutParams(dp(30), dp(30), Gravity.CENTER))
        }
        val iconFrame = FrameLayout(context).apply {
            addView(avatarCushion, LayoutParams(dp(42), dp(42)))
            addView(
                CheckBadgeView(context, palette.okBadgeBg),
                LayoutParams(dp(14), dp(14), Gravity.BOTTOM or Gravity.END),
            )
        }

        val merchantText = TextView(context).apply {
            textSize = 15.5f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(palette.ink)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }.also { expandedMerchantText = it }

        val mintDot = View(context).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(palette.okBadgeBg)
            }
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }

        val subText = TextView(context).apply {
            textSize = 11f
            setTextColor(palette.inkSecondary)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }.also { expandedSubText = it }

        val statusLine = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(mintDot, LinearLayout.LayoutParams(dp(6), dp(6)).apply { marginEnd = dp(5) })
            addView(subText, LinearLayout.LayoutParams(-2, -2))
        }

        val summaryTextColumn = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            addView(merchantText, LinearLayout.LayoutParams(-1, -2))
            addView(statusLine, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(3) })
        }

        val amountText = TextView(context).apply {
            textSize = 22f
            setTypeface(typeface, Typeface.BOLD)
            fontFeatureSettings = "tnum"
            setSingleLine(true)
            gravity = Gravity.END
        }.also { expandedAmountText = it }

        val detailsBtn = TextView(context).apply {
            text = "账单详情 ↗"
            contentDescription = "查看账单详情"
            textSize = 11f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(palette.muted)
            setSingleLine(true)
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
            minimumWidth = dp(56)
            minimumHeight = dp(28)
            setPadding(dp(6), dp(4), 0, dp(2))
            background = ripple(rectShape(Color.TRANSPARENT, 8), 8)
            setOnClickListener { onOpenDetails() }
        }

        val priceColumn = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.END
            addView(amountText, LinearLayout.LayoutParams(-2, -2))
            addView(detailsBtn, LinearLayout.LayoutParams(-2, -2))
        }

        val headerRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(palette.headerStart, palette.headerEnd),
            )
            setPadding(dp(16), dp(14), dp(15), dp(14))
            addView(iconFrame, LinearLayout.LayoutParams(dp(42), dp(42)))
            addView(
                summaryTextColumn,
                LinearLayout.LayoutParams(0, -2, 1f).apply {
                    marginStart = dp(11)
                    marginEnd = dp(8)
                },
            )
            addView(priceColumn, LinearLayout.LayoutParams(-2, -2))
        }.also { seamHeaderRef = it }
        card.addView(headerRow, LinearLayout.LayoutParams(-1, -2))

        val body = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(palette.surface)
            setPadding(dp(14), dp(13), dp(14), dp(8))
        }

        val categoryStrip = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        categoryTiles.clear()
        for (cat in data.orderedCategories) {
            val label = TextView(context).apply {
                text = cat
                textSize = 11f
                setTypeface(typeface, Typeface.BOLD)
                setSingleLine(true)
                maxWidth = dp(52)
                ellipsize = TextUtils.TruncateAt.END
            }
            val innerCol = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(dp(6), dp(7), dp(6), dp(7))
                val drawable = runCatching { categoryIconProvider(data.direction, cat) }.getOrNull()
                if (drawable != null) {
                    addView(
                        ImageView(context).apply {
                            setImageDrawable(drawable)
                            scaleType = ImageView.ScaleType.FIT_CENTER
                            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                        },
                        LinearLayout.LayoutParams(dp(24), dp(24)).apply { bottomMargin = dp(4) },
                    )
                }
                addView(label, LinearLayout.LayoutParams(-2, -2))
            }
            val tileBadge = CheckBadgeView(context, palette.selectedCatEnd).apply {
                visibility = View.GONE
            }
            val tile = FrameLayout(context).apply {
                minimumWidth = dp(58)
                minimumHeight = dp(56)
                addView(innerCol, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER))
                addView(
                    tileBadge,
                    LayoutParams(dp(13), dp(13), Gravity.TOP or Gravity.END).apply {
                        topMargin = dp(4)
                        marginEnd = dp(4)
                    },
                )
                setOnClickListener { onSelectCategory(cat) }
            }
            categoryTiles[cat] = StickerTileRefs(tile, tileBadge, label)
            categoryStrip.addView(
                tile,
                LinearLayout.LayoutParams(-2, dp(56)).apply {
                    if (categoryStrip.isNotEmpty()) marginStart = dp(6)
                },
            )
        }
        val categoryScroll = HorizontalScrollView(context).apply {
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
            isHorizontalFadingEdgeEnabled = true
            setFadingEdgeLength(dp(22))
            addView(categoryStrip, LayoutParams(-2, -2))
        }.also { categoryScrollRow = it }
        body.addView(categoryScroll, LinearLayout.LayoutParams(-1, -2))

        val subStrip = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }.also { subCategoryStrip = it }
        val subScroll = HorizontalScrollView(context).apply {
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
            isHorizontalFadingEdgeEnabled = true
            setFadingEdgeLength(dp(18))
            visibility = View.GONE
            addView(subStrip, LayoutParams(-2, -2))
        }.also { subCategoryScrollRow = it }
        body.addView(subScroll, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })

        val bookToggle = TextView(context).apply {
            textSize = 11.5f
            setTypeface(typeface, Typeface.BOLD)
            setSingleLine(true)
            ellipsize = TextUtils.TruncateAt.END
            minimumHeight = dp(42)
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(11), dp(7), dp(11), dp(7))
            setOnClickListener {
                bookDrawerExpanded = !bookDrawerExpanded
                renderBookDrawerVisibility(data)
            }
        }.also { bookToggleButton = it }

        val spacer = View(context).also { bentoSpacer = it }

        val reimburse = TextView(context).apply {
            textSize = 11.5f
            setTypeface(typeface, Typeface.BOLD)
            setSingleLine(true)
            minimumHeight = dp(42)
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(7), dp(10), dp(7))
            setOnClickListener { onToggleReimburse() }
        }.also { reimburseButton = it }

        val bentoRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(bookToggle, LinearLayout.LayoutParams(0, -2, 1.22f))
            addView(spacer, LinearLayout.LayoutParams(dp(8), dp(1)))
            addView(reimburse, LinearLayout.LayoutParams(0, -2, 1f))
        }.also { bentoStripRow = it }
        body.addView(bentoRow, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(9) })

        val bookStrip = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(6), dp(5), dp(6), dp(5))
        }
        bookChips.clear()
        for (option in data.bookOptions) {
            val chip = TextView(context).apply {
                textSize = 11f
                setTypeface(typeface, Typeface.BOLD)
                setSingleLine(true)
                minimumHeight = dp(32)
                gravity = Gravity.CENTER
                setPadding(dp(10), dp(5), dp(10), dp(5))
                setOnClickListener {
                    bookDrawerExpanded = false
                    onSelectBook(option.uid)
                }
            }
            bookChips[option.uid] = chip
            bookStrip.addView(
                chip,
                LinearLayout.LayoutParams(-2, -2).apply {
                    if (bookStrip.isNotEmpty()) marginStart = dp(6)
                },
            )
        }
        val drawerScroll = HorizontalScrollView(context).apply {
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
            background = rectShape(palette.bookWellBg, 14)
            visibility = View.GONE
            addView(bookStrip, LayoutParams(-2, -2))
        }.also { bookDrawerScroll = it }
        body.addView(drawerScroll, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(7) })

        val actionRow = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val hintText = TextView(context).apply {
            text = "已实时保存 · 轻触收起 ▴"
            textSize = 10.5f
            setTextColor(palette.muted)
            gravity = Gravity.START or Gravity.CENTER_VERTICAL
            setSingleLine(true)
            ellipsize = TextUtils.TruncateAt.END
            minimumHeight = dp(32)
            setOnClickListener { onCollapseRequested() }
        }.also { statusHintText = it }
        actionRow.addView(
            hintText,
            LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(8) },
        )

        val undo = TextView(context).apply {
            text = "↶ 撤销入账"
            contentDescription = "撤销本笔入账"
            textSize = 11f
            setTypeface(typeface, Typeface.BOLD)
            setSingleLine(true)
            minimumHeight = dp(38)
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(5), dp(10), dp(5))
            setTextColor(palette.undoInk)
            background = insetPillRipple(palette.undoBg, 6)
            setOnClickListener { onUndo() }
        }.also { undoButton = it }
        actionRow.addView(undo, LinearLayout.LayoutParams(-2, -2))
        body.addView(actionRow, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(7) })

        val grabberHit = FrameLayout(context).apply {
            contentDescription = "收起面板"
            minimumHeight = dp(20)
            setOnClickListener { onCollapseRequested() }
            addView(
                View(context).apply {
                    background = pillShape(0xFFE5DDD7.toInt())
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                },
                LayoutParams(dp(30), dp(3.5f).coerceAtLeast(3), Gravity.CENTER),
            )
        }
        body.addView(grabberHit, LinearLayout.LayoutParams(-1, dp(20)).apply { topMargin = dp(2) })
        card.addView(body, LinearLayout.LayoutParams(-1, -2))

        return card
    }

    private fun renderCollapsed(state: InteractiveCapsuleData) {
        bindIcon(collapsedIconContainer, state, 30)
        collapsedMerchantText.text = state.merchant.ifBlank { state.category }
        val signedAmount = InteractiveCapsuleModel.formatSignedAmount(state.amountCents, state.direction)
        collapsedAmountText.text = signedAmount
        collapsedAmountText.setTextColor(if (state.direction == Direction.INCOME) palette.incomeInk else palette.expenseInk)

        val reimburseOn = InteractiveCapsuleModel.isReimburseActive(state.reimburseStatus, state.note)
        val normalizedBook = state.bookUid?.trim()?.lowercase()
        val bookName = state.bookOptions.firstOrNull { it.uid == normalizedBook && it.uid != null }?.name
        val categoryLabel = if (state.subCategory.isNotBlank()) "${state.category}·${state.subCategory}" else state.category
        when {
            reimburseOn -> {
                val prefix = bookName?.take(4) ?: categoryLabel
                collapsedCategoryPill.text = "$prefix · 待报销 ▾"
                collapsedCategoryPill.background = pillShape(palette.reimburseActiveBg)
                collapsedCategoryPill.setTextColor(palette.reimburseActiveInk)
            }
            state.direction == Direction.INCOME -> {
                collapsedCategoryPill.text = "$categoryLabel ▾"
                collapsedCategoryPill.background = pillShape(palette.collapsedIncomeBg)
                collapsedCategoryPill.setTextColor(palette.collapsedIncomeInk)
            }
            else -> {
                collapsedCategoryPill.text = "$categoryLabel ▾"
                collapsedCategoryPill.background = pillShape(palette.collapsedPillBg)
                collapsedCategoryPill.setTextColor(palette.collapsedPillInk)
            }
        }
        val description = "已记账 ${collapsedMerchantText.text} $signedAmount，分类${categoryLabel}，点击展开快捷修改"
        collapsedView.contentDescription = description
        contentDescription = description
    }

    private fun renderExpanded(state: InteractiveCapsuleData) {
        expandedIconContainer?.let { bindIcon(it, state, 30) }
        expandedMerchantText?.text = state.merchant.ifBlank { state.category }
        expandedSubText?.text = "已入账 · ${state.originLabel}"
        val formattedAmount = InteractiveCapsuleModel.formatSignedAmount(state.amountCents, state.direction)
        val primaryAmountInk = if (state.direction == Direction.INCOME) palette.incomeInk else palette.expenseInk
        val decimalAmountInk = if (state.direction == Direction.INCOME) palette.incomeInk else palette.collapsedPillInk
        expandedAmountText?.apply {
            text = buildSplitAmountSpannable(formattedAmount, decimalAmountInk)
            setTextColor(primaryAmountInk)
        }

        categoryScrollRow?.visibility = if (state.quickCategory) View.VISIBLE else View.GONE
        categoryTiles.forEach { (cat, refs) ->
            val selected = cat == state.category
            refs.tile.isSelected = selected
            refs.badge.visibility = if (selected) View.VISIBLE else View.GONE
            val tileShape = if (selected) {
                rectShape(palette.collapsedPillBg, 15, 1, palette.selectedCatEnd)
            } else {
                rectShape(palette.bookWellBg, 15)
            }
            refs.tile.background = ripple(tileShape, 15)
            refs.label.setTextColor(if (selected) palette.collapsedPillInk else palette.wellInk)
        }

        val subs = if (state.quickCategory) state.subcategoriesByParent[state.category].orEmpty() else emptyList()
        val subScroll = subCategoryScrollRow
        val subStrip = subCategoryStrip
        if (subScroll != null && subStrip != null) {
            if (subs.isEmpty()) {
                subScroll.visibility = View.GONE
                subStrip.removeAllViews()
            } else {
                subScroll.visibility = View.VISIBLE
                subStrip.removeAllViews()
                val options = listOf("" to "不选直入大类") + subs.map { it to it }
                options.forEachIndexed { idx, (subVal, subText) ->
                    val isSelectedSub = state.subCategory == subVal
                    val subChip = TextView(context).apply {
                        text = subText
                        textSize = 11.5f
                        setTypeface(typeface, if (isSelectedSub) Typeface.BOLD else Typeface.NORMAL)
                        setSingleLine(true)
                        minimumHeight = dp(34)
                        gravity = Gravity.CENTER
                        setPadding(dp(11), dp(4), dp(11), dp(4))
                        val shape = if (isSelectedSub && subVal.isNotEmpty()) {
                            GradientDrawable(
                                GradientDrawable.Orientation.LEFT_RIGHT,
                                intArrayOf(palette.selectedCatStart, palette.selectedCatEnd),
                            ).apply { cornerRadius = dp(999).toFloat() }
                        } else if (isSelectedSub) {
                            pillShape(palette.collapsedPillBg, 1, palette.selectedCatEnd)
                        } else {
                            pillShape(palette.surface, 1, palette.divider)
                        }
                        background = insetPillRipple(shape, 3)
                        setTextColor(
                            when {
                                isSelectedSub && subVal.isNotEmpty() -> palette.selectedCatInk
                                isSelectedSub -> palette.collapsedPillInk
                                else -> palette.wellInk
                            },
                        )
                        setOnClickListener { onSelectSubCategory(subVal) }
                    }
                    subStrip.addView(
                        subChip,
                        LinearLayout.LayoutParams(-2, -2).apply {
                            if (idx > 0) marginStart = dp(6)
                        },
                    )
                }
            }
        }

        val showBook = state.quickBook && state.bookOptions.isNotEmpty()
        val showReimburse = state.quickReimburse && state.direction == Direction.EXPENSE &&
            !state.reimburseStatus.equals("REIMBURSED", ignoreCase = true)
        bentoStripRow?.visibility = if (showBook || showReimburse) View.VISIBLE else View.GONE
        bentoSpacer?.visibility = if (showBook && showReimburse) View.VISIBLE else View.GONE

        val normalizedBook = state.bookUid?.trim()?.lowercase()
        val selectedBookName = state.bookOptions.firstOrNull { it.uid == normalizedBook }?.name
            ?: state.bookOptions.firstOrNull()?.name
            ?: "日常账本"
        bookToggleButton?.apply {
            visibility = if (showBook) View.VISIBLE else View.GONE
            if (showBook) {
                val arrow = if (bookDrawerExpanded) "▴" else "▾"
                text = "账本 · $selectedBookName $arrow"
                background = insetRectRipple(
                    rectShape(palette.bookSelectedBg, 14, 1, palette.bookSelectedBorder),
                    14,
                    3,
                )
                setTextColor(palette.bookSelectedInk)
            }
        }

        bookChips.forEach { (uid, chip) ->
            val option = state.bookOptions.firstOrNull { it.uid == uid } ?: return@forEach
            val selected = uid == normalizedBook
            chip.isSelected = selected
            chip.text = if (selected) "✓ ${option.name}" else option.name
            val shape = if (selected) {
                pillShape(palette.bookSelectedBg, 1, palette.bookSelectedBorder)
            } else {
                pillShape(palette.surface)
            }
            chip.background = insetPillRipple(shape, 4)
            chip.setTextColor(if (selected) palette.bookSelectedInk else palette.wellInk)
        }
        renderBookDrawerVisibility(state)

        reimburseButton?.apply {
            visibility = if (showReimburse) View.VISIBLE else View.GONE
            if (showReimburse) {
                val active = InteractiveCapsuleModel.isReimburseActive(state.reimburseStatus, state.note)
                isSelected = active
                text = if (active) "✓ 已标待报销" else "#待报销"
                val shape = if (active) {
                    rectShape(palette.reimburseActiveBg, 14, 1, palette.reimburseActiveBorder)
                } else {
                    rectShape(palette.wellBg, 14)
                }
                background = insetRectRipple(shape, 14, 3)
                setTextColor(if (active) palette.reimburseActiveInk else palette.wellInk)
            }
        }

        undoButton?.visibility = if (state.quickUndo) View.VISIBLE else View.GONE
        statusHintText?.text = if (hasEditedSaved) "已更新 · 轻触收起 ▴" else "已实时保存 · 轻触收起 ▴"
    }

    private fun renderBookDrawerVisibility(state: InteractiveCapsuleData) {
        val showDrawer = bookDrawerExpanded && state.quickBook && state.bookOptions.isNotEmpty()
        bookDrawerScroll?.visibility = if (showDrawer) View.VISIBLE else View.GONE
        val normalizedBook = state.bookUid?.trim()?.lowercase()
        val selectedBookName = state.bookOptions.firstOrNull { it.uid == normalizedBook }?.name
            ?: state.bookOptions.firstOrNull()?.name
            ?: "日常账本"
        bookToggleButton?.text = "账本 · $selectedBookName ${if (showDrawer) "▴" else "▾"}"
    }

    private fun bindIcon(container: FrameLayout, state: InteractiveCapsuleData, sizeDp: Int) {
        container.removeAllViews()
        container.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(palette.wellBg)
        }
        container.outlineProvider = ViewOutlineProvider.BACKGROUND
        container.clipToOutline = true

        val iconSize = dp(sizeDp)
        if (merchantIconBitmap != null && !merchantIconBitmap.isRecycled) {
            container.addView(
                ImageView(context).apply {
                    setImageBitmap(merchantIconBitmap)
                    scaleType = ImageView.ScaleType.CENTER_CROP
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                },
                LayoutParams(iconSize, iconSize),
            )
            return
        }

        val categoryDrawable = runCatching { categoryIconProvider(state.direction, state.category) }.getOrNull()
        if (categoryDrawable != null) {
            val pad = dp(2)
            container.addView(
                ImageView(context).apply {
                    setImageDrawable(categoryDrawable)
                    setPadding(pad, pad, pad, pad)
                    scaleType = ImageView.ScaleType.FIT_CENTER
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                },
                LayoutParams(iconSize, iconSize),
            )
            return
        }

        val badgeChar = state.merchant.trim().firstOrNull()?.toString()
            ?: state.category.trim().firstOrNull()?.toString()
            ?: "记"
        container.addView(
            TextView(context).apply {
                text = badgeChar
                textSize = 12f
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(palette.inkSecondary)
                gravity = Gravity.CENTER
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            },
            LayoutParams(iconSize, iconSize),
        )
    }

    private fun buildSplitAmountSpannable(formatted: String, decimalColor: Int): CharSequence {
        val dot = formatted.lastIndexOf('.')
        if (dot <= 0) return formatted
        return SpannableString(formatted).apply {
            setSpan(RelativeSizeSpan(0.64f), dot, formatted.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(ForegroundColorSpan(decimalColor), dot, formatted.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    private fun dp(value: Int): Int = (value * density).toInt()

    private fun dp(value: Float): Int = (value * density).toInt()

    private fun pillShape(color: Int, strokeWidthDp: Int = 0, strokeColor: Int = Color.TRANSPARENT) =
        rectShape(color, 999, strokeWidthDp, strokeColor)

    private fun rectShape(
        color: Int,
        radiusDp: Int,
        strokeWidthDp: Int = 0,
        strokeColor: Int = Color.TRANSPARENT,
    ) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radiusDp).toFloat()
        if (strokeWidthDp > 0) setStroke(dp(strokeWidthDp).coerceAtLeast(1), strokeColor)
    }

    private fun insetPillRipple(color: Int, verticalInsetDp: Int): Drawable =
        insetPillRipple(pillShape(color), verticalInsetDp)

    private fun insetPillRipple(shape: Drawable, verticalInsetDp: Int): Drawable =
        insetRectRipple(shape, 999, verticalInsetDp)

    private fun insetRectRipple(shape: Drawable, radiusDp: Int, verticalInsetDp: Int): Drawable {
        val inset = dp(verticalInsetDp)
        val content = InsetDrawable(shape, 0, inset, 0, inset)
        val mask = InsetDrawable(rectShape(Color.WHITE, radiusDp), 0, inset, 0, inset)
        return RippleDrawable(ColorStateList.valueOf(palette.rippleColor), content, mask)
    }

    private fun ripple(background: Drawable, radiusDp: Int) = RippleDrawable(
        ColorStateList.valueOf(palette.rippleColor),
        background,
        rectShape(Color.WHITE, radiusDp),
    )

    @SuppressLint("ViewConstructor")
    private inner class TicketStubCardLayout(
        context: Context,
        private val seamYProvider: () -> Float,
    ) : LinearLayout(context) {
        private val cornerPx = dp(26).toFloat()
        private val notchRadiusPx = dp(9).toFloat()
        private val cardRect = RectF()
        private val clipPath = Path()
        private val notchPath = Path()
        private val seamPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(
                58,
                Color.red(palette.expenseInk),
                Color.green(palette.expenseInk),
                Color.blue(palette.expenseInk),
            )
            style = Paint.Style.STROKE
            strokeWidth = 1.4f * density
            pathEffect = DashPathEffect(floatArrayOf(4f * density, 4f * density), 0f)
        }
        private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = palette.surfaceBorder
            style = Paint.Style.STROKE
            strokeWidth = 1f * density
        }

        init {
            setWillNotDraw(false)
        }

        override fun dispatchDraw(canvas: Canvas) {
            val w = width.toFloat()
            val h = height.toFloat()
            if (w <= 0f || h <= 0f) {
                super.dispatchDraw(canvas)
                return
            }
            val seamY = seamYProvider().coerceIn(cornerPx, (h - cornerPx).coerceAtLeast(cornerPx))
            cardRect.set(0f, 0f, w, h)
            clipPath.reset()
            clipPath.addRoundRect(cardRect, cornerPx, cornerPx, Path.Direction.CW)
            notchPath.reset()
            notchPath.addCircle(0f, seamY, notchRadiusPx, Path.Direction.CW)
            notchPath.addCircle(w, seamY, notchRadiusPx, Path.Direction.CW)
            clipPath.op(notchPath, Path.Op.DIFFERENCE)

            val saveCount = canvas.save()
            canvas.clipPath(clipPath)
            super.dispatchDraw(canvas)
            val padX = notchRadiusPx + 5f * density
            if (w > padX * 2f) {
                canvas.drawLine(padX, seamY, w - padX, seamY, seamPaint)
            }
            canvas.restoreToCount(saveCount)
            canvas.drawPath(clipPath, borderPaint)
        }
    }

    private class CheckBadgeView(context: Context, fillColor: Int) : View(context) {
        private val d = context.resources.displayMetrics.density
        private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = fillColor
            style = Paint.Style.FILL
        }
        private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = Paint.Style.STROKE
            strokeWidth = 1.5f * d
        }
        private val tickPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = Paint.Style.STROKE
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
            strokeWidth = 1.6f * d
        }
        private val tickPath = Path()

        init {
            importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        }

        override fun onDraw(canvas: Canvas) {
            val w = width.toFloat()
            val h = height.toFloat()
            val r = minOf(w, h) / 2f - ringPaint.strokeWidth / 2f
            canvas.drawCircle(w / 2f, h / 2f, r, bgPaint)
            canvas.drawCircle(w / 2f, h / 2f, r, ringPaint)
            tickPath.reset()
            tickPath.moveTo(w * 0.28f, h * 0.52f)
            tickPath.lineTo(w * 0.45f, h * 0.69f)
            tickPath.lineTo(w * 0.74f, h * 0.34f)
            canvas.drawPath(tickPath, tickPaint)
        }
    }
}
