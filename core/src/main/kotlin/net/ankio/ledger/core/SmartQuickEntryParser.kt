package net.ankio.ledger.core

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.util.Locale

data class FxRateTable(
    val ratesToCny: Map<String, Double> = DEFAULT_RATES,
) {
    fun rateFor(currency: String): Double? {
        val code = currency.trim().uppercase(Locale.ROOT)
        val rate = ratesToCny[code] ?: DEFAULT_RATES[code] ?: return null
        return rate.takeIf { it.isFinite() && it > 0.0 && it <= MAX_UNIT_RATE_CNY }
    }

    companion object {
        const val MAX_UNIT_RATE_CNY: Double = 100_000_000.0
        const val TROY_OUNCE_GRAMS: Double = 31.1034768

        val DEFAULT_RATES: Map<String, Double> = linkedMapOf(
            "USDT" to 7.24,
            "USDC" to 7.24,
            "BTC" to 420_000.0,
            "ETH" to 13_500.0,
            "BNB" to 3_800.0,
            "SOL" to 650.0,
            "TRX" to 1.60,
            "DOGE" to 1.25,
            "TON" to 28.0,
            "XRP" to 12.0,
            "USD" to 7.24,
            "HKD" to 0.93,
            "EUR" to 7.85,
            "JPY" to 0.048,
            "GBP" to 9.15,
            "SGD" to 5.40,
            "AUD" to 4.70,
            "CAD" to 5.15,
            "AU" to 615.0,
        )

        val SUPPORTED_CURRENCIES: Set<String> = DEFAULT_RATES.keys
    }
}

data class ParsedQuickEntry(
    val merchant: String,
    val amountCents: Long,
    val direction: Direction,
    val originalCurrency: String?,
    val originalAmountText: String?,
    val appliedRate: Double?,
    val tags: List<String>,
    val reimbursePending: Boolean,
    val categoryHint: String,
    val composedNote: String,
    val occurredAt: Long? = null,
    val timeLabel: String? = null,
)

/**
 * Deterministic offline natural-speech & single/multi-entry quick parser.
 * All monetary amounts stay in integer CNY cents (`1..Money.MAX_CENTS`).
 */
object SmartQuickEntryParser {
    const val MAX_INPUT_LENGTH = 240
    const val MAX_BATCH_ENTRIES = 10

    private val inlineTagRegex = Regex("#([^\\s#,，;；/、#]{1,20})")
    private val reimburseRegex = Regex("(?:^|[\\s,，;；、])(待报销|可报销|要报销|需报销|报销)(?=$|[\\s,，;；、])")
    private val incomePrefixRegex = Regex("""^(?:收入|收款|入账|进账)\s*[:：]?\s*""")
    private val incomeKeywordRegex = Regex("""(?:工资|薪资|发薪|奖金|年终奖|兼职|副业|稿费|分红|利息|退税|红包收入)""")

    private val explicitDelimiterRegex = Regex("""[\r\n;；。！!，、]+|(?<!\d),(?!\d{3}(?!\d))""")
    private val discountGuardRegex = Regex("""原价|满\d|满[一二两三四五六七八九十]|立减|优惠|折扣|抵扣|实付""")
    private val trailingVerbCleanRegex = Regex("""\s*(?:一共|总共|合计|总计)?\s*(?:花了|花掉|花费|付了|支付了?|消费了?|给了|转了|随了|收了|收到|赚了|领了)$""")
    private val leadingVerbCleanRegex = Regex("""^(?:一共|总共|合计|总计)?\s*(?:花了|花掉|花费|付了|支付了?|消费了?)\s*""")
    private val preludeGenericWordsRegex = Regex("""^(?:出门|消费|记账|花销|花费|买东西|支出|收入|在外|在外面)*$""")

    private data class DraftEntry(
        val merchant: String,
        val amountCents: Long,
        val direction: Direction,
        val originalCurrency: String?,
        val originalAmountText: String?,
        val appliedRate: Double?,
        val tags: List<String>,
        val reimbursePending: Boolean,
        val categoryHint: String,
        val baseNote: String,
        val occurredAt: Long?,
        val timeLabel: String?,
    ) {
        fun toParsed(): ParsedQuickEntry = ParsedQuickEntry(
            merchant = merchant,
            amountCents = amountCents,
            direction = direction,
            originalCurrency = originalCurrency,
            originalAmountText = originalAmountText,
            appliedRate = appliedRate,
            tags = tags,
            reimbursePending = reimbursePending,
            categoryHint = categoryHint,
            composedNote = BillTags.appendImportedTags(baseNote, tags),
            occurredAt = occurredAt,
            timeLabel = timeLabel,
        )
    }

    @JvmOverloads
    fun parse(
        rawInput: String,
        rates: FxRateTable = FxRateTable(),
        nowMs: Long = System.currentTimeMillis(),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): ParsedQuickEntry = parseBatch(rawInput, rates, nowMs, zoneId).first()

    @JvmOverloads
    fun parseBatch(
        rawInput: String,
        rates: FxRateTable = FxRateTable(),
        nowMs: Long = System.currentTimeMillis(),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): List<ParsedQuickEntry> {
        val normalized = normalize(rawInput).trim()
        require(normalized.isNotEmpty() && normalized.length <= MAX_INPUT_LENGTH) { "请输入 1 至 $MAX_INPUT_LENGTH 个字的记账内容" }

        val today = Instant.ofEpochMilli(nowMs).atZone(zoneId).toLocalDate()
        val explicitSegments = explicitDelimiterRegex.split(normalized)
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        val clauses = mutableListOf<String>()
        for (seg in explicitSegments) {
            clauses += splitUnpunctuatedSegment(seg, nowMs, zoneId)
        }

        val drafts = mutableListOf<DraftEntry>()
        var inheritedDate: LocalDate? = null
        var inheritedPeriodTime: LocalTime? = null
        var leadingTags = emptyList<String>()
        var leadingReimburse = false
        var trailingTags = emptyList<String>()
        var trailingReimburse = false

        for ((index, rawClause) in clauses.withIndex()) {
            val clauseTags = BillTags.extract(rawClause)
            var working = inlineTagRegex.replace(rawClause, " ").replace(Regex("\\s+"), " ").trim()

            var clauseReimburse = false
            working = reimburseRegex.replace(working) {
                clauseReimburse = true
                " "
            }.replace(Regex("\\s+"), " ").trim()

            var forcedIncome = false
            if (incomePrefixRegex.containsMatchIn(working)) {
                forcedIncome = true
                working = incomePrefixRegex.replaceFirst(working, "").trim()
            }

            val dt = SpokenDateTimeParser.extract(working, nowMs, zoneId)
            working = dt.strippedText

            if (incomePrefixRegex.containsMatchIn(working)) {
                forcedIncome = true
                working = incomePrefixRegex.replaceFirst(working, "").trim()
            }

            var direction = if (forcedIncome || incomeKeywordRegex.containsMatchIn(working)) {
                Direction.INCOME
            } else {
                Direction.EXPENSE
            }
            if (direction == Direction.INCOME) {
                clauseReimburse = false
            }

            val excluded = SpokenNumberParser.findExcludedQuantifierAndModelRanges(working)
            val candidates = SpokenNumberParser.findAmountCandidates(working, excluded, allowCarrierWhitelist = true)
            val amountMatch = candidates.lastOrNull()

            if (amountMatch == null) {
                val hasDateOrTime = dt.explicitDate != null || dt.clockTime != null || dt.explicitPeriodTime != null
                if (drafts.isEmpty() && hasDateOrTime && isContextPreludeOnly(working)) {
                    if (dt.explicitDate != null) {
                        inheritedDate = dt.explicitDate
                        inheritedPeriodTime = dt.explicitPeriodTime
                    } else if (dt.explicitPeriodTime != null) {
                        inheritedPeriodTime = dt.explicitPeriodTime
                    }
                    if (clauseTags.isNotEmpty()) leadingTags = mergeTags(leadingTags, clauseTags)
                    if (clauseReimburse) leadingReimburse = true
                    continue
                }
                if (drafts.isNotEmpty() && working.isEmpty() && !hasDateOrTime && (clauseTags.isNotEmpty() || clauseReimburse)) {
                    if (clauseTags.isNotEmpty()) trailingTags = mergeTags(trailingTags, clauseTags)
                    if (clauseReimburse) trailingReimburse = true
                    continue
                }
                if (drafts.isNotEmpty() && working.isNotEmpty()) {
                    throw IllegalArgumentException("未能识别「${working.take(20)}」的金额")
                }
                throw IllegalArgumentException("未能识别金额，可输入如「早饭 12.5」或「ChatGPT 20 USD」")
            }

            if (drafts.size >= MAX_BATCH_ENTRIES) {
                throw IllegalArgumentException("单次最多同时解析 $MAX_BATCH_ENTRIES 笔账单")
            }

            val rawDecimal = amountMatch.decimalValue
            require(rawDecimal > BigDecimal.ZERO) { "金额须大于 0" }

            val currency = amountMatch.currency
            val appliedRate: Double?
            val amountCents: Long
            if (currency == null) {
                appliedRate = null
                amountCents = rawDecimal.multiply(BigDecimal(100))
                    .setScale(0, RoundingMode.HALF_UP)
                    .let {
                        try {
                            it.longValueExact()
                        } catch (_: ArithmeticException) {
                            throw IllegalArgumentException("金额超出允许范围（¥0.01 ~ ¥999,999,999.99）")
                        }
                    }
            } else {
                val rate = rates.rateFor(currency)
                    ?: throw IllegalArgumentException("暂不支持外币币种：$currency")
                appliedRate = rate
                val cny = rawDecimal
                    .multiply(BigDecimal.valueOf(rate))
                    .multiply(BigDecimal(100))
                    .setScale(0, RoundingMode.HALF_UP)
                amountCents = try {
                    cny.longValueExact()
                } catch (_: ArithmeticException) {
                    throw IllegalArgumentException("折算金额超出上限")
                }
            }
            require(amountCents in 1L..Money.MAX_CENTS) { "金额超出允许范围（¥0.01 ~ ¥999,999,999.99）" }

            val effectiveDate = if (dt.explicitDate != null) {
                inheritedDate = dt.explicitDate
                inheritedPeriodTime = dt.explicitPeriodTime
                dt.explicitDate
            } else {
                if (dt.explicitPeriodTime != null) {
                    inheritedPeriodTime = dt.explicitPeriodTime
                }
                inheritedDate
            }

            val hasDateOrExplicitTime = effectiveDate != null || dt.clockTime != null || dt.explicitPeriodTime != null
            val occurredAt: Long?
            val timeLabel: String?
            if (!hasDateOrExplicitTime) {
                occurredAt = null
                timeLabel = null
            } else {
                val resolvedDate = effectiveDate ?: today
                val resolvedTime = dt.clockTime
                    ?: dt.explicitPeriodTime
                    ?: dt.mealAnchorTime
                    ?: inheritedPeriodTime
                    ?: LocalTime.of(12, 0)
                occurredAt = SpokenDateTimeParser.toEpochMillis(resolvedDate, resolvedTime, zoneId)
                timeLabel = SpokenDateTimeParser.formatTimeLabel(resolvedDate, resolvedTime, today)
            }

            val withoutAmount = if (amountMatch.overrideMerchant != null) {
                amountMatch.overrideMerchant
            } else {
                cleanMerchantText(
                    (working.substring(0, amountMatch.start) + " " + working.substring(amountMatch.endExclusive)),
                )
            }

            if (!forcedIncome && incomeKeywordRegex.containsMatchIn(withoutAmount)) {
                direction = Direction.INCOME
                clauseReimburse = false
            }

            val categoryHint = inferCategoryHint(withoutAmount.ifEmpty { working }, direction)
            val merchant = withoutAmount
                .ifEmpty { categoryHint }
                .take(80)
                .trim()

            val rateFormatted = appliedRate?.let { formatRate(it) }
            val cleanAmtText = stripTrailingZeroDecimal(amountMatch.rawAmountText)
            val baseNote = if (currency != null && rateFormatted != null) {
                "原币 $cleanAmtText $currency @ $rateFormatted"
            } else {
                ""
            }

            drafts += DraftEntry(
                merchant = merchant,
                amountCents = amountCents,
                direction = direction,
                originalCurrency = currency,
                originalAmountText = if (currency != null) cleanAmtText else null,
                appliedRate = appliedRate,
                tags = clauseTags,
                reimbursePending = clauseReimburse,
                categoryHint = categoryHint,
                baseNote = baseNote,
                occurredAt = occurredAt,
                timeLabel = timeLabel,
            )

            // Guard against leftover unparsed trailing text if the clause index wasn't last (no-op, already split)
            if (index == clauses.lastIndex && drafts.isEmpty()) {
                throw IllegalArgumentException("未能识别金额，可输入如「早饭 12.5」或「ChatGPT 20 USD」")
            }
        }

        if (drafts.isEmpty()) {
            throw IllegalArgumentException("未能识别金额，可输入如「早饭 12.5」或「ChatGPT 20 USD」")
        }

        // Apply leading prelude tags/reimburse and trailing broadcast tags/reimburse for multi-entry sentences
        if (drafts.size >= 2) {
            val lastDraft = drafts.last()
            val earlierHaveTags = drafts.dropLast(1).any { it.tags.isNotEmpty() }
            val earlierHaveReimburse = drafts.dropLast(1).any { it.reimbursePending }

            val broadcastTags = mergeTags(
                leadingTags,
                mergeTags(
                    trailingTags,
                    if (!earlierHaveTags && lastDraft.tags.isNotEmpty()) lastDraft.tags else emptyList(),
                ),
            )
            val broadcastReimburse = leadingReimburse ||
                trailingReimburse ||
                (!earlierHaveReimburse && lastDraft.reimbursePending)

            return drafts.map { d ->
                val mergedTags = mergeTags(d.tags, broadcastTags)
                val mergedReimburse = d.direction == Direction.EXPENSE && (d.reimbursePending || broadcastReimburse)
                d.copy(tags = mergedTags, reimbursePending = mergedReimburse).toParsed()
            }
        }

        // Single entry: merge leading prelude or trailing pure-modifier clause if present
        val single = drafts.first()
        val finalTags = mergeTags(mergeTags(leadingTags, single.tags), trailingTags)
        val finalReimburse = single.direction == Direction.EXPENSE &&
            (single.reimbursePending || leadingReimburse || trailingReimburse)
        return listOf(single.copy(tags = finalTags, reimbursePending = finalReimburse).toParsed())
    }

    private fun splitUnpunctuatedSegment(seg: String, nowMs: Long, zoneId: ZoneId): List<String> {
        if (seg.isBlank() || discountGuardRegex.containsMatchIn(seg)) return listOf(seg)

        val dt = SpokenDateTimeParser.extract(seg, nowMs, zoneId)
        val quantExcluded = SpokenNumberParser.findExcludedQuantifierAndModelRanges(seg)
        val excluded = dt.dateTimeRanges + quantExcluded

        val candidates = collectAllSplitCandidates(seg, excluded)
        if (candidates.size < 2) return listOf(seg)

        for (m1 in candidates) {
            val prefix = seg.substring(0, m1.start)
            val remainder = seg.substring(m1.endExclusive)
            if (remainder.isBlank()) continue
            if (m1.tier != 1 && !remainder.first().isWhitespace()) continue

            if (!hasDescriptiveText(prefix, nowMs, zoneId)) continue

            val cleanRem = remainder.trim()
            if (!canParseAsIndependentSubClause(cleanRem, nowMs, zoneId)) continue

            return listOf(seg.substring(0, m1.endExclusive).trim()) + splitUnpunctuatedSegment(cleanRem, nowMs, zoneId)
        }
        return listOf(seg)
    }

    private fun collectAllSplitCandidates(text: String, excluded: List<IntRange>): List<SpokenAmountSpan> {
        val t1 = SpokenNumberParser.findTier1(text, excluded)
        val occ1 = excluded + t1.map { it.start until it.endExclusive }
        val t2 = SpokenNumberParser.findTier2VerbGuided(text, occ1)
        val occ2 = occ1 + t2.map { it.start until it.endExclusive }
        val t3 = SpokenNumberParser.findTier3TrailingAndStandalone(text, occ2)
        return (t1 + t2 + t3).sortedBy { it.start }
    }

    private fun hasDescriptiveText(raw: String, nowMs: Long, zoneId: ZoneId): Boolean {
        var s = inlineTagRegex.replace(raw, " ")
        s = reimburseRegex.replace(s, " ")
        s = incomePrefixRegex.replaceFirst(s, "")
        s = SpokenDateTimeParser.extract(s, nowMs, zoneId).strippedText
        s = s.replace(Regex("""[+\-:：,，·\s]+"""), "")
        return s.isNotEmpty()
    }

    private fun canParseAsIndependentSubClause(cleanRem: String, nowMs: Long, zoneId: ZoneId): Boolean {
        var s = inlineTagRegex.replace(cleanRem, " ")
        s = reimburseRegex.replace(s, " ")
        s = incomePrefixRegex.replaceFirst(s, "")
        val dt = SpokenDateTimeParser.extract(s, nowMs, zoneId)
        val working = dt.strippedText
        if (working.isEmpty()) return false

        val excluded = SpokenNumberParser.findExcludedQuantifierAndModelRanges(working)
        val amount = SpokenNumberParser.findAmountCandidates(working, excluded, allowCarrierWhitelist = true).lastOrNull()
            ?: return false
        if (amount.decimalValue <= BigDecimal.ZERO) return false

        val leftover = if (amount.overrideMerchant != null) {
            amount.overrideMerchant
        } else {
            cleanMerchantText(working.substring(0, amount.start) + " " + working.substring(amount.endExclusive))
        }
        return leftover.isNotEmpty()
    }

    private fun isContextPreludeOnly(strippedAfterDate: String): Boolean {
        val cleaned = cleanMerchantText(strippedAfterDate)
        return cleaned.isEmpty() || preludeGenericWordsRegex.matches(cleaned)
    }

    private fun cleanMerchantText(raw: String): String {
        var s = raw
            .replace(Regex("^[+\\-:：,，·\\s]+|[+\\-:：,，·\\s]+$"), "")
            .replace(Regex("\\s+"), " ")
            .trim()
        s = trailingVerbCleanRegex.replace(s, "").trim()
        val afterLead = leadingVerbCleanRegex.replaceFirst(s, "").trim()
        if (afterLead.isNotEmpty()) {
            s = afterLead
        } else if (leadingVerbCleanRegex.matches(s)) {
            s = ""
        }
        return s.replace(Regex("^[+\\-:：,，·\\s]+|[+\\-:：,，·\\s]+$"), "").trim()
    }

    private fun mergeTags(first: List<String>, second: List<String>): List<String> {
        if (second.isEmpty()) return first
        if (first.isEmpty()) return second.take(BillTags.MAX_TAGS_PER_RECORD)
        val seen = first.mapTo(mutableSetOf()) { it.lowercase(Locale.ROOT) }
        val out = first.toMutableList()
        for (tag in second) {
            if (out.size >= BillTags.MAX_TAGS_PER_RECORD) break
            if (seen.add(tag.lowercase(Locale.ROOT))) out += tag
        }
        return out
    }

    private fun stripTrailingZeroDecimal(raw: String): String {
        if (!raw.contains('.')) return raw
        return raw.trimEnd('0').trimEnd('.')
    }

    private fun formatRate(rate: Double): String =
        BigDecimal.valueOf(rate).stripTrailingZeros().toPlainString()

    fun inferCategoryHint(text: String, direction: Direction): String {
        val lower = text.lowercase(Locale.ROOT)
        if (direction == Direction.INCOME) {
            return when {
                Regex("工资|薪资|发薪|奖金|年终奖|津贴").containsMatchIn(lower) -> "工资"
                Regex("兼职|副业|稿费|外包").containsMatchIn(lower) -> "兼职"
                Regex("分红|利息|理财|基金|股息|收益").containsMatchIn(lower) -> "投资"
                Regex("红包|礼金").containsMatchIn(lower) -> "人情"
                else -> "其他收入"
            }
        }
        return when {
            Regex("早饭|早餐|早茶|早点|午饭|午餐|中饭|中餐|晚饭|晚餐|夜宵|宵夜|下午茶|外卖|咖啡|瑞幸|星巴克|库迪|奶茶|霸王茶姬|喜茶|食堂|餐饮|拉面|火锅|烧烤|生煎|包子|面包|麦当劳|肯德基|牛肉面|酸辣粉|螺蛳粉|米线|饺子|馄饨|麻辣烫|甜品|蛋糕|零食|水果|买菜|菜市场").containsMatchIn(lower) -> "餐饮"
            Regex("地铁|公交|打车|滴滴|高德|出租|网约车|顺风车|高铁|火车|12306|机票|航班|船票|加油|停车|高速|过路费|充电桩|共享单车|单车").containsMatchIn(lower) -> "交通"
            Regex("房租|租金|押金|水电|电费|水费|燃气|煤气|物业|取暖|家政").containsMatchIn(lower) -> "居住"
            Regex("话费|流量|宽带|网费|电信|移动|联通|充话费|交话费").containsMatchIn(lower) -> "通讯"
            Regex("药|医院|挂号|体检|牙科|看病|门诊|医保|感冒|退烧|止咳|消炎|布洛芬|创可贴").containsMatchIn(lower) -> "医疗"
            Regex("书|课程|培训|学费|考试|教育|文具").containsMatchIn(lower) -> "教育"
            Regex("礼金|红包|随礼|请客|送礼|份子钱|压岁钱").containsMatchIn(lower) -> "人情"
            Regex("衣|鞋|包|裤|服饰|优衣库|zara").containsMatchIn(lower) -> "服饰"
            Regex("chatgpt|claude|openai|copilot|vps|icloud|netflix|spotify|steam|电影|游戏|视频|会员|订阅|娱乐").containsMatchIn(lower) -> "娱乐"
            Regex("超市|山姆|盒马|便利店|711|全家|罗森|纸巾|洗护|日用").containsMatchIn(lower) -> "日用"
            Regex("淘宝|京东|拼多多|网购|数码|买").containsMatchIn(lower) -> "购物"
            else -> "其他"
        }
    }
}
