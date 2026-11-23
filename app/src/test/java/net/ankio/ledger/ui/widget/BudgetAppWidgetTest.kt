package net.ankio.ledger.ui.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BudgetAppWidgetTest {

    @Test
    fun computeStateFormatsRemainingAndDailyAllowanceWithinBudget() {
        val state = BudgetAppWidgetProvider.computeState(
            bookName = "装修账本",
            monthValue = 11,
            daysInMonth = 30,
            dayOfMonth = 21, // 10 days remaining inclusive (21..30)
            budgetCents = 500_000L, // ￥5,000.00
            monthExpenseCents = 120_000L, // ￥1,200.00 -> remaining ￥3,800.00 -> daily ￥380.00
            todayExpenseCents = 8_550L,
            todayExpenseCount = 3,
        )
        assertEquals("装修账本", state.bookName)
        assertEquals("· 11月", state.monthLabel)
        assertTrue(state.hasBudget)
        assertFalse(state.isOverspent)
        assertEquals("本月剩余可花 ￥3,800.00", state.headlineText)
        assertEquals(24, state.progressPercent)
        assertEquals("日均可用 ￥380.00", state.dailyAllowanceText)
        assertEquals("今日支出 ￥85.50（3 笔）", state.todaySummaryText)
    }

    @Test
    fun computeStateFlagsOverspentWhenMonthExpenseExceedsBudget() {
        val state = BudgetAppWidgetProvider.computeState(
            bookName = "日常账本",
            monthValue = 11,
            daysInMonth = 30,
            dayOfMonth = 28,
            budgetCents = 200_000L,
            monthExpenseCents = 234_560L,
            todayExpenseCents = 34_560L,
            todayExpenseCount = 1,
        )
        assertTrue(state.hasBudget)
        assertTrue(state.isOverspent)
        assertEquals(100, state.progressPercent)
        assertEquals("本月已超支 ￥345.60", state.headlineText)
        assertEquals("日均可用 ￥0.00", state.dailyAllowanceText)
        assertEquals("今日支出 ￥345.60（1 笔）", state.todaySummaryText)
    }

    @Test
    fun computeStateShowsSetBudgetPromptWhenNoBudgetConfigured() {
        val state = BudgetAppWidgetProvider.computeState(
            bookName = "",
            monthValue = 5,
            daysInMonth = 31,
            dayOfMonth = 12,
            budgetCents = null,
            monthExpenseCents = 125_000L,
            todayExpenseCents = 0L,
            todayExpenseCount = 0,
        )
        assertEquals("日常账本", state.bookName)
        assertEquals("· 5月", state.monthLabel)
        assertFalse(state.hasBudget)
        assertFalse(state.isOverspent)
        assertEquals("本月支出 ￥1,250.00 · 点击设预算", state.headlineText)
        assertEquals("今日支出 ￥0.00（0 笔）", state.todaySummaryText)
    }
}
