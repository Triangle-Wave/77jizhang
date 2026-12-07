package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class SpendingInsightsSubcategoryTest {
    private val zone = ZoneId.of("Asia/Shanghai")

    private fun ms(year: Int, month: Int, day: Int, hour: Int = 12, minute: Int = 0): Long =
        LocalDateTime.of(year, month, day, hour, minute).atZone(zone).toInstant().toEpochMilli()

    private fun row(
        id: Long,
        merchant: String,
        category: String = "餐饮",
        subCategory: String = "",
        amountCents: Long = 1800L,
        occurredAt: Long = ms(2026, 11, 10),
        direction: Direction = Direction.EXPENSE,
        excludeFromBudget: Boolean = false,
    ) = InsightBillRow(
        id = id,
        uid = "sub-uid-$id",
        bookUid = "book-main",
        merchant = merchant,
        category = category,
        note = "",
        amountCents = amountCents,
        direction = direction,
        occurredAt = occurredAt,
        state = RecordState.POSTED,
        excludeFromBudget = excludeFromBudget,
        subCategory = subCategory,
    )

    @Test
    fun categoryWithoutSubcategoriesKeepsSubcategoryListEmpty() {
        val rows = listOf(
            row(1L, "地铁", category = "交通", subCategory = "", amountCents = 400L),
            row(2L, "公交", category = "交通", subCategory = "", amountCents = 200L),
        )
        val insights = SpendingInsightsEngine.computeStatsInsights(
            rows = rows,
            period = "2026-11",
            denoiseMode = DenoiseFilterMode.OFF,
            scopeBookUid = "book-main",
            zone = zone,
        )
        val transit = insights.expenseCategories.single { it.name == "交通" }
        assertEquals(600L, transit.amountCents)
        assertTrue(transit.subcategories.isEmpty())
    }

    @Test
    fun mixedParentAndSubcategoryBillsAggregateSortedSharesWithDirectBucketAndDenoise() {
        val rows = listOf(
            row(1L, "食堂", category = "餐饮", subCategory = "三餐", amountCents = 70_000L),
            row(2L, "瑞幸咖啡", category = "餐饮", subCategory = "咖啡茶饮", amountCents = 35_000L),
            row(3L, "未知小馆", category = "餐饮", subCategory = "", amountCents = 15_000L),
            row(4L, "大额宴请", category = "餐饮", subCategory = "聚餐", amountCents = 200_000L),
        )
        val full = SpendingInsightsEngine.computeStatsInsights(
            rows = rows,
            period = "2026-11",
            denoiseMode = DenoiseFilterMode.OFF,
            scopeBookUid = "book-main",
            zone = zone,
        )
        val diningFull = full.expenseCategories.single { it.name == "餐饮" }
        assertEquals(320_000L, diningFull.amountCents)
        assertEquals(listOf("聚餐", "三餐", "咖啡茶饮", "未细分"), diningFull.subcategories.map { it.name })
        assertTrue(diningFull.subcategories.last().isDirectParent)
        assertEquals("", diningFull.subcategories.last().rawName)

        val denoised = SpendingInsightsEngine.computeStatsInsights(
            rows = rows,
            period = "2026-11",
            denoiseMode = DenoiseFilterMode.THRESHOLD_1000,
            scopeBookUid = "book-main",
            zone = zone,
        )
        val diningDenoised = denoised.expenseCategories.single { it.name == "餐饮" }
        assertEquals(120_000L, diningDenoised.amountCents)
        assertEquals(listOf("三餐", "咖啡茶饮", "未细分"), diningDenoised.subcategories.map { it.name })
        assertFalse(diningDenoised.subcategories[0].isDirectParent)
        assertEquals(58.3, diningDenoised.subcategories[0].sharePct, 0.1)
    }

    @Test
    fun annualAggregationRollsUpSubcategoriesAcrossMonths() {
        val rows = listOf(
            row(1L, "瑞幸", category = "餐饮", subCategory = "咖啡茶饮", amountCents = 1400L, occurredAt = ms(2026, 1, 5)),
            row(2L, "星巴克", category = "餐饮", subCategory = "咖啡茶饮", amountCents = 3600L, occurredAt = ms(2026, 11, 8)),
            row(3L, "工资", category = "工资", subCategory = "奖金绩效", amountCents = 500_000L, occurredAt = ms(2026, 11, 10), direction = Direction.INCOME),
        )
        val annual = SpendingInsightsEngine.computeStatsInsights(
            rows = rows,
            period = "2026",
            denoiseMode = DenoiseFilterMode.OFF,
            scopeBookUid = "book-main",
            zone = zone,
        )
        val coffee = annual.expenseCategories.single().subcategories.single()
        assertEquals("咖啡茶饮", coffee.name)
        assertEquals(5000L, coffee.amountCents)
        assertEquals(2, coffee.count)
        assertEquals(100.0, coffee.sharePct, 0.1)

        val bonus = annual.incomeCategories.single().subcategories.single()
        assertEquals("奖金绩效", bonus.name)
        assertEquals(500_000L, bonus.amountCents)
    }
}
