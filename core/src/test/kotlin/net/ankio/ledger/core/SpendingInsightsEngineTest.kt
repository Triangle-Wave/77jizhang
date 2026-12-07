package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId

class SpendingInsightsEngineTest {
    private val zone = ZoneId.of("Asia/Shanghai")

    private fun ms(year: Int, month: Int, day: Int, hour: Int = 12, minute: Int = 0): Long =
        LocalDateTime.of(year, month, day, hour, minute).atZone(zone).toInstant().toEpochMilli()

    private fun row(
        id: Long,
        merchant: String,
        category: String = "餐饮",
        amountCents: Long? = 1800L,
        occurredAt: Long,
        direction: Direction = Direction.EXPENSE,
        bookUid: String? = "book-main",
        state: RecordState = RecordState.POSTED,
        deleted: Boolean = false,
        isAaSettlement: Boolean = false,
        reimburseStatus: String = "NONE",
        reimburseOffsetBatchUid: String? = null,
        excludeFromBudget: Boolean = false,
        note: String = "",
        refundOriginalCents: Long? = null,
        refundedCents: Long? = null,
    ) = InsightBillRow(
        id = id,
        uid = "uid-$id",
        bookUid = bookUid,
        merchant = merchant,
        category = category,
        note = note,
        amountCents = amountCents,
        direction = direction,
        occurredAt = occurredAt,
        state = state,
        deleted = deleted,
        isAaSettlement = isAaSettlement,
        reimburseStatus = reimburseStatus,
        reimburseOffsetBatchUid = reimburseOffsetBatchUid,
        excludeFromBudget = excludeFromBudget,
        refundOriginalCents = refundOriginalCents,
        refundedCents = refundedCents,
    )

    @Test
    fun merchantProfile_aggregatesChannelsAliasesAndNetPaidRefunds() {
        val aliases = mapOf("上海某臻选咖啡有限公司" to "瑞幸咖啡")
        val rows = listOf(
            // Included: channel prefix + branch
            row(1L, "美团外卖-瑞幸咖啡(科技园店)", "餐饮", 2000L, ms(2026, 9, 5)),
            // Included: alias mapped + partial refund (原付 40.00，退 15.00 -> 净实付 25.00)
            row(
                id = 2L,
                merchant = "上海某臻选咖啡有限公司",
                category = "餐饮",
                amountCents = 2500L,
                occurredAt = ms(2026, 10, 12),
                refundOriginalCents = 4000L,
                refundedCents = 1500L,
            ),
            // Included: English prefix normalization
            row(3L, "luckin coffee 高新园店", "餐饮", 1500L, ms(2026, 11, 8)),
            // Excluded: full refund (net 0) must not count toward visitCount or total
            row(
                id = 4L,
                merchant = "瑞幸咖啡(万象城店)",
                category = "餐饮",
                amountCents = 0L,
                occurredAt = ms(2026, 11, 9),
                refundOriginalCents = 3000L,
                refundedCents = 3000L,
            ),
            // Excluded: REVIEW / deleted / REIMBURSED / AA settlement
            row(5L, "瑞幸咖啡", "餐饮", 1900L, ms(2026, 11, 10), state = RecordState.REVIEW),
            row(6L, "瑞幸咖啡", "餐饮", 1900L, ms(2026, 11, 11), deleted = true),
            row(7L, "瑞幸咖啡", "餐饮", 1900L, ms(2026, 11, 12), reimburseStatus = "REIMBURSED"),
            row(8L, "瑞幸咖啡", "餐饮", 1900L, ms(2026, 11, 13), isAaSettlement = true),
            // Same category different merchant for share denominator: 2000+2500+1500=6000 out of 6000+4000=10000 => 60.0%
            row(9L, "真功夫", "餐饮", 4000L, ms(2026, 11, 15)),
        )

        val profile = SpendingInsightsEngine.computeMerchantProfile(
            rows = rows,
            queryMerchant = "支付宝 - 瑞幸咖啡(科技园店)",
            direction = Direction.EXPENSE,
            scopeBookUid = "book-main",
            allBooks = false,
            asOfMonth = YearMonth.of(2026, 11),
            zone = zone,
            payeeAliases = aliases,
            offset = 0,
            limit = 2,
        )

        assertEquals("瑞幸咖啡", profile.merchantName)
        assertEquals("餐饮", profile.primaryCategory)
        assertEquals(3, profile.visitCount)
        assertEquals(6000L, profile.totalNetCents)
        assertEquals(2000L, profile.avgNetCents)
        assertEquals(6000L, profile.primaryCategoryMerchantCents)
        assertEquals(10000L, profile.primaryCategoryTotalCents)
        assertEquals(60.0, profile.categorySharePct, 0.01)
        assertEquals("2026-09-05", profile.firstVisitDate)
        assertEquals("2026-11-08", profile.lastVisitDate)
        assertEquals(12, profile.monthlyTrend.size)
        assertEquals(2500L, profile.monthlyTrend.first { it.month == "2026-10" }.amountCents)
        assertEquals(1500L, profile.monthlyTrend.first { it.month == "2026-11" }.amountCents)
        assertEquals(3, profile.timelineTotalCount)
        assertTrue(profile.hasMore)
        assertEquals(listOf(3L, 2L), profile.timelineRows.map { it.id })
        assertEquals(setOf(1L, 2L, 3L), profile.matchedRecordIds.toSet())
    }

    @Test
    fun merchantProfile_respectsMultiBookIsolationAndAllBooksScope() {
        val rows = listOf(
            row(1L, "星巴克(南山店)", "餐饮", 3500L, ms(2026, 10, 2), bookUid = "book-daily"),
            row(2L, "星巴克(机场店)", "餐饮", 4500L, ms(2026, 11, 4), bookUid = "book-trip"),
        )

        val currentOnly = SpendingInsightsEngine.computeMerchantProfile(
            rows = rows,
            queryMerchant = "星巴克",
            scopeBookUid = "book-daily",
            allBooks = false,
            asOfMonth = YearMonth.of(2026, 11),
            zone = zone,
        )
        assertEquals(1, currentOnly.visitCount)
        assertEquals(3500L, currentOnly.totalNetCents)

        val acrossAll = SpendingInsightsEngine.computeMerchantProfile(
            rows = rows,
            queryMerchant = "星巴克",
            scopeBookUid = "book-daily",
            allBooks = true,
            asOfMonth = YearMonth.of(2026, 11),
            zone = zone,
        )
        assertEquals(2, acrossAll.visitCount)
        assertEquals(8000L, acrossAll.totalNetCents)
        assertEquals(4000L, acrossAll.avgNetCents)
    }

    @Test
    fun statsInsights_denoiseModesExcludeLargeAndBudgetExcludedBillsWithoutAffectingIncome() {
        val rows = listOf(
            row(1L, "沙县小吃", "餐饮", 3500L, ms(2026, 11, 2)), // ¥35
            row(2L, "日式放题", "餐饮", 68000L, ms(2026, 11, 3)), // ¥680
            row(3L, "苹果商城", "数码", 129900L, ms(2026, 11, 4)), // ¥1,299
            row(4L, "链家公寓", "住房", 360000L, ms(2026, 11, 5)), // ¥3,600
            row(5L, "花店", "人情", 12000L, ms(2026, 11, 6), excludeFromBudget = true), // ¥120 marked excluded
            row(6L, "公司发薪", "工资", 850000L, ms(2026, 11, 10), direction = Direction.INCOME), // income unaffected
            row(7L, "公司报销款", "报销", 50000L, ms(2026, 11, 11), direction = Direction.INCOME, reimburseOffsetBatchUid = "batch-1"), // offset income excluded
        )

        val off = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.OFF, "book-main", zone = zone)
        assertEquals(573400L, off.totals.expenseCents)
        assertEquals(5, off.totals.expenseCount)
        assertEquals(850000L, off.totals.incomeCents)
        assertEquals(0, off.denoise.hiddenExpenseCount)

        // THRESHOLD_500 excludes >=50000 (68000, 129900, 360000) + budgetExcluded (12000) => 4 bills, 569900 cents hidden; leaves 3500
        val mode500 = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.THRESHOLD_500, "book-main", zone = zone)
        assertEquals(4, mode500.denoise.hiddenExpenseCount)
        assertEquals(569900L, mode500.denoise.hiddenExpenseCents)
        assertEquals(3500L, mode500.totals.expenseCents)
        assertEquals(850000L, mode500.totals.incomeCents)

        // THRESHOLD_1000 excludes 129900 + 360000 + 12000 = 501900; leaves 3500 + 68000 = 71500
        val mode1000 = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.THRESHOLD_1000, "book-main", zone = zone)
        assertEquals(3, mode1000.denoise.hiddenExpenseCount)
        assertEquals(501900L, mode1000.denoise.hiddenExpenseCents)
        assertEquals(71500L, mode1000.totals.expenseCents)

        // THRESHOLD_2000 excludes 360000 + 12000 = 372000; leaves 3500 + 68000 + 129900 = 201400
        val mode2000 = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.THRESHOLD_2000, "book-main", zone = zone)
        assertEquals(2, mode2000.denoise.hiddenExpenseCount)
        assertEquals(372000L, mode2000.denoise.hiddenExpenseCents)
        assertEquals(201400L, mode2000.totals.expenseCents)

        // BUDGET_EXCLUDED_ONLY excludes only id=5 (12000)
        val budgetOnly = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.BUDGET_EXCLUDED_ONLY, "book-main", zone = zone)
        assertEquals(1, budgetOnly.denoise.hiddenExpenseCount)
        assertEquals(12000L, budgetOnly.denoise.hiddenExpenseCents)
        assertEquals(561400L, budgetOnly.totals.expenseCents)
    }

    @Test
    fun statsInsights_computesCategoryAttributionAndCrossCategoryTagRollup() {
        val rows = listOf(
            // Previous month (2026-10)
            row(1L, "山姆会员商店", "购物", 50000L, ms(2026, 10, 5)),
            row(2L, "美团优选", "购物", 30000L, ms(2026, 10, 6)),
            row(3L, "沙县小吃", "餐饮", 20000L, ms(2026, 10, 7)),
            // Current month (2026-11): 购物 = 118000 (delta +38000, +48%), driven by 山姆(+20000) & 美团(+18000), ignoring generic 未知
            row(4L, "山姆会员商店(福田店)", "购物", 70000L, ms(2026, 11, 5), note = "囤货 #居家"),
            row(5L, "美团外卖-生鲜", "购物", 48000L, ms(2026, 11, 8), note = "#居家 #聚餐 #聚餐"),
            row(6L, "未知", "餐饮", 24000L, ms(2026, 11, 10), note = "#聚餐"), // +4000 (+20%), < 10000 cents => no attribution
            row(7L, "滴滴出行", "交通", 8000L, ms(2026, 11, 11), note = "#聚餐 打车回家"),
            row(8L, "海底捞", "餐饮", 120000L, ms(2026, 11, 12), note = "#聚餐 生日大餐"),
        )

        val off = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.OFF, "book-main", zone = zone)
        val shopping = off.expenseCategories.first { it.name == "购物" }
        assertNotNull(shopping.attribution)
        assertEquals(38000L, shopping.attribution!!.deltaCents)
        assertEquals(48, shopping.attribution!!.deltaPct)
        assertTrue(shopping.attribution!!.summaryText.contains("较上月 +¥380 (+48%)"))
        assertTrue(shopping.attribution!!.summaryText.contains("主要来自"))

        // Check #聚餐 aggregates across 购物(48000), 餐饮(24000+120000), 交通(8000) => 4 bills across 3 categories
        val gathering = off.expenseTags.first { it.tag == "聚餐" }
        assertEquals(4, gathering.count)
        assertEquals(3, gathering.categoryCount)
        assertEquals(200000L, gathering.amountCents)

        // With THRESHOLD_1000 active, 海底捞(120000) is hidden => #聚餐 drops to 3 bills, 80000 cents!
        val denoised = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.THRESHOLD_1000, "book-main", zone = zone)
        val denoisedGathering = denoised.expenseTags.first { it.tag == "聚餐" }
        assertEquals(3, denoisedGathering.count)
        assertEquals(80000L, denoisedGathering.amountCents)
        val denoisedDining = denoised.expenseCategories.first { it.name == "餐饮" }
        assertNull(denoisedDining.attribution)
    }

    @Test
    fun merchantProfile_resolvesChannelPrefixedPayeeAliases() {
        val aliases = mapOf("上海某茶饮管理有限公司" to "霸王茶姬")
        val rows = listOf(
            row(1L, "支付宝 - 上海某茶饮管理有限公司", "餐饮", 2200L, ms(2026, 10, 3)),
            row(2L, "微信支付-上海某茶饮管理有限公司", "餐饮", 1800L, ms(2026, 10, 15)),
            row(3L, "霸王茶姬(万象天地店)", "餐饮", 2000L, ms(2026, 11, 2)),
        )
        val profile = SpendingInsightsEngine.computeMerchantProfile(
            rows = rows,
            queryMerchant = "支付宝 - 上海某茶饮管理有限公司",
            direction = Direction.EXPENSE,
            scopeBookUid = "book-main",
            allBooks = false,
            asOfMonth = YearMonth.of(2026, 11),
            zone = zone,
            payeeAliases = aliases,
        )
        assertEquals("霸王茶姬", profile.merchantName)
        assertEquals(3, profile.visitCount)
        assertEquals(6000L, profile.totalNetCents)
        assertEquals(2000L, profile.avgNetCents)
        assertEquals(100.0, profile.categorySharePct, 0.01)

        val stats = SpendingInsightsEngine.computeStatsInsights(
            rows = rows,
            period = "2026-10",
            denoiseMode = DenoiseFilterMode.OFF,
            scopeBookUid = "book-main",
            payeeAliases = aliases,
            zone = zone,
        )
        assertEquals(1, stats.expenseMerchants.size)
        assertEquals("霸王茶姬", stats.expenseMerchants.first().brandName)
        assertEquals(4000L, stats.expenseMerchants.first().amountCents)
        assertEquals(2, stats.expenseMerchants.first().count)
    }

    @Test
    fun statsInsights_partialRefundNetPaidInteractsWithDenoiseAndExcludesFullRefund() {
        val rows = listOf(
            // Original 1200.00, refunded 400.00 -> net paid 800.00 (80,000 cents)
            row(
                id = 1L,
                merchant = "山姆会员商店",
                category = "购物",
                amountCents = 80_000L,
                occurredAt = ms(2026, 11, 4),
                refundOriginalCents = 120_000L,
                refundedCents = 40_000L,
            ),
            // Full refund (original 2500.00, refunded 2500.00 -> net 0) must be excluded everywhere
            row(
                id = 2L,
                merchant = "苹果官方商城",
                category = "数码",
                amountCents = 0L,
                occurredAt = ms(2026, 11, 5),
                refundOriginalCents = 250_000L,
                refundedCents = 250_000L,
            ),
            row(3L, "沙县小吃", "餐饮", 30_000L, ms(2026, 11, 6)),
        )

        // Under THRESHOLD_1000, net 800.00 is below 1000.00 -> NOT hidden; full refund excluded
        val mode1000 = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.THRESHOLD_1000, "book-main", zone = zone)
        assertEquals(0, mode1000.denoise.hiddenExpenseCount)
        assertEquals(0L, mode1000.denoise.hiddenExpenseCents)
        assertEquals(110_000L, mode1000.totals.expenseCents)
        assertEquals(2, mode1000.totals.expenseCount)

        // Under THRESHOLD_500, net 800.00 IS hidden and hiddenExpenseCents uses net 80,000 (not 120,000)
        val mode500 = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.THRESHOLD_500, "book-main", zone = zone)
        assertEquals(1, mode500.denoise.hiddenExpenseCount)
        assertEquals(80_000L, mode500.denoise.hiddenExpenseCents)
        assertEquals(30_000L, mode500.totals.expenseCents)
        assertEquals(1, mode500.totals.expenseCount)
    }

    @Test
    fun statsInsights_isolatesMultiBookTotalsAttributionTagsMerchantsAndDenoise() {
        val rows = listOf(
            // Book A
            row(1L, "山姆", "购物", 20_000L, ms(2026, 10, 5), bookUid = "book-a"),
            row(2L, "山姆", "购物", 40_000L, ms(2026, 11, 5), bookUid = "book-a", note = "#日常"),
            row(3L, "大额医疗", "医疗", 200_000L, ms(2026, 11, 6), bookUid = "book-a", note = "#健康"),
            // Book B + default null book (must NOT leak into book-a)
            row(4L, "旅行社", "购物", 300_000L, ms(2026, 11, 7), bookUid = "book-b", note = "#日常 #旅行"),
            row(5L, "房东", "住房", 450_000L, ms(2026, 11, 8), bookUid = null, note = "#日常"),
        )

        val statsA = SpendingInsightsEngine.computeStatsInsights(rows, "2026-11", DenoiseFilterMode.THRESHOLD_1000, "book-a", zone = zone)
        assertEquals(40_000L, statsA.totals.expenseCents)
        assertEquals(1, statsA.totals.expenseCount)
        assertEquals(20_000L, statsA.previousTotals.expenseCents)
        assertEquals(1, statsA.denoise.hiddenExpenseCount)
        assertEquals(200_000L, statsA.denoise.hiddenExpenseCents)
        assertEquals(listOf("日常"), statsA.expenseTags.map { it.tag })
        assertEquals(40_000L, statsA.expenseTags.first().amountCents)
        assertEquals(listOf("山姆"), statsA.expenseMerchants.map { it.brandName })
        val shoppingA = statsA.expenseCategories.first { it.name == "购物" }
        assertEquals("较上月 +¥200 (+100%) · 主要来自山姆", shoppingA.attribution?.summaryText)
    }

    @Test
    fun statsInsights_annualYoYAttributionBoundariesAndTagCaseMerge() {
        val rows = listOf(
            // 2025 baseline
            row(1L, "未知", "餐饮", 50_000L, ms(2025, 3, 1)),
            row(2L, "餐饮", "餐饮", 50_000L, ms(2025, 6, 1)), // prev dining = 100,000
            row(3L, "滴滴出行", "交通", 100_000L, ms(2025, 5, 1)), // prev transit = 100,000
            row(4L, "网易云", "娱乐", 60_000L, ms(2025, 4, 1)), // prev ent = 60,000
            // 2026 current year
            // Dining: +20,000 (+20% exact threshold), generic "未知" & category-same "餐饮" ignored in contributors; "海底捞" picked
            row(5L, "未知", "餐饮", 50_000L, ms(2026, 2, 1)),
            row(6L, "餐饮", "餐饮", 50_000L, ms(2026, 3, 1)),
            row(7L, "海底捞", "餐饮", 20_000L, ms(2026, 4, 1), note = "#Travel"),
            // Transit: +19,000 (+19% < 20% -> NO attribution)
            row(8L, "滴滴出行", "交通", 119_000L, ms(2026, 5, 1), note = "#travel"),
            // Entertainment: +9,900 (< 10,000 cents even if >20%? 9900/60000=16.5%, let's use small base)
            row(9L, "电影院", "娱乐", 69_900L, ms(2026, 6, 1)),
            row(10L, "公司奖金", "奖金", 300_000L, ms(2026, 12, 1), direction = Direction.INCOME, note = "#travel"),
        )

        val annual = SpendingInsightsEngine.computeStatsInsights(rows, "2026", DenoiseFilterMode.OFF, "book-main", zone = zone)
        assertTrue(annual.isAnnual)
        assertEquals(12, annual.months.size)
        assertEquals(260_000L, annual.previousTotals.expenseCents)
        val dining = annual.expenseCategories.first { it.name == "餐饮" }
        assertNotNull(dining.attribution)
        assertEquals(listOf("海底捞"), dining.attribution!!.topMerchants)
        assertEquals("较上年 +¥200 (+20%) · 主要来自海底捞", dining.attribution!!.summaryText)

        assertNull(annual.expenseCategories.first { it.name == "交通" }.attribution)
        assertNull(annual.expenseCategories.first { it.name == "娱乐" }.attribution)

        // #Travel and #travel merge case-insensitively across EXPENSE + INCOME in allTags
        assertEquals(1, annual.allTags.size)
        assertEquals(439_000L, annual.allTags.first().amountCents)
        assertEquals(3, annual.allTags.first().count)
        assertEquals(3, annual.allTags.first().categoryCount)
    }

    @Test
    fun emptyDataset_returnsSafeZeroesAndFullTimelines() {
        val profile = SpendingInsightsEngine.computeMerchantProfile(
            rows = emptyList(),
            queryMerchant = "星巴克",
            asOfMonth = YearMonth.of(2026, 11),
            zone = zone,
        )
        assertEquals(0, profile.visitCount)
        assertEquals(0L, profile.totalNetCents)
        assertEquals(0.0, profile.categorySharePct, 0.0)
        assertEquals(12, profile.monthlyTrend.size)
        assertFalse(profile.hasMore)

        val stats = SpendingInsightsEngine.computeStatsInsights(emptyList(), "2026-11", DenoiseFilterMode.THRESHOLD_1000, "book-main", zone = zone)
        assertEquals(0L, stats.totals.expenseCents)
        assertEquals(6, stats.months.size)
        assertTrue(stats.expenseCategories.isEmpty())
        assertTrue(stats.expenseTags.isEmpty())
        assertTrue(stats.expenseMerchants.isEmpty())
    }
}
