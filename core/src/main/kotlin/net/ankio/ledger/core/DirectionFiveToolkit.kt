package net.ankio.ledger.core

import java.text.Normalizer
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Pure Kotlin engines for Direction 5 (zero Android / org.json dependencies):
 * 1. MerchantBrandNormalizer: deterministic channel-prefix + branch-suffix stripping + curated chain synonyms + user overrides
 * 2. HabitInsightsAnalyzer: evidence-backed local spending habit checkup cards (no filler)
 * 3. OfflineWorkdayCalendar & RecurringScheduleEngine: month-end clamping, holiday shift & 90-day idempotent catch-up
 */

enum class BrandOverrideMode {
    ALIAS,
    SPLIT,
}

data class BrandOverrideRule(
    val sourceKey: String,
    val mode: BrandOverrideMode,
    val targetBrand: String,
    val updatedAt: Long = 0L,
)

data class MerchantBillSample(
    val id: Long,
    val rawMerchant: String,
    val category: String,
    val amountCents: Long,
    val occurredAt: Long,
)

data class BrandVariantStat(
    val rawMerchant: String,
    val sourceKey: String,
    val count: Int,
    val amountCents: Long,
    val isOverridden: Boolean,
    val overrideMode: String?,
)

data class BrandAggregateItem(
    val brandKey: String,
    val brandName: String,
    val category: String,
    val amountCents: Long,
    val count: Int,
    val avgCents: Long,
    val sharePct: Double,
    val isLatteFactor: Boolean,
    val variantCount: Int,
    val variants: List<BrandVariantStat>,
)

data class BrandResolution(
    val brandKey: String,
    val brandName: String,
    val sourceKey: String,
    val isOverridden: Boolean,
    val overrideMode: BrandOverrideMode?,
)

object MerchantBrandNormalizer {
    private val multiSpace = Regex("[\\s\\p{Z}]+")
    private val trailingSymbols = Regex("[\\s\\p{Z}·•\\-—–_:：|/]+$")
    private val leadingPayeeMarker = Regex("^收款方\\s*[:：]?\\s*")

    private val channelPrefixes = listOf(
        "美团外卖", "美团团购", "美团买菜", "美团闪购", "美团优选", "美团",
        "饿了么星选", "饿了么",
        "淘宝闪购", "淘宝买菜", "淘宝",
        "京东到家", "京东秒送", "京东商城", "京东",
        "抖音生活服务", "抖音团购", "抖音商城", "抖音",
        "大众点评", "点评",
        "支付宝", "微信支付", "微信",
        "云闪付", "收钱吧", "扫呗", "拉卡拉", "富友支付", "银联商务", "银联",
        "拼多多", "多多买菜", "快手",
    ).sortedByDescending { it.length }

    private val channelGenericRemainders = setOf(
        "", "外卖", "外卖订单", "订单", "普通订单", "消费", "商户消费", "线上消费", "特约商户", "收款", "商家收款", "付款",
        "扫码", "扫码付款", "二维码收款", "团购", "闪购", "超市", "便利店",
        "餐饮", "门店", "买菜", "到家", "生活服务", "支付", "小程序",
    )

    private val locationBracketRegex = Regex(
        "\\s*(?:\\(([^()]{1,40})\\)|（([^（）]{1,40})）|\\[([^\\[\\]]{1,40})\\]|【([^【】]{1,40})】)\\s*$",
    )

    private val locationTokenRegex = Regex(
        "(?:分店|总店|旗舰店|专卖店|直营店|体验店|门店|店|支行|分行|营业部|餐厅|酒楼|档口|驿站|摊位|校区|机场|航站楼|高铁|地铁|商场|广场|万象|万达|大悦城|龙湖|吾悦|银泰|天街|奥莱|中心|大厦|国际|科技园|软件园|产业园|路|街|大道|巷|弄|号|楼|层|区|馆|院|部|站|门|口|东|西|南|北|一期|二期|三期|B\\d+|F\\d+|L\\d+|No\\.?\\d+|#\\d+)$|分店|支行|校区|机场|航站楼|商场|广场|大厦|科技园|软件园|产业园|万象|万达|大悦城|龙湖|吾悦|银泰|天街|地铁|高铁|\\d+号|\\d+楼|\\d+层",
        RegexOption.IGNORE_CASE,
    )

    private val separatorBranchSuffixRegex = Regex(
        "(?:[·•\\-—–_\\s]+)([\\u4e00-\\u9fa5A-Za-z0-9]{1,20}?(?:分店|总店|旗舰店|专卖店|直营店|体验店|门店|店|支行|分行|餐厅|校区|广场|中心|站))$",
    )

    private val protectedExactBrands = setOf(
        "一点点", "7-eleven", "7-11", "coco都可",
    )

    private val exactChainSynonyms: Map<String, String> = mapOf(
        "luckin" to "瑞幸咖啡",
        "luckin coffee" to "瑞幸咖啡",
        "luckincoffee" to "瑞幸咖啡",
        "luckin瑞幸咖啡" to "瑞幸咖啡",
        "luckin coffee 瑞幸咖啡" to "瑞幸咖啡",
        "瑞幸" to "瑞幸咖啡",
        "瑞幸咖啡" to "瑞幸咖啡",
        "starbucks" to "星巴克",
        "starbucks coffee" to "星巴克",
        "星巴克" to "星巴克",
        "星巴克咖啡" to "星巴克",
        "mcdonald's" to "麦当劳",
        "mcdonalds" to "麦当劳",
        "麦当劳" to "麦当劳",
        "金拱门" to "麦当劳",
        "kfc" to "肯德基",
        "肯德基" to "肯德基",
        "burger king" to "汉堡王",
        "汉堡王" to "汉堡王",
        "heytea" to "喜茶",
        "喜茶" to "喜茶",
        "chagee" to "霸王茶姬",
        "霸王茶姬" to "霸王茶姬",
        "nayuki" to "奈雪的茶",
        "奈雪" to "奈雪的茶",
        "奈雪的茶" to "奈雪的茶",
        "cotti" to "库迪咖啡",
        "cotti coffee" to "库迪咖啡",
        "cotticoffee" to "库迪咖啡",
        "库迪" to "库迪咖啡",
        "库迪咖啡" to "库迪咖啡",
        "manner" to "Manner咖啡",
        "manner coffee" to "Manner咖啡",
        "mannercoffee" to "Manner咖啡",
        "manner咖啡" to "Manner咖啡",
        "mixue" to "蜜雪冰城",
        "蜜雪冰城" to "蜜雪冰城",
        "familymart" to "全家便利店",
        "全家" to "全家便利店",
        "全家便利店" to "全家便利店",
        "全家familymart" to "全家便利店",
        "7-eleven" to "7-Eleven",
        "7eleven" to "7-Eleven",
        "7-11" to "7-Eleven",
        "柒拾壹" to "7-Eleven",
        "lawson" to "罗森便利店",
        "罗森" to "罗森便利店",
        "罗森便利店" to "罗森便利店",
        "盒马" to "盒马鲜生",
        "盒马鲜生" to "盒马鲜生",
        "sam's club" to "山姆会员店",
        "sams club" to "山姆会员店",
        "山姆会员商店" to "山姆会员店",
        "山姆会员店" to "山姆会员店",
        "pizza hut" to "必胜客",
        "必胜客" to "必胜客",
        "海底捞" to "海底捞",
        "海底捞火锅" to "海底捞",
    )

    private val chainPrefixTriggers: List<Pair<String, String>> = listOf(
        "luckin coffee" to "瑞幸咖啡",
        "luckincoffee" to "瑞幸咖啡",
        "瑞幸咖啡" to "瑞幸咖啡",
        "starbucks" to "星巴克",
        "星巴克咖啡" to "星巴克",
        "星巴克" to "星巴克",
        "mcdonald's" to "麦当劳",
        "mcdonalds" to "麦当劳",
        "麦当劳" to "麦当劳",
        "肯德基" to "肯德基",
        "kfc" to "肯德基",
        "汉堡王" to "汉堡王",
        "霸王茶姬" to "霸王茶姬",
        "奈雪的茶" to "奈雪的茶",
        "库迪咖啡" to "库迪咖啡",
        "cotti coffee" to "库迪咖啡",
        "manner coffee" to "Manner咖啡",
        "manner咖啡" to "Manner咖啡",
        "蜜雪冰城" to "蜜雪冰城",
        "全家便利店" to "全家便利店",
        "familymart" to "全家便利店",
        "7-eleven" to "7-Eleven",
        "罗森便利店" to "罗森便利店",
        "盒马鲜生" to "盒马鲜生",
        "山姆会员商店" to "山姆会员店",
        "山姆会员店" to "山姆会员店",
        "海底捞火锅" to "海底捞",
        "海底捞" to "海底捞",
        "必胜客" to "必胜客",
        "喜茶" to "喜茶",
    ).sortedByDescending { it.first.length }

    private val branchTailGuard = Regex("^(?:[·•\\-—–_\\s]*)[\\u4e00-\\u9fa5A-Za-z0-9]{1,20}(?:店|分店|餐厅|广场|城|园|站|中心|路店)$")

    fun normalizeRawKey(rawMerchant: String): String {
        val cleaned = cleanWhitespace(rawMerchant)
        return if (cleaned.isEmpty()) "未命名商户" else cleaned
    }

    private fun cleanWhitespace(raw: String): String {
        val nfkc = Normalizer.normalize(raw, Normalizer.Form.NFKC)
        return multiSpace.replace(nfkc, " ").trim().take(80)
    }

    fun resolveBrand(
        rawMerchant: String,
        overrides: Map<String, BrandOverrideRule> = emptyMap(),
        payeeAliases: Map<String, String> = emptyMap(),
    ): BrandResolution {
        val cleanRaw = normalizeRawKey(rawMerchant)
        val sourceKey = cleanRaw.lowercase(Locale.ROOT)
        val rawLowerKey = rawMerchant.trim().lowercase(Locale.ROOT)

        // Step 1: Direct user override on exact raw payee takes highest precedence
        (overrides[sourceKey] ?: overrides[rawLowerKey])?.let { rule ->
            return when (rule.mode) {
                BrandOverrideMode.SPLIT -> {
                    val label = rule.targetBrand.trim().ifEmpty { cleanRaw }
                    BrandResolution(
                        brandKey = "split:$sourceKey",
                        brandName = label,
                        sourceKey = sourceKey,
                        isOverridden = true,
                        overrideMode = BrandOverrideMode.SPLIT,
                    )
                }
                BrandOverrideMode.ALIAS -> {
                    val target = rule.targetBrand.trim().ifEmpty { cleanRaw }
                    BrandResolution(
                        brandKey = target.lowercase(Locale.ROOT),
                        brandName = target,
                        sourceKey = sourceKey,
                        isOverridden = true,
                        overrideMode = BrandOverrideMode.ALIAS,
                    )
                }
            }
        }

        // Optional payee alias dictionary substitution (preserving structural normalization afterwards)
        var working = findPayeeAlias(cleanRaw, payeeAliases) ?: cleanRaw
        val aliasKey = working.lowercase(Locale.ROOT)
        if (aliasKey != sourceKey) {
            overrides[aliasKey]?.takeIf { it.mode == BrandOverrideMode.ALIAS }?.let { rule ->
                val target = rule.targetBrand.trim().ifEmpty { working }
                return BrandResolution(
                    brandKey = target.lowercase(Locale.ROOT),
                    brandName = target,
                    sourceKey = sourceKey,
                    isOverridden = true,
                    overrideMode = BrandOverrideMode.ALIAS,
                )
            }
        }

        // Step 2: Strip channel prefixes (up to 2 nested prefixes)
        working = stripChannelPrefixes(working)

        // Step 3: Strip trailing branch brackets & separator-led branch suffixes
        working = stripBranchSuffixes(working)

        // Step 4: Canonicalize curated chain synonyms
        val canonical = canonicalizeChainBrand(working)

        // Allow brand-level ALIAS override (e.g. user renamed normalized "瑞幸咖啡" -> "瑞幸")
        val canonicalKey = canonical.lowercase(Locale.ROOT)
        overrides[canonicalKey]?.takeIf { it.mode == BrandOverrideMode.ALIAS }?.let { rule ->
            val target = rule.targetBrand.trim().ifEmpty { canonical }
            return BrandResolution(
                brandKey = target.lowercase(Locale.ROOT),
                brandName = target,
                sourceKey = sourceKey,
                isOverridden = true,
                overrideMode = BrandOverrideMode.ALIAS,
            )
        }

        return BrandResolution(
            brandKey = canonicalKey,
            brandName = canonical,
            sourceKey = sourceKey,
            isOverridden = false,
            overrideMode = null,
        )
    }

    internal fun findPayeeAlias(raw: String, payeeAliases: Map<String, String>): String? {
        if (payeeAliases.isEmpty()) return null
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val clean = normalizeRawKey(trimmed)
        val noChannel = stripChannelPrefixes(clean)
        val noBranch = stripBranchSuffixes(noChannel)
        for (candidate in listOf(trimmed, clean, noChannel, noBranch)) {
            if (candidate.isEmpty()) continue
            val hit = (payeeAliases[candidate.lowercase(Locale.ROOT)] ?: payeeAliases[candidate])
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
            if (hit != null) return hit
        }
        return null
    }

    internal fun stripChannelPrefixes(input: String): String {
        var current = leadingPayeeMarker.replace(input.trim(), "").trim()
        var lastStrippedChannel: String? = null
        repeat(2) {
            val matched = channelPrefixes.firstOrNull { prefix ->
                current.startsWith(prefix, ignoreCase = true) &&
                    current.length > prefix.length &&
                    current[prefix.length] in setOf('-', '—', '–', '·', '•', ':', '：', '|', '/', ' ')
            } ?: return@repeat
            val channelWord = current.substring(0, matched.length)
            val rest = current.substring(matched.length)
                .trimStart('-', '—', '–', '·', '•', ':', '：', '|', '/', ' ')
                .trim()
            if (isMeaningfulRemainder(rest)) {
                lastStrippedChannel = channelWord
                current = rest
            } else if (lastStrippedChannel == null) {
                current = channelWord
                return current
            }
        }
        return current.ifEmpty { lastStrippedChannel ?: input }
    }

    private fun isMeaningfulRemainder(rest: String): Boolean {
        if (rest.isEmpty()) return false
        val lower = rest.lowercase(Locale.ROOT)
        if (lower in channelGenericRemainders) return false
        val alnumCount = rest.count { it.isLetterOrDigit() || it.code in 0x4E00..0x9FFF }
        if (alnumCount < 2) return false
        val allDigitsOrPunct = rest.all { !it.isLetter() && it.code !in 0x4E00..0x9FFF }
        return !allDigitsOrPunct
    }

    internal fun stripBranchSuffixes(input: String): String {
        var current = input.trim()
        if (current.lowercase(Locale.ROOT) in protectedExactBrands) return current

        // 1. Strip trailing location/branch brackets
        repeat(2) {
            val match = locationBracketRegex.find(current) ?: return@repeat
            val inner = listOf(1, 2, 3, 4)
                .firstNotNullOfOrNull { idx -> match.groups[idx]?.value }
                ?.trim()
                .orEmpty()
            if (inner.isEmpty() || !locationTokenRegex.containsMatchIn(inner)) return@repeat
            val candidate = trailingSymbols.replace(current.substring(0, match.range.first), "").trim()
            if (stemLengthOk(candidate)) {
                current = candidate
            }
        }

        // 2. Strip trailing separator-led branch suffixes
        if (current.lowercase(Locale.ROOT) !in protectedExactBrands) {
            val sepMatch = separatorBranchSuffixRegex.find(current)
            if (sepMatch != null) {
                val candidate = trailingSymbols.replace(current.substring(0, sepMatch.range.first), "").trim()
                if (stemLengthOk(candidate) && candidate.lowercase(Locale.ROOT) != "一点") {
                    current = candidate
                }
            }
        }

        return current
    }

    private fun stemLengthOk(stem: String): Boolean {
        val meaningful = stem.count { it.isLetterOrDigit() || it.code in 0x4E00..0x9FFF }
        return meaningful >= 2
    }

    internal fun canonicalizeChainBrand(input: String): String {
        val clean = cleanWhitespace(input)
        val lower = clean.lowercase(Locale.ROOT)
        exactChainSynonyms[lower]?.let { return it }

        for ((prefix, canonical) in chainPrefixTriggers) {
            if (lower.startsWith(prefix)) {
                val tail = clean.substring(prefix.length).trim()
                if (tail.isEmpty()) return canonical
                if (branchTailGuard.matches(tail) || locationBracketRegex.matches("($tail)")) {
                    return canonical
                }
                // Handle e.g. "luckin coffee 瑞幸咖啡" or "瑞幸咖啡高新园店"
                if (tail.startsWith("瑞幸") || tail.startsWith("咖啡") || tail.endsWith("店") || tail.endsWith("餐厅")) {
                    return canonical
                }
            }
        }
        return clean
    }

    fun aggregateMerchants(
        bills: List<MerchantBillSample>,
        direction: Direction = Direction.EXPENSE,
        sortBy: String = "amount",
        overrides: Map<String, BrandOverrideRule> = emptyMap(),
        payeeAliases: Map<String, String> = emptyMap(),
    ): List<BrandAggregateItem> {
        val brandDisplay = LinkedHashMap<String, String>()
        val brandAmount = LinkedHashMap<String, Long>()
        val brandCount = LinkedHashMap<String, Int>()
        val brandCatAmount = LinkedHashMap<String, LinkedHashMap<String, Long>>()
        val variantMap = LinkedHashMap<String, LinkedHashMap<String, MutableVariantAcc>>()
        var totalAmountCents = 0L

        for (bill in bills) {
            if (bill.amountCents <= 0L) continue
            val res = resolveBrand(bill.rawMerchant, overrides, payeeAliases)
            val cleanRaw = normalizeRawKey(bill.rawMerchant)
            val cat = bill.category.trim().ifEmpty { "其他" }
            totalAmountCents += bill.amountCents

            if (!brandDisplay.containsKey(res.brandKey)) {
                brandDisplay[res.brandKey] = res.brandName
            }
            brandAmount[res.brandKey] = (brandAmount[res.brandKey] ?: 0L) + bill.amountCents
            brandCount[res.brandKey] = (brandCount[res.brandKey] ?: 0) + 1

            val byCat = brandCatAmount.getOrPut(res.brandKey) { LinkedHashMap() }
            byCat[cat] = (byCat[cat] ?: 0L) + bill.amountCents

            val byVar = variantMap.getOrPut(res.brandKey) { LinkedHashMap() }
            val vAcc = byVar.getOrPut(res.sourceKey) {
                MutableVariantAcc(
                    rawMerchant = cleanRaw,
                    sourceKey = res.sourceKey,
                    isOverridden = res.isOverridden,
                    overrideMode = res.overrideMode?.name,
                )
            }
            vAcc.count += 1
            vAcc.amountCents += bill.amountCents
        }

        val cleanSort = if (sortBy.trim().lowercase(Locale.ROOT) == "count") "count" else "amount"
        return brandDisplay.keys.map { key ->
            val amt = brandAmount[key] ?: 0L
            val cnt = brandCount[key] ?: 0
            val avg = if (cnt > 0) amt / cnt else 0L
            val topCat = brandCatAmount[key]?.entries?.maxByOrNull { it.value }?.key ?: "其他"
            val share = if (totalAmountCents > 0L) {
                kotlin.math.round((amt.toDouble() * 1000.0) / totalAmountCents.toDouble()) / 10.0
            } else {
                0.0
            }
            val variants = variantMap[key].orEmpty().values.map { v ->
                BrandVariantStat(
                    rawMerchant = v.rawMerchant,
                    sourceKey = v.sourceKey,
                    count = v.count,
                    amountCents = v.amountCents,
                    isOverridden = v.isOverridden,
                    overrideMode = v.overrideMode,
                )
            }.sortedWith(compareByDescending<BrandVariantStat> { it.amountCents }.thenByDescending { it.count }.thenBy { it.rawMerchant })
            BrandAggregateItem(
                brandKey = key,
                brandName = brandDisplay.getValue(key),
                category = topCat,
                amountCents = amt,
                count = cnt,
                avgCents = avg,
                sharePct = share,
                isLatteFactor = direction == Direction.EXPENSE && cnt >= 5 && avg in 1L..5_000L,
                variantCount = variants.size,
                variants = variants,
            )
        }.sortedWith(
            if (cleanSort == "count") {
                compareByDescending<BrandAggregateItem> { it.count }
                    .thenByDescending { it.amountCents }
                    .thenBy { it.brandName }
            } else {
                compareByDescending<BrandAggregateItem> { it.amountCents }
                    .thenByDescending { it.count }
                    .thenBy { it.brandName }
            },
        )
    }

    private class MutableVariantAcc(
        val rawMerchant: String,
        val sourceKey: String,
        val isOverridden: Boolean,
        val overrideMode: String?,
        var count: Int = 0,
        var amountCents: Long = 0L,
    )
}

data class HabitBillRow(
    val id: Long,
    val amountCents: Long,
    val merchant: String,
    val category: String,
    val occurredAt: Long,
    val timeExplicit: Boolean,
)

data class HabitInsightCard(
    val id: String,
    val kind: String,
    val tone: String, // butter | lavender | peach | mint | sky
    val badge: String,
    val title: String,
    val summary: String,
    val metricLabel: String,
    val score: Double,
    val recordIds: List<Long>,
)

object HabitInsightsAnalyzer {
    private val RIGID_CATEGORIES = setOf("居住", "医疗", "教育", "通讯")

    fun analyze(
        currentBills: List<HabitBillRow>,
        previousBills: List<HabitBillRow>,
        period: String,
        elapsedDays: Int,
        zone: ZoneId = ZoneId.systemDefault(),
        overrides: Map<String, BrandOverrideRule> = emptyMap(),
        payeeAliases: Map<String, String> = emptyMap(),
    ): List<HabitInsightCard> {
        val validCurrent = currentBills.filter { it.amountCents > 0L }
        if (validCurrent.size < 5) return emptyList()

        val isAnnual = period.trim().length == 4
        val candidates = mutableListOf<HabitInsightCard>()

        evaluateLatteCrusher(validCurrent, isAnnual, overrides, payeeAliases)?.let(candidates::add)
        evaluateLateNightSpend(validCurrent, zone)?.let(candidates::add)
        evaluateCategoryAvgDrift(validCurrent, previousBills.filter { it.amountCents > 0L }, isAnnual)?.let(candidates::add)
        evaluateWeekendSpike(validCurrent, elapsedDays, period, zone)?.let(candidates::add)

        return candidates
            .sortedByDescending { it.score }
            .take(3)
    }

    private fun evaluateLatteCrusher(
        bills: List<HabitBillRow>,
        isAnnual: Boolean,
        overrides: Map<String, BrandOverrideRule>,
        payeeAliases: Map<String, String>,
    ): HabitInsightCard? {
        val minCount = if (isAnnual) 12 else 4
        val minBrandTotal = if (isAnnual) 30_000L else 8_000L

        val byBrand = LinkedHashMap<String, MutableList<HabitBillRow>>()
        val brandNames = LinkedHashMap<String, String>()
        for (bill in bills) {
            val res = MerchantBrandNormalizer.resolveBrand(bill.merchant, overrides, payeeAliases)
            brandNames.putIfAbsent(res.brandKey, res.brandName)
            byBrand.getOrPut(res.brandKey) { mutableListOf() }.add(bill)
        }

        data class LatteBrand(val key: String, val name: String, val rows: List<HabitBillRow>, val sum: Long, val avg: Long)

        val qualifying = byBrand.entries.mapNotNull { (key, rows) ->
            if (rows.size < minCount) return@mapNotNull null
            val sum = rows.sumOf { it.amountCents }
            val avg = sum / rows.size
            if (avg !in 1L..5_000L || sum < minBrandTotal) return@mapNotNull null
            LatteBrand(key, brandNames.getValue(key), rows, sum, avg)
        }.sortedByDescending { it.sum }

        if (qualifying.isEmpty()) return null
        val top = qualifying.first()
        val totalSum = qualifying.sumOf { it.sum }
        val totalCount = qualifying.sumOf { it.rows.size }
        val overallAvg = totalSum / totalCount
        val recordIds = qualifying.flatMap { it.rows }
            .sortedByDescending { it.occurredAt }
            .map { it.id }
            .distinct()
            .take(60)

        val summary = if (qualifying.size == 1) {
            val annualHint = if (!isAnnual) "，按此节奏一年约 ¥${fmtYuan(top.sum * 12L)}" else ""
            "在「${top.name}」不知不觉刷了 ${top.rows.size} 笔（均 ¥${fmtYuan(top.avg)}），累计 ¥${fmtYuan(top.sum)}$annualHint。"
        } else {
            "在「${top.name}」等 ${qualifying.size} 家小额常客店共刷了 ${totalCount} 笔，零敲碎打花掉 ¥${fmtYuan(totalSum)}（均 ¥${fmtYuan(overallAvg)}）。"
        }

        val title = if (qualifying.size == 1) {
            "「${top.name}」高频小额 ${top.rows.size} 笔"
        } else {
            "小额高频消费共 ${totalCount} 笔"
        }

        return HabitInsightCard(
            id = "latte_crusher",
            kind = "LATTE_CRUSHER",
            tone = "butter",
            badge = "高频碎钞机",
            title = title,
            summary = summary,
            metricLabel = "¥${fmtYuan(totalSum)}",
            score = 70.0 + (totalSum / 1_000.0).coerceAtMost(40.0) + totalCount * 1.5,
            recordIds = recordIds,
        )
    }

    private fun evaluateLateNightSpend(
        bills: List<HabitBillRow>,
        zone: ZoneId,
    ): HabitInsightCard? {
        val discretionary = bills.filter { it.category !in RIGID_CATEGORIES }
        val discretionaryTotal = discretionary.sumOf { it.amountCents }
        if (discretionaryTotal <= 0L) return null

        val nightBills = discretionary.filter { row ->
            if (!row.timeExplicit) return@filter false
            val hour = Instant.ofEpochMilli(row.occurredAt).atZone(zone).hour
            hour >= 22 || hour < 5
        }
        if (nightBills.size < 3) return null

        val nightSum = nightBills.sumOf { it.amountCents }
        if (nightSum < 15_000L) return null
        val sharePct = ((nightSum.toDouble() * 100.0) / discretionaryTotal.toDouble()).roundToInt()
        if (sharePct < 15 && nightSum < 30_000L) return null

        val topCat = nightBills.groupBy { it.category.ifBlank { "其他" } }
            .maxByOrNull { (_, rows) -> rows.sumOf { it.amountCents } }
            ?.key ?: "日常消费"

        val ids = nightBills.sortedByDescending { it.occurredAt }.map { it.id }.distinct().take(60)
        return HabitInsightCard(
            id = "late_night_spend",
            kind = "LATE_NIGHT_SPEND",
            tone = "lavender",
            badge = "夜间消费",
            title = "22:00 后夜间支出占 ${sharePct}%",
            summary = "22:00 后发生了 ${nightBills.size} 笔非刚性消费共 ¥${fmtYuan(nightSum)}（集中在「$topCat」），占日常支出的 ${sharePct}%。",
            metricLabel = "¥${fmtYuan(nightSum)}",
            score = 65.0 + sharePct * 1.2 + (nightSum / 2_000.0).coerceAtMost(25.0),
            recordIds = ids,
        )
    }

    private fun evaluateCategoryAvgDrift(
        currentBills: List<HabitBillRow>,
        previousBills: List<HabitBillRow>,
        isAnnual: Boolean,
    ): HabitInsightCard? {
        if (previousBills.isEmpty()) return null
        val curByCat = currentBills.filter { it.category != "居住" }.groupBy { it.category.ifBlank { "其他" } }
        val prevByCat = previousBills.filter { it.category != "居住" }.groupBy { it.category.ifBlank { "其他" } }

        data class DriftCandidate(
            val category: String,
            val curCount: Int,
            val curAvg: Long,
            val prevAvg: Long,
            val changePct: Double,
            val impactCents: Long,
            val rows: List<HabitBillRow>,
            val isUp: Boolean,
        )

        val upward = mutableListOf<DriftCandidate>()
        val downward = mutableListOf<DriftCandidate>()

        for ((cat, curRows) in curByCat) {
            if (curRows.size < 3) continue
            val prevRows = prevByCat[cat] ?: continue
            if (prevRows.size < 3) continue

            val curSum = curRows.sumOf { it.amountCents }
            val prevSum = prevRows.sumOf { it.amountCents }
            val curAvg = curSum / curRows.size
            val prevAvg = prevSum / prevRows.size
            if (prevAvg <= 0L) continue

            val delta = curAvg - prevAvg
            val pct = (delta.toDouble() * 100.0) / prevAvg.toDouble()
            val impact = abs(delta) * curRows.size

            if (pct >= 25.0 && delta >= 1_500L && impact >= 4_500L) {
                upward.add(DriftCandidate(cat, curRows.size, curAvg, prevAvg, pct, impact, curRows, true))
            } else if (pct <= -25.0 && -delta >= 1_500L && impact >= 4_500L) {
                downward.add(DriftCandidate(cat, curRows.size, curAvg, prevAvg, pct, impact, curRows, false))
            }
        }

        val bestUp = upward.maxByOrNull { it.impactCents }
        val bestDown = downward.maxByOrNull { it.impactCents }
        val chosen = bestUp ?: bestDown ?: return null

        val periodLabel = if (isAnnual) "上年" else "上月"
        val absPct = abs(chosen.changePct).roundToInt()
        val ids = chosen.rows.sortedByDescending { it.occurredAt }.map { it.id }.distinct().take(60)

        return if (chosen.isUp) {
            HabitInsightCard(
                id = "category_avg_drift_up",
                kind = "CATEGORY_AVG_DRIFT",
                tone = "peach",
                badge = "单价上浮",
                title = "「${chosen.category}」单笔均价上涨 ${absPct}%",
                summary = "本期记了 ${chosen.curCount} 笔「${chosen.category}」，单笔均价从${periodLabel} ¥${fmtYuan(chosen.prevAvg)} 升至 ¥${fmtYuan(chosen.curAvg)}，累计多支出约 ¥${fmtYuan(chosen.impactCents)}。",
                metricLabel = "+${absPct}%",
                score = 62.0 + absPct.coerceAtMost(80) * 0.6 + (chosen.impactCents / 2_000.0).coerceAtMost(25.0),
                recordIds = ids,
            )
        } else {
            HabitInsightCard(
                id = "category_avg_drift_down",
                kind = "CATEGORY_AVG_DRIFT",
                tone = "mint",
                badge = "克制加分",
                title = "「${chosen.category}」单笔均价回落 ${absPct}%",
                summary = "本期 ${chosen.curCount} 笔「${chosen.category}」单笔均价从${periodLabel} ¥${fmtYuan(chosen.prevAvg)} 降至 ¥${fmtYuan(chosen.curAvg)}，比上期节奏省下约 ¥${fmtYuan(chosen.impactCents)}。",
                metricLabel = "-${absPct}%",
                score = 55.0 + absPct.coerceAtMost(60) * 0.5 + (chosen.impactCents / 2_500.0).coerceAtMost(20.0),
                recordIds = ids,
            )
        }
    }

    private fun evaluateWeekendSpike(
        bills: List<HabitBillRow>,
        elapsedDays: Int,
        period: String,
        zone: ZoneId,
    ): HabitInsightCard? {
        if (elapsedDays < 10) return null
        val discretionary = bills.filter { it.category !in RIGID_CATEGORIES }
        if (discretionary.size < 5) return null

        val weekendBills = mutableListOf<HabitBillRow>()
        val weekdayBills = mutableListOf<HabitBillRow>()
        for (bill in discretionary) {
            val dow = Instant.ofEpochMilli(bill.occurredAt).atZone(zone).dayOfWeek
            if (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) {
                weekendBills.add(bill)
            } else {
                weekdayBills.add(bill)
            }
        }
        if (weekendBills.size < 3) return null

        // Count actual weekend vs weekday calendar days in the period window
        val (weekendDayCount, weekdayDayCount) = countCalendarDays(period, elapsedDays, zone)
        if (weekendDayCount < 2 || weekdayDayCount < 4) return null

        val weekendSum = weekendBills.sumOf { it.amountCents }
        val weekdaySum = weekdayBills.sumOf { it.amountCents }
        val weekendDailyAvg = weekendSum / weekendDayCount
        val weekdayDailyAvg = weekdaySum / weekdayDayCount

        if (weekendDailyAvg < 8_000L) return null
        if (weekendDailyAvg - weekdayDailyAvg < 4_000L) return null
        if (weekdayDailyAvg > 0L && weekendDailyAvg * 10L < weekdayDailyAvg * 18L) return null

        val ratioText = if (weekdayDailyAvg > 0L) {
            String.format(Locale.US, "%.1f", weekendDailyAvg.toDouble() / weekdayDailyAvg.toDouble())
        } else {
            "2.0+"
        }
        val topCat = weekendBills.groupBy { it.category.ifBlank { "其他" } }
            .maxByOrNull { (_, rows) -> rows.sumOf { it.amountCents } }
            ?.key ?: "日常消费"

        val ids = weekendBills.sortedByDescending { it.occurredAt }.map { it.id }.distinct().take(60)
        return HabitInsightCard(
            id = "weekend_spike",
            kind = "WEEKEND_SPIKE",
            tone = "sky",
            badge = "周末效应",
            title = "周末日均消费是工作日 ${ratioText} 倍",
            summary = "周末日均日常开销 ¥${fmtYuan(weekendDailyAvg)}，明显高于工作日（¥${fmtYuan(weekdayDailyAvg)}），主要花在「$topCat」。",
            metricLabel = "${ratioText}x",
            score = 58.0 + ((weekendDailyAvg - weekdayDailyAvg) / 1_500.0).coerceAtMost(30.0),
            recordIds = ids,
        )
    }

    private fun countCalendarDays(period: String, elapsedDays: Int, zone: ZoneId): Pair<Int, Int> {
        val clean = period.trim()
        val startDate = if (clean.length == 4) {
            LocalDate.of(clean.toIntOrNull() ?: LocalDate.now(zone).year, 1, 1)
        } else {
            YearMonth.parse(clean).atDay(1)
        }
        val limit = elapsedDays.coerceIn(1, 366)
        var weekend = 0
        var weekday = 0
        for (offset in 0 until limit) {
            val dow = startDate.plusDays(offset.toLong()).dayOfWeek
            if (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) weekend++ else weekday++
        }
        return weekend to weekday
    }

    private fun fmtYuan(cents: Long): String {
        val formatted = Money.format(abs(cents))
        return if (formatted.endsWith(".00")) formatted.dropLast(3) else formatted
    }
}

enum class RecurringAutoMode {
    MANUAL,
    CONFIRM_BANNER,
    AUTO_POST,
    ;

    companion object {
        fun parse(raw: String?, legacyAutoRecord: Boolean = false): RecurringAutoMode {
            val clean = raw?.trim()?.uppercase(Locale.ROOT).orEmpty()
            return when (clean) {
                "AUTO_POST" -> AUTO_POST
                "CONFIRM_BANNER" -> CONFIRM_BANNER
                "MANUAL" -> MANUAL
                else -> if (legacyAutoRecord) CONFIRM_BANNER else MANUAL
            }
        }
    }
}

enum class HolidayShiftPolicy {
    NONE,
    NEXT_WORKDAY,
    PREV_WORKDAY,
    ;

    companion object {
        fun parse(raw: String?): HolidayShiftPolicy = when (raw?.trim()?.uppercase(Locale.ROOT)) {
            "NEXT_WORKDAY" -> NEXT_WORKDAY
            "PREV_WORKDAY" -> PREV_WORKDAY
            else -> NONE
        }
    }
}

enum class RecurringQueueStatus {
    PENDING_CONFIRM,
    AUTO_POSTED,
    CONFIRMED,
    SKIPPED,
}

data class RecurringPlanSpec(
    val planId: Long,
    val planUid: String,
    val name: String,
    val amountCents: Long,
    val kind: String,
    val cycle: String,
    val planDirection: String,
    val starts: LocalDate,
    val day: Int,
    val autoMode: RecurringAutoMode,
    val holidayShift: HolidayShiftPolicy,
    val autoEnabledDate: LocalDate?,
    val bookUid: String?,
    val accountUid: String?,
    val accountName: String?,
)

data class ScheduledOccurrenceCandidate(
    val planId: Long,
    val periodKey: String,
    val scheduledDue: LocalDate,
    val effectiveDue: LocalDate,
)

data class RecurringTriggerDecision(
    val spec: RecurringPlanSpec,
    val candidate: ScheduledOccurrenceCandidate,
    val action: RecurringQueueStatus, // AUTO_POSTED or PENDING_CONFIRM
)

/**
 * Pure offline CN statutory holiday & makeup-workday calendar (2025-2028) with deterministic
 * fixed-date statutory + weekend fallback for future years.
 */
object OfflineWorkdayCalendar {
    private val statutoryHolidays: Set<LocalDate> = buildSet {
        // 2025 CN statutory holidays
        addRange(LocalDate.of(2025, 1, 1), LocalDate.of(2025, 1, 1))
        addRange(LocalDate.of(2025, 1, 28), LocalDate.of(2025, 2, 4))
        addRange(LocalDate.of(2025, 4, 4), LocalDate.of(2025, 4, 6))
        addRange(LocalDate.of(2025, 5, 1), LocalDate.of(2025, 5, 5))
        addRange(LocalDate.of(2025, 5, 31), LocalDate.of(2025, 6, 2))
        addRange(LocalDate.of(2025, 10, 1), LocalDate.of(2025, 10, 8))

        // 2026 CN statutory holidays
        addRange(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 3))
        addRange(LocalDate.of(2026, 2, 15), LocalDate.of(2026, 2, 23))
        addRange(LocalDate.of(2026, 4, 4), LocalDate.of(2026, 4, 6))
        addRange(LocalDate.of(2026, 5, 1), LocalDate.of(2026, 5, 5))
        addRange(LocalDate.of(2026, 6, 19), LocalDate.of(2026, 6, 21))
        addRange(LocalDate.of(2026, 9, 25), LocalDate.of(2026, 9, 27))
        addRange(LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 7))

        // 2027 CN statutory holidays (lunar + fixed statutory blocks)
        addRange(LocalDate.of(2027, 1, 1), LocalDate.of(2027, 1, 3))
        addRange(LocalDate.of(2027, 2, 5), LocalDate.of(2027, 2, 11))
        addRange(LocalDate.of(2027, 4, 4), LocalDate.of(2027, 4, 6))
        addRange(LocalDate.of(2027, 5, 1), LocalDate.of(2027, 5, 5))
        addRange(LocalDate.of(2027, 6, 9), LocalDate.of(2027, 6, 11))
        addRange(LocalDate.of(2027, 9, 15), LocalDate.of(2027, 9, 17))
        addRange(LocalDate.of(2027, 10, 1), LocalDate.of(2027, 10, 7))

        // 2028 CN statutory holidays (lunar + fixed statutory blocks)
        addRange(LocalDate.of(2028, 1, 1), LocalDate.of(2028, 1, 3))
        addRange(LocalDate.of(2028, 1, 25), LocalDate.of(2028, 1, 31))
        addRange(LocalDate.of(2028, 4, 4), LocalDate.of(2028, 4, 6))
        addRange(LocalDate.of(2028, 5, 1), LocalDate.of(2028, 5, 5))
        addRange(LocalDate.of(2028, 5, 27), LocalDate.of(2028, 5, 29))
        addRange(LocalDate.of(2028, 10, 1), LocalDate.of(2028, 10, 7))
    }

    private val makeupWorkdays: Set<LocalDate> = setOf(
        // 2025 makeup workdays
        LocalDate.of(2025, 1, 26),
        LocalDate.of(2025, 2, 8),
        LocalDate.of(2025, 4, 27),
        LocalDate.of(2025, 9, 28),
        LocalDate.of(2025, 10, 11),
        // 2026 makeup workdays
        LocalDate.of(2026, 1, 4),
        LocalDate.of(2026, 2, 14),
        LocalDate.of(2026, 2, 28),
        LocalDate.of(2026, 5, 9),
        LocalDate.of(2026, 9, 20),
        LocalDate.of(2026, 10, 10),
    )

    private fun MutableSet<LocalDate>.addRange(start: LocalDate, end: LocalDate) {
        var cur = start
        while (!cur.isAfter(end)) {
            add(cur)
            cur = cur.plusDays(1)
        }
    }

    fun isWorkday(date: LocalDate): Boolean {
        if (date in makeupWorkdays) return true
        if (date in statutoryHolidays) return false
        if (date.year > 2028) {
            val md = date.monthValue to date.dayOfMonth
            if (md == (1 to 1) || (date.monthValue == 5 && date.dayOfMonth in 1..3) || (date.monthValue == 10 && date.dayOfMonth in 1..3)) {
                return false
            }
        }
        return date.dayOfWeek != DayOfWeek.SATURDAY && date.dayOfWeek != DayOfWeek.SUNDAY
    }

    fun resolveEffectiveDate(scheduledDue: LocalDate, policy: HolidayShiftPolicy): LocalDate {
        if (policy == HolidayShiftPolicy.NONE || isWorkday(scheduledDue)) return scheduledDue
        val step = if (policy == HolidayShiftPolicy.NEXT_WORKDAY) 1L else -1L
        var cursor = scheduledDue
        repeat(15) {
            cursor = cursor.plusDays(step)
            if (isWorkday(cursor)) return cursor
        }
        return scheduledDue
    }
}

object RecurringScheduleEngine {
    const val DEFAULT_LOOKBACK_DAYS = 90L
    const val DEFAULT_MAX_SILENT_PER_RUN = 3

    fun occurrencesForMonth(
        cycle: String,
        starts: LocalDate,
        day: Int,
        month: YearMonth,
    ): List<LocalDate> {
        val first = YearMonth.from(starts)
        if (month < first) return emptyList()
        return when (cycle) {
            "ONCE" -> if (month == first) listOf(starts) else emptyList()
            "WEEKLY" -> {
                var d = maxOf(month.atDay(1), starts)
                val offset = ChronoUnit.DAYS.between(starts, d)
                val rem = ((offset % 7L) + 7L) % 7L
                if (rem != 0L) d = d.plusDays(7L - rem)
                val out = mutableListOf<LocalDate>()
                while (YearMonth.from(d) == month) {
                    out.add(d)
                    d = d.plusDays(7L)
                }
                out
            }
            "MONTHLY" -> listOf(month.atDay(minOf(day.coerceIn(1, 31), month.lengthOfMonth())))
            "QUARTERLY" -> {
                val monthsDiff = ChronoUnit.MONTHS.between(first, month)
                if (monthsDiff % 3L == 0L) listOf(month.atDay(minOf(day.coerceIn(1, 31), month.lengthOfMonth()))) else emptyList()
            }
            "YEARLY" -> {
                if (month.monthValue == first.monthValue) listOf(month.atDay(minOf(day.coerceIn(1, 31), month.lengthOfMonth()))) else emptyList()
            }
            else -> emptyList()
        }
    }

    fun periodKeyFor(cycle: String, scheduledDue: LocalDate): String =
        if (cycle == "WEEKLY") scheduledDue.toString() else YearMonth.from(scheduledDue).toString()

    /**
     * Evaluates cold-start / foreground catch-up decisions across active plans.
     * Enforces:
     * - 90-day lookback window capped by plan's autoEnabledDate
     * - Idempotent skip for already-handled (planId, periodKey)
     * - Flood guard: at most [maxSilentAutoPostPerRun] silent AUTO_POSTED per reconciliation pass;
     *   excess items automatically downgrade to PENDING_CONFIRM.
     */
    fun planCatchUp(
        specs: List<RecurringPlanSpec>,
        today: LocalDate,
        handledPeriodsByPlan: Map<Long, Set<String>>,
        maxLookbackDays: Long = DEFAULT_LOOKBACK_DAYS,
        maxSilentAutoPostPerRun: Int = DEFAULT_MAX_SILENT_PER_RUN,
    ): List<RecurringTriggerDecision> {
        val rawMatches = mutableListOf<Pair<RecurringPlanSpec, ScheduledOccurrenceCandidate>>()
        val minWindowStart = today.minusDays(maxLookbackDays.coerceAtLeast(0L))

        for (spec in specs) {
            if (spec.autoMode == RecurringAutoMode.MANUAL) continue
            val enabledAnchor = spec.autoEnabledDate ?: today
            val earliestAllowed = maxOf(minWindowStart, enabledAnchor)
            if (earliestAllowed.isAfter(today)) continue

            val handled = handledPeriodsByPlan[spec.planId].orEmpty()
            val startYm = YearMonth.from(earliestAllowed).minusMonths(1)
            val endYm = YearMonth.from(today).plusMonths(1)
            val seenPeriods = HashSet<String>()

            var cursor = maxOf(YearMonth.from(spec.starts), startYm)
            while (!cursor.isAfter(endYm)) {
                for (scheduledDue in occurrencesForMonth(spec.cycle, spec.starts, spec.day, cursor)) {
                    val periodKey = periodKeyFor(spec.cycle, scheduledDue)
                    if (!seenPeriods.add(periodKey) || periodKey in handled) continue
                    val effectiveDue = OfflineWorkdayCalendar.resolveEffectiveDate(scheduledDue, spec.holidayShift)
                    if (!effectiveDue.isBefore(earliestAllowed) && !effectiveDue.isAfter(today)) {
                        rawMatches.add(
                            spec to ScheduledOccurrenceCandidate(
                                planId = spec.planId,
                                periodKey = periodKey,
                                scheduledDue = scheduledDue,
                                effectiveDue = effectiveDue,
                            ),
                        )
                    }
                }
                if (spec.cycle == "ONCE") break
                cursor = cursor.plusMonths(1)
            }
        }

        val ordered = rawMatches.sortedWith(
            compareBy<Pair<RecurringPlanSpec, ScheduledOccurrenceCandidate>>(
                { it.second.effectiveDue },
                { it.first.planId },
                { it.second.periodKey },
            ),
        )

        var silentBudget = maxSilentAutoPostPerRun.coerceAtLeast(0)
        return ordered.map { (spec, candidate) ->
            val action = when (spec.autoMode) {
                RecurringAutoMode.AUTO_POST -> {
                    if (silentBudget > 0) {
                        silentBudget--
                        RecurringQueueStatus.AUTO_POSTED
                    } else {
                        RecurringQueueStatus.PENDING_CONFIRM
                    }
                }
                RecurringAutoMode.CONFIRM_BANNER -> RecurringQueueStatus.PENDING_CONFIRM
                RecurringAutoMode.MANUAL -> RecurringQueueStatus.PENDING_CONFIRM
            }
            RecurringTriggerDecision(spec = spec, candidate = candidate, action = action)
        }
    }
}
