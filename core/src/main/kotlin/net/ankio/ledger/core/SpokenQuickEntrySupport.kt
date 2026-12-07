package net.ankio.ledger.core

import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.Locale

internal data class SpokenAmountSpan(
    val start: Int,
    val endExclusive: Int,
    val decimalValue: BigDecimal,
    val rawAmountText: String,
    val currency: String?, // null means CNY
    val tier: Int, // 1=explicit unit/fx, 2=verb guided, 3=trailing/standalone, 4=carrier whitelist
    val overrideMerchant: String? = null,
)

internal data class DateTimeExtraction(
    val explicitDate: LocalDate?,
    val clockTime: LocalTime?,
    val explicitPeriodTime: LocalTime?,
    val mealAnchorTime: LocalTime?,
    val dateTimeRanges: List<IntRange>,
    val strippedText: String,
)

internal object SpokenNumberParser {
    private val chineseDigits = mapOf(
        '零' to 0, '〇' to 0,
        '一' to 1, '壹' to 1,
        '二' to 2, '贰' to 2, '两' to 2,
        '三' to 3, '叁' to 3,
        '四' to 4, '肆' to 4,
        '五' to 5, '伍' to 5,
        '六' to 6, '陆' to 6,
        '七' to 7, '柒' to 7,
        '八' to 8, '捌' to 8,
        '九' to 9, '玖' to 9,
    )

    private val smallUnits = mapOf(
        '十' to 10, '拾' to 10,
        '百' to 100, '佰' to 100,
        '千' to 1000, '仟' to 1000,
    )

    private val maxMagnitude = BigDecimal("100000000000")

    private const val CN_DIGIT_ANY = """[零〇一二两三四五六七八九壹贰叁肆伍陆柒捌玖]"""
    private const val CN_OR_ARABIC_DIGIT = """(?:[0-9]|$CN_DIGIT_ANY)"""
    private const val CN_TAIL = """(?:[零〇一二三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾佰仟0-9]|(?<=[万亿零〇点])两|(?:\.|点)(?=$CN_OR_ARABIC_DIGIT))*"""
    private const val ARABIC_NUM = """(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+(?:\.[0-9]{1,8})?)"""
    private const val NUM_BODY = """(?:$ARABIC_NUM(?:[十百千万亿拾佰仟]$CN_TAIL)?|(?:$CN_DIGIT_ANY|[十拾])$CN_TAIL)"""
    private const val NON_ZERO_SINGLE_DIGIT = """(?:[1-9]|[一二两三四五六七八九壹贰叁肆伍陆柒捌玖])"""
    private const val TEN_DIGIT_CN = """(?:十|[一二三四五六七八九]十[一二三四五六七八九]?)"""

    // Exclude units/quantifiers that must not be parsed as monetary amounts
    private val quantifierExclusionRegex = Regex(
        """$NUM_BODY\s*(?:个人|口人|位|名|人(?![民币])|个(?!月)|杯|碗|盘|份|串|顿|餐|斤|两(?!千|百|万|亿)|克|千克|公斤|升|毫升|瓶|罐|盒|袋|包(?!子)|箱|件|条|双|只|支|根|张|页|本|节|次|回|趟|遍|站|公里|千米|米|度[Cc]?|折|倍|岁|楼|层|室|栋|号(?:楼|线|桌|房|门|店)?|路|线|天|周|星期|礼拜|个月|月(?![一二三四五六七八九十0-9]{1,3}[日号])|年|小时|钟头|分钟|秒)(?![A-Za-z])""",
    )
    private val classifierPhraseExclusionRegex = Regex(
        """(?:$NUM_BODY)\s*(?:块(?!钱)(?=(?:去|吃|喝|玩|买|逛|看|拼|凑|合|打|糕|蛋糕|面包|饼干|饼|肉|排骨|牛排|披萨|豆腐|糖|巧克力|奶酪|肥皂|香皂|电池|表|手表|玉|金|布|纸))|(?:元|块)(?=[店铺馆购]))""",
    )
    private val gluedModelNumberRegex = Regex("""[A-Za-z][A-Za-z0-9\-]*\d+""")
    private val quantifierStartAfterOmittedJiaoRegex = Regex(
        """^(?:[十百千万亿拾佰仟0-9]|点|个|人|位|名|杯|碗|盘|份|斤|两|克|瓶|盒|袋|箱|件|条|双|只|支|张|本|次|趟|公里|米|折|倍|岁|楼|号|路|线|天|周|年|月|日|小|分|秒)""",
    )
    private val unitShopExclusionRegex = Regex("""^(?:店|铺|馆|购)""")
    private val yiKuaiClassifierExclusionRegex = Regex(
        """^(?:去|吃|喝|玩|买|逛|看|拼|凑|合|打|糕|蛋糕|面包|饼干|饼|肉|排骨|牛排|披萨|豆腐|糖|巧克力|奶酪|肥皂|香皂|电池|表|手表|玉|金|布|纸)""",
    )

    private val fxSuffixRegex = Regex(
        """(?<![\d.])($NUM_BODY)\s*(USDT|USDC|BTC|ETH|BNB|SOL|TRX|DOGE|TON|XRP|USD|HKD|JPY|EUR|GBP|SGD|AUD|CAD|泰达币|比特币|以太坊|美元|美金|港币|港元|日元|欧元|英镑|新币|新加坡元|澳元|澳币|加元|加币)(?![A-Za-z0-9])""",
        RegexOption.IGNORE_CASE,
    )
    private val fxPrefixRegex = Regex(
        """(?<![A-Za-z0-9])(US\$|HK\$|S\$|A\$|C\$|USDT|USDC|BTC|ETH|BNB|SOL|USD|HKD|JPY|EUR|GBP|SGD|AUD|CAD|\$|€|£)\s*(\d{1,9}(?:,\d{3})*(?:\.\d{1,8})?)(?![\d.])""",
        RegexOption.IGNORE_CASE,
    )
    private val cnyPrefixRegex = Regex(
        """(?:¥|RMB|CNY|人民币)\s*($NUM_BODY)(?![A-Za-z0-9])""",
        RegexOption.IGNORE_CASE,
    )
    private val cnyYuanSuffixRegex = Regex(
        """($NUM_BODY)\s*(?:人民币|RMB|CNY|元|块|圆)(?:钱)?""",
        RegexOption.IGNORE_CASE,
    )
    private val cnyJiaoRegex = Regex(
        """([0-9]{1,2}|$TEN_DIGIT_CN|$NON_ZERO_SINGLE_DIGIT)\s*(?:毛|角)(?:\s*($NON_ZERO_SINGLE_DIGIT)(?:\s*分(?:钱)?)?)?""",
    )
    private val cnyFenOnlyRegex = Regex(
        """([0-9]{1,2}|$TEN_DIGIT_CN|$NON_ZERO_SINGLE_DIGIT)\s*分钱""",
    )
    private val zeroFenTailRegex = Regex("""^\s*(?:零|〇|0)($NON_ZERO_SINGLE_DIGIT)(?:\s*分(?:钱)?)?""")
    private val explicitJiaoTailRegex = Regex("""^\s*([0-9]{1,2}|$TEN_DIGIT_CN|$NON_ZERO_SINGLE_DIGIT)\s*(?:毛|角)(?:\s*($NON_ZERO_SINGLE_DIGIT)(?:\s*分(?:钱)?)?)?""")
    private val explicitFenTailRegex = Regex("""^\s*($NON_ZERO_SINGLE_DIGIT)\s*分(?:钱)?""")
    private val halfTailRegex = Regex("""^\s*半(?![天年月小斤两瓶杯个])""")
    private val omittedJiaoTwoDigitAsciiRegex = Regex("""^(0[1-9]|[1-9]0)(?![0-9.])""")
    private val omittedJiaoTwoDigitCnRegex = Regex("""^([一二三四五六七八九]十)""")
    private val omittedJiaoSingleDigitRegex = Regex("""^($NON_ZERO_SINGLE_DIGIT)""")

    private val verbGuidedRegex = Regex(
        """(?:花了|花掉|花费|付了|支付了?|消费了?|交了|充了|充值|发了|随了|给了|转了|买了|收了|收到|赚了|领了|入账|进账)\s*(?:共|一共|合计|总计)?\s*\+?($NUM_BODY)""",
    )
    private val trailingGluedNumberRegex = Regex("""($NUM_BODY)\s*$""")
    private val standaloneNumberRegex = Regex("""(?:^|\s)\+?($NUM_BODY)(?=$|\s)""")
    private val leadingFinancialCarrierRegex = Regex(
        """^\s*\+?($NUM_BODY)\s*(红包|礼金|份子钱|随礼|压岁钱|话费|电费|水费|燃气费|煤气费|网费|宽带费|物业费|房租|租金|押金|定金)\s*$""",
    )
    private val romanticRedPacketNums = setOf("520", "1314", "666", "888")
    private val jiuMaoJiuRegex = Regex("""九毛九""")
    private val knownStoreNumberWithSpaceRegex = Regex("""^\s*(711|999|1688|12306)\s+(?:便利店|感冒灵|车票|火车票|高铁|商城|批发)""")

    fun findExcludedQuantifierAndModelRanges(text: String): List<IntRange> {
        val out = mutableListOf<IntRange>()
        quantifierExclusionRegex.findAll(text).forEach { m ->
            out += m.range
        }
        classifierPhraseExclusionRegex.findAll(text).forEach { m ->
            out += m.range
        }
        gluedModelNumberRegex.findAll(text).forEach { m ->
            out += m.range
        }
        return out
    }

    fun parseSmallInt(raw: String): Int? {
        val trimmed = raw.trim()
        trimmed.toIntOrNull()?.let { return it }
        val dec = parseNumber(trimmed) ?: return null
        if (dec.stripTrailingZeros().scale() > 0) return null
        return runCatching { dec.intValueExact() }.getOrNull()
    }

    fun parseNumber(raw: String): BigDecimal? {
        val s = raw.trim().replace(",", "")
        if (s.isEmpty() || s.length > 32) return null

        // Pure ASCII decimal
        if (s.all { it in '0'..'9' || it == '.' }) {
            if (s.startsWith('.') || s.endsWith('.') || s.count { it == '.' } > 1) return null
            val d = s.toBigDecimalOrNull() ?: return null
            return d.takeIf { it <= maxMagnitude }
        }

        // Handle leading/trailing scale when a decimal point precedes 万/亿 (e.g. 1.5万, 一点五万)
        if ((s.endsWith("万") || s.endsWith("亿")) && (s.contains('.') || s.contains('点'))) {
            val scaleUnit = if (s.endsWith("亿")) BigDecimal("100000000") else BigDecimal("10000")
            val body = s.dropLast(1)
            if (body.isEmpty()) return null
            val base = parseNumber(body) ?: return null
            val res = base.multiply(scaleUnit)
            return res.takeIf { it <= maxMagnitude }
        }

        // Split fractional part on 点 or .
        val dotIdx = s.indexOfFirst { it == '点' || it == '.' }
        if (dotIdx >= 0) {
            if (dotIdx == 0 || dotIdx == s.lastIndex) return null
            val intStr = s.substring(0, dotIdx)
            val fracStr = s.substring(dotIdx + 1)
            if (fracStr.contains('点') || fracStr.contains('.')) return null
            val intVal = parseChineseInteger(intStr) ?: return null
            val fracDigits = parseFractionalDigits(fracStr) ?: return null
            val res = BigDecimal("${intVal.toPlainString()}.$fracDigits")
            return res.takeIf { it <= maxMagnitude }
        }

        val intVal = parseChineseInteger(s) ?: return null
        return intVal.takeIf { it <= maxMagnitude }
    }

    private fun parseFractionalDigits(frac: String): String? {
        if (frac.isEmpty() || frac.length > 4) return null
        val sb = StringBuilder(frac.length)
        for (ch in frac) {
            when {
                ch in '0'..'9' -> sb.append(ch)
                chineseDigits.containsKey(ch) -> sb.append(chineseDigits[ch]!!)
                else -> return null
            }
        }
        return sb.toString()
    }

    private fun parseChineseInteger(raw: String): BigDecimal? {
        if (raw.isEmpty()) return null
        if (raw.all { it in '0'..'9' }) {
            return raw.toBigDecimalOrNull()
        }

        // Reject duplicated consecutive scale units like 百百, 十十
        for (i in 0 until raw.length - 1) {
            val a = raw[i]
            val b = raw[i + 1]
            if (a == b && (a in smallUnits || a == '万' || a == '亿')) return null
        }

        val yiIdx = raw.indexOf('亿')
        if (yiIdx >= 0) {
            if (yiIdx == 0) return null
            val left = parseChineseInteger(raw.substring(0, yiIdx)) ?: return null
            val rightStr = raw.substring(yiIdx + 1)
            val rightVal = parseScaleRemainder(rightStr, BigDecimal("100000000")) ?: return null
            return left.multiply(BigDecimal("100000000")).add(rightVal)
        }

        val wanIdx = raw.indexOf('万')
        if (wanIdx >= 0) {
            if (wanIdx == 0) return null
            val left = parseChineseInteger(raw.substring(0, wanIdx)) ?: return null
            val rightStr = raw.substring(wanIdx + 1)
            val rightVal = parseScaleRemainder(rightStr, BigDecimal("10000")) ?: return null
            return left.multiply(BigDecimal("10000")).add(rightVal)
        }

        return parseUnderWan(raw)
    }

    private fun parseScaleRemainder(rightStr: String, unit: BigDecimal): BigDecimal? {
        if (rightStr.isEmpty()) return BigDecimal.ZERO
        if (rightStr.length == 1) {
            val d = singleDigitValue(rightStr[0])
            if (d != null && d in 1..9) {
                return BigDecimal(d).multiply(unit.divide(BigDecimal.TEN))
            }
        }
        return parseChineseInteger(rightStr)
    }

    private fun parseUnderWan(raw: String): BigDecimal? {
        if (raw.isEmpty()) return null
        var sum = 0L
        var pendingDigit: Long? = null
        var pendingWasSingleDigit = false
        var lastUnit = 0
        var hadZero = false

        var idx = 0
        while (idx < raw.length) {
            val ch = raw[idx]
            when {
                ch in '0'..'9' -> {
                    if (pendingDigit != null) return null
                    val start = idx
                    while (idx < raw.length && raw[idx] in '0'..'9') idx++
                    val numStr = raw.substring(start, idx)
                    val valLong = numStr.toLongOrNull() ?: return null
                    if (numStr.startsWith('0')) hadZero = true
                    if (valLong == 0L && numStr.length == 1) {
                        hadZero = true
                    } else {
                        pendingDigit = valLong
                        pendingWasSingleDigit = numStr.length == 1
                    }
                    continue
                }
                chineseDigits.containsKey(ch) -> {
                    if (pendingDigit != null) return null
                    val d = chineseDigits[ch]!!
                    // Check invalid weight-two inside numeral like 二两
                    if (ch == '两' && idx > 0 && raw[idx - 1] !in setOf('零', '〇')) {
                        return null
                    }
                    if (d == 0) {
                        hadZero = true
                    } else {
                        pendingDigit = d.toLong()
                        pendingWasSingleDigit = true
                    }
                }
                smallUnits.containsKey(ch) -> {
                    val unit = smallUnits[ch]!!
                    if (lastUnit in 1..unit) {
                        // Invalid ascending unit order like 十百
                        return null
                    }
                    val coeff = pendingDigit ?: if (unit == 10 && (sum == 0L || hadZero)) 1L else return null
                    sum += coeff * unit
                    pendingDigit = null
                    pendingWasSingleDigit = false
                    lastUnit = unit
                    hadZero = false
                }
                else -> return null
            }
            idx++
        }

        if (pendingDigit != null) {
            if (lastUnit >= 100 && !hadZero && pendingWasSingleDigit && pendingDigit in 1L..9L) {
                sum += pendingDigit * (lastUnit / 10)
            } else {
                sum += pendingDigit
            }
        } else if (sum == 0L && !hadZero) {
            return null
        }

        return BigDecimal.valueOf(sum)
    }

    private fun singleDigitValue(ch: Char): Int? = when {
        ch in '0'..'9' -> ch - '0'
        chineseDigits.containsKey(ch) -> chineseDigits[ch]
        else -> null
    }

    fun findAmountCandidates(text: String, excluded: List<IntRange>, allowCarrierWhitelist: Boolean): List<SpokenAmountSpan> {
        val tier1 = findTier1(text, excluded)
        if (tier1.isNotEmpty()) return tier1

        val tier2 = findTier2VerbGuided(text, excluded)
        if (tier2.isNotEmpty()) return tier2

        val tier3 = findTier3TrailingAndStandalone(text, excluded)
        if (tier3.isNotEmpty()) return tier3

        if (allowCarrierWhitelist) {
            findTier4CarrierWhitelist(text, excluded)?.let { return listOf(it) }
        }
        return emptyList()
    }

    internal fun findTier1(text: String, excluded: List<IntRange>): List<SpokenAmountSpan> {
        val candidates = mutableListOf<SpokenAmountSpan>()

        // FX suffix (e.g., 20 USD, 二十美元)
        fxSuffixRegex.findAll(text).forEach { m ->
            if (overlapsAny(m.range, excluded)) return@forEach
            val numRaw = m.groupValues[1]
            val parsed = parseNumber(numRaw) ?: return@forEach
            if (parsed <= BigDecimal.ZERO) return@forEach
            val code = normalizeCurrencyToken(m.groupValues[2]) ?: return@forEach
            candidates += SpokenAmountSpan(
                start = m.range.first,
                endExclusive = m.range.last + 1,
                decimalValue = parsed,
                rawAmountText = parsed.stripTrailingZeros().toPlainString(),
                currency = code,
                tier = 1,
            )
        }

        // FX prefix (e.g., HK$45.5, €12.5)
        fxPrefixRegex.findAll(text).forEach { m ->
            if (overlapsAny(m.range, excluded)) return@forEach
            val code = normalizeCurrencyToken(m.groupValues[1]) ?: return@forEach
            val clean = m.groupValues[2].replace(",", "")
            val parsed = clean.toBigDecimalOrNull() ?: return@forEach
            if (parsed <= BigDecimal.ZERO) return@forEach
            candidates += SpokenAmountSpan(
                start = m.range.first,
                endExclusive = m.range.last + 1,
                decimalValue = parsed,
                rawAmountText = clean,
                currency = code,
                tier = 1,
            )
        }

        // CNY prefix (e.g., ¥18.5, RMB 20, 人民币五十)
        cnyPrefixRegex.findAll(text).forEach { m ->
            if (overlapsAny(m.range, excluded)) return@forEach
            val parsed = parseNumber(m.groupValues[1]) ?: return@forEach
            if (parsed <= BigDecimal.ZERO) return@forEach
            candidates += SpokenAmountSpan(
                start = m.range.first,
                endExclusive = m.range.last + 1,
                decimalValue = parsed,
                rawAmountText = parsed.stripTrailingZeros().toPlainString(),
                currency = null,
                tier = 1,
            )
        }

        // CNY yuan/kuai with optional jiao/fen/half tail
        cnyYuanSuffixRegex.findAll(text).forEach { m ->
            if (overlapsAny(m.range, excluded)) return@forEach
            val afterYuan = text.substring(m.range.last + 1)
            val matchedText = m.value
            if (unitShopExclusionRegex.containsMatchIn(afterYuan)) return@forEach
            if (matchedText.endsWith("块") && yiKuaiClassifierExclusionRegex.containsMatchIn(afterYuan)) return@forEach

            val yuanRaw = m.groupValues[1]
            val yuanVal = parseNumber(yuanRaw) ?: return@forEach
            if (yuanVal < BigDecimal.ZERO) return@forEach

            var endExclusive = m.range.last + 1
            var totalVal = yuanVal
            val isIntegerYuan = yuanVal.stripTrailingZeros().scale() <= 0

            if (isIntegerYuan && afterYuan.isNotEmpty()) {
                val tailConsumed = parseYuanTail(afterYuan)
                if (tailConsumed != null) {
                    totalVal = totalVal.add(tailConsumed.first)
                    endExclusive += tailConsumed.second
                }
            }

            if (totalVal <= BigDecimal.ZERO) return@forEach
            candidates += SpokenAmountSpan(
                start = m.range.first,
                endExclusive = endExclusive,
                decimalValue = totalVal,
                rawAmountText = totalVal.stripTrailingZeros().toPlainString(),
                currency = null,
                tier = 1,
            )
        }

        // Pure jiao (毛/角) without yuan (e.g., 五毛, 五毛五, 八角五分)
        cnyJiaoRegex.findAll(text).forEach { m ->
            if (overlapsAny(m.range, excluded)) return@forEach
            // Skip if already covered by yuan+jiao candidate
            if (candidates.any { m.range.first >= it.start && m.range.last + 1 <= it.endExclusive }) return@forEach
            // Protect restaurant brand "九毛九" when another valid amount follows
            if (m.value == "九毛九" && text.length > m.range.last + 1) {
                val rest = text.substring(m.range.last + 1)
                if (rest.any { it in '0'..'9' || it in chineseDigits || it in smallUnits }) return@forEach
            }
            val jiaoNum = parseNumber(m.groupValues[1]) ?: return@forEach
            if (jiaoNum !in BigDecimal.ONE..BigDecimal("99")) return@forEach
            var cents = jiaoNum.multiply(BigDecimal("0.1"))
            val fenStr = m.groupValues[2]
            if (fenStr.isNotEmpty()) {
                val fenNum = parseNumber(fenStr) ?: return@forEach
                cents = cents.add(fenNum.multiply(BigDecimal("0.01")))
            }
            candidates += SpokenAmountSpan(
                start = m.range.first,
                endExclusive = m.range.last + 1,
                decimalValue = cents,
                rawAmountText = cents.stripTrailingZeros().toPlainString(),
                currency = null,
                tier = 1,
            )
        }

        // Pure fen-qian (e.g., 五分钱)
        cnyFenOnlyRegex.findAll(text).forEach { m ->
            if (overlapsAny(m.range, excluded)) return@forEach
            if (candidates.any { m.range.first >= it.start && m.range.last + 1 <= it.endExclusive }) return@forEach
            val fenNum = parseNumber(m.groupValues[1]) ?: return@forEach
            if (fenNum <= BigDecimal.ZERO) return@forEach
            val total = fenNum.multiply(BigDecimal("0.01"))
            candidates += SpokenAmountSpan(
                start = m.range.first,
                endExclusive = m.range.last + 1,
                decimalValue = total,
                rawAmountText = total.stripTrailingZeros().toPlainString(),
                currency = null,
                tier = 1,
            )
        }

        return deduplicateOverlapping(candidates)
    }

    private fun parseYuanTail(afterYuan: String): Pair<BigDecimal, Int>? {
        halfTailRegex.find(afterYuan)?.let { hm ->
            return BigDecimal("0.5") to (hm.range.last + 1)
        }
        zeroFenTailRegex.find(afterYuan)?.let { zm ->
            val fen = parseNumber(zm.groupValues[1]) ?: return null
            return fen.multiply(BigDecimal("0.01")) to (zm.range.last + 1)
        }
        explicitJiaoTailRegex.find(afterYuan)?.let { jm ->
            val jiao = parseNumber(jm.groupValues[1]) ?: return null
            if (jiao <= BigDecimal.ZERO || jiao >= BigDecimal("100")) return null
            var add = jiao.multiply(BigDecimal("0.1"))
            if (jm.groupValues[2].isNotEmpty()) {
                val fen = parseNumber(jm.groupValues[2]) ?: return null
                add = add.add(fen.multiply(BigDecimal("0.01")))
            }
            return add to (jm.range.last + 1)
        }
        explicitFenTailRegex.find(afterYuan)?.let { fm ->
            val fen = parseNumber(fm.groupValues[1]) ?: return null
            return fen.multiply(BigDecimal("0.01")) to (fm.range.last + 1)
        }

        // Omitted 毛/角 after 块/元 (must have no leading space to prevent crossing to next clause)
        if (!afterYuan.first().isWhitespace()) {
            omittedJiaoTwoDigitAsciiRegex.find(afterYuan)?.let { am ->
                val valInt = am.groupValues[1].toIntOrNull() ?: return null
                return BigDecimal(valInt).multiply(BigDecimal("0.01")) to (am.range.last + 1)
            }
            omittedJiaoTwoDigitCnRegex.find(afterYuan)?.let { cm ->
                val restAfterCn = afterYuan.substring(cm.range.last + 1)
                if (!quantifierStartAfterOmittedJiaoRegex.containsMatchIn(restAfterCn)) {
                    val valNum = parseNumber(cm.groupValues[1]) ?: return null
                    return valNum.multiply(BigDecimal("0.01")) to (cm.range.last + 1)
                }
            }
            omittedJiaoSingleDigitRegex.find(afterYuan)?.let { sm ->
                val restAfterDigit = afterYuan.substring(sm.range.last + 1)
                if (!quantifierStartAfterOmittedJiaoRegex.containsMatchIn(restAfterDigit)) {
                    val jiao = parseNumber(sm.groupValues[1]) ?: return null
                    if (jiao in BigDecimal.ONE..BigDecimal("9")) {
                        return jiao.multiply(BigDecimal("0.1")) to (sm.range.last + 1)
                    }
                }
            }
        }
        return null
    }

    internal fun findTier2VerbGuided(text: String, excluded: List<IntRange>): List<SpokenAmountSpan> {
        val out = mutableListOf<SpokenAmountSpan>()
        verbGuidedRegex.findAll(text).forEach { m ->
            val numGroup = m.groups[1] ?: return@forEach
            if (overlapsAny(numGroup.range, excluded)) return@forEach
            val parsed = parseNumber(numGroup.value) ?: return@forEach
            if (parsed <= BigDecimal.ZERO) return@forEach
            out += SpokenAmountSpan(
                start = numGroup.range.first,
                endExclusive = numGroup.range.last + 1,
                decimalValue = parsed,
                rawAmountText = parsed.stripTrailingZeros().toPlainString(),
                currency = null,
                tier = 2,
            )
        }
        return out
    }

    internal fun findTier3TrailingAndStandalone(text: String, excluded: List<IntRange>): List<SpokenAmountSpan> {
        val out = mutableListOf<SpokenAmountSpan>()
        val knownStoreNumRange = knownStoreNumberWithSpaceRegex.find(text)?.groups?.get(1)?.range

        standaloneNumberRegex.findAll(text).forEach { m ->
            val g = m.groups[1] ?: return@forEach
            if (overlapsAny(g.range, excluded)) return@forEach
            if (knownStoreNumRange != null && g.range == knownStoreNumRange) return@forEach
            val parsed = parseNumber(g.value) ?: return@forEach
            if (parsed <= BigDecimal.ZERO) return@forEach
            out += SpokenAmountSpan(
                start = g.range.first,
                endExclusive = g.range.last + 1,
                decimalValue = parsed,
                rawAmountText = parsed.stripTrailingZeros().toPlainString(),
                currency = null,
                tier = 3,
            )
        }

        // Trailing glued number like 早饭生煎12.5, 15号交话费五十, 520红包二百
        trailingGluedNumberRegex.find(text)?.let { m ->
            val g = m.groups[1] ?: return@let
            if (overlapsAny(g.range, excluded)) return@let
            // Skip if glued right after ASCII letter (e.g. iPhone16) or right after Chinese store name prefix without trailing? No, trailing glued is after merchant!
            if (g.range.first > 0 && text[g.range.first - 1].isLetter() && text[g.range.first - 1].code < 128) return@let
            // Make sure it is not ALREADY the leading glued token with text after it (trailing match guarantees end of string!)
            if (out.none { it.start == g.range.first && it.endExclusive == g.range.last + 1 }) {
                val parsed = parseNumber(g.value) ?: return@let
                if (parsed > BigDecimal.ZERO) {
                    out += SpokenAmountSpan(
                        start = g.range.first,
                        endExclusive = g.range.last + 1,
                        decimalValue = parsed,
                        rawAmountText = parsed.stripTrailingZeros().toPlainString(),
                        currency = null,
                        tier = 3,
                    )
                }
            }
        }

        return deduplicateOverlapping(out)
    }

    private fun findTier4CarrierWhitelist(text: String, excluded: List<IntRange>): SpokenAmountSpan? {
        val m = leadingFinancialCarrierRegex.find(text) ?: return null
        val numGroup = m.groups[1] ?: return null
        val carrierGroup = m.groups[2] ?: return null
        if (overlapsAny(numGroup.range, excluded)) return null
        val parsed = parseNumber(numGroup.value) ?: return null
        if (parsed <= BigDecimal.ZERO) return null
        val carrier = carrierGroup.value
        val overrideMerchant = if (carrier == "红包" && numGroup.value in romanticRedPacketNums) {
            "${numGroup.value}$carrier"
        } else {
            carrier
        }
        return SpokenAmountSpan(
            start = numGroup.range.first,
            endExclusive = numGroup.range.last + 1,
            decimalValue = parsed,
            rawAmountText = parsed.stripTrailingZeros().toPlainString(),
            currency = null,
            tier = 4,
            overrideMerchant = overrideMerchant,
        )
    }

    private fun deduplicateOverlapping(spans: List<SpokenAmountSpan>): List<SpokenAmountSpan> {
        if (spans.size <= 1) return spans
        val sorted = spans.sortedWith(compareBy<SpokenAmountSpan> { it.start }.thenByDescending { it.endExclusive - it.start })
        val out = mutableListOf<SpokenAmountSpan>()
        for (s in sorted) {
            val r = s.start until s.endExclusive
            val conflictIdx = out.indexOfFirst { overlaps(r, it.start until it.endExclusive) }
            if (conflictIdx < 0) {
                out += s
            } else {
                val existing = out[conflictIdx]
                if ((s.endExclusive - s.start) > (existing.endExclusive - existing.start)) {
                    out[conflictIdx] = s
                }
            }
        }
        return out.sortedBy { it.start }
    }

    internal fun normalizeCurrencyToken(token: String): String? = when (token.trim().uppercase(Locale.ROOT)) {
        "USD", "US$", "$", "美元", "美金" -> "USD"
        "USDT", "泰达币" -> "USDT"
        "USDC" -> "USDC"
        "BTC", "比特币" -> "BTC"
        "ETH", "以太坊" -> "ETH"
        "BNB" -> "BNB"
        "SOL" -> "SOL"
        "TRX" -> "TRX"
        "DOGE" -> "DOGE"
        "TON" -> "TON"
        "XRP" -> "XRP"
        "HKD", "HK$", "港币", "港元" -> "HKD"
        "JPY", "日元" -> "JPY"
        "EUR", "€", "欧元" -> "EUR"
        "GBP", "£", "英镑" -> "GBP"
        "SGD", "S$", "新币", "新加坡元" -> "SGD"
        "AUD", "A$", "澳元", "澳币" -> "AUD"
        "CAD", "C$", "加元", "加币" -> "CAD"
        else -> null
    }

    internal fun overlapsAny(range: IntRange, ranges: List<IntRange>): Boolean =
        ranges.any { overlaps(range, it) }

    internal fun overlaps(a: IntRange, b: IntRange): Boolean =
        a.first <= b.last && b.first <= a.last
}

internal object SpokenDateTimeParser {
    private val compoundDatePeriodRegex = Regex("""(今早|今晨|今晚|昨早|昨晨|昨晚|前晚)""")

    private val fullCnDateRegex = Regex(
        """((?:19|20)\d{2})\s*年\s*([一二三四五六七八九十0-9]{1,2})\s*月\s*([一二三四五六七八九十0-9]{1,3})\s*[日号]?""",
    )
    private val fullDelimDateRegex = Regex(
        """(?<![\d.])((?:19|20)\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})(?![\d.])""",
    )
    private val monthDayRegex = Regex(
        """(?:(今年|去年)\s*)?([一二三四五六七八九十0-9]{1,2})\s*月\s*([一二三四五六七八九十0-9]{1,3})\s*[日号]""",
    )
    private val qualifiedMonthDayRegex = Regex(
        """(本月|这个月|当月|上个月|上月)\s*([一二三四五六七八九十0-9]{1,3})\s*[日号]""",
    )
    private val bareDayRegex = Regex(
        """(?<![第A-Za-z0-9.])([一二三四五六七八九十]{1,3}|\d{1,2})\s*[号日](?![楼房座桌排线电池店门院路车本厅期])""",
    )
    private val relativeDayRegex = Regex("""(大前天|前天|昨天|昨日|今天|今日|明天|明日)""")
    private val weekdayRegex = Regex(
        """(?<![每])(上上|上|这|本|下)?(?:个)?(?:周|星期|礼拜)([一二三四五六日天])(?![末])""",
    )

    private val clockColonRegex = Regex("""(?<![\d.])([01]?\d|2[0-3]):([0-5]\d)(?![\d.])""")
    private val clockCnRegex = Regex(
        """(?<![差有这那哪几每第])([零一二两三四五六七八九十]{1,2}|\d{1,2})\s*点(?:(半)|(整)|([零一二三四五六七八九十]{1,3}|\d{1,2})\s*(分)?)(?![点心头评赞击菜餐茶了元块圆毛角万亿折倍钱])""",
    )
    private val explicitPeriodRegex = Regex("""(凌晨|早上|早晨|清晨|上午|中午|正午|下午|午后|傍晚|晚上|晚间|半夜|深夜|夜里|夜间)""")
    private val mealWordRegex = Regex("""(早饭|早餐|早茶|早点|午饭|午餐|中饭|中餐|下午茶|晚饭|晚餐|夜宵|宵夜)""")

    fun extract(clause: String, nowMs: Long, zoneId: ZoneId): DateTimeExtraction {
        val today = Instant.ofEpochMilli(nowMs).atZone(zoneId).toLocalDate()
        val consumedRanges = mutableListOf<IntRange>()

        var foundDate: LocalDate? = null
        var foundClockTime: LocalTime? = null
        var foundPeriodTime: LocalTime? = null
        var foundPeriodLabel: String? = null
        var foundPeriodEnd = -1

        fun claim(range: IntRange): Boolean {
            if (SpokenNumberParser.overlapsAny(range, consumedRanges)) return false
            consumedRanges += range
            return true
        }

        // 1. Compound words: 今早/今晚/昨早/昨晚/前晚
        compoundDatePeriodRegex.find(clause)?.let { m ->
            if (claim(m.range)) {
                when (m.value) {
                    "今早", "今晨" -> {
                        foundDate = today
                        foundPeriodTime = LocalTime.of(8, 30)
                        foundPeriodLabel = m.value
                        foundPeriodEnd = m.range.last + 1
                    }
                    "今晚" -> {
                        foundDate = today
                        foundPeriodTime = LocalTime.of(19, 30)
                        foundPeriodLabel = m.value
                        foundPeriodEnd = m.range.last + 1
                    }
                    "昨早", "昨晨" -> {
                        foundDate = today.minusDays(1)
                        foundPeriodTime = LocalTime.of(8, 30)
                        foundPeriodLabel = m.value
                        foundPeriodEnd = m.range.last + 1
                    }
                    "昨晚" -> {
                        foundDate = today.minusDays(1)
                        foundPeriodTime = LocalTime.of(19, 30)
                        foundPeriodLabel = m.value
                        foundPeriodEnd = m.range.last + 1
                    }
                    "前晚" -> {
                        foundDate = today.minusDays(2)
                        foundPeriodTime = LocalTime.of(19, 30)
                        foundPeriodLabel = m.value
                        foundPeriodEnd = m.range.last + 1
                    }
                }
            }
        }

        // 2. Full YYYY-MM-DD / YYYY年M月D日
        fullCnDateRegex.findAll(clause).forEach { m ->
            if (foundDate != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            val year = m.groupValues[1].toIntOrNull() ?: return@forEach
            val month = SpokenNumberParser.parseSmallInt(m.groupValues[2]) ?: return@forEach
            val day = SpokenNumberParser.parseSmallInt(m.groupValues[3]) ?: return@forEach
            foundDate = validateDate(year, month, day)
            claim(m.range)
        }
        fullDelimDateRegex.findAll(clause).forEach { m ->
            if (foundDate != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            val year = m.groupValues[1].toIntOrNull() ?: return@forEach
            val month = m.groupValues[2].toIntOrNull() ?: return@forEach
            val day = m.groupValues[3].toIntOrNull() ?: return@forEach
            foundDate = validateDate(year, month, day)
            claim(m.range)
        }

        // 3. M月D日/号
        monthDayRegex.findAll(clause).forEach { m ->
            if (foundDate != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            val month = SpokenNumberParser.parseSmallInt(m.groupValues[2]) ?: return@forEach
            val day = SpokenNumberParser.parseSmallInt(m.groupValues[3]) ?: return@forEach
            val yearQualifier = m.groupValues[1]
            val targetYear = when (yearQualifier) {
                "今年" -> today.year
                "去年" -> today.year - 1
                else -> {
                    val candidate = validateDate(today.year, month, day)
                    if (candidate.isAfter(today)) today.year - 1 else today.year
                }
            }
            foundDate = validateDate(targetYear, month, day)
            claim(m.range)
        }

        // 4. 本月/上月 X号
        qualifiedMonthDayRegex.findAll(clause).forEach { m ->
            if (foundDate != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            val day = SpokenNumberParser.parseSmallInt(m.groupValues[2]) ?: return@forEach
            val ym = if (m.groupValues[1].startsWith("上")) {
                YearMonth.from(today).minusMonths(1)
            } else {
                YearMonth.from(today)
            }
            require(day in 1..ym.lengthOfMonth()) { "日期无效：${ym.monthValue}月没有${day}号" }
            foundDate = ym.atDay(day)
            claim(m.range)
        }

        // 5. Relative days: 大前天/前天/昨天/今天/明天
        relativeDayRegex.findAll(clause).forEach { m ->
            if (foundDate != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            foundDate = when (m.value) {
                "大前天" -> today.minusDays(3)
                "前天" -> today.minusDays(2)
                "昨天", "昨日" -> today.minusDays(1)
                "今天", "今日" -> today
                "明天", "明日" -> today.plusDays(1)
                else -> return@forEach
            }
            claim(m.range)
        }

        // 6. ISO Weekdays (Monday .. Sunday)
        weekdayRegex.findAll(clause).forEach { m ->
            if (foundDate != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            val dayOffset = when (m.groupValues[2]) {
                "一" -> 0L
                "二" -> 1L
                "三" -> 2L
                "四" -> 3L
                "五" -> 4L
                "六" -> 5L
                "日", "天" -> 6L
                else -> return@forEach
            }
            val thisMonday = today.with(DayOfWeek.MONDAY)
            foundDate = when (m.groupValues[1]) {
                "上上" -> thisMonday.minusWeeks(2).plusDays(dayOffset)
                "上" -> thisMonday.minusWeeks(1).plusDays(dayOffset)
                "这", "本" -> thisMonday.plusDays(dayOffset)
                "下" -> thisMonday.plusWeeks(1).plusDays(dayOffset)
                else -> {
                    val candidate = thisMonday.plusDays(dayOffset)
                    if (candidate.isAfter(today)) candidate.minusWeeks(1) else candidate
                }
            }
            claim(m.range)
        }

        // 7. Bare X号/日 (rolls back to previous month when X > today.dayOfMonth)
        bareDayRegex.findAll(clause).forEach { m ->
            if (foundDate != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            val day = SpokenNumberParser.parseSmallInt(m.groupValues[1]) ?: return@forEach
            if (day !in 1..31) return@forEach
            val targetYm = if (day <= today.dayOfMonth) {
                YearMonth.from(today)
            } else {
                YearMonth.from(today).minusMonths(1)
            }
            require(day <= targetYm.lengthOfMonth()) { "日期无效：${targetYm.monthValue}月没有${day}号" }
            foundDate = targetYm.atDay(day)
            claim(m.range)
        }

        // 8. Explicit period words (stripped)
        explicitPeriodRegex.findAll(clause).forEach { m ->
            if (SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            if (foundPeriodLabel == null) {
                foundPeriodLabel = m.value
                foundPeriodTime = mapPeriodToTime(m.value)
                foundPeriodEnd = m.range.last + 1
            }
            claim(m.range)
        }

        // 9. Explicit clock time (stripped)
        clockColonRegex.findAll(clause).forEach { m ->
            if (foundClockTime != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            val h = m.groupValues[1].toIntOrNull() ?: return@forEach
            val min = m.groupValues[2].toIntOrNull() ?: return@forEach
            if (h in 0..23 && min in 0..59) {
                val adjHour = adjustHourForPeriod(h, foundPeriodLabel)
                foundClockTime = LocalTime.of(adjHour, min)
                claim(m.range)
            }
        }
        clockCnRegex.findAll(clause).forEach { m ->
            if (foundClockTime != null || SpokenNumberParser.overlapsAny(m.range, consumedRanges)) return@forEach
            val hourRaw = m.groupValues[1]
            val h = SpokenNumberParser.parseSmallInt(hourRaw) ?: return@forEach
            if (h !in 0..23) return@forEach
            val hasHalf = m.groupValues[2].isNotEmpty()
            val hasZheng = m.groupValues[3].isNotEmpty()
            val minRaw = m.groupValues[4]
            val hasFenSuffix = m.groupValues[5].isNotEmpty()
            // Guard decimal-like "X点Y" (e.g. 十二点五 -> 12.5) when single digit without 零/分
            if (minRaw.isNotEmpty() && !hasFenSuffix && minRaw.length == 1) {
                return@forEach
            }
            val hasExplicitMinOrSuffix = hasHalf || hasZheng || minRaw.isNotEmpty()
            // Guard "一点" without minute suffix unless immediately preceded by period context
            if ((hourRaw == "一" || hourRaw == "1") && !hasExplicitMinOrSuffix) {
                val periodDirectlyBefore = foundPeriodEnd > 0 && m.range.first - foundPeriodEnd <= 2
                if (!periodDirectlyBefore) return@forEach
            }
            val min = when {
                hasHalf -> 30
                hasZheng -> 0
                minRaw.isNotEmpty() -> {
                    val parsedMin = SpokenNumberParser.parseSmallInt(minRaw) ?: return@forEach
                    if (parsedMin !in 0..59) return@forEach
                    parsedMin
                }
                else -> 0
            }
            val adjHour = adjustHourForPeriod(h, foundPeriodLabel)
            foundClockTime = LocalTime.of(adjHour, min)
            claim(m.range)
        }

        // 10. Meal word anchor (kept in merchant text, never stripped!)
        var mealAnchorTime: LocalTime? = null
        mealWordRegex.find(clause)?.let { m ->
            mealAnchorTime = when (m.value) {
                "早饭", "早餐", "早茶", "早点" -> LocalTime.of(8, 30)
                "午饭", "午餐", "中饭", "中餐" -> LocalTime.of(12, 30)
                "下午茶" -> LocalTime.of(15, 0)
                "晚饭", "晚餐" -> LocalTime.of(19, 30)
                "夜宵", "宵夜" -> LocalTime.of(22, 30)
                else -> null
            }
        }

        val stripped = removeRanges(clause, consumedRanges)
            .replace(Regex("""^[+\-:：,，·\s]+|[+\-:：,，·\s]+$"""), "")
            .replace(Regex("""\s+"""), " ")
            .trim()

        return DateTimeExtraction(
            explicitDate = foundDate,
            clockTime = foundClockTime,
            explicitPeriodTime = foundPeriodTime,
            mealAnchorTime = mealAnchorTime,
            dateTimeRanges = consumedRanges.sortedBy { it.first },
            strippedText = stripped,
        )
    }

    private fun validateDate(year: Int, month: Int, day: Int): LocalDate {
        require(year in 1970..2099 && month in 1..12 && day in 1..31) { "日期无效" }
        val ym = YearMonth.of(year, month)
        require(day <= ym.lengthOfMonth()) { "日期无效：${month}月没有${day}号" }
        return ym.atDay(day)
    }

    private fun mapPeriodToTime(label: String): LocalTime = when (label) {
        "凌晨" -> LocalTime.of(2, 0)
        "早上", "早晨", "清晨", "上午" -> LocalTime.of(8, 30)
        "中午", "正午" -> LocalTime.of(12, 30)
        "下午", "午后" -> LocalTime.of(15, 0)
        "傍晚", "晚上", "晚间" -> LocalTime.of(19, 30)
        "半夜", "深夜", "夜里", "夜间" -> LocalTime.of(22, 30)
        else -> LocalTime.of(12, 0)
    }

    private fun adjustHourForPeriod(hour: Int, periodLabel: String?): Int {
        if (hour !in 1..11 || periodLabel == null) return hour
        return when (periodLabel) {
            "下午", "午后", "傍晚", "晚上", "晚间", "今晚", "昨晚", "前晚" -> hour + 12
            "中午", "正午" -> if (hour in 1..4) hour + 12 else hour
            "半夜", "深夜", "夜里", "夜间" -> if (hour in 7..11) hour + 12 else hour
            else -> hour
        }
    }

    fun toEpochMillis(date: LocalDate, time: LocalTime, zoneId: ZoneId): Long =
        ZonedDateTime.of(date, time, zoneId).toInstant().toEpochMilli()

    fun formatTimeLabel(date: LocalDate, time: LocalTime, today: LocalDate): String {
        val hhmm = String.format(Locale.ROOT, "%02d:%02d", time.hour, time.minute)
        return when (date) {
            today -> "今天 $hhmm"
            today.minusDays(1) -> "昨天 $hhmm"
            today.minusDays(2) -> "前天 $hhmm"
            else -> if (date.year == today.year) {
                String.format(Locale.ROOT, "%02d-%02d %s", date.monthValue, date.dayOfMonth, hhmm)
            } else {
                String.format(Locale.ROOT, "%04d-%02d-%02d %s", date.year, date.monthValue, date.dayOfMonth, hhmm)
            }
        }
    }

    private fun removeRanges(text: String, ranges: List<IntRange>): String {
        if (ranges.isEmpty()) return text
        val sorted = ranges.sortedBy { it.first }
        val sb = StringBuilder(text.length)
        var cursor = 0
        for (r in sorted) {
            if (r.first > cursor) sb.append(text, cursor, r.first)
            if (sb.isNotEmpty() && sb.last() != ' ') sb.append(' ')
            if (r.last + 1 > cursor) cursor = r.last + 1
        }
        if (cursor < text.length) sb.append(text, cursor, text.length)
        return sb.toString()
    }
}
