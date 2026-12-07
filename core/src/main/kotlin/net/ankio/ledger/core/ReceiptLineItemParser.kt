package net.ankio.ledger.core

import java.math.BigInteger
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

data class TileWindow(
    val top: Int,
    val bottom: Int,
)

data class ReceiptPageLines(
    val lines: List<LocalOcrLine>,
    val width: Int,
    val height: Int,
)

data class ParsedReceiptItem(
    val id: String,
    val name: String,
    val amountCents: Long,
    val quantity: Int = 1,
    val altAmountsCents: List<Long> = emptyList(),
    val suggestedCategory: String,
)

data class ParsedReceiptDocument(
    val items: List<ParsedReceiptItem>,
    val extraFeeCents: Long,
    val discountCents: Long,
    val feeLabels: List<String>,
    val discountLabels: List<String>,
    val rawItemsTotalCents: Long,
)

enum class SplitApportionMode {
    PROPORTIONAL,
    RESIDUAL_TO_PRIMARY,
}

data class SelectedReceiptItem(
    val name: String,
    val amountCents: Long,
    val quantity: Int = 1,
    val category: String,
    val standalone: Boolean = false,
    val reimbursePending: Boolean = false,
)

data class ApportionedSplitLine(
    val category: String,
    val rawCents: Long,
    val amountCents: Long,
    val note: String,
    val itemCount: Int,
    val standalone: Boolean,
    val reimbursePending: Boolean,
)

data class ApportionResult(
    val ok: Boolean,
    val mode: SplitApportionMode,
    val lines: List<ApportionedSplitLine> = emptyList(),
    val rawSelectedTotalCents: Long = 0L,
    val adjustmentCents: Long = 0L,
    val error: String? = null,
)

/**
 * Pure offline parser for supermarket thermal receipts and e-commerce order detail screenshots,
 * plus exact integer-cent bill split apportioning (Largest Remainder & Primary Residual modes).
 */
object ReceiptLineItemParser {
    private const val MAX_ITEM_CENTS = 9_999_900L

    private val STATUS_BAR_NOISE = Regex("^(?:\\d{1,2}:\\d{2}|[45]G|Wi-?Fi|\\d{1,3}%|[•·]+)$", RegexOption.IGNORE_CASE)
    private val TABLE_HEADER_WORD = Regex("(?:品名|商品名称|商品明细|货号|编码)")
    private val TABLE_HEADER_COL = Regex("(?:单价|数量|小计|金额|折后)")
    private val SUMMARY_LABEL_REGEX = Regex(
        "(?:实付款|实付金额|实际支付|实际付款|实付合计|实付(?!价)|应付金额|应付款|应付|订单总价|订单总额|订单金额|商品总价|商品总额|商品金额|商品合计|商品小计|消费合计|金额合计|总计|合计|小计|总金额|应收金额|应收|实收金额|实收|找零|现金支付|微信支付|支付宝支付|云闪付|银行卡支付|储值卡|会员卡支付|卡内余额|积分余额|合计件数|共\\s*\\d+\\s*件)",
    )
    private val METADATA_NOISE_REGEX = Regex(
        "(?:订单编号|订单号|交易单号|商户单号|流水号|小票号|机号|收银员|营业员|门店电话|联系电话|客服电话|下单时间|支付时间|付款时间|创建时间|成交时间|配送时间|期望送达|送达时间|收货地址|配送地址|门店地址|自提地址|支付方式|付款方式|配送方式|发票类型|电子发票|开具发票|申请发票|谢谢惠顾|欢迎光临|再次光临|联系商家|联系客服|申请售后|申请退款|退换货|加入购物车|再来一单|评价晒单|查看物流|确认收货|猜你喜欢|为你推荐|看了又看|热卖推荐|官方客服|营业时间|打印时间|扫码开发票)",
    )
    private val DATE_LINE_REGEX = Regex("20\\d{2}[-/.年]\\d{1,2}[-/.月]\\d{1,2}")
    private val PURE_DIGITS_BARCODE = Regex("^\\d{7,22}$")
    private val SPEC_CHROME_REGEX = Regex(
        "^(?:7天无理由|退货宝|运费险|假一赔[三四十]|极速退款|官方正品|现货速发|坏果包赔|次日达|准时达|超时必赔|品质保证|自营|品牌直降|百亿补贴|下单立减|先用后付|免密支付|已优惠|待收货|已完成|交易成功|已发货|待评价)$",
    )

    private val EXTRA_FEE_LABEL_REGEX = Regex(
        "(?:基础配送费|夜间配送费|远距离配送费|配送费|运费|快递费|跑腿费|打包费|包装费|餐盒费|冷链费|购物袋|环保袋|手提袋|塑胶袋)",
    )
    private val FREE_FEE_REGEX = Regex("(?:免配送费|免运费|运费险|减免|优惠|抵扣)")

    private val DISCOUNT_LABEL_REGEX = Regex(
        "(?:店铺满减|跨店满减|平台满减|满\\s*\\d+\\s*减|立减|红包|优惠券|神券|省钱卡|百亿补贴|官方立减|会员优惠|会员折扣|会员立减|促销优惠|活动优惠|商品优惠|商家优惠|平台优惠|共优惠|共减|已优惠|优惠合计|立省|折扣|让利|积分抵扣|淘金币|京豆|余额抵扣|抹零|减免配送费|减配送费)",
    )

    private val ITEM_PAID_PREFIX_REGEX = Regex("(?:实付价?|到手价?|折后价?|券后价?|特惠价?|秒杀价?|现价|会员价)[:：]?$")
    private val CURRENCY_ONLY_TOKEN = Regex("^(?:[-+−]|实付价?|到手价?|折后价?|券后价?)?\\s*[¥￥]$")
    private val NUMBER_ONLY_TOKEN = Regex("^[0-9]{1,6}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?(?:元)?$")

    private val MONEY_TOKEN_REGEX = Regex(
        "(?<prefix>[-+−])?\\s*(?<tag>实付价?|到手价?|折后价?|券后价?|特惠价?|会员价|原价|吊牌价)?\\s*(?<cur>[¥￥])?\\s*(?<![0-9.])(?<num>[0-9]{1,6}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?)(?![0-9.])(?<yuan>元)?",
    )
    private val UNIT_SUFFIX_AFTER_NUM = Regex("^[gGkK斤两mMlL升cm寸wWvVaA%％折分人件瓶盒袋提包片只个支枚条克毫]")
    private val MULT_EXPR_REGEX = Regex("(?<![0-9.])([0-9]{1,4}(?:\\.[0-9]{1,3})?)\\s*[*×xX]\\s*([0-9]{1,6}(?:\\.[0-9]{1,2})?)(?![0-9.])")
    private val STANDALONE_QTY_REGEX = Regex("(?:^|\\s)[xX×]\\s*([1-9][0-9]?)(?=$|\\s)")
    private val CN_QTY_REGEX = Regex("(?:^|\\s)(?:共|数量[:：]?)\\s*([1-9][0-9]?)\\s*[件份]?(?=$|\\s)")
    private val LEADING_SKU_OR_INDEX = Regex("^(?:\\d{6,14}\\s+|\\d{1,2}[.、)]\\s+|[•·▪▫]\\s*)")

    private val PROMO_BADGE_PREFIX = Regex(
        "^(?:【[^】]{1,10}】|\\[[^\\]]{1,10}]|山姆自营|盒马鲜生|盒马|美团买菜|小象超市|京东自营|京东超市|天猫超市|百亿补贴|次日达|自营|优选|精选|热销|爆款)\\s*",
    )
    private val TRAILING_SPEC_NOISE = Regex("(?:^|\\s)(?:7天无理由|坏果包赔|极速退款|运费险|先用后付|退货宝)(?:\\s|$)")

    private data class VisualToken(
        val text: String,
        val left: Int,
        val top: Int,
        val right: Int,
        val bottom: Int,
    )

    private data class VisualRow(
        val tokens: List<VisualToken>,
        val text: String,
        val left: Int,
        val top: Int,
        val right: Int,
        val bottom: Int,
        val centerY: Double,
        val avgHeight: Int,
    )

    private data class MoneyCandidate(
        val cents: Long,
        val isNegative: Boolean,
        val hasCurrencyOrYuan: Boolean,
        val hasDecimal: Boolean,
        val isExplicitPaidTag: Boolean,
        val isExplicitOrigTag: Boolean,
        val start: Int,
        val endExclusive: Int,
        val tokenLeft: Int,
    )

    private data class WorkingItem(
        var name: String,
        var primaryCents: Long,
        var altCents: MutableList<Long>,
        var quantity: Int,
        var explicitPaidChosen: Boolean,
        var singlePriceBeforeQtyCents: Long?,
        var leftAnchor: Int,
        var rightAnchor: Int,
        var bottom: Int,
        var avgHeight: Int,
        var canMergeSpecBelow: Boolean,
    )

    fun computeTileWindows(
        height: Int,
        maxSingleHeight: Int = 1800,
        tileHeight: Int = 1600,
        overlap: Int = 160,
        maxTiles: Int = 8,
    ): List<TileWindow> {
        require(height >= 1) { "图片高度无效" }
        if (height <= maxSingleHeight) return listOf(TileWindow(0, height))

        val effectiveTile = tileHeight.coerceIn(400, maxSingleHeight)
        val effectiveOverlap = overlap.coerceIn(40, effectiveTile / 3)
        val rawStep = (effectiveTile - effectiveOverlap).coerceAtLeast(200)

        // If default step cannot cover the entire image in maxTiles, expand step evenly within maxSingleHeight.
        val maxSpanWithDefault = (maxTiles - 1) * rawStep + effectiveTile
        val windowHeight = if (height <= maxSpanWithDefault) effectiveTile else min(maxSingleHeight, ((height + maxTiles - 1) / maxTiles) + effectiveOverlap)
        val step = if (height <= maxSpanWithDefault) {
            rawStep
        } else {
            ((height - windowHeight + (maxTiles - 2)) / (maxTiles - 1).coerceAtLeast(1)).coerceAtLeast(200)
        }

        val windows = ArrayList<TileWindow>(maxTiles)
        var top = 0
        while (top < height && windows.size < maxTiles) {
            val bottom = min(height, top + windowHeight)
            if (windows.isNotEmpty() && bottom == height && (height - top) < windowHeight / 3) {
                val shiftedTop = (height - windowHeight).coerceAtLeast(0)
                if (shiftedTop != windows.last().top) {
                    windows.add(TileWindow(shiftedTop, height))
                }
                break
            }
            windows.add(TileWindow(top, bottom))
            if (bottom >= height) break
            top += step
        }
        if (windows.isNotEmpty() && windows.last().bottom < height) {
            val last = windows.last()
            val extendedBottom = min(height, last.top + maxSingleHeight)
            windows[windows.lastIndex] = last.copy(bottom = extendedBottom)
        }
        return windows
    }

    fun deduplicateTiledLines(lines: List<LocalOcrLine>): List<LocalOcrLine> {
        if (lines.isEmpty()) return emptyList()
        val normalized = lines.mapNotNull { line ->
            val clean = normalize(line.text).replace(Regex("\\s+"), " ").trim()
            if (clean.isEmpty()) null else line.copy(text = clean)
        }.sortedWith(compareBy<LocalOcrLine> { it.top }.thenBy { it.left })

        val kept = ArrayList<LocalOcrLine>(normalized.size)
        for (cand in normalized) {
            val candGeom = cand.bottom > cand.top && cand.right > cand.left
            if (!candGeom) {
                kept.add(cand)
                continue
            }
            val candCy = (cand.top + cand.bottom) / 2.0
            val candH = cand.bottom - cand.top
            val candW = (cand.right - cand.left).coerceAtLeast(1)
            val candCompact = cand.text.filterNot(Char::isWhitespace)

            var dupIndex = -1
            for (idx in kept.indices.reversed()) {
                val prev = kept[idx]
                if (prev.bottom <= prev.top || prev.right <= prev.left) continue
                val prevCy = (prev.top + prev.bottom) / 2.0
                val prevH = prev.bottom - prev.top
                val maxH = max(candH, prevH)
                if (cand.top - prev.bottom > maxH * 2) break
                if (abs(candCy - prevCy) > maxH * 0.55) continue

                val overlapX = min(cand.right, prev.right) - max(cand.left, prev.left)
                val minW = min(candW, (prev.right - prev.left).coerceAtLeast(1))
                if (overlapX.toDouble() / minW < 0.5) continue

                val prevCompact = prev.text.filterNot(Char::isWhitespace)
                val sameOrContained = candCompact == prevCompact || (
                    min(candCompact.length, prevCompact.length) >= 2 &&
                        (candCompact in prevCompact || prevCompact in candCompact) &&
                        min(candCompact.length, prevCompact.length).toDouble() / max(candCompact.length, prevCompact.length) >= 0.75
                    )
                if (sameOrContained) {
                    dupIndex = idx
                    break
                }
            }

            if (dupIndex >= 0) {
                if (candCompact.length > kept[dupIndex].text.filterNot(Char::isWhitespace).length) {
                    kept[dupIndex] = cand
                }
            } else {
                kept.add(cand)
            }
        }
        return kept
    }

    fun parse(
        lines: List<LocalOcrLine>,
        width: Int,
        height: Int,
        parentAmountCents: Long = 0L,
        availableCategories: List<String> = emptyList(),
        fallbackCategory: String = "日用",
        direction: Direction = Direction.EXPENSE,
    ): ParsedReceiptDocument = parsePages(
        pages = listOf(ReceiptPageLines(lines, width, height)),
        parentAmountCents = parentAmountCents,
        availableCategories = availableCategories,
        fallbackCategory = fallbackCategory,
        direction = direction,
    )

    fun parsePages(
        pages: List<ReceiptPageLines>,
        parentAmountCents: Long = 0L,
        availableCategories: List<String> = emptyList(),
        fallbackCategory: String = "日用",
        direction: Direction = Direction.EXPENSE,
    ): ParsedReceiptDocument {
        val mergedItems = ArrayList<WorkingItem>()
        var extraFeeCents = 0L
        var discountCents = 0L
        val feeLabels = LinkedHashSet<String>()
        val discountLabels = LinkedHashSet<String>()

        for ((pageIdx, page) in pages.withIndex()) {
            val pageDoc = parseSinglePage(
                lines = page.lines,
                width = page.width,
                height = page.height,
                parentAmountCents = parentAmountCents,
            )
            extraFeeCents += pageDoc.extraFeeCents
            discountCents += pageDoc.discountCents
            feeLabels.addAll(pageDoc.feeLabels)
            discountLabels.addAll(pageDoc.discountLabels)

            val incoming = pageDoc.items
            if (pageIdx == 0 || mergedItems.isEmpty()) {
                mergedItems.addAll(incoming)
            } else {
                val overlapCount = findPageOverlapCount(mergedItems, incoming)
                mergedItems.addAll(incoming.drop(overlapCount))
            }
        }

        // Disambiguate items that had a unit price + explicit ×qty (Taobao unit price vs Meituan subtotal)
        resolveQuantityMultiplierAmbiguities(mergedItems, parentAmountCents, extraFeeCents, discountCents)

        val cleanFallback = fallbackCategory.trim().ifBlank {
            availableCategories.firstOrNull() ?: if (direction == Direction.INCOME) "其他收入" else "日用"
        }

        val parsedItems = mergedItems.mapIndexed { idx, w ->
            val altDistinct = w.altCents
                .filter { it in 1L..MAX_ITEM_CENTS && it != w.primaryCents }
                .distinct()
            val cat = inferCategory(w.name, availableCategories, cleanFallback, direction)
            ParsedReceiptItem(
                id = "item_${idx + 1}",
                name = w.name,
                amountCents = w.primaryCents,
                quantity = w.quantity,
                altAmountsCents = altDistinct,
                suggestedCategory = cat,
            )
        }
        val rawTotal = parsedItems.fold(0L) { acc, item -> acc + item.amountCents }
        return ParsedReceiptDocument(
            items = parsedItems,
            extraFeeCents = extraFeeCents,
            discountCents = discountCents,
            feeLabels = feeLabels.toList(),
            discountLabels = discountLabels.toList(),
            rawItemsTotalCents = rawTotal,
        )
    }

    private data class SinglePageRawResult(
        val items: List<WorkingItem>,
        val extraFeeCents: Long,
        val discountCents: Long,
        val feeLabels: List<String>,
        val discountLabels: List<String>,
    )

    private fun parseSinglePage(
        lines: List<LocalOcrLine>,
        width: Int,
        height: Int,
        parentAmountCents: Long,
    ): SinglePageRawResult {
        val rows = clusterVisualRows(lines, width, height)
        if (rows.isEmpty()) return SinglePageRawResult(emptyList(), 0L, 0L, emptyList(), emptyList())

        val safeW = width.coerceAtLeast(1)
        val items = ArrayList<WorkingItem>()
        var extraFeeCents = 0L
        var discountCents = 0L
        val feeLabels = LinkedHashSet<String>()
        val discountLabels = LinkedHashSet<String>()

        var pendingTitleRow: VisualRow? = null
        var pendingTitleText = ""

        fun clearPendingTitle() {
            pendingTitleRow = null
            pendingTitleText = ""
        }

        for ((rowIdx, row) in rows.withIndex()) {
            val rowText = row.text.trim()
            if (rowText.isEmpty()) continue
            val compact = rowText.filterNot(Char::isWhitespace)

            if (isPureChromeOrHeader(rowText, compact)) {
                clearPendingTitle()
                continue
            }

            val moneyTokens = extractMoneyCandidates(row, parentAmountCents)
            val multPair = extractMultPair(rowText, parentAmountCents)
            val explicitQty = extractStandaloneQty(rowText) ?: multPair?.first

            // Separate left product/label text from numeric/price suffixes
            val strippedLabel = stripNumericAndPriceSegments(rowText, moneyTokens)

            // 1. Check extra fees (shipping, packing, bags)
            if (EXTRA_FEE_LABEL_REGEX.containsMatchIn(compact) && !FREE_FEE_REGEX.containsMatchIn(compact) && isMostlyFeeOrDiscountLabel(strippedLabel, EXTRA_FEE_LABEL_REGEX)) {
                clearPendingTitle()
                val posCents = moneyTokens.lastOrNull { !it.isNegative && it.cents > 0L }?.cents
                if (posCents != null && posCents in 1L..500_000L) {
                    extraFeeCents += posCents
                    val labelMatch = EXTRA_FEE_LABEL_REGEX.find(compact)?.value ?: "运费/打包"
                    feeLabels.add("$labelMatch ¥${Money.format(posCents)}")
                }
                continue
            }

            // 2. Check order-wide discounts / coupons / negative adjustment lines
            if ((DISCOUNT_LABEL_REGEX.containsMatchIn(compact) && isMostlyFeeOrDiscountLabel(strippedLabel, DISCOUNT_LABEL_REGEX)) ||
                (strippedLabel.isEmpty() && moneyTokens.any { it.isNegative })
            ) {
                clearPendingTitle()
                val discToken = moneyTokens.lastOrNull { it.isNegative || it.cents > 0L }
                if (discToken != null && discToken.cents > 0L) {
                    discountCents += discToken.cents
                    val labelMatch = DISCOUNT_LABEL_REGEX.find(compact)?.value ?: "优惠立减"
                    discountLabels.add("$labelMatch -¥${Money.format(discToken.cents)}")
                }
                continue
            }

            // 3. Check order summary / tender totals (never treat as goods)
            if (isOrderSummaryRow(compact, strippedLabel, moneyTokens, parentAmountCents, row.left, safeW)) {
                clearPendingTitle()
                continue
            }

            // 4. Case A: Row has money tokens!
            if (moneyTokens.isNotEmpty()) {
                val cleanName = cleanProductName(strippedLabel)
                val chosen = chooseRowAmounts(moneyTokens, multPair, explicitQty)

                if (cleanName != null) {
                    // Row itself has product name + price(s)
                    val w = WorkingItem(
                        name = cleanName,
                        primaryCents = chosen.primaryCents,
                        altCents = chosen.altCents.toMutableList(),
                        quantity = chosen.quantity,
                        explicitPaidChosen = chosen.explicitPaidChosen,
                        singlePriceBeforeQtyCents = chosen.singlePriceBeforeQtyCents,
                        leftAnchor = row.left,
                        rightAnchor = row.right,
                        bottom = row.bottom,
                        avgHeight = row.avgHeight,
                        canMergeSpecBelow = true,
                    )
                    items.add(w)
                    clearPendingTitle()
                } else if (pendingTitleRow != null && isReasonableVerticalFollow(pendingTitleRow!!, row)) {
                    // Case B: Two-row supermarket receipt or e-commerce wrapped title followed by price-only row!
                    val w = WorkingItem(
                        name = pendingTitleText,
                        primaryCents = chosen.primaryCents,
                        altCents = chosen.altCents.toMutableList(),
                        quantity = chosen.quantity,
                        explicitPaidChosen = chosen.explicitPaidChosen,
                        singlePriceBeforeQtyCents = chosen.singlePriceBeforeQtyCents,
                        leftAnchor = pendingTitleRow!!.left,
                        rightAnchor = row.right,
                        bottom = row.bottom,
                        avgHeight = row.avgHeight,
                        canMergeSpecBelow = false,
                    )
                    items.add(w)
                    clearPendingTitle()
                } else if (items.isNotEmpty() && isPriceContinuationForLastItem(items.last(), row, moneyTokens, explicitQty, safeW)) {
                    // Case C: Secondary paid price / ×qty line right below an existing item card (e.g. Taobao "实付 ¥129.00" or "×2")
                    mergeTrailingPriceIntoItem(items.last(), row, chosen, explicitQty)
                }
                continue
            }

            // 5. Row has NO money tokens: could be standalone qty ("×2"), spec line, wrapped title, or title line 1 of a 2-row item
            if (explicitQty != null && explicitQty in 2..99 && strippedLabel.length <= 12 && items.isNotEmpty() &&
                isQtyFollowRow(items.last(), row)
            ) {
                applyQuantityToItem(items.last(), explicitQty, row.bottom)
                clearPendingTitle()
                continue
            }

            // Check if this row looks like a product title awaiting a price on the next row
            val titleCandidate = cleanProductName(rowText)
            if (titleCandidate != null) {
                val hasLeadingSkuOrIndex = LEADING_SKU_OR_INDEX.containsMatchIn(rowText.trim())
                val nextRow = rows.getOrNull(rowIdx + 1)
                val nextIsTwoLinePrice = if (nextRow != null && !isPureChromeOrHeader(nextRow.text.trim(), nextRow.text.filterNot(Char::isWhitespace))) {
                    val nextMoney = extractMoneyCandidates(nextRow, parentAmountCents)
                    val nextStripped = stripNumericAndPriceSegments(nextRow.text.trim(), nextMoney)
                    nextMoney.isNotEmpty() &&
                        cleanProductName(nextStripped) == null &&
                        !isOrderSummaryRow(nextRow.text.filterNot(Char::isWhitespace), nextStripped, nextMoney, parentAmountCents, nextRow.left, safeW) &&
                        !nextMoney.all { it.isExplicitPaidTag }
                } else {
                    false
                }
                if (pendingTitleRow != null && isWrappedTitleContinuation(pendingTitleRow!!, row, pendingTitleText, titleCandidate, safeW)) {
                    pendingTitleText = (pendingTitleText + " " + titleCandidate).take(48).trim()
                    pendingTitleRow = row
                } else if (!hasLeadingSkuOrIndex && !nextIsTwoLinePrice && items.isNotEmpty() && items.last().canMergeSpecBelow &&
                    isWrappedItemTitleBelow(items.last(), row, titleCandidate)
                ) {
                    items.last().name = (items.last().name + " " + titleCandidate).take(48).trim()
                    items.last().bottom = row.bottom
                    items.last().canMergeSpecBelow = false
                } else {
                    pendingTitleRow = row
                    pendingTitleText = titleCandidate
                }
            } else {
                // Spec / barcode / non-title line
                if (pendingTitleRow != null && (row.top - pendingTitleRow!!.bottom) > pendingTitleRow!!.avgHeight * 3) {
                    clearPendingTitle()
                }
            }
        }

        return SinglePageRawResult(
            items = items,
            extraFeeCents = extraFeeCents,
            discountCents = discountCents,
            feeLabels = feeLabels.toList(),
            discountLabels = discountLabels.toList(),
        )
    }

    private fun clusterVisualRows(lines: List<LocalOcrLine>, width: Int, height: Int): List<VisualRow> {
        val cleaned = lines.mapNotNull { line ->
            val txt = normalize(line.text).replace(Regex("\\s+"), " ").trim().trim('|', '丨').trim()
            if (txt.isEmpty()) return@mapNotNull null
            if (height > 400 && line.bottom > 0 && line.bottom <= (height * 0.032).toInt() && STATUS_BAR_NOISE.matches(txt)) {
                return@mapNotNull null
            }
            line.copy(text = txt)
        }
        if (cleaned.isEmpty()) return emptyList()

        val hasGeometry = cleaned.any { it.bottom > it.top && it.right > it.left }
        if (!hasGeometry) {
            return cleaned.mapIndexed { idx, line ->
                val tok = VisualToken(line.text, 0, idx * 30, width.coerceAtLeast(100), idx * 30 + 24)
                VisualRow(listOf(tok), line.text, tok.left, tok.top, tok.right, tok.bottom, idx * 30.0 + 12.0, 24)
            }
        }

        val geomTokens = cleaned
            .filter { it.bottom > it.top && it.right > it.left }
            .map { VisualToken(it.text, it.left, it.top, it.right, it.bottom) }
            .sortedWith(compareBy<VisualToken> { (it.top + it.bottom) / 2.0 }.thenBy { it.left })

        class MutableRow(first: VisualToken) {
            val tokens = ArrayList<VisualToken>().apply { add(first) }
            var sumCy = (first.top + first.bottom) / 2.0
            var sumH = (first.bottom - first.top).coerceAtLeast(10)

            fun centerY(): Double = sumCy / tokens.size
            fun avgH(): Int = (sumH / tokens.size).coerceAtLeast(10)

            fun add(tok: VisualToken) {
                tokens.add(tok)
                sumCy += (tok.top + tok.bottom) / 2.0
                sumH += (tok.bottom - tok.top).coerceAtLeast(10)
            }
        }

        val clusters = ArrayList<MutableRow>()
        for (tok in geomTokens) {
            val cy = (tok.top + tok.bottom) / 2.0
            val h = (tok.bottom - tok.top).coerceAtLeast(10)
            val w = (tok.right - tok.left).coerceAtLeast(1)

            var bestRow: MutableRow? = null
            var bestDist = Double.MAX_VALUE
            for (i in clusters.indices.reversed()) {
                val r = clusters[i]
                val rCy = r.centerY()
                if (cy - rCy > max(h, r.avgH()) * 2.5) break
                val dist = abs(cy - rCy)
                if (dist > max(h, r.avgH()) * 0.62) continue
                val overlapsHoriz = r.tokens.any { existing ->
                    val ov = min(tok.right, existing.right) - max(tok.left, existing.left)
                    val minW = min(w, (existing.right - existing.left).coerceAtLeast(1))
                    ov > minW * 0.45
                }
                if (!overlapsHoriz && dist < bestDist) {
                    bestDist = dist
                    bestRow = r
                }
            }
            if (bestRow != null) bestRow.add(tok) else clusters.add(MutableRow(tok))
        }

        // Also include any non-geometric tail lines if mixed
        val nonGeom = cleaned.filterNot { it.bottom > it.top && it.right > it.left }

        val out = clusters
            .sortedBy { it.centerY() }
            .map { cluster ->
                val sorted = mergeAdjacentRowTokens(cluster.tokens.sortedBy { it.left })
                val left = sorted.minOf { it.left }
                val top = sorted.minOf { it.top }
                val right = sorted.maxOf { it.right }
                val bottom = sorted.maxOf { it.bottom }
                VisualRow(
                    tokens = sorted,
                    text = sorted.joinToString(" ") { it.text },
                    left = left,
                    top = top,
                    right = right,
                    bottom = bottom,
                    centerY = (top + bottom) / 2.0,
                    avgHeight = (bottom - top).coerceAtLeast(10),
                )
            }
            .toMutableList()

        for (line in nonGeom) {
            val top = (out.lastOrNull()?.bottom ?: 0) + 12
            val tok = VisualToken(line.text, 0, top, width.coerceAtLeast(100), top + 24)
            out.add(VisualRow(listOf(tok), line.text, tok.left, tok.top, tok.right, tok.bottom, top + 12.0, 24))
        }
        return out
    }

    private fun mergeAdjacentRowTokens(tokens: List<VisualToken>): List<VisualToken> {
        if (tokens.size <= 1) return tokens
        val out = ArrayList<VisualToken>(tokens.size)
        var i = 0
        while (i < tokens.size) {
            val cur = tokens[i]
            if (i + 1 < tokens.size) {
                val nxt = tokens[i + 1]
                val curH = (cur.bottom - cur.top).coerceAtLeast(12)
                val gap = nxt.left - cur.right
                val curClean = cur.text.trim()
                val nxtClean = nxt.text.trim()
                val isCurrencyGlue = CURRENCY_ONLY_TOKEN.matches(curClean) && NUMBER_ONLY_TOKEN.matches(nxtClean) && gap <= curH * 2.5
                val isMinusGlue = (curClean == "-" || curClean == "−") &&
                    Regex("^[¥￥]?[0-9]{1,6}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?$").matches(nxtClean) && gap <= curH * 2.0
                val isTagGlue = ITEM_PAID_PREFIX_REGEX.matches(curClean) &&
                    Regex("^[¥￥]?[0-9]{1,6}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?$").matches(nxtClean) && gap <= curH * 2.5
                if (isCurrencyGlue || isMinusGlue || isTagGlue) {
                    out.add(
                        VisualToken(
                            text = curClean + nxtClean,
                            left = min(cur.left, nxt.left),
                            top = min(cur.top, nxt.top),
                            right = max(cur.right, nxt.right),
                            bottom = max(cur.bottom, nxt.bottom),
                        ),
                    )
                    i += 2
                    continue
                }
            }
            out.add(cur)
            i++
        }
        return out
    }

    private fun isPureChromeOrHeader(raw: String, compact: String): Boolean {
        if (PURE_DIGITS_BARCODE.matches(compact)) return true
        if (SPEC_CHROME_REGEX.matches(compact)) return true
        if (METADATA_NOISE_REGEX.containsMatchIn(compact)) return true
        if (DATE_LINE_REGEX.containsMatchIn(compact) && !raw.contains('¥') && !raw.contains('.')) return true
        if (TABLE_HEADER_WORD.containsMatchIn(compact) && TABLE_HEADER_COL.containsMatchIn(compact) &&
            !raw.contains('¥') && !Regex("\\d+\\.\\d{1,2}").containsMatchIn(raw)
        ) {
            return true
        }
        return false
    }

    private fun isMostlyFeeOrDiscountLabel(strippedLabel: String, targetRegex: Regex): Boolean {
        val compact = strippedLabel.filterNot(Char::isWhitespace)
        if (compact.isEmpty()) return false
        val withoutTarget = compact.replace(targetRegex, "")
            .replace(Regex("[()（）:：/\\-+.,，、]|含|共|已|减免|本单|订单|商品|商家|平台|活动|预估|基础|夜间"), "")
        return withoutTarget.length <= 4
    }

    private fun isOrderSummaryRow(
        compact: String,
        strippedLabel: String,
        moneyTokens: List<MoneyCandidate>,
        parentAmountCents: Long,
        rowLeft: Int,
        safeW: Int,
    ): Boolean {
        if (!SUMMARY_LABEL_REGEX.containsMatchIn(compact)) return false
        val strippedCompact = strippedLabel.filterNot(Char::isWhitespace)
        val withoutSummary = strippedCompact.replace(SUMMARY_LABEL_REGEX, "")
            .replace(Regex("[()（）:：¥￥/\\-+.,，、]|免运费|含运费|共\\d+件|不含运费"), "")
        // If there is a real multi-character product title left over and price is item-level (e.g. "瑞士卷 实付价 ¥58.00"), do NOT treat as order summary
        if (withoutSummary.length >= 4 && !SUMMARY_LABEL_REGEX.matches(strippedCompact)) {
            return false
        }
        // Special guard: standalone right-aligned "实付 ¥XX.XX" on an e-commerce item row is NOT an order summary
        val isRightSideItemPaid = Regex("^实付(?:价)?[:：]?[¥￥]?[0-9,.]+元?$").matches(compact) &&
            moneyTokens.size == 1 && rowLeft >= (safeW * 0.48).toInt() &&
            (parentAmountCents <= 0L || moneyTokens[0].cents != parentAmountCents)
        if (isRightSideItemPaid) return false
        return true
    }

    private fun extractMoneyCandidates(row: VisualRow, parentAmountCents: Long): List<MoneyCandidate> {
        val out = ArrayList<MoneyCandidate>()
        var offset = 0
        for (tok in row.tokens) {
            val txt = tok.text
            for (m in MONEY_TOKEN_REGEX.findAll(txt)) {
                val prefix = m.groups["prefix"]?.value.orEmpty()
                val tag = m.groups["tag"]?.value.orEmpty()
                val cur = m.groups["cur"]?.value.orEmpty()
                val numStr = m.groups["num"]?.value.orEmpty()
                val yuan = m.groups["yuan"]?.value.orEmpty()
                val hasCurrencyOrYuan = cur.isNotEmpty() || yuan.isNotEmpty()
                val hasDecimal = numStr.contains('.')
                if (!hasCurrencyOrYuan && !hasDecimal) continue

                // Ignore trailing spec/measurement units like "1.5L", "12.5%", "2.5kg", "4.9分"
                val afterIdx = m.range.last + 1
                if (afterIdx < txt.length && !hasCurrencyOrYuan && UNIT_SUFFIX_AFTER_NUM.containsMatchIn(txt.substring(afterIdx, afterIdx + 1))) {
                    continue
                }
                // Ignore version / date / barcode artifacts before match
                val beforeIdx = m.range.first - 1
                if (beforeIdx >= 0 && !hasCurrencyOrYuan && txt[beforeIdx] in setOf('v', 'V', '.', '-')) {
                    if (txt[beforeIdx] != '-') continue
                }

                val cents = Money.parseCents(numStr) ?: continue
                if (cents !in 1L..MAX_ITEM_CENTS) continue
                if (parentAmountCents > 0L && cents > max(parentAmountCents * 4L, 200_000L) && !hasCurrencyOrYuan) continue

                out.add(
                    MoneyCandidate(
                        cents = cents,
                        isNegative = prefix == "-" || prefix == "−",
                        hasCurrencyOrYuan = hasCurrencyOrYuan,
                        hasDecimal = hasDecimal,
                        isExplicitPaidTag = tag.contains("实付") || tag.contains("到手") || tag.contains("折后") || tag.contains("券后"),
                        isExplicitOrigTag = tag.contains("原价") || tag.contains("吊牌"),
                        start = offset + m.range.first,
                        endExclusive = offset + m.range.last + 1,
                        tokenLeft = tok.left,
                    ),
                )
            }
            offset += txt.length + 1 // +1 for space join
        }
        return out
    }

    private fun extractMultPair(rowText: String, parentAmountCents: Long): Pair<Int, Long>? {
        val m = MULT_EXPR_REGEX.find(rowText) ?: return null
        val qtyRaw = m.groupValues[1]
        val unitRaw = m.groupValues[2]
        val qty = if (qtyRaw.contains('.')) {
            val w = qtyRaw.toDoubleOrNull() ?: return null
            if (w <= 0.0 || w > 999.0) return null
            1
        } else {
            qtyRaw.toIntOrNull()?.takeIf { it in 1..99 } ?: return null
        }
        val unitCents = Money.parseCents(unitRaw)?.takeIf { it in 1L..MAX_ITEM_CENTS } ?: return null
        if (parentAmountCents > 0L && unitCents > max(parentAmountCents * 4L, 200_000L)) return null
        return qty to unitCents
    }

    private fun extractStandaloneQty(rowText: String): Int? {
        STANDALONE_QTY_REGEX.findAll(rowText).lastOrNull()?.let { m ->
            return m.groupValues[1].toIntOrNull()?.takeIf { it in 1..99 }
        }
        CN_QTY_REGEX.findAll(rowText).lastOrNull()?.let { m ->
            return m.groupValues[1].toIntOrNull()?.takeIf { it in 1..99 }
        }
        return null
    }

    private fun stripNumericAndPriceSegments(rowText: String, moneyTokens: List<MoneyCandidate>): String {
        val chars = rowText.toCharArray()
        for (mm in MULT_EXPR_REGEX.findAll(rowText)) {
            for (idx in mm.range) {
                if (idx in chars.indices) chars[idx] = ' '
            }
        }
        for (m in moneyTokens) {
            val s = m.start.coerceIn(0, chars.size)
            val e = m.endExclusive.coerceIn(s, chars.size)
            for (idx in s until e) chars[idx] = ' '
        }
        return String(chars)
            .replace(STANDALONE_QTY_REGEX, " ")
            .replace(CN_QTY_REGEX, " ")
            .replace(Regex("(?:实付价?|到手价?|折后价?|券后价?|特惠价?|会员价|原价|吊牌价|单价|小计|数量)[:：]?"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun cleanProductName(raw: String): String? {
        var s = raw.trim()
            .replace(LEADING_SKU_OR_INDEX, "")
            .replace(PROMO_BADGE_PREFIX, "")
            .replace(TRAILING_SPEC_NOISE, " ")
            .replace(Regex("[*×xX¥￥:：]+$"), "")
            .replace(Regex("\\s+"), " ")
            .trim()
        if (s.length !in 2..60) return null
        val compact = s.filterNot(Char::isWhitespace)
        if (SPEC_CHROME_REGEX.matches(compact) || METADATA_NOISE_REGEX.containsMatchIn(compact) || SUMMARY_LABEL_REGEX.matches(compact)) {
            return null
        }
        val cjkOrLetters = s.count { it.code in 0x4E00..0x9FFF || it.isLetter() }
        if (cjkOrLetters < 2) return null
        val nonNameRatio = s.count { it.isDigit() || it in "¥￥.,/-+:*×xX%()（）" }.toDouble() / s.length
        if (nonNameRatio > 0.72) return null
        return s.take(48).trim()
    }

    private data class ChosenAmounts(
        val primaryCents: Long,
        val altCents: List<Long>,
        val quantity: Int,
        val explicitPaidChosen: Boolean,
        val singlePriceBeforeQtyCents: Long?,
    )

    private fun chooseRowAmounts(
        moneyTokens: List<MoneyCandidate>,
        multPair: Pair<Int, Long>?,
        explicitQty: Int?,
    ): ChosenAmounts {
        val positives = moneyTokens.filter { !it.isNegative && it.cents > 0L }
        val distinct = positives.map { it.cents }.distinct()
        val qty = (explicitQty ?: multPair?.first ?: 1).coerceIn(1, 99)

        if (positives.isEmpty()) {
            val fallbackCents = moneyTokens.first().cents
            return ChosenAmounts(fallbackCents, emptyList(), qty, false, null)
        }

        // 1. Explicit paid/coupon-price tag wins if present
        val explicitPaid = positives.lastOrNull { it.isExplicitPaidTag }
        if (explicitPaid != null) {
            val alts = distinct.filter { it != explicitPaid.cents }
            return ChosenAmounts(explicitPaid.cents, alts, qty, explicitPaidChosen = true, singlePriceBeforeQtyCents = null)
        }

        // 2. Supermarket "qty * unitPrice  subtotal" pattern (or 2 tokens matching p * qty == subtotal)
        if (distinct.size >= 2 && qty >= 2) {
            for (i in distinct.indices) {
                for (j in distinct.indices) {
                    if (i == j) continue
                    val unit = distinct[i]
                    val sub = distinct[j]
                    if (abs(unit * qty - sub) <= 2L) {
                        val alts = distinct.filter { it != sub }
                        return ChosenAmounts(sub, alts, qty, explicitPaidChosen = true, singlePriceBeforeQtyCents = null)
                    }
                }
            }
        }

        // 3. Explicit multPair (e.g. "2 * 12.80") with an additional final subtotal (e.g. "25.60")
        if (multPair != null && distinct.size >= 2) {
            val unitCents = multPair.second
            val subtotal = distinct.lastOrNull { it != unitCents } ?: distinct.last()
            val alts = distinct.filter { it != subtotal }
            return ChosenAmounts(subtotal, alts, qty, explicitPaidChosen = true, singlePriceBeforeQtyCents = null)
        }

        // 4. Two prices on one line without quantity relation (e.g. "¥39.90  ¥29.90" original vs promo)
        if (distinct.size >= 2) {
            val nonOrig = positives.filterNot { it.isExplicitOrigTag }.map { it.cents }.distinct()
            val chosen = if (nonOrig.isNotEmpty()) nonOrig.min() else distinct.min()
            val alts = distinct.filter { it != chosen }
            return ChosenAmounts(chosen, alts, qty, explicitPaidChosen = false, singlePriceBeforeQtyCents = null)
        }

        // 5. Single price p on row
        val single = distinct.single()
        val singlePriceForQty = if (qty >= 2 && single * qty <= MAX_ITEM_CENTS) single else null
        val alts = if (singlePriceForQty != null) listOf(single * qty) else emptyList()
        return ChosenAmounts(
            primaryCents = single,
            altCents = alts,
            quantity = qty,
            explicitPaidChosen = false,
            singlePriceBeforeQtyCents = singlePriceForQty,
        )
    }

    private fun isReasonableVerticalFollow(prev: VisualRow, curr: VisualRow): Boolean {
        val gap = curr.top - prev.bottom
        return gap in -prev.avgHeight..(prev.avgHeight * 3.0).toInt()
    }

    private fun isPriceContinuationForLastItem(
        lastItem: WorkingItem,
        row: VisualRow,
        moneyTokens: List<MoneyCandidate>,
        explicitQty: Int?,
        safeW: Int,
    ): Boolean {
        if (row.top - lastItem.bottom > lastItem.avgHeight * 3.2) return false
        val stripped = stripNumericAndPriceSegments(row.text, moneyTokens).filterNot(Char::isWhitespace)
        if (stripped.length > 6) return false
        val hasPaidOrQty = moneyTokens.any { it.isExplicitPaidTag } || explicitQty != null ||
            row.tokens.all { it.left >= (safeW * 0.45).toInt() }
        return hasPaidOrQty
    }

    private fun mergeTrailingPriceIntoItem(
        item: WorkingItem,
        row: VisualRow,
        chosen: ChosenAmounts,
        explicitQty: Int?,
    ) {
        if (explicitQty != null && explicitQty > item.quantity) {
            item.quantity = explicitQty
            if (!item.explicitPaidChosen && item.altCents.isEmpty() && item.primaryCents * explicitQty <= MAX_ITEM_CENTS) {
                item.singlePriceBeforeQtyCents = item.primaryCents
                item.altCents.add(item.primaryCents * explicitQty)
            }
        }
        val oldPrimary = item.primaryCents
        val newPrimary = chosen.primaryCents
        if (newPrimary != oldPrimary) {
            if (chosen.explicitPaidChosen || newPrimary < oldPrimary) {
                if (oldPrimary !in item.altCents) item.altCents.add(oldPrimary)
                item.primaryCents = newPrimary
                item.explicitPaidChosen = item.explicitPaidChosen || chosen.explicitPaidChosen
            } else {
                if (newPrimary !in item.altCents) item.altCents.add(newPrimary)
            }
        }
        for (a in chosen.altCents) {
            if (a != item.primaryCents && a !in item.altCents) item.altCents.add(a)
        }
        item.bottom = max(item.bottom, row.bottom)
    }

    private fun isQtyFollowRow(lastItem: WorkingItem, row: VisualRow): Boolean {
        val gap = row.top - lastItem.bottom
        return gap in -lastItem.avgHeight..(lastItem.avgHeight * 3.2).toInt()
    }

    private fun applyQuantityToItem(item: WorkingItem, qty: Int, rowBottom: Int) {
        if (qty <= 1) return
        item.quantity = qty
        if (!item.explicitPaidChosen && item.primaryCents * qty <= MAX_ITEM_CENTS) {
            item.singlePriceBeforeQtyCents = item.primaryCents
            val multTotal = item.primaryCents * qty
            if (multTotal != item.primaryCents && multTotal !in item.altCents) {
                item.altCents.add(multTotal)
            }
        }
        item.bottom = max(item.bottom, rowBottom)
    }

    private fun isWrappedTitleContinuation(
        prevRow: VisualRow,
        currRow: VisualRow,
        prevTitle: String,
        currTitle: String,
        safeW: Int,
    ): Boolean {
        val gap = currRow.top - prevRow.bottom
        if (gap !in -4..(prevRow.avgHeight * 1.4).toInt()) return false
        if (abs(currRow.left - prevRow.left) > safeW * 0.14) return false
        return prevTitle.length + currTitle.length <= 48
    }

    private fun isWrappedItemTitleBelow(
        item: WorkingItem,
        row: VisualRow,
        currTitle: String,
    ): Boolean {
        val gap = row.top - item.bottom
        if (gap !in -4..(item.avgHeight * 0.52).toInt()) return false
        if (abs(row.left - item.leftAnchor) > max(item.avgHeight, 24)) return false
        // Only merge genuine title wraps, not short unrelated labels
        return item.name.length in 6..26 && currTitle.length in 3..22 && item.name.length + currTitle.length <= 48
    }

    private fun resolveQuantityMultiplierAmbiguities(
        items: List<WorkingItem>,
        parentAmountCents: Long,
        extraFeeCents: Long,
        discountCents: Long,
    ) {
        val ambiguous = items.filter { !it.explicitPaidChosen && it.quantity >= 2 && it.singlePriceBeforeQtyCents != null }
        if (ambiguous.isEmpty()) return

        if (parentAmountCents <= 0L) {
            // Default e-commerce behavior without parent reference: keep unit price as primary and multiplied total in alt
            return
        }

        val targetItemsTotal = (parentAmountCents + discountCents - extraFeeCents).coerceAtLeast(1L)
        val sumAsIs = items.fold(0L) { acc, it -> acc + it.primaryCents }
        val sumMultiplied = items.fold(0L) { acc, it ->
            val unit = if (!it.explicitPaidChosen && it.quantity >= 2) it.singlePriceBeforeQtyCents else null
            acc + (unit?.let { u -> u * it.quantity } ?: it.primaryCents)
        }

        if (abs(sumMultiplied - targetItemsTotal) < abs(sumAsIs - targetItemsTotal)) {
            for (it in ambiguous) {
                val unit = it.singlePriceBeforeQtyCents ?: continue
                val mult = unit * it.quantity
                if (mult in 1L..MAX_ITEM_CENTS && mult != unit) {
                    it.primaryCents = mult
                    it.altCents.remove(mult)
                    if (unit !in it.altCents) it.altCents.add(0, unit)
                }
            }
        }
    }

    private fun findPageOverlapCount(existing: List<WorkingItem>, incoming: List<WorkingItem>): Int {
        val maxK = min(4, min(existing.size, incoming.size))
        for (k in maxK downTo 1) {
            val tail = existing.subList(existing.size - k, existing.size)
            val head = incoming.subList(0, k)
            val allMatch = tail.indices.all { idx ->
                val a = tail[idx]
                val b = head[idx]
                a.primaryCents == b.primaryCents &&
                    a.name.filterNot(Char::isWhitespace) == b.name.filterNot(Char::isWhitespace)
            }
            if (allMatch) return k
        }
        return 0
    }

    fun inferCategory(
        itemName: String,
        availableCategories: List<String>,
        fallbackCategory: String,
        direction: Direction = Direction.EXPENSE,
    ): String {
        if (direction == Direction.INCOME) return fallbackCategory
        val lower = itemName.lowercase(Locale.ROOT)
        val available = availableCategories.map { it.trim() }.filter { it.isNotEmpty() }

        fun pickFirstMatching(vararg candidates: String): String? {
            for (cand in candidates) {
                available.firstOrNull { it == cand }?.let { return it }
            }
            for (cand in candidates) {
                available.firstOrNull { cand in it || it in cand }?.let { return it }
            }
            return null
        }

        return when {
            Regex("猫砂|猫粮|狗粮|宠物|冻干猫|猫条|猫罐|逗猫|狗窝|宠物尿垫").containsMatchIn(lower) ->
                pickFirstMatching("宠物", "爱宠", "日用", "购物") ?: fallbackCategory
            Regex("奶粉|尿不湿|纸尿裤|湿巾宝宝|辅食|婴儿|奶瓶|母婴").containsMatchIn(lower) ->
                pickFirstMatching("母婴", "育儿", "日用", "购物") ?: fallbackCategory
            Regex("布洛芬|感冒|药|创可贴|碘伏|维生素|益生菌|钙片|护眼|口罩|医用|挂号|体检").containsMatchIn(lower) ->
                pickFirstMatching("医疗", "医疗健康", "健康") ?: fallbackCategory
            Regex("抽纸|卷纸|卫生纸|湿厕纸|厨房用纸|纸巾|洗衣液|柔顺剂|洗洁精|洁厕|消毒|垃圾袋|保鲜膜|保鲜袋|牙膏|牙刷|洗发|沐浴|护发|香皂|洗手液|棉签|化妆棉|卫生巾|拖把|抹布").containsMatchIn(lower) ->
                pickFirstMatching("日用", "日用百货", "家居日用", "居家", "购物") ?: fallbackCategory
            Regex("牛肉|猪肉|羊肉|鸡胸|鸡翅|排骨|三文鱼|虾|海鲜|鸡蛋|牛奶|鲜奶|酸奶|奶酪|黄油|瑞士卷|千层|面包|吐司|蛋糕|咖啡|茶饮|果汁|可乐|雪碧|气泡水|矿泉水|苏打水|水果|苹果|蓝莓|草莓|车厘子|榴莲|西瓜|西蓝花|番茄|蔬菜|生菜|土豆|零食|薯片|坚果|饼干|巧克力|冰淇淋|泡面|大米|食用油|酱油|调料|外卖|餐|火锅|麻辣烫|烧烤|早餐|午餐|晚餐").containsMatchIn(lower) ->
                pickFirstMatching("餐饮", "餐饮美食", "买菜", "零食水果", "食品") ?: fallbackCategory
            Regex("数据线|充电器|充电宝|氮化镓|耳机|音箱|键盘|鼠标|u盘|硬盘|手机壳|钢化膜|插排|插座|电池|灯泡|数码|配件|路由器|支架").containsMatchIn(lower) ->
                pickFirstMatching("数码", "购物", "购物消费", "电子产品") ?: fallbackCategory
            Regex("外套|卫衣|t恤|衬衫|牛仔裤|裤子|袜子|内衣|鞋子|运动鞋|羽绒服|连衣裙|帽子|围巾|服饰").containsMatchIn(lower) ->
                pickFirstMatching("服饰", "服饰美容", "购物") ?: fallbackCategory
            Regex("护肤|洗面奶|面霜|防晒|精华|口红|粉底|面膜|爽肤水|乳液").containsMatchIn(lower) ->
                pickFirstMatching("美妆", "服饰", "日用", "购物") ?: fallbackCategory
            Regex("积木|乐高|桌游|手办|电影|游戏|玩具|猫玩具|会员卡").containsMatchIn(lower) ->
                pickFirstMatching("娱乐", "购物") ?: fallbackCategory
            Regex("笔记本|钢笔|中性笔|A4纸|文件夹|书|教材|文具").containsMatchIn(lower) ->
                pickFirstMatching("教育", "办公", "购物") ?: fallbackCategory
            else -> fallbackCategory
        }
    }
}

/**
 * Aggregates receipt line items by category (keeping optional standalone items unmerged)
 * and balances exact integer cents onto `parentAmountCents`.
 */
object BillSplitApportioner {
    fun apportion(
        parentAmountCents: Long,
        primaryCategory: String,
        items: List<SelectedReceiptItem>,
        mode: SplitApportionMode = SplitApportionMode.PROPORTIONAL,
    ): ApportionResult {
        if (parentAmountCents !in BillSplitPlanner.MIN_LINES.toLong()..Money.MAX_CENTS) {
            return ApportionResult(ok = false, mode = mode, error = "原账单金额不支持拆分")
        }
        val validItems = items.filter { it.amountCents > 0L }
        if (validItems.isEmpty()) {
            return ApportionResult(ok = false, mode = mode, error = "请至少勾选或保留 1 件有效商品")
        }

        val cleanPrimaryCat = primaryCategory.trim().take(24).ifBlank {
            validItems.first().category.trim().take(24).ifBlank { "其他" }
        }

        val rawSelectedTotal = validItems.fold(0L) { acc, item -> Math.addExact(acc, item.amountCents) }

        data class MutableBucket(
            val category: String,
            val items: MutableList<SelectedReceiptItem>,
            var rawCents: Long,
            val standalone: Boolean,
        )

        val buckets = ArrayList<MutableBucket>()
        val groupedByCat = LinkedHashMap<String, MutableBucket>()

        for (raw in validItems) {
            val cat = raw.category.trim().take(24).ifBlank { cleanPrimaryCat }
            if (raw.standalone) {
                buckets.add(
                    MutableBucket(
                        category = cat,
                        items = mutableListOf(raw),
                        rawCents = raw.amountCents,
                        standalone = true,
                    ),
                )
            } else {
                val existing = groupedByCat[cat]
                if (existing == null) {
                    val created = MutableBucket(
                        category = cat,
                        items = mutableListOf(raw),
                        rawCents = raw.amountCents,
                        standalone = false,
                    )
                    groupedByCat[cat] = created
                    buckets.add(created)
                } else {
                    existing.items.add(raw)
                    existing.rawCents = Math.addExact(existing.rawCents, raw.amountCents)
                }
            }
        }

        // Place non-standalone primary category bucket first so child #1 inherits primary record continuity.
        val primaryBucketIdx = buckets.indexOfFirst { !it.standalone && it.category == cleanPrimaryCat }
        if (primaryBucketIdx > 0) {
            val moved = buckets.removeAt(primaryBucketIdx)
            buckets.add(0, moved)
        }

        return when (mode) {
            SplitApportionMode.PROPORTIONAL -> {
                if (buckets.size < BillSplitPlanner.MIN_LINES) {
                    return ApportionResult(
                        ok = false,
                        mode = mode,
                        rawSelectedTotalCents = rawSelectedTotal,
                        error = "请至少分配到 ${BillSplitPlanner.MIN_LINES} 个不同分类（或将某件商品设为「单列」）",
                    )
                }
                if (buckets.size > BillSplitPlanner.MAX_LINES) {
                    return ApportionResult(
                        ok = false,
                        mode = mode,
                        rawSelectedTotalCents = rawSelectedTotal,
                        error = "汇总后共 ${buckets.size} 笔拆单（上限 ${BillSplitPlanner.MAX_LINES} 笔），请合并分类或取消部分「单列」",
                    )
                }
                if (parentAmountCents < buckets.size.toLong()) {
                    return ApportionResult(
                        ok = false,
                        mode = mode,
                        rawSelectedTotalCents = rawSelectedTotal,
                        error = "原账单实付过小，无法拆分为 ${buckets.size} 笔（每笔须至少 ¥0.01）",
                    )
                }

                val allocated = distributeProportionally(
                    targetTotalCents = parentAmountCents,
                    weights = buckets.map { it.rawCents },
                )
                val outLines = buckets.mapIndexed { idx, b ->
                    ApportionedSplitLine(
                        category = b.category,
                        rawCents = b.rawCents,
                        amountCents = allocated[idx],
                        note = composeBucketNote(b.items),
                        itemCount = b.items.size,
                        standalone = b.standalone,
                        reimbursePending = b.items.all { it.reimbursePending },
                    )
                }
                ApportionResult(
                    ok = true,
                    mode = mode,
                    lines = outLines,
                    rawSelectedTotalCents = rawSelectedTotal,
                    adjustmentCents = parentAmountCents - rawSelectedTotal,
                )
            }

            SplitApportionMode.RESIDUAL_TO_PRIMARY -> {
                val primaryNonStandaloneIdx = buckets.indexOfFirst { !it.standalone && it.category == cleanPrimaryCat }
                if (primaryNonStandaloneIdx >= 0) {
                    if (buckets.size < BillSplitPlanner.MIN_LINES) {
                        return ApportionResult(
                            ok = false,
                            mode = mode,
                            rawSelectedTotalCents = rawSelectedTotal,
                            error = "请至少分配到 ${BillSplitPlanner.MIN_LINES} 个不同分类（或将某件商品设为「单列」）",
                        )
                    }
                    if (buckets.size > BillSplitPlanner.MAX_LINES) {
                        return ApportionResult(
                            ok = false,
                            mode = mode,
                            rawSelectedTotalCents = rawSelectedTotal,
                            error = "汇总后共 ${buckets.size} 笔拆单（上限 ${BillSplitPlanner.MAX_LINES} 笔），请合并分类或取消部分「单列」",
                        )
                    }
                    val othersRaw = buckets.withIndex()
                        .filter { it.index != primaryNonStandaloneIdx }
                        .fold(0L) { acc, indexed -> Math.addExact(acc, indexed.value.rawCents) }
                    val primaryFinal = parentAmountCents - othersRaw
                    if (primaryFinal < 1L) {
                        return ApportionResult(
                            ok = false,
                            mode = mode,
                            rawSelectedTotalCents = rawSelectedTotal,
                            error = "其他分类商品原价合计 ¥${Money.format(othersRaw)} 已达或超出原单实付 ¥${Money.format(parentAmountCents)}，请切回「按比例分摊」",
                        )
                    }
                    val outLines = buckets.mapIndexed { idx, b ->
                        val amt = if (idx == primaryNonStandaloneIdx) primaryFinal else b.rawCents
                        ApportionedSplitLine(
                            category = b.category,
                            rawCents = b.rawCents,
                            amountCents = amt,
                            note = composeBucketNote(b.items),
                            itemCount = b.items.size,
                            standalone = b.standalone,
                            reimbursePending = b.items.all { it.reimbursePending },
                        )
                    }
                    ApportionResult(
                        ok = true,
                        mode = mode,
                        lines = outLines,
                        rawSelectedTotalCents = rawSelectedTotal,
                        adjustmentCents = parentAmountCents - rawSelectedTotal,
                    )
                } else {
                    val othersRaw = buckets.fold(0L) { acc, b -> Math.addExact(acc, b.rawCents) }
                    when {
                        othersRaw == parentAmountCents -> {
                            if (buckets.size !in BillSplitPlanner.MIN_LINES..BillSplitPlanner.MAX_LINES) {
                                return ApportionResult(
                                    ok = false,
                                    mode = mode,
                                    rawSelectedTotalCents = rawSelectedTotal,
                                    error = if (buckets.size < BillSplitPlanner.MIN_LINES) {
                                        "请至少分配到 ${BillSplitPlanner.MIN_LINES} 个不同分类（或将某件商品设为「单列」）"
                                    } else {
                                        "汇总后共 ${buckets.size} 笔拆单（上限 ${BillSplitPlanner.MAX_LINES} 笔），请合并分类"
                                    },
                                )
                            }
                            ApportionResult(
                                ok = true,
                                mode = mode,
                                lines = buckets.map { b ->
                                    ApportionedSplitLine(
                                        category = b.category,
                                        rawCents = b.rawCents,
                                        amountCents = b.rawCents,
                                        note = composeBucketNote(b.items),
                                        itemCount = b.items.size,
                                        standalone = b.standalone,
                                        reimbursePending = b.items.all { it.reimbursePending },
                                    )
                                },
                                rawSelectedTotalCents = rawSelectedTotal,
                                adjustmentCents = 0L,
                            )
                        }

                        othersRaw < parentAmountCents -> {
                            val totalLines = buckets.size + 1
                            if (totalLines > BillSplitPlanner.MAX_LINES) {
                                return ApportionResult(
                                    ok = false,
                                    mode = mode,
                                    rawSelectedTotalCents = rawSelectedTotal,
                                    error = "加上主分类差额共 $totalLines 笔（上限 ${BillSplitPlanner.MAX_LINES} 笔），请减少分类或将部分商品归入「$cleanPrimaryCat」",
                                )
                            }
                            val remainder = parentAmountCents - othersRaw
                            val outLines = ArrayList<ApportionedSplitLine>(totalLines)
                            outLines.add(
                                ApportionedSplitLine(
                                    category = cleanPrimaryCat,
                                    rawCents = 0L,
                                    amountCents = remainder,
                                    note = "其余商品及整单差额",
                                    itemCount = 0,
                                    standalone = false,
                                    reimbursePending = false,
                                ),
                            )
                            for (b in buckets) {
                                outLines.add(
                                    ApportionedSplitLine(
                                        category = b.category,
                                        rawCents = b.rawCents,
                                        amountCents = b.rawCents,
                                        note = composeBucketNote(b.items),
                                        itemCount = b.items.size,
                                        standalone = b.standalone,
                                        reimbursePending = b.items.all { it.reimbursePending },
                                    ),
                                )
                            }
                            ApportionResult(
                                ok = true,
                                mode = mode,
                                lines = outLines,
                                rawSelectedTotalCents = rawSelectedTotal,
                                adjustmentCents = remainder,
                            )
                        }

                        else -> ApportionResult(
                            ok = false,
                            mode = mode,
                            rawSelectedTotalCents = rawSelectedTotal,
                            error = "已选商品原价合计 ¥${Money.format(othersRaw)} 超出原单实付 ¥${Money.format(parentAmountCents)}，请切回「按比例分摊」或调整金额",
                        )
                    }
                }
            }
        }
    }

    private fun distributeProportionally(targetTotalCents: Long, weights: List<Long>): LongArray {
        val n = weights.size
        val out = LongArray(n)
        val totalWeight = weights.fold(BigInteger.ZERO) { acc, w -> acc.add(BigInteger.valueOf(w)) }
        val targetBig = BigInteger.valueOf(targetTotalCents)

        val remainders = ArrayList<Pair<Int, BigInteger>>(n)
        var sum = 0L
        var anyZero = false
        for (i in 0 until n) {
            val numer = targetBig.multiply(BigInteger.valueOf(weights[i]))
            val q = numer.divide(totalWeight).toLong()
            val r = numer.mod(totalWeight)
            out[i] = q
            sum += q
            if (q <= 0L) anyZero = true
            remainders.add(i to r)
        }

        if (anyZero) {
            // Guarantee every line >= 1 cent, then distribute the remaining cents via Largest Remainder.
            val distributable = BigInteger.valueOf(targetTotalCents - n.toLong())
            remainders.clear()
            sum = 0L
            for (i in 0 until n) {
                val numer = distributable.multiply(BigInteger.valueOf(weights[i]))
                val q = 1L + numer.divide(totalWeight).toLong()
                val r = numer.mod(totalWeight)
                out[i] = q
                sum += q
                remainders.add(i to r)
            }
        }

        var shortfall = (targetTotalCents - sum).toInt()
        if (shortfall > 0) {
            val ranked = remainders.sortedWith(
                compareByDescending<Pair<Int, BigInteger>> { it.second }
                    .thenByDescending { weights[it.first] }
                    .thenBy { it.first },
            )
            var idx = 0
            while (shortfall > 0) {
                out[ranked[idx % n].first] += 1L
                shortfall--
                idx++
            }
        }
        return out
    }

    internal fun composeBucketNote(items: List<SelectedReceiptItem>): String {
        val names = items.mapNotNull { item ->
            val clean = item.name.trim().take(20)
            if (clean.isEmpty()) null
            else if (item.quantity > 1 && !clean.contains("×") && !clean.contains("x", ignoreCase = true)) {
                "$clean×${item.quantity}"
            } else {
                clean
            }
        }
        if (names.isEmpty()) return ""
        val joined = when {
            names.size == 1 -> names[0]
            names.size <= 3 -> names.joinToString("、")
            else -> "${names.take(3).joinToString("、")}等${names.size}件"
        }
        return joined.take(160)
    }
}
