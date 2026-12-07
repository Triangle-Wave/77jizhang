package net.ankio.ledger.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth

class SubscriptionAndReimbursementTest {

    private fun rule(
        id: Long,
        kind: String,
        amount: Long,
        cycle: String,
        starts: String,
        day: Int = LocalDate.parse(starts).dayOfMonth,
        direction: String = "EXPENSE",
    ) = LedgerPayments.Rule(
        id = id,
        name = "plan-$id",
        amount = amount,
        kind = kind,
        repeat = cycle != "ONCE",
        starts = LocalDate.parse(starts),
        day = day,
        remindDays = null,
        remindAt = LocalTime.of(9, 0),
        autoRecord = false,
        accountId = 0L,
        cycle = cycle,
        planDirection = direction,
    )

    @Test
    fun occurrencesForRuleInMonthRespectsAllCyclesAndMonthBounds() {
        val onceRule = rule(1L, "other", 10_000L, "ONCE", "2026-11-12")
        assertEquals(listOf(LocalDate.of(2026, 11, 12)), LedgerPayments.occurrencesForRuleInMonth(onceRule, YearMonth.of(2026, 11)))
        assertEquals(emptyList<LocalDate>(), LedgerPayments.occurrencesForRuleInMonth(onceRule, YearMonth.of(2026, 12)))

        // Weekly rule starting 2026-11-05 -> 5, 12, 19, 26 in Nov; continues cleanly to 2026-12-03, 10, 17, 24, 31
        val weeklyRule = rule(2L, "subscription", 1_900L, "WEEKLY", "2026-11-05")
        assertEquals(emptyList<LocalDate>(), LedgerPayments.occurrencesForRuleInMonth(weeklyRule, YearMonth.of(2026, 10)))
        assertEquals(
            listOf(
                LocalDate.of(2026, 11, 5),
                LocalDate.of(2026, 11, 12),
                LocalDate.of(2026, 11, 19),
                LocalDate.of(2026, 11, 26),
            ),
            LedgerPayments.occurrencesForRuleInMonth(weeklyRule, YearMonth.of(2026, 11)),
        )
        assertEquals(
            listOf(
                LocalDate.of(2026, 12, 3),
                LocalDate.of(2026, 12, 10),
                LocalDate.of(2026, 12, 17),
                LocalDate.of(2026, 12, 24),
                LocalDate.of(2026, 12, 31),
            ),
            LedgerPayments.occurrencesForRuleInMonth(weeklyRule, YearMonth.of(2026, 12)),
        )

        // Monthly on 31st clamps to Feb 28 (non-leap) and Feb 29 (leap year 2028)
        val monthlyDay31 = rule(3L, "mortgage", 500_000L, "MONTHLY", "2026-10-31", day = 31)
        assertEquals(listOf(LocalDate.of(2027, 2, 28)), LedgerPayments.occurrencesForRuleInMonth(monthlyDay31, YearMonth.of(2027, 2)))
        assertEquals(listOf(LocalDate.of(2028, 2, 29)), LedgerPayments.occurrencesForRuleInMonth(monthlyDay31, YearMonth.of(2028, 2)))

        // Quarterly starting Nov 2026 triggers Nov 2026, Feb 2027, May 2027; skips Dec 2026 & Jan 2027
        val quarterlyRule = rule(4L, "membership", 9_000L, "QUARTERLY", "2026-11-15", day = 15)
        assertEquals(listOf(LocalDate.of(2026, 11, 15)), LedgerPayments.occurrencesForRuleInMonth(quarterlyRule, YearMonth.of(2026, 11)))
        assertEquals(emptyList<LocalDate>(), LedgerPayments.occurrencesForRuleInMonth(quarterlyRule, YearMonth.of(2026, 12)))
        assertEquals(listOf(LocalDate.of(2027, 2, 15)), LedgerPayments.occurrencesForRuleInMonth(quarterlyRule, YearMonth.of(2027, 2)))

        // Yearly starting Nov 2026 triggers only every Nov
        val yearlyRule = rule(5L, "membership", 24_000L, "YEARLY", "2026-11-20", day = 20)
        assertEquals(emptyList<LocalDate>(), LedgerPayments.occurrencesForRuleInMonth(yearlyRule, YearMonth.of(2027, 10)))
        assertEquals(listOf(LocalDate.of(2027, 11, 20)), LedgerPayments.occurrencesForRuleInMonth(yearlyRule, YearMonth.of(2027, 11)))
    }

    @Test
    fun computeAmortizedSummarySeparatesExpenseAndIncome() {
        val summary = LedgerPayments.computeAmortizedSummary(
            listOf(
                rule(1L, "other", 99_900L, "ONCE", "2026-11-01"),
                rule(2L, "subscription", 1_200L, "WEEKLY", "2026-11-01"),     // round(1200*52/12) = 5200
                rule(3L, "mortgage", 300_000L, "MONTHLY", "2026-11-01"),      // 300000
                rule(4L, "membership", 9_000L, "QUARTERLY", "2026-11-01"),    // 3000
                rule(5L, "membership", 24_000L, "YEARLY", "2026-11-01"),      // 2000
                rule(6L, "salary", 1_500_000L, "MONTHLY", "2026-11-01", direction = "INCOME"),
                rule(7L, "other", 12_000L, "YEARLY", "2026-11-01", direction = "INCOME"),
            ),
        )
        assertEquals(4, summary.recurringExpenseCount)
        assertEquals(310_200L, summary.monthlyExpenseCents)
        assertEquals(Math.round(310_200.0 / 30.0), summary.dailyExpenseCents)
        assertEquals(2, summary.recurringIncomeCount)
        assertEquals(1_501_000L, summary.monthlyIncomeCents)
    }

    @Test
    fun billCategoryForMapsSubscriptionKindsAndIncome() {
        assertEquals("工资", LedgerPayments.billCategoryFor("salary", "INCOME"))
        assertEquals("其他收入", LedgerPayments.billCategoryFor("other", "INCOME"))
        assertEquals("居住", LedgerPayments.billCategoryFor("rent", "EXPENSE"))
        assertEquals("居住", LedgerPayments.billCategoryFor("utilities", "EXPENSE"))
        assertEquals("居住", LedgerPayments.billCategoryFor("mortgage", "EXPENSE"))
        assertEquals("通讯", LedgerPayments.billCategoryFor("phone", "EXPENSE"))
        assertEquals("通讯", LedgerPayments.billCategoryFor("internet", "EXPENSE"))
        assertEquals("娱乐", LedgerPayments.billCategoryFor("subscription", "EXPENSE"))
        assertEquals("娱乐", LedgerPayments.billCategoryFor("membership", "EXPENSE"))
        assertEquals("其他", LedgerPayments.billCategoryFor("other", "EXPENSE"))
    }

    @Test
    fun nextDueForRuleAndAmortizationRespectPaidPeriodsAndCycles() {
        val today = LocalDate.of(2026, 11, 24)

        val onceOverdue = rule(10L, "internet", 6_000L, "ONCE", "2026-11-21")
        assertEquals(0L, LedgerPayments.amortizedMonthlyCents(onceOverdue))
        assertEquals(0L, LedgerPayments.amortizedYearlyCents(onceOverdue))
        assertEquals(LocalDate.of(2026, 11, 21), LedgerPayments.nextDueForRule(onceOverdue, today, emptySet()))
        assertNull(LedgerPayments.nextDueForRule(onceOverdue, today, setOf("2026-11")))

        val monthlyPaidNov = rule(11L, "rent", 280_000L, "MONTHLY", "2026-01-15", day = 15)
        assertEquals(280_000L, LedgerPayments.amortizedMonthlyCents(monthlyPaidNov))
        assertEquals(3_360_000L, LedgerPayments.amortizedYearlyCents(monthlyPaidNov))
        assertEquals(
            LocalDate.of(2026, 12, 15),
            LedgerPayments.nextDueForRule(monthlyPaidNov, today, setOf("2026-11")),
        )

        val yearlyFuture = rule(12L, "membership", 24_000L, "YEARLY", "2026-03-08", day = 8)
        assertEquals(2_000L, LedgerPayments.amortizedMonthlyCents(yearlyFuture))
        assertEquals(24_000L, LedgerPayments.amortizedYearlyCents(yearlyFuture))
        assertEquals(
            LocalDate.of(2027, 3, 8),
            LedgerPayments.nextDueForRule(yearlyFuture, today, emptySet()),
        )
    }
}
