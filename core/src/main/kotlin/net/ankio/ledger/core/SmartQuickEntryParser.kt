package net.ankio.ledger.core

import java.math.BigDecimal
import java.math.RoundingMode
import java.util.Locale

data class FxRateTable(
    val ratesToCny: Map<String, Double> = DEFAULT_RATES,
) {
    fun rateFor(currency: String): Double? {
        val code = currency.trim().uppercase(Locale.ROOT)
        val rate = ratesToCny[code] ?: DEFAULT_RATES[code] ?: return null
        return rate.takeIf { it.isFinite() && it > 0.0 && it <= 1_000_000.0 }
    }

    companion object {
        val DEFAULT_RATES: Map<String, Double> = mapOf(
            "USD" to 7.24,
            "USDT" to 7.24,
            "HKD" to 0.93,
            "JPY" to 0.048,
            "EUR" to 7.85,
            "GBP" to 9.15,
            "SGD" to 5.40,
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
)

/**
 * Deterministic single-sentence quick entry & foreign-currency parser.
 * All monetary amounts stay in integer CNY cents (`1..Money.MAX_CENTS`).
 */
object SmartQuickEntryParser {
    private val inlineTagRegex = Regex("#([^\\s#,，;；/、#]{1,20})")
    private val reimburseRegex = Regex("(?:^|[\\s,，;；])(待报销|可报销|要报销|需报销|报销)(?=$|[\\s,，;；])")

    // Foreign currency patterns (prefix symbol/code or suffix code/Chinese unit)
    private val fxSuffixRegex = Regex(
        """(?<![\d.])(\d{1,9}(?:,\d{3})*(?:\.\d{1,4})?)\s*(USDT|USD|HKD|JPY|EUR|GBP|SGD|美元|美金|港币|港元|日元|欧元|英镑|新币|新加坡元)(?![A-Za-z0-9])""",
        RegexOption.IGNORE_CASE,
    )
    private val fxPrefixRegex = Regex(
        """(?<![A-Za-z0-9])(US\$|HK\$|S\$|USDT|USD|HKD|JPY|EUR|GBP|SGD|\$|€|£)\s*(\d{1,9}(?:,\d{3})*(?:\.\d{1,4})?)(?![\d.])""",
        RegexOption.IGNORE_CASE,
    )
    private val cnyUnitRegex = Regex(
        """(?:(?:¥|RMB|CNY)\s*(\d{1,9}(?:,\d{3})*(?:\.\d{1,2})?))|(?:(\d{1,9}(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:元|块|人民币|RMB|CNY))(?![A-Za-z0-9])""",
        RegexOption.IGNORE_CASE,
    )
    private val plainDecimalOrTrailingAmountRegex = Regex(
        """(?:^|\s|[+\-]|[\u4e00-\u9fa5A-Za-z])(\d{1,9}(?:,\d{3})*(?:\.\d{1,2})?)(?=$|\s)""",
    )
    private val standaloneNumberRegex = Regex("""(?:^|\s)\+?(\d{1,9}(?:,\d{3})*(?:\.\d{1,2})?)(?=$|\s)""")

    private val incomePrefixRegex = Regex("""^(?:收入|收款|入账|进账)\s*[:：]?\s*""")
    private val incomeKeywordRegex = Regex("""(?:工资|薪资|发薪|奖金|年终奖|兼职|副业|稿费|分红|利息|退税|红包收入)""")

    private data class AmountMatch(
        val start: Int,
        val endExclusive: Int,
        val rawNumber: String,
        val currency: String?, // null means CNY
    )

    fun parse(rawInput: String, rates: FxRateTable = FxRateTable()): ParsedQuickEntry {
        val normalized = normalize(rawInput).trim()
        require(normalized.isNotEmpty() && normalized.length <= 240) { "请输入 1 至 240 个字的记账内容" }

        val tags = BillTags.extract(normalized)
        var working = inlineTagRegex.replace(normalized, " ").replace(Regex("\\s+"), " ").trim()

        var reimbursePending = false
        working = reimburseRegex.replace(working) {
            reimbursePending = true
            " "
        }.replace(Regex("\\s+"), " ").trim()

        var direction = Direction.EXPENSE
        if (incomePrefixRegex.containsMatchIn(working)) {
            direction = Direction.INCOME
            working = incomePrefixRegex.replaceFirst(working, "").trim()
        } else if (incomeKeywordRegex.containsMatchIn(working)) {
            direction = Direction.INCOME
        }
        if (direction == Direction.INCOME) {
            reimbursePending = false
        }

        val amountMatch = findAmountMatch(working)
            ?: throw IllegalArgumentException("未能识别金额，可输入如「早饭 12.5」或「ChatGPT 20 USD」")

        val cleanAmountStr = amountMatch.rawNumber.replace(",", "")
        val rawDecimal = cleanAmountStr.toBigDecimalOrNull()
            ?: throw IllegalArgumentException("金额格式无效")
        require(rawDecimal > BigDecimal.ZERO) { "金额须大于 0" }

        val currency = amountMatch.currency
        val appliedRate: Double?
        val amountCents: Long
        if (currency == null) {
            appliedRate = null
            amountCents = rawDecimal.multiply(BigDecimal(100))
                .setScale(0, RoundingMode.HALF_UP)
                .toLong()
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

        val withoutAmount = (working.substring(0, amountMatch.start) + " " + working.substring(amountMatch.endExclusive))
            .replace(Regex("^[+\\-:：,，·\\s]+|[+\\-:：,，·\\s]+$"), "")
            .replace(Regex("\\s+"), " ")
            .trim()

        val categoryHint = inferCategoryHint(withoutAmount.ifEmpty { working }, direction)
        val merchant = withoutAmount
            .ifEmpty { categoryHint }
            .take(80)
            .trim()

        val rateFormatted = appliedRate?.let { formatRate(it) }
        val baseNote = if (currency != null && rateFormatted != null) {
            "原币 ${stripTrailingZeroDecimal(cleanAmountStr)} $currency @ $rateFormatted"
        } else {
            ""
        }
        val composedNote = BillTags.appendImportedTags(baseNote, tags)

        return ParsedQuickEntry(
            merchant = merchant,
            amountCents = amountCents,
            direction = direction,
            originalCurrency = currency,
            originalAmountText = if (currency != null) stripTrailingZeroDecimal(cleanAmountStr) else null,
            appliedRate = appliedRate,
            tags = tags,
            reimbursePending = reimbursePending,
            categoryHint = categoryHint,
            composedNote = composedNote,
        )
    }

    private fun findAmountMatch(text: String): AmountMatch? {
        fxSuffixRegex.findAll(text).lastOrNull()?.let { m ->
            val code = normalizeCurrencyToken(m.groupValues[2])
            if (code != null) {
                return AmountMatch(m.range.first, m.range.last + 1, m.groupValues[1], code)
            }
        }
        fxPrefixRegex.findAll(text).lastOrNull()?.let { m ->
            val code = normalizeCurrencyToken(m.groupValues[1])
            if (code != null) {
                return AmountMatch(m.range.first, m.range.last + 1, m.groupValues[2], code)
            }
        }
        cnyUnitRegex.findAll(text).lastOrNull()?.let { m ->
            val num = m.groupValues[1].ifEmpty { m.groupValues[2] }
            return AmountMatch(m.range.first, m.range.last + 1, num, null)
        }
        standaloneNumberRegex.findAll(text).lastOrNull()?.let { m ->
            val g = m.groups[1]!!
            return AmountMatch(g.range.first, g.range.last + 1, g.value, null)
        }
        // Fallback: trailing glued amount like "早饭生煎12.5"
        plainDecimalOrTrailingAmountRegex.findAll(text).lastOrNull()?.let { m ->
            val g = m.groups[1]!!
            if (g.range.last + 1 == text.length || text[g.range.last + 1].isWhitespace()) {
                return AmountMatch(g.range.first, g.range.last + 1, g.value, null)
            }
        }
        return null
    }

    private fun normalizeCurrencyToken(token: String): String? = when (token.trim().uppercase(Locale.ROOT)) {
        "USD", "US$", "$", "美元", "美金" -> "USD"
        "USDT" -> "USDT"
        "HKD", "HK$", "港币", "港元" -> "HKD"
        "JPY", "日元" -> "JPY"
        "EUR", "€", "欧元" -> "EUR"
        "GBP", "£", "英镑" -> "GBP"
        "SGD", "S$", "新币", "新加坡元" -> "SGD"
        else -> null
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
            Regex("早饭|早餐|午饭|午餐|晚饭|晚餐|夜宵|外卖|咖啡|瑞幸|星巴克|库迪|奶茶|霸王茶姬|喜茶|食堂|餐饮|拉面|火锅|烧烤|生煎|包子|面包|麦当劳|肯德基").containsMatchIn(lower) -> "餐饮"
            Regex("地铁|公交|打车|滴滴|高德|出租|高铁|火车|12306|机票|航班|加油|停车|高速|共享单车|单车").containsMatchIn(lower) -> "交通"
            Regex("房租|租金|水电|电费|水费|燃气|煤气|物业|取暖|家政").containsMatchIn(lower) -> "居住"
            Regex("话费|流量|宽带|电信|移动|联通|充话费").containsMatchIn(lower) -> "通讯"
            Regex("药|医院|挂号|体检|牙科|看病|门诊|医保").containsMatchIn(lower) -> "医疗"
            Regex("书|课程|培训|学费|考试|教育|文具").containsMatchIn(lower) -> "教育"
            Regex("衣|鞋|包|裤|服饰|优衣库|zara").containsMatchIn(lower) -> "服饰"
            Regex("chatgpt|claude|openai|copilot|vps|icloud|netflix|spotify|steam|电影|游戏|视频|会员|订阅|娱乐").containsMatchIn(lower) -> "娱乐"
            Regex("超市|山姆|盒马|便利店|711|全家|罗森|纸巾|洗护|日用").containsMatchIn(lower) -> "日用"
            Regex("礼金|红包|随礼|请客|送礼").containsMatchIn(lower) -> "人情"
            Regex("淘宝|京东|拼多多|网购|数码|买").containsMatchIn(lower) -> "购物"
            else -> "其他"
        }
    }
}
