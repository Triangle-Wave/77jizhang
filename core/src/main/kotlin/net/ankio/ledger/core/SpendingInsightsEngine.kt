package net.ankio.ledger.core

import java.security.MessageDigest
import java.text.Normalizer
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.round
import kotlin.math.roundToLong

/**
 * Pure deterministic analytics engine for:
 * 1. Merchant Profile aggregation (exact key + payee alias + chain brand normalization, net-paid semantics)
 * 2. Large/occasional expense denoise filtering & transparent hidden totals
 * 3. 3D rankings (Category with MoM/YoY attribution, #Tag cross-category rollup, Merchant ranking)
 */

enum class DenoiseFilterMode(
    val key: String,
    val minExpenseCents: Long?,
    val includeBudgetExcluded: Boolean,
) {
    OFF("OFF", null, false),
    THRESHOLD_500("THRESHOLD_500", 50_000L, true),
    THRESHOLD_1000("THRESHOLD_1000", 100_000L, true),
    THRESHOLD_2000("THRESHOLD_2000", 200_000L, true),
    BUDGET_EXCLUDED_ONLY("BUDGET_EXCLUDED_ONLY", null, true);

    companion object {
        fun parse(raw: String?): DenoiseFilterMode {
            val clean = raw?.trim()?.uppercase(Locale.ROOT).orEmpty()
            return entries.firstOrNull { it.key == clean } ?: OFF
        }
    }
}

data class InsightBillRow(
    val id: Long,
    val uid: String,
    val bookUid: String?,
    val merchant: String,
    val category: String,
    val note: String,
    val amountCents: Long?,
    val direction: Direction?,
    val occurredAt: Long,
    val state: RecordState,
    val deleted: Boolean = false,
    val isAaSettlement: Boolean = false,
    val reimburseStatus: String = "NONE",
    val reimburseOffsetBatchUid: String? = null,
    val excludeFromBudget: Boolean = false,
    val refundOriginalCents: Long? = null,
    val refundedCents: Long? = null,
    val subCategory: String = "",
)

data class MerchantMonthPoint(
    val month: String,
    val label: String,
    val count: Int,
    val amountCents: Long,
)

data class MerchantProfileResult(
    val merchantName: String,
    val brandKey: String,
    val primaryCategory: String,
    val direction: Direction,
    val visitCount: Int,
    val totalNetCents: Long,
    val avgNetCents: Long,
    val categorySharePct: Double,
    val primaryCategoryMerchantCents: Long,
    val primaryCategoryTotalCents: Long,
    val firstVisitAt: Long?,
    val firstVisitDate: String?,
    val lastVisitAt: Long?,
    val lastVisitDate: String?,
    val monthlyTrend: List<MerchantMonthPoint>,
    val variants: List<BrandVariantStat>,
    val timelineTotalCount: Int,
    val hasMore: Boolean,
    val timelineRows: List<InsightBillRow>,
    val matchedRecordIds: List<Long>,
)

data class CategoryAttribution(
    val deltaCents: Long,
    val deltaPct: Int,
    val topMerchants: List<String>,
    val summaryText: String,
)

data class SubCategoryRankItem(
    val name: String,
    val rawName: String,
    val isDirectParent: Boolean,
    val amountCents: Long,
    val count: Int,
    val sharePct: Double,
)

data class CategoryRankItem(
    val direction: Direction,
    val name: String,
    val amountCents: Long,
    val count: Int,
    val sharePct: Double,
    val prevAmountCents: Long,
    val deltaCents: Long,
    val deltaPct: Int?,
    val attribution: CategoryAttribution?,
    val subcategories: List<SubCategoryRankItem> = emptyList(),
)

data class TagRankItem(
    val tag: String,
    val amountCents: Long,
    val count: Int,
    val categoryCount: Int,
    val sharePct: Double,
)

data class StatsMonthPoint(
    val month: String,
    val expenseCents: Long,
    val incomeCents: Long,
    val expenseCount: Int,
    val incomeCount: Int,
)

data class StatsPeriodTotals(
    val expenseCents: Long,
    val incomeCents: Long,
    val expenseCount: Int,
    val incomeCount: Int,
)

data class DenoiseSummary(
    val mode: DenoiseFilterMode,
    val hiddenExpenseCount: Int,
    val hiddenExpenseCents: Long,
)

data class StatsInsightsResult(
    val period: String,
    val isAnnual: Boolean,
    val denoise: DenoiseSummary,
    val months: List<StatsMonthPoint>,
    val totals: StatsPeriodTotals,
    val previousTotals: StatsPeriodTotals,
    val expenseCategories: List<CategoryRankItem>,
    val incomeCategories: List<CategoryRankItem>,
    val expenseTags: List<TagRankItem>,
    val incomeTags: List<TagRankItem>,
    val allTags: List<TagRankItem>,
    val expenseMerchants: List<BrandAggregateItem>,
    val incomeMerchants: List<BrandAggregateItem>,
)

object MerchantIdentityResolver {
    private val whitespace = Regex("[\\s\\p{Z}]+")
    private val genericNames = setOf(
        "", "未知", "其他", "未知商户", "未知商家", "未填写商户", "未填写商家",
        "商家", "商户", "收款方", "付款方", "微信支付", "支付宝",
        "支付宝支出", "支付宝收入", "微信支出", "微信收入", "淘宝支出",
        "支出记账", "收入记账", "微信用户", "用户", "未命名商户",
    )

    fun exactMerchantKey(name: String): String? {
        val normalized = whitespace.replace(Normalizer.normalize(name, Normalizer.Form.NFKC), " ")
            .trim()
            .lowercase(Locale.ROOT)
        if (normalized in genericNames || LocalOcrBillParser.isMerchantInterfaceText(normalized)) {
            return null
        }
        val digest = MessageDigest.getInstance("SHA-256").digest(normalized.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it.toInt() and 255) }
    }

    data class TargetMatcher(
        val displayName: String,
        val brandKey: String,
        private val explicitBrandKey: String?,
        private val targetExactKey: String?,
        private val targetResolvedBrandKey: String,
        private val targetRawLower: String,
        private val targetDisplayLower: String,
    ) {
        fun matches(
            rawMerchant: String,
            brandOverrides: Map<String, BrandOverrideRule>,
            payeeAliases: Map<String, String>,
        ): Boolean {
            val cleanRaw = rawMerchant.trim()
            val rowBrand = MerchantBrandNormalizer.resolveBrand(cleanRaw, brandOverrides, payeeAliases)
            if (explicitBrandKey != null) {
                return rowBrand.brandKey == explicitBrandKey
            }
            if (targetExactKey == null) {
                val rawLower = cleanRaw.lowercase(Locale.ROOT)
                return rawLower == targetRawLower || rowBrand.brandName.lowercase(Locale.ROOT) == targetDisplayLower
            }
            if (rowBrand.brandKey == targetResolvedBrandKey) return true
            val rowExact = exactMerchantKey(cleanRaw)
            if (rowExact != null && rowExact == targetExactKey) return true
            val rowAliasDisplay = lookupAlias(cleanRaw, payeeAliases)
            if (rowAliasDisplay != null && exactMerchantKey(rowAliasDisplay) == targetExactKey) return true
            return false
        }
    }

    internal fun lookupAlias(rawMerchant: String, payeeAliases: Map<String, String>): String? =
        MerchantBrandNormalizer.findPayeeAlias(rawMerchant, payeeAliases)

    fun buildTargetMatcher(
        queryMerchant: String,
        queryBrandKey: String? = null,
        brandOverrides: Map<String, BrandOverrideRule> = emptyMap(),
        payeeAliases: Map<String, String> = emptyMap(),
    ): TargetMatcher {
        val cleanQuery = queryMerchant.trim().ifEmpty { "未命名商户" }
        val explicitKey = queryBrandKey?.trim()?.takeIf { it.isNotEmpty() }?.lowercase(Locale.ROOT)
        val resolved = MerchantBrandNormalizer.resolveBrand(cleanQuery, brandOverrides, payeeAliases)
        val aliasedDisplay = lookupAlias(cleanQuery, payeeAliases)?.trim()?.takeIf { it.isNotEmpty() }
        val displayName = when {
            resolved.isOverridden -> resolved.brandName
            resolved.brandName.isNotEmpty() -> resolved.brandName
            aliasedDisplay != null -> aliasedDisplay
            else -> cleanQuery
        }
        val targetExactKey = exactMerchantKey(displayName) ?: exactMerchantKey(cleanQuery)
        return TargetMatcher(
            displayName = displayName,
            brandKey = explicitKey ?: resolved.brandKey,
            explicitBrandKey = explicitKey,
            targetExactKey = targetExactKey,
            targetResolvedBrandKey = resolved.brandKey,
            targetRawLower = cleanQuery.lowercase(Locale.ROOT),
            targetDisplayLower = displayName.lowercase(Locale.ROOT),
        )
    }
}

object SpendingInsightsEngine {
    private val dateFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd", Locale.ROOT)
    private val ignoredAttributionNames = setOf("", "未命名商户", "其他", "待补全商户")

    /**
     * Authoritative net-paid eligibility check:
     * POSTED only, not deleted, not AA settlement, not REIMBURSED expense,
     * not reimbursement-offset income, and strictly positive net cents after refunds.
     */
    fun effectiveNetCents(row: InsightBillRow): Long? {
        if (row.deleted || row.state != RecordState.POSTED || row.isAaSettlement) return null
        val dir = row.direction ?: return null
        if (dir == Direction.EXPENSE && row.reimburseStatus.equals("REIMBURSED", ignoreCase = true)) return null
        if (dir == Direction.INCOME && !row.reimburseOffsetBatchUid.isNullOrBlank()) return null

        val rawAmount = row.amountCents ?: return null
        val net = if (row.refundOriginalCents != null && row.refundedCents != null) {
            val expectedNet = (row.refundOriginalCents - row.refundedCents).coerceAtLeast(0L)
            if (rawAmount == expectedNet) rawAmount else expectedNet
        } else {
            rawAmount
        }
        return net.takeIf { it > 0L }
    }

    fun isDenoiseExcluded(row: InsightBillRow, netCents: Long, mode: DenoiseFilterMode): Boolean {
        if (mode == DenoiseFilterMode.OFF || row.direction != Direction.EXPENSE) return false
        if (mode.includeBudgetExcluded && row.excludeFromBudget) return true
        val threshold = mode.minExpenseCents
        return threshold != null && netCents >= threshold
    }

    fun computeMerchantProfile(
        rows: List<InsightBillRow>,
        queryMerchant: String,
        queryBrandKey: String? = null,
        direction: Direction = Direction.EXPENSE,
        scopeBookUid: String? = null,
        allBooks: Boolean = false,
        asOfMonth: YearMonth = YearMonth.now(),
        zone: ZoneId = ZoneId.systemDefault(),
        brandOverrides: Map<String, BrandOverrideRule> = emptyMap(),
        payeeAliases: Map<String, String> = emptyMap(),
        offset: Int = 0,
        limit: Int = 30,
    ): MerchantProfileResult {
        val cleanScopeBook = scopeBookUid?.trim().orEmpty()
        val matcher = MerchantIdentityResolver.buildTargetMatcher(
            queryMerchant = queryMerchant,
            queryBrandKey = queryBrandKey,
            brandOverrides = brandOverrides,
            payeeAliases = payeeAliases,
        )

        val eligibleDirectionRows = ArrayList<Pair<InsightBillRow, Long>>()
        val catTotalsAllMerchants = LinkedHashMap<String, Long>()
        for (row in rows) {
            if (!allBooks && row.bookUid.orEmpty() != cleanScopeBook) continue
            if (row.direction != direction) continue
            val net = effectiveNetCents(row) ?: continue
            eligibleDirectionRows.add(row to net)
            val cat = row.category.trim().ifEmpty { "其他" }
            catTotalsAllMerchants[cat] = safeAdd(catTotalsAllMerchants[cat] ?: 0L, net)
        }

        val matched = ArrayList<Pair<InsightBillRow, Long>>()
        val merchantCatTotals = LinkedHashMap<String, Long>()
        val merchantCatCounts = LinkedHashMap<String, Int>()
        val merchantCatLastAt = LinkedHashMap<String, Long>()
        val samples = ArrayList<MerchantBillSample>()
        var totalNetCents = 0L
        var firstAt: Long? = null
        var lastAt: Long? = null

        for ((row, net) in eligibleDirectionRows) {
            val rawMerchant = row.merchant.trim().ifEmpty { "未命名商户" }
            if (!matcher.matches(rawMerchant, brandOverrides, payeeAliases)) continue
            matched.add(row to net)
            totalNetCents = safeAdd(totalNetCents, net)
            firstAt = if (firstAt == null) row.occurredAt else minOf(firstAt, row.occurredAt)
            lastAt = if (lastAt == null) row.occurredAt else maxOf(lastAt, row.occurredAt)

            val cat = row.category.trim().ifEmpty { "其他" }
            merchantCatTotals[cat] = safeAdd(merchantCatTotals[cat] ?: 0L, net)
            merchantCatCounts[cat] = (merchantCatCounts[cat] ?: 0) + 1
            merchantCatLastAt[cat] = maxOf(merchantCatLastAt[cat] ?: Long.MIN_VALUE, row.occurredAt)

            samples.add(MerchantBillSample(row.id, rawMerchant, cat, net, row.occurredAt))
        }

        val sortedMatched = matched.sortedWith(
            compareByDescending<Pair<InsightBillRow, Long>> { it.first.occurredAt }
                .thenByDescending { it.first.id },
        )

        val primaryCategory = merchantCatTotals.keys.maxWithOrNull(
            compareBy<String> { merchantCatTotals[it] ?: 0L }
                .thenBy { merchantCatCounts[it] ?: 0 }
                .thenBy { merchantCatLastAt[it] ?: Long.MIN_VALUE },
        ) ?: "其他"

        val primaryCatMerchantCents = merchantCatTotals[primaryCategory] ?: 0L
        val primaryCatTotalCents = catTotalsAllMerchants[primaryCategory] ?: 0L
        val categorySharePct = if (primaryCatTotalCents > 0L && primaryCatMerchantCents > 0L) {
            (round((primaryCatMerchantCents.toDouble() * 1000.0) / primaryCatTotalCents.toDouble()) / 10.0)
                .coerceIn(0.0, 100.0)
        } else {
            0.0
        }

        val visitCount = matched.size
        val avgNetCents = if (visitCount > 0) {
            (totalNetCents.toDouble() / visitCount.toDouble()).roundToLong()
        } else {
            0L
        }

        // 12-month continuous trend ending at asOfMonth
        val monthRange = (11 downTo 0).map { asOfMonth.minusMonths(it.toLong()) }
        val monthAmounts = LongArray(12)
        val monthCounts = IntArray(12)
        val monthIndex = monthRange.withIndex().associate { (idx, ym) -> ym to idx }
        for ((row, net) in matched) {
            val ym = YearMonth.from(Instant.ofEpochMilli(row.occurredAt).atZone(zone))
            val idx = monthIndex[ym] ?: continue
            monthAmounts[idx] = safeAdd(monthAmounts[idx], net)
            monthCounts[idx] += 1
        }
        val monthlyTrend = monthRange.mapIndexed { idx, ym ->
            MerchantMonthPoint(
                month = ym.toString(),
                label = "${ym.monthValue}月",
                count = monthCounts[idx],
                amountCents = monthAmounts[idx],
            )
        }

        val aggregated = MerchantBrandNormalizer.aggregateMerchants(
            bills = samples,
            direction = direction,
            sortBy = "amount",
            overrides = brandOverrides,
            payeeAliases = payeeAliases,
        )
        val resolvedBrand = aggregated.firstOrNull()
        val displayName = resolvedBrand?.brandName ?: matcher.displayName
        val resolvedKey = resolvedBrand?.brandKey ?: matcher.brandKey

        val safeOffset = offset.coerceAtLeast(0)
        val safeLimit = limit.coerceIn(1, 100)
        val slice = if (safeOffset >= sortedMatched.size) {
            emptyList()
        } else {
            sortedMatched.subList(safeOffset, minOf(sortedMatched.size, safeOffset + safeLimit))
                .map { (row, net) -> row.copy(amountCents = net) }
        }
        val hasMore = safeOffset + slice.size < sortedMatched.size

        return MerchantProfileResult(
            merchantName = displayName,
            brandKey = resolvedKey,
            primaryCategory = primaryCategory,
            direction = direction,
            visitCount = visitCount,
            totalNetCents = totalNetCents,
            avgNetCents = avgNetCents,
            categorySharePct = categorySharePct,
            primaryCategoryMerchantCents = primaryCatMerchantCents,
            primaryCategoryTotalCents = primaryCatTotalCents,
            firstVisitAt = firstAt,
            firstVisitDate = firstAt?.let { formatDate(it, zone) },
            lastVisitAt = lastAt,
            lastVisitDate = lastAt?.let { formatDate(it, zone) },
            monthlyTrend = monthlyTrend,
            variants = resolvedBrand?.variants.orEmpty(),
            timelineTotalCount = sortedMatched.size,
            hasMore = hasMore,
            timelineRows = slice,
            matchedRecordIds = sortedMatched.map { it.first.id },
        )
    }

    fun computeStatsInsights(
        rows: List<InsightBillRow>,
        period: String,
        denoiseMode: DenoiseFilterMode = DenoiseFilterMode.OFF,
        scopeBookUid: String? = null,
        brandOverrides: Map<String, BrandOverrideRule> = emptyMap(),
        payeeAliases: Map<String, String> = emptyMap(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): StatsInsightsResult {
        val cleanPeriod = period.trim()
        val isAnnual = Regex("\\d{4}").matches(cleanPeriod)
        require(isAnnual || Regex("\\d{4}-\\d{2}").matches(cleanPeriod)) {
            "周期格式须为 yyyy-MM 或 yyyy：$period"
        }
        val cleanScopeBook = scopeBookUid?.trim().orEmpty()

        val trendMonths: List<YearMonth>
        val curYearMonths: Set<YearMonth>
        val prevYearMonths: Set<YearMonth>
        if (isAnnual) {
            val year = cleanPeriod.toInt()
            trendMonths = (1..12).map { YearMonth.of(year, it) }
            curYearMonths = trendMonths.toSet()
            prevYearMonths = (1..12).map { YearMonth.of(year - 1, it) }.toSet()
        } else {
            val ym = YearMonth.parse(cleanPeriod)
            trendMonths = (5 downTo 0).map { ym.minusMonths(it.toLong()) }
            curYearMonths = setOf(ym)
            prevYearMonths = setOf(ym.minusMonths(1))
        }
        val trendMonthIndex = trendMonths.withIndex().associate { (i, ym) -> ym to i }

        val trendExp = LongArray(trendMonths.size)
        val trendInc = LongArray(trendMonths.size)
        val trendExpCount = IntArray(trendMonths.size)
        val trendIncCount = IntArray(trendMonths.size)

        var curExp = 0L
        var curInc = 0L
        var curExpCount = 0
        var curIncCount = 0
        var prevExp = 0L
        var prevInc = 0L
        var prevExpCount = 0
        var prevIncCount = 0
        var hiddenExpCount = 0
        var hiddenExpCents = 0L

        val curCatExp = LinkedHashMap<String, Pair<Long, Int>>()
        val curCatInc = LinkedHashMap<String, Pair<Long, Int>>()
        val curSubCatExp = LinkedHashMap<String, LinkedHashMap<String, Pair<Long, Int>>>()
        val curSubCatInc = LinkedHashMap<String, LinkedHashMap<String, Pair<Long, Int>>>()
        val curHasExplicitSubExp = HashSet<String>()
        val curHasExplicitSubInc = HashSet<String>()
        val prevCatExp = LinkedHashMap<String, Long>()
        val prevCatInc = LinkedHashMap<String, Long>()

        val curCatBrandTotals = LinkedHashMap<String, LinkedHashMap<String, Pair<String, Long>>>()
        val prevCatBrandTotals = LinkedHashMap<String, LinkedHashMap<String, Long>>()

        val tagExp = TagAcc()
        val tagInc = TagAcc()
        val tagAll = TagAcc()

        val merchantSamplesExp = ArrayList<MerchantBillSample>()
        val merchantSamplesInc = ArrayList<MerchantBillSample>()

        for (row in rows) {
            if (row.bookUid.orEmpty() != cleanScopeBook) continue
            val net = effectiveNetCents(row) ?: continue
            val ym = YearMonth.from(Instant.ofEpochMilli(row.occurredAt).atZone(zone))
            val inTrend = ym in trendMonthIndex
            val inCurrent = ym in curYearMonths
            val inPrev = ym in prevYearMonths
            if (!inTrend && !inCurrent && !inPrev) continue

            val excluded = isDenoiseExcluded(row, net, denoiseMode)
            if (excluded) {
                if (inCurrent) {
                    hiddenExpCount += 1
                    hiddenExpCents = safeAdd(hiddenExpCents, net)
                }
                continue
            }

            val dir = row.direction ?: continue
            val cat = row.category.trim().ifEmpty { "其他" }

            trendMonthIndex[ym]?.let { idx ->
                if (dir == Direction.EXPENSE) {
                    trendExp[idx] = safeAdd(trendExp[idx], net)
                    trendExpCount[idx] += 1
                } else {
                    trendInc[idx] = safeAdd(trendInc[idx], net)
                    trendIncCount[idx] += 1
                }
            }

            if (inPrev) {
                if (dir == Direction.EXPENSE) {
                    prevExp = safeAdd(prevExp, net)
                    prevExpCount += 1
                    prevCatExp[cat] = safeAdd(prevCatExp[cat] ?: 0L, net)

                    val rawM = row.merchant.trim().ifEmpty { "未命名商户" }
                    val resolved = MerchantBrandNormalizer.resolveBrand(rawM, brandOverrides, payeeAliases)
                    val catBrands = prevCatBrandTotals.getOrPut(cat) { LinkedHashMap() }
                    catBrands[resolved.brandKey] = safeAdd(catBrands[resolved.brandKey] ?: 0L, net)
                } else {
                    prevInc = safeAdd(prevInc, net)
                    prevIncCount += 1
                    prevCatInc[cat] = safeAdd(prevCatInc[cat] ?: 0L, net)
                }
            }

            if (inCurrent) {
                val rawM = row.merchant.trim().ifEmpty { "未命名商户" }
                val subCat = row.subCategory.trim()
                if (dir == Direction.EXPENSE) {
                    curExp = safeAdd(curExp, net)
                    curExpCount += 1
                    val old = curCatExp[cat] ?: (0L to 0)
                    curCatExp[cat] = safeAdd(old.first, net) to (old.second + 1)
                    if (subCat.isNotEmpty()) curHasExplicitSubExp.add(cat)
                    val subMap = curSubCatExp.getOrPut(cat) { LinkedHashMap() }
                    val oldSub = subMap[subCat] ?: (0L to 0)
                    subMap[subCat] = safeAdd(oldSub.first, net) to (oldSub.second + 1)

                    val resolved = MerchantBrandNormalizer.resolveBrand(rawM, brandOverrides, payeeAliases)
                    val catBrands = curCatBrandTotals.getOrPut(cat) { LinkedHashMap() }
                    val prevBrandPair = catBrands[resolved.brandKey]
                    val brandDisplay = prevBrandPair?.first ?: resolved.brandName
                    catBrands[resolved.brandKey] = brandDisplay to safeAdd(prevBrandPair?.second ?: 0L, net)

                    merchantSamplesExp.add(MerchantBillSample(row.id, rawM, cat, net, row.occurredAt))
                } else {
                    curInc = safeAdd(curInc, net)
                    curIncCount += 1
                    val old = curCatInc[cat] ?: (0L to 0)
                    curCatInc[cat] = safeAdd(old.first, net) to (old.second + 1)
                    if (subCat.isNotEmpty()) curHasExplicitSubInc.add(cat)
                    val subMap = curSubCatInc.getOrPut(cat) { LinkedHashMap() }
                    val oldSub = subMap[subCat] ?: (0L to 0)
                    subMap[subCat] = safeAdd(oldSub.first, net) to (oldSub.second + 1)

                    merchantSamplesInc.add(MerchantBillSample(row.id, rawM, cat, net, row.occurredAt))
                }

                val tags = BillTags.extract(row.note)
                if (tags.isNotEmpty()) {
                    for (tag in tags) {
                        if (dir == Direction.EXPENSE) tagExp.add(tag, net, cat)
                        else tagInc.add(tag, net, cat)
                        tagAll.add(tag, net, cat)
                    }
                }
            }
        }

        val months = trendMonths.mapIndexed { idx, ym ->
            StatsMonthPoint(
                month = ym.toString(),
                expenseCents = trendExp[idx],
                incomeCents = trendInc[idx],
                expenseCount = trendExpCount[idx],
                incomeCount = trendIncCount[idx],
            )
        }

        fun buildSubcategories(
            hasExplicitSub: Boolean,
            rawSubMap: Map<String, Pair<Long, Int>>?,
            parentAmountCents: Long,
        ): List<SubCategoryRankItem> {
            if (!hasExplicitSub || rawSubMap.isNullOrEmpty() || parentAmountCents <= 0L) return emptyList()
            return rawSubMap.entries
                .map { (rawKey, pair) ->
                    val (subAmt, subCnt) = pair
                    val isDirect = rawKey.isEmpty()
                    val label = if (isDirect) "未细分" else rawKey
                    val subShare = round((subAmt.toDouble() * 1000.0) / parentAmountCents.toDouble()) / 10.0
                    SubCategoryRankItem(
                        name = label,
                        rawName = rawKey,
                        isDirectParent = isDirect,
                        amountCents = subAmt,
                        count = subCnt,
                        sharePct = subShare,
                    )
                }
                .sortedWith(
                    compareByDescending<SubCategoryRankItem> { it.amountCents }
                        .thenBy { it.isDirectParent }
                        .thenBy { it.name },
                )
        }

        val compareUnit = if (isAnnual) "较上年" else "较上月"
        val expenseCategories = curCatExp.entries.map { (cat, pair) ->
            val (amt, cnt) = pair
            val prevAmt = prevCatExp[cat] ?: 0L
            val delta = amt - prevAmt
            val deltaPct = if (prevAmt > 0L) ((delta.toDouble() * 100.0) / prevAmt.toDouble()).roundToIntCompat() else null
            val sharePct = if (curExp > 0L) round((amt.toDouble() * 1000.0) / curExp.toDouble()) / 10.0 else 0.0
            val attribution = buildAttribution(
                category = cat,
                deltaCents = delta,
                prevAmountCents = prevAmt,
                deltaPct = deltaPct,
                compareUnit = compareUnit,
                curBrands = curCatBrandTotals[cat].orEmpty(),
                prevBrands = prevCatBrandTotals[cat].orEmpty(),
            )
            CategoryRankItem(
                direction = Direction.EXPENSE,
                name = cat,
                amountCents = amt,
                count = cnt,
                sharePct = sharePct,
                prevAmountCents = prevAmt,
                deltaCents = delta,
                deltaPct = deltaPct,
                attribution = attribution,
                subcategories = buildSubcategories(cat in curHasExplicitSubExp, curSubCatExp[cat], amt),
            )
        }.sortedWith(compareByDescending<CategoryRankItem> { it.amountCents }.thenBy { it.name })

        val incomeCategories = curCatInc.entries.map { (cat, pair) ->
            val (amt, cnt) = pair
            val prevAmt = prevCatInc[cat] ?: 0L
            val delta = amt - prevAmt
            val deltaPct = if (prevAmt > 0L) ((delta.toDouble() * 100.0) / prevAmt.toDouble()).roundToIntCompat() else null
            val sharePct = if (curInc > 0L) round((amt.toDouble() * 1000.0) / curInc.toDouble()) / 10.0 else 0.0
            CategoryRankItem(
                direction = Direction.INCOME,
                name = cat,
                amountCents = amt,
                count = cnt,
                sharePct = sharePct,
                prevAmountCents = prevAmt,
                deltaCents = delta,
                deltaPct = deltaPct,
                attribution = null,
                subcategories = buildSubcategories(cat in curHasExplicitSubInc, curSubCatInc[cat], amt),
            )
        }.sortedWith(compareByDescending<CategoryRankItem> { it.amountCents }.thenBy { it.name })

        val expMerchants = MerchantBrandNormalizer.aggregateMerchants(
            bills = merchantSamplesExp,
            direction = Direction.EXPENSE,
            sortBy = "amount",
            overrides = brandOverrides,
            payeeAliases = payeeAliases,
        )
        val incMerchants = MerchantBrandNormalizer.aggregateMerchants(
            bills = merchantSamplesInc,
            direction = Direction.INCOME,
            sortBy = "amount",
            overrides = brandOverrides,
            payeeAliases = payeeAliases,
        )

        return StatsInsightsResult(
            period = cleanPeriod,
            isAnnual = isAnnual,
            denoise = DenoiseSummary(
                mode = denoiseMode,
                hiddenExpenseCount = hiddenExpCount,
                hiddenExpenseCents = hiddenExpCents,
            ),
            months = months,
            totals = StatsPeriodTotals(curExp, curInc, curExpCount, curIncCount),
            previousTotals = StatsPeriodTotals(prevExp, prevInc, prevExpCount, prevIncCount),
            expenseCategories = expenseCategories,
            incomeCategories = incomeCategories,
            expenseTags = tagExp.toList(curExp),
            incomeTags = tagInc.toList(curInc),
            allTags = tagAll.toList(safeAdd(curExp, curInc)),
            expenseMerchants = expMerchants,
            incomeMerchants = incMerchants,
        )
    }

    private fun buildAttribution(
        category: String,
        deltaCents: Long,
        prevAmountCents: Long,
        deltaPct: Int?,
        compareUnit: String,
        curBrands: Map<String, Pair<String, Long>>,
        prevBrands: Map<String, Long>,
    ): CategoryAttribution? {
        if (prevAmountCents <= 0L || deltaPct == null) return null
        // Trigger threshold: increase >= ¥100 (10,000 cents) AND >= +20%
        if (deltaCents < 10_000L || deltaCents * 100L < prevAmountCents * 20L) return null

        val contributors = curBrands.entries
            .mapNotNull { (brandKey, pair) ->
                val (name, curAmt) = pair
                val cleanName = name.trim()
                if (cleanName in ignoredAttributionNames || cleanName == category) return@mapNotNull null
                val prevAmt = prevBrands[brandKey] ?: 0L
                val brandDelta = curAmt - prevAmt
                if (brandDelta <= 0L) return@mapNotNull null
                Triple(cleanName, brandDelta, curAmt)
            }
            .sortedWith(compareByDescending<Triple<String, Long, Long>> { it.second }.thenByDescending { it.third }.thenBy { it.first })
            .take(2)
            .map { it.first }

        val deltaText = fmtYuan(deltaCents)
        val suffix = if (contributors.isNotEmpty()) " · 主要来自${contributors.joinToString("、")}" else ""
        return CategoryAttribution(
            deltaCents = deltaCents,
            deltaPct = deltaPct,
            topMerchants = contributors,
            summaryText = "$compareUnit +¥$deltaText (+${deltaPct}%)$suffix",
        )
    }

    private class TagAcc {
        private val display = LinkedHashMap<String, String>()
        private val amounts = LinkedHashMap<String, Long>()
        private val counts = LinkedHashMap<String, Int>()
        private val categories = LinkedHashMap<String, LinkedHashSet<String>>()

        fun add(tag: String, amountCents: Long, category: String) {
            val key = tag.lowercase(Locale.ROOT)
            if (!display.containsKey(key)) display[key] = tag
            amounts[key] = safeAdd(amounts[key] ?: 0L, amountCents)
            counts[key] = (counts[key] ?: 0) + 1
            categories.getOrPut(key) { LinkedHashSet() }.add(category)
        }

        fun toList(totalCents: Long): List<TagRankItem> = display.keys.map { key ->
            val amt = amounts[key] ?: 0L
            val share = if (totalCents > 0L) (round((amt.toDouble() * 1000.0) / totalCents.toDouble()) / 10.0).coerceIn(0.0, 100.0) else 0.0
            TagRankItem(
                tag = display.getValue(key),
                amountCents = amt,
                count = counts[key] ?: 0,
                categoryCount = categories[key]?.size ?: 0,
                sharePct = share,
            )
        }.sortedWith(compareByDescending<TagRankItem> { it.amountCents }.thenByDescending { it.count }.thenBy { it.tag })
    }

    private fun fmtYuan(cents: Long): String {
        val formatted = Money.format(abs(cents))
        return if (formatted.endsWith(".00")) formatted.dropLast(3) else formatted
    }

    private fun formatDate(atMs: Long, zone: ZoneId): String =
        dateFormatter.format(Instant.ofEpochMilli(atMs).atZone(zone))

    private fun Double.roundToIntCompat(): Int = kotlin.math.round(this).toInt()

    private fun safeAdd(a: Long, b: Long): Long = try {
        Math.addExact(a, b)
    } catch (_: ArithmeticException) {
        Long.MAX_VALUE / 2
    }
}
