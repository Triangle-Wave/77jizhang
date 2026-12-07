package net.ankio.ledger.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth

class DirectionFiveIntegrationValidationTest {
    @Test
    fun paymentKindsAndCategoriesIncludePropertyAndInvestment() {
        assertTrue("property" in LedgerPayments.kinds)
        assertTrue("investment" in LedgerPayments.kinds)
        assertEquals("居住", LedgerPayments.billCategoryFor("property", "EXPENSE"))
        assertEquals("其他", LedgerPayments.billCategoryFor("investment", "EXPENSE"))
        assertEquals("工资", LedgerPayments.billCategoryFor("salary", "INCOME"))
        assertTrue(setOf("MANUAL", "CONFIRM_BANNER", "AUTO_POST") == LedgerPayments.autoModes)
        assertTrue(setOf("NONE", "NEXT_WORKDAY", "PREV_WORKDAY") == LedgerPayments.holidayShifts)
    }

    @Test
    fun paymentRuleDefaultsPreserveBackwardCompatibility() {
        val legacyAuto = LedgerPayments.Rule(
            id = 1L,
            name = "房租",
            amount = 350_000L,
            kind = "rent",
            repeat = true,
            starts = LocalDate.of(2026, 11, 1),
            day = 1,
            remindDays = 1,
            remindAt = LocalTime.of(9, 0),
            autoRecord = true,
            accountId = 0L,
        )
        assertEquals("CONFIRM_BANNER", legacyAuto.autoMode)
        assertEquals("NONE", legacyAuto.holidayShift)

        val propertyMonthly = LedgerPayments.Rule(
            id = 2L,
            name = "物业费",
            amount = 42_000L,
            kind = "property",
            repeat = true,
            starts = LocalDate.of(2026, 11, 30),
            day = 30,
            remindDays = null,
            remindAt = LocalTime.of(9, 0),
            autoRecord = false,
            accountId = 0L,
            autoMode = "AUTO_POST",
            holidayShift = "NEXT_WORKDAY",
        )
        assertEquals(
            listOf(LocalDate.of(2027, 2, 28)),
            LedgerPayments.occurrencesForRuleInMonth(propertyMonthly, YearMonth.of(2027, 2)),
        )
        assertEquals(42_000L, LedgerPayments.amortizedMonthlyCents(propertyMonthly))
    }
}
