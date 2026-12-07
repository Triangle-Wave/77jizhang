package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

private val TEST_ZONE: ZoneId = ZoneId.of("Asia/Shanghai")
private val TEST_NOW_MS: Long = LocalDateTime.of(2026, 11, 24, 17, 0, 0)
    .atZone(TEST_ZONE)
    .toInstant()
    .toEpochMilli()
private val EARLY_MONTH_NOW_MS: Long = LocalDateTime.of(2026, 11, 5, 10, 0, 0)
    .atZone(TEST_ZONE)
    .toInstant()
    .toEpochMilli()

private fun epochAt(year: Int, month: Int, day: Int, hour: Int, minute: Int): Long =
    LocalDateTime.of(year, month, day, hour, minute, 0)
        .atZone(TEST_ZONE)
        .toInstant()
        .toEpochMilli()

class SmartQuickEntryParserTest {
    @Test
    fun parsesPlainChineseExpenseWithTagsAndReimburse() {
        val parsed = SmartQuickEntryParser.parse("滴滴打车到机场 68.5元 #出差 待报销")
        assertEquals("滴滴打车到机场", parsed.merchant)
        assertEquals(6850L, parsed.amountCents)
        assertEquals(Direction.EXPENSE, parsed.direction)
        assertNull(parsed.originalCurrency)
        assertTrue(parsed.reimbursePending)
        assertEquals(listOf("出差"), parsed.tags)
        assertEquals("交通", parsed.categoryHint)
        assertEquals("#出差", parsed.composedNote)
    }

    @Test
    fun parsesGluedCnyAmountWithoutBreakingMerchantNumbers() {
        val glued = SmartQuickEntryParser.parse("早饭生煎12.5")
        assertEquals("早饭生煎", glued.merchant)
        assertEquals(1250L, glued.amountCents)
        assertEquals("餐饮", glued.categoryHint)

        val numericMerchant = SmartQuickEntryParser.parse("711便利店 18.5")
        assertEquals("711便利店", numericMerchant.merchant)
        assertEquals(1850L, numericMerchant.amountCents)
        assertEquals("日用", numericMerchant.categoryHint)
    }

    @Test
    fun convertsForeignCurrencyWithDefaultAndCustomRates() {
        val usd = SmartQuickEntryParser.parse("ChatGPT Plus 20 USD #AI")
        assertEquals("ChatGPT Plus", usd.merchant)
        assertEquals(14480L, usd.amountCents)
        assertEquals("USD", usd.originalCurrency)
        assertEquals("20", usd.originalAmountText)
        assertEquals(7.24, usd.appliedRate ?: 0.0, 0.0001)
        assertEquals("娱乐", usd.categoryHint)
        assertEquals("原币 20 USD @ 7.24 #AI", usd.composedNote)

        val customRates = FxRateTable(mapOf("JPY" to 0.05))
        val jpy = SmartQuickEntryParser.parse("东京一兰拉面 1200日元", customRates)
        assertEquals("东京一兰拉面", jpy.merchant)
        assertEquals(6000L, jpy.amountCents)
        assertEquals("JPY", jpy.originalCurrency)
        assertEquals("餐饮", jpy.categoryHint)

        val prefixSymbol = SmartQuickEntryParser.parse("HK$45.5 港铁")
        assertEquals("港铁", prefixSymbol.merchant)
        assertEquals(4232L, prefixSymbol.amountCents)
        assertEquals("HKD", prefixSymbol.originalCurrency)

        val liveCryptoRates = FxRateTable(mapOf("BTC" to 1_200_000.0, "ETH" to 12_500.0, "USDC" to 7.12, "AUD" to 4.65))
        val btc = SmartQuickEntryParser.parse("定投比特币 0.0025 BTC", liveCryptoRates)
        assertEquals("定投比特币", btc.merchant)
        assertEquals(300_000L, btc.amountCents)
        assertEquals("BTC", btc.originalCurrency)
        assertEquals("0.0025", btc.originalAmountText)

        val aud = SmartQuickEntryParser.parse("悉尼超市 40澳元", liveCryptoRates)
        assertEquals("悉尼超市", aud.merchant)
        assertEquals(18_600L, aud.amountCents)
        assertEquals("AUD", aud.originalCurrency)
    }

    @Test
    fun parsesIncomeAndRejectsInvalidZeroAmount() {
        val inc = SmartQuickEntryParser.parse("收入 稿费 800 待报销 #副业")
        assertEquals(Direction.INCOME, inc.direction)
        assertEquals(80000L, inc.amountCents)
        assertFalse(inc.reimbursePending)
        assertEquals("兼职", inc.categoryHint)
        assertEquals("#副业", inc.composedNote)

        val failed = runCatching { SmartQuickEntryParser.parse("无金额纯备注") }
        assertTrue(failed.isFailure)

        val zero = runCatching { SmartQuickEntryParser.parse("免费 0") }
        assertTrue(zero.isFailure)
    }

    @Test
    fun rejectsNumericBrandWithoutAmountAndSupportsFinancialCarrierWhitelist() {
        listOf("711便利店", "711 便利店", "999感冒灵", "85度C", "12306车票", "昨天出门").forEach { raw ->
            val res = runCatching { SmartQuickEntryParser.parse(raw, nowMs = TEST_NOW_MS, zoneId = TEST_ZONE) }
            assertTrue("Expected failure for '$raw'", res.isFailure)
        }

        val redPacketOnly = SmartQuickEntryParser.parse("520红包", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals("520红包", redPacketOnly.merchant)
        assertEquals(52000L, redPacketOnly.amountCents)
        assertEquals("人情", redPacketOnly.categoryHint)

        val redPacketWithRealAmount = SmartQuickEntryParser.parse("520红包二百", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals("520红包", redPacketWithRealAmount.merchant)
        assertEquals(20000L, redPacketWithRealAmount.amountCents)
        assertEquals("人情", redPacketWithRealAmount.categoryHint)

        val phoneTopUpOnly = SmartQuickEntryParser.parse("100话费", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals("话费", phoneTopUpOnly.merchant)
        assertEquals(10000L, phoneTopUpOnly.amountCents)
        assertEquals("通讯", phoneTopUpOnly.categoryHint)
    }

    @Test
    fun resolvesRelativeDatesAcrossMonthsAndWeeks() {
        val midMonth = SmartQuickEntryParser.parse("15号交话费五十", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals("交话费", midMonth.merchant)
        assertEquals(5000L, midMonth.amountCents)
        assertEquals(epochAt(2026, 11, 15, 12, 0), midMonth.occurredAt)
        assertEquals("11-15 12:00", midMonth.timeLabel)

        val earlyMonthRollback = SmartQuickEntryParser.parse("15号交话费五十", nowMs = EARLY_MONTH_NOW_MS, zoneId = TEST_ZONE)
        assertEquals(epochAt(2026, 10, 15, 12, 0), earlyMonthRollback.occurredAt)
        assertEquals("10-15 12:00", earlyMonthRollback.timeLabel)

        val explicitThisMonth = SmartQuickEntryParser.parse("本月15号交话费五十", nowMs = EARLY_MONTH_NOW_MS, zoneId = TEST_ZONE)
        assertEquals(epochAt(2026, 11, 15, 12, 0), explicitThisMonth.occurredAt)
        assertEquals("11-15 12:00", explicitThisMonth.timeLabel)

        val bareWeekdayRollBack = SmartQuickEntryParser.parse("周四聚餐一百", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals(epochAt(2026, 11, 19, 12, 0), bareWeekdayRollBack.occurredAt)

        val bareWeekdaySameWeek = SmartQuickEntryParser.parse("周一下午咖啡二十五", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals(epochAt(2026, 11, 23, 15, 0), bareWeekdaySameWeek.occurredAt)
        assertEquals("昨天 15:00", bareWeekdaySameWeek.timeLabel)

        val lastYear = SmartQuickEntryParser.parse("2025年12月20号买衣服三百", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals(epochAt(2025, 12, 20, 12, 0), lastYear.occurredAt)
        assertEquals("2025-12-20 12:00", lastYear.timeLabel)

        val invalidDate = runCatching {
            SmartQuickEntryParser.parse("2026年2月30日买菜十块", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        }
        assertTrue(invalidDate.isFailure)
    }

    @Test
    fun splitsMultiEntryWithPunctuationAndUnpunctuatedVoice() {
        val punctuated = SmartQuickEntryParser.parseBatch(
            "早饭包子八块五，地铁四块",
            nowMs = TEST_NOW_MS,
            zoneId = TEST_ZONE,
        )
        assertEquals(2, punctuated.size)
        assertEquals("早饭包子", punctuated[0].merchant)
        assertEquals(850L, punctuated[0].amountCents)
        assertEquals("餐饮", punctuated[0].categoryHint)
        assertNull(punctuated[0].occurredAt)
        assertEquals("地铁", punctuated[1].merchant)
        assertEquals(400L, punctuated[1].amountCents)
        assertEquals("交通", punctuated[1].categoryHint)
        assertNull(punctuated[1].occurredAt)

        val spacedVoice = SmartQuickEntryParser.parseBatch(
            "早饭包子八块五 地铁四块",
            nowMs = TEST_NOW_MS,
            zoneId = TEST_ZONE,
        )
        assertEquals(2, spacedVoice.size)
        assertEquals(850L, spacedVoice[0].amountCents)
        assertEquals(400L, spacedVoice[1].amountCents)

        val gluedVoice = SmartQuickEntryParser.parseBatch(
            "早饭包子八块五地铁四块",
            nowMs = TEST_NOW_MS,
            zoneId = TEST_ZONE,
        )
        assertEquals(2, gluedVoice.size)
        assertEquals("早饭包子", gluedVoice[0].merchant)
        assertEquals(850L, gluedVoice[0].amountCents)
        assertEquals("地铁", gluedVoice[1].merchant)
        assertEquals(400L, gluedVoice[1].amountCents)

        val bareNumbersVoice = SmartQuickEntryParser.parseBatch(
            "打车 35 晚饭 68",
            nowMs = TEST_NOW_MS,
            zoneId = TEST_ZONE,
        )
        assertEquals(2, bareNumbersVoice.size)
        assertEquals("打车", bareNumbersVoice[0].merchant)
        assertEquals(3500L, bareNumbersVoice[0].amountCents)
        assertEquals("晚饭", bareNumbersVoice[1].merchant)
        assertEquals(6800L, bareNumbersVoice[1].amountCents)
    }

    @Test
    fun inheritsContextDatePeriodTagsAndReimburseAcrossClauses() {
        val inherited = SmartQuickEntryParser.parseBatch(
            "昨天出门，早饭包子八块五，地铁四块 #出差 待报销",
            nowMs = TEST_NOW_MS,
            zoneId = TEST_ZONE,
        )
        assertEquals(2, inherited.size)
        assertEquals("早饭包子", inherited[0].merchant)
        assertEquals(850L, inherited[0].amountCents)
        assertEquals(epochAt(2026, 11, 23, 8, 30), inherited[0].occurredAt)
        assertEquals("昨天 08:30", inherited[0].timeLabel)
        assertEquals(listOf("出差"), inherited[0].tags)
        assertTrue(inherited[0].reimbursePending)
        assertEquals("#出差", inherited[0].composedNote)

        assertEquals("地铁", inherited[1].merchant)
        assertEquals(400L, inherited[1].amountCents)
        assertEquals(epochAt(2026, 11, 23, 12, 0), inherited[1].occurredAt)
        assertEquals("昨天 12:00", inherited[1].timeLabel)
        assertEquals(listOf("出差"), inherited[1].tags)
        assertTrue(inherited[1].reimbursePending)

        val eveningInherited = SmartQuickEntryParser.parseBatch(
            "前天晚上火锅二百，打车四十",
            nowMs = TEST_NOW_MS,
            zoneId = TEST_ZONE,
        )
        assertEquals(2, eveningInherited.size)
        assertEquals(epochAt(2026, 11, 22, 19, 30), eveningInherited[0].occurredAt)
        assertEquals(epochAt(2026, 11, 22, 19, 30), eveningInherited[1].occurredAt)

        val perClauseTags = SmartQuickEntryParser.parseBatch(
            "早饭包子八块五 #早餐，地铁四块 #通勤",
            nowMs = TEST_NOW_MS,
            zoneId = TEST_ZONE,
        )
        assertEquals(listOf("早餐"), perClauseTags[0].tags)
        assertEquals(listOf("通勤"), perClauseTags[1].tags)
    }

    @Test
    fun enforcesBatchLimitsDiscountGuardAndCentBounds() {
        val discount = SmartQuickEntryParser.parseBatch(
            "外卖满30元减5元实付25元",
            nowMs = TEST_NOW_MS,
            zoneId = TEST_ZONE,
        )
        assertEquals(1, discount.size)
        assertEquals(2500L, discount[0].amountCents)

        val tenEntries = (1..10).joinToString("，") { "咖啡${it}块" }
        assertEquals(10, SmartQuickEntryParser.parseBatch(tenEntries, nowMs = TEST_NOW_MS, zoneId = TEST_ZONE).size)

        val elevenEntries = (1..11).joinToString("，") { "咖啡${it}块" }
        assertTrue(runCatching { SmartQuickEntryParser.parseBatch(elevenEntries, nowMs = TEST_NOW_MS, zoneId = TEST_ZONE) }.isFailure)

        assertTrue(runCatching { SmartQuickEntryParser.parseBatch("早饭包子八块五，地铁", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE) }.isFailure)
        assertTrue(runCatching { SmartQuickEntryParser.parse("大额消费十亿元", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE) }.isFailure)

        val maxAllowed = SmartQuickEntryParser.parse("大额消费 999999999.99元", nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals(Money.MAX_CENTS, maxAllowed.amountCents)
        assertNotNull(Instant.ofEpochMilli(TEST_NOW_MS))
    }
}

@RunWith(Parameterized::class)
class SmartQuickEntrySpokenParameterizedTest(
    private val rawInput: String,
    private val expectedMerchant: String,
    private val expectedAmountCents: Long,
    private val expectedDirection: Direction,
    private val expectedCategory: String,
    private val expectedOccurredAt: Long?,
) {
    @Test
    fun matchesExpectedParsedEntry() {
        val actual = SmartQuickEntryParser.parse(rawInput, nowMs = TEST_NOW_MS, zoneId = TEST_ZONE)
        assertEquals("merchant for '$rawInput'", expectedMerchant, actual.merchant)
        assertEquals("amountCents for '$rawInput'", expectedAmountCents, actual.amountCents)
        assertEquals("direction for '$rawInput'", expectedDirection, actual.direction)
        assertEquals("category for '$rawInput'", expectedCategory, actual.categoryHint)
        assertEquals("occurredAt for '$rawInput'", expectedOccurredAt, actual.occurredAt)
    }

    companion object {
        @JvmStatic
        @Parameterized.Parameters(name = "{index}: {0} -> {1} ({2}分)")
        fun cases(): Collection<Array<Any?>> = listOf(
            arrayOf("早饭包子三十八块五", "早饭包子", 3850L, Direction.EXPENSE, "餐饮", null),
            arrayOf("昨天晚饭火锅二百三十八块五", "晚饭火锅", 23850L, Direction.EXPENSE, "餐饮", epochAt(2026, 11, 23, 19, 30)),
            arrayOf("聚餐两百四", "聚餐", 24000L, Direction.EXPENSE, "其他", null),
            arrayOf("聚餐两百零四", "聚餐", 20400L, Direction.EXPENSE, "其他", null),
            arrayOf("房租三千零五十元", "房租", 305000L, Direction.EXPENSE, "居住", null),
            arrayOf("买鞋一千五", "买鞋", 150000L, Direction.EXPENSE, "服饰", null),
            arrayOf("旅游一万二", "旅游", 1200000L, Direction.EXPENSE, "其他", null),
            arrayOf("纸巾三块零五", "纸巾", 305L, Direction.EXPENSE, "日用", null),
            arrayOf("塑料袋五毛", "塑料袋", 50L, Direction.EXPENSE, "其他", null),
            arrayOf("塑料袋五毛五", "塑料袋", 55L, Direction.EXPENSE, "其他", null),
            arrayOf("葱花八角五分", "葱花", 85L, Direction.EXPENSE, "其他", null),
            arrayOf("短信五分钱", "短信", 5L, Direction.EXPENSE, "其他", null),
            arrayOf("包子一块半", "包子", 150L, Direction.EXPENSE, "餐饮", null),
            arrayOf("午饭28块5", "午饭", 2850L, Direction.EXPENSE, "餐饮", null),
            arrayOf("买书2百5", "买书", 25000L, Direction.EXPENSE, "教育", null),
            arrayOf("收入 奖金 1.5万", "奖金", 1500000L, Direction.INCOME, "工资", null),
            arrayOf("买药壹佰贰拾叁元", "买药", 12300L, Direction.EXPENSE, "医疗", null),
            arrayOf("买插件二十美元", "买插件", 14480L, Direction.EXPENSE, "购物", null),
            arrayOf("拉面一千二百日元", "拉面", 5760L, Direction.EXPENSE, "餐饮", null),
            arrayOf("打车人民币五十", "打车", 5000L, Direction.EXPENSE, "交通", null),
            arrayOf("买水果十二点五元", "买水果", 1250L, Direction.EXPENSE, "餐饮", null),
            arrayOf("三个人花了九十", "三个人", 9000L, Direction.EXPENSE, "其他", null),
            arrayOf("两杯奶茶三十六", "两杯奶茶", 3600L, Direction.EXPENSE, "餐饮", null),
            arrayOf("二两牛肉面十八块", "二两牛肉面", 1800L, Direction.EXPENSE, "餐饮", null),
            arrayOf("711便利店二十五块", "711便利店", 2500L, Direction.EXPENSE, "日用", null),
            arrayOf("999感冒灵二十八块", "999感冒灵", 2800L, Direction.EXPENSE, "医疗", null),
            arrayOf("85度C十八块五", "85度C", 1850L, Direction.EXPENSE, "其他", null),
            arrayOf("地铁2号线四块", "地铁2号线", 400L, Direction.EXPENSE, "交通", null),
            arrayOf("1号楼水费三十", "1号楼水费", 3000L, Direction.EXPENSE, "居住", null),
            arrayOf("iPhone16贴膜三十块", "iPhone16贴膜", 3000L, Direction.EXPENSE, "其他", null),
            arrayOf("买了一块蛋糕二十", "买了一块蛋糕", 2000L, Direction.EXPENSE, "餐饮", null),
            arrayOf("十元店买文具二十", "十元店买文具", 2000L, Direction.EXPENSE, "教育", null),
            arrayOf("九毛九吃饭一百二", "九毛九吃饭", 12000L, Direction.EXPENSE, "其他", null),
            arrayOf("一点点奶茶十八块", "一点点奶茶", 1800L, Direction.EXPENSE, "餐饮", null),
            arrayOf("收入 11月工资 15000", "11月工资", 1500000L, Direction.INCOME, "工资", null),
            arrayOf("前天晚上打车四十", "打车", 4000L, Direction.EXPENSE, "交通", epochAt(2026, 11, 22, 19, 30)),
            arrayOf("昨天夜宵烧烤八十五", "夜宵烧烤", 8500L, Direction.EXPENSE, "餐饮", epochAt(2026, 11, 23, 22, 30)),
            arrayOf("上周五聚餐二百四", "聚餐", 24000L, Direction.EXPENSE, "其他", epochAt(2026, 11, 20, 12, 0)),
            arrayOf("今天早上八点半包子八块五", "包子", 850L, Direction.EXPENSE, "餐饮", epochAt(2026, 11, 24, 8, 30)),
            arrayOf("昨天晚上八点十分火锅二百", "火锅", 20000L, Direction.EXPENSE, "餐饮", epochAt(2026, 11, 23, 20, 10)),
        )
    }
}
