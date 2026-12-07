package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId

class DirectionFiveToolkitTest {
    private val zone = ZoneId.of("Asia/Shanghai")

    private fun ms(year: Int, month: Int, day: Int, hour: Int = 12, minute: Int = 0): Long =
        LocalDateTime.of(year, month, day, hour, minute).atZone(zone).toInstant().toEpochMilli()

    @Test
    fun brandNormalizerMergesChannelsAndBranchesAndRespectsOverrides() {
        val bills = listOf(
            MerchantBillSample(1L, "美团-瑞幸咖啡(科技园店)", "餐饮", 1800L, ms(2026, 11, 1)),
            MerchantBillSample(2L, "支付宝 - 瑞幸咖啡（万象城店）", "餐饮", 1900L, ms(2026, 11, 3)),
            MerchantBillSample(3L, "luckin coffee 瑞幸咖啡·高新园店", "餐饮", 1600L, ms(2026, 11, 5)),
            MerchantBillSample(4L, "瑞幸咖啡高新园店", "餐饮", 1700L, ms(2026, 11, 7)),
            MerchantBillSample(5L, "微信支付-瑞幸咖啡", "餐饮", 1500L, ms(2026, 11, 9)),
            MerchantBillSample(6L, "COCO都可(大杯)", "餐饮", 1500L, ms(2026, 11, 10)),
            MerchantBillSample(7L, "美团-外卖订单", "餐饮", 3200L, ms(2026, 11, 11)),
            MerchantBillSample(8L, "一点点", "餐饮", 1400L, ms(2026, 11, 12)),
            MerchantBillSample(9L, "7-Eleven(科兴科学园店)", "日用", 1200L, ms(2026, 11, 13)),
        )

        val ranked = MerchantBrandNormalizer.aggregateMerchants(bills, Direction.EXPENSE, "amount")
        val luckin = ranked.first { it.brandName == "瑞幸咖啡" }
        assertEquals(5, luckin.count)
        assertEquals(8500L, luckin.amountCents)
        assertEquals(5, luckin.variantCount)
        assertTrue(luckin.isLatteFactor)

        // Non-location bracket "(大杯)" is preserved, channel-only generic fallback yields "美团", short brands survive
        assertTrue(ranked.any { it.brandName == "COCO都可(大杯)" })
        assertTrue(ranked.any { it.brandName == "美团" })
        assertTrue(ranked.any { it.brandName == "一点点" })
        assertTrue(ranked.any { it.brandName == "7-Eleven" })

        // SPLIT override keeps one specific branch isolated; ALIAS merges corporate name or renames normalized brand
        val overrides = mapOf(
            "alipay_corp" to BrandOverrideRule("上海某某餐饮管理有限公司".lowercase(), BrandOverrideMode.ALIAS, "霸王茶姬"),
            "支付宝 - 瑞幸咖啡（万象城店）".lowercase() to BrandOverrideRule(
                "支付宝 - 瑞幸咖啡（万象城店）".lowercase(),
                BrandOverrideMode.SPLIT,
                "瑞幸万象城专属",
            ),
            "瑞幸咖啡" to BrandOverrideRule("瑞幸咖啡", BrandOverrideMode.ALIAS, "瑞幸"),
        )
        val splitRes = MerchantBrandNormalizer.resolveBrand("支付宝 - 瑞幸咖啡（万象城店）", overrides)
        assertTrue(splitRes.brandKey.startsWith("split:"))
        assertEquals("瑞幸万象城专属", splitRes.brandName)

        val renamedRes = MerchantBrandNormalizer.resolveBrand("美团-瑞幸咖啡(科技园店)", overrides)
        assertEquals("瑞幸", renamedRes.brandName)

        val corpAliases = mapOf("上海某某餐饮管理有限公司" to "霸王茶姬")
        val corpRes = MerchantBrandNormalizer.resolveBrand("上海某某餐饮管理有限公司", emptyMap(), corpAliases)
        assertEquals("霸王茶姬", corpRes.brandName)
    }

    @Test
    fun habitInsightsEnforcesAntiFillerGateAndExactThresholds() {
        // Gate 0: < 5 bills strictly returns emptyList
        val underFive = listOf(
            HabitBillRow(1L, 2000L, "瑞幸咖啡(A店)", "餐饮", ms(2026, 11, 2, 23, 15), true),
            HabitBillRow(2L, 2000L, "瑞幸咖啡(B店)", "餐饮", ms(2026, 11, 3, 23, 20), true),
            HabitBillRow(3L, 2000L, "瑞幸咖啡(C店)", "餐饮", ms(2026, 11, 4, 23, 25), true),
            HabitBillRow(4L, 2000L, "瑞幸咖啡(D店)", "餐饮", ms(2026, 11, 5, 12, 0), true),
        )
        assertTrue(HabitInsightsAnalyzer.analyze(underFive, emptyList(), "2026-11", 20, zone).isEmpty())

        // Date-only midnight imports (timeExplicit = false) must NOT trigger late night spend
        val midnightImportBills = listOf(
            HabitBillRow(10L, 12_000L, "深夜超市", "购物", ms(2026, 11, 1, 0, 0), false),
            HabitBillRow(11L, 12_000L, "深夜超市", "购物", ms(2026, 11, 2, 0, 0), false),
            HabitBillRow(12L, 12_000L, "深夜超市", "购物", ms(2026, 11, 3, 0, 0), false),
            HabitBillRow(13L, 12_000L, "白天餐厅", "餐饮", ms(2026, 11, 4, 12, 0), true),
            HabitBillRow(14L, 12_000L, "白天餐厅", "餐饮", ms(2026, 11, 5, 12, 0), true),
        )
        val noNight = HabitInsightsAnalyzer.analyze(midnightImportBills, emptyList(), "2026-11", 10, zone)
        assertFalse(noNight.any { it.kind == "LATE_NIGHT_SPEND" })

        // Full realistic month triggering Latte Crusher (merged brand), Late Night (timeExplicit=true),
        // Category Avg Drift (+60%), and Weekend Spike (>= 1.8x), capped at Top 3 cards.
        val previous = listOf(
            HabitBillRow(101L, 3_000L, "街边小馆", "餐饮", ms(2026, 10, 2, 12, 0), true),
            HabitBillRow(102L, 3_000L, "街边小馆", "餐饮", ms(2026, 10, 6, 12, 0), true),
            HabitBillRow(103L, 3_000L, "街边小馆", "餐饮", ms(2026, 10, 9, 12, 0), true),
            // Housing must be ignored by drift
            HabitBillRow(104L, 200_000L, "房东", "居住", ms(2026, 10, 1, 9, 0), true),
            HabitBillRow(105L, 200_000L, "房东", "居住", ms(2026, 10, 5, 9, 0), true),
            HabitBillRow(106L, 200_000L, "房东", "居住", ms(2026, 10, 8, 9, 0), true),
        )
        val current = listOf(
            // Merged 4 luckin branches -> 4 * 2500 = 10000 >= 8000 -> triggers LATTE_CRUSHER
            HabitBillRow(201L, 2_500L, "美团-瑞幸咖啡(A店)", "餐饮", ms(2026, 11, 2, 10, 0), true),
            HabitBillRow(202L, 2_500L, "支付宝-瑞幸咖啡(B店)", "餐饮", ms(2026, 11, 4, 10, 0), true),
            HabitBillRow(203L, 2_500L, "luckin coffee", "餐饮", ms(2026, 11, 6, 10, 0), true),
            HabitBillRow(204L, 2_500L, "瑞幸咖啡(C店)", "餐饮", ms(2026, 11, 9, 10, 0), true),
            // Late night + weekend discretionary spikes + higher 餐饮 average (avg 7500 vs 3000)
            HabitBillRow(205L, 12_000L, "深夜烧烤", "餐饮", ms(2026, 11, 7, 23, 15), true),   // Sat night
            HabitBillRow(206L, 12_000L, "深夜居酒屋", "餐饮", ms(2026, 11, 8, 22, 40), true), // Sun night
            HabitBillRow(207L, 11_000L, "夜间购物", "购物", ms(2026, 11, 14, 23, 50), true),  // Sat night
            HabitBillRow(208L, 20_000L, "周末百货", "购物", ms(2026, 11, 15, 15, 0), true),   // Sun day
        )

        val insights = HabitInsightsAnalyzer.analyze(current, previous, "2026-11", 20, zone)
        assertTrue(insights.size in 1..3)
        assertTrue(insights.any { it.kind == "LATTE_CRUSHER" && it.tone == "butter" })
        assertTrue(insights.any { it.kind == "LATE_NIGHT_SPEND" && it.tone == "lavender" })
    }

    @Test
    fun workdayCalendarAndCatchUpScheduleHonorMonthEndHolidaysAndIdempotency() {
        // Month-end clamping
        assertEquals(
            listOf(LocalDate.of(2026, 2, 28)),
            RecurringScheduleEngine.occurrencesForMonth("MONTHLY", LocalDate.of(2026, 1, 31), 31, YearMonth.of(2026, 2)),
        )
        assertEquals(
            listOf(LocalDate.of(2028, 2, 29)),
            RecurringScheduleEngine.occurrencesForMonth("MONTHLY", LocalDate.of(2026, 1, 31), 31, YearMonth.of(2028, 2)),
        )

        // Holiday & makeup workday shift:
        // 2026-10-01..2026-10-07 National Day -> NEXT_WORKDAY shifts to 2026-10-08
        assertEquals(
            LocalDate.of(2026, 10, 8),
            OfflineWorkdayCalendar.resolveEffectiveDate(LocalDate.of(2026, 10, 1), HolidayShiftPolicy.NEXT_WORKDAY),
        )
        // 2026-02-15 is Spring Festival holiday Sunday; 2026-02-14 (Saturday) is official makeup workday -> PREV_WORKDAY picks 2026-02-14
        assertEquals(
            LocalDate.of(2026, 2, 14),
            OfflineWorkdayCalendar.resolveEffectiveDate(LocalDate.of(2026, 2, 15), HolidayShiftPolicy.PREV_WORKDAY),
        )

        // Cold-start catch-up:
        // 1) Never backfills periods before autoEnabledDate
        // 2) Skips already-handled periodKeys idempotently
        // 3) Caps AUTO_POST at 3 per run and downgrades #4+ to PENDING_CONFIRM
        val weeklyPlan = RecurringPlanSpec(
            planId = 10L,
            planUid = "u10",
            name = "基金定投",
            amountCents = 50_000L,
            kind = "investment",
            cycle = "WEEKLY",
            planDirection = "EXPENSE",
            starts = LocalDate.of(2026, 9, 1),
            day = 1,
            autoMode = RecurringAutoMode.AUTO_POST,
            holidayShift = HolidayShiftPolicy.NEXT_WORKDAY,
            autoEnabledDate = LocalDate.of(2026, 10, 20),
            bookUid = null,
            accountUid = null,
            accountName = null,
        )
        val today = LocalDate.of(2026, 11, 24)
        val alreadyHandled = mapOf(10L to setOf("2026-10-20"))
        val decisions = RecurringScheduleEngine.planCatchUp(listOf(weeklyPlan), today, alreadyHandled)

        // Dates before 2026-10-20 must NOT appear; 2026-10-20 must be skipped; remaining >= 4 weeks (Oct 27, Nov 3, 10, 17, 24)
        assertEquals(5, decisions.size)
        assertTrue(decisions.none { it.candidate.effectiveDue.isBefore(LocalDate.of(2026, 10, 20)) })
        assertTrue(decisions.none { it.candidate.periodKey == "2026-10-20" })
        assertEquals(3, decisions.count { it.action == RecurringQueueStatus.AUTO_POSTED })
        assertEquals(2, decisions.count { it.action == RecurringQueueStatus.PENDING_CONFIRM })
    }
}
