package net.ankio.ledger.ui.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CompactRecordAppWidgetTest {

    @Test
    fun computeStateShowsZeroExpensePlaceholderAndDefaultBookFallback() {
        val state = CompactRecordAppWidgetProvider.computeState(
            bookName = "   ",
            todayExpenseCents = 0L,
            todayExpenseCount = 0,
        )
        assertEquals("日常账本", state.bookName)
        assertEquals("今日", state.todayTag)
        assertEquals("¥0.00", state.amountText)
        assertEquals("今日暂无支出", state.countText)
        assertFalse(state.hasExpenseToday)
    }

    @Test
    fun computeStateFormatsGroupedAmountAndBillCountForMultiBookTodaySpend() {
        val state = CompactRecordAppWidgetProvider.computeState(
            bookName = "日本旅行",
            todayExpenseCents = 128_550L,
            todayExpenseCount = 3,
        )
        assertEquals("日本旅行", state.bookName)
        assertEquals("今日", state.todayTag)
        assertEquals("¥1,285.50", state.amountText)
        assertEquals("今日 3 笔", state.countText)
        assertTrue(state.hasExpenseToday)
    }

    @Test
    fun computeStateClampsNegativeInputsSafely() {
        val state = CompactRecordAppWidgetProvider.computeState(
            bookName = "副业账本",
            todayExpenseCents = -200L,
            todayExpenseCount = -1,
        )
        assertEquals("副业账本", state.bookName)
        assertEquals("¥0.00", state.amountText)
        assertEquals("今日暂无支出", state.countText)
        assertFalse(state.hasExpenseToday)
    }
}
