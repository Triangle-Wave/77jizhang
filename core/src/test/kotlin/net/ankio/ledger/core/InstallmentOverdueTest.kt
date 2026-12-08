package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

class InstallmentOverdueTest {
    private fun plan(
        startMonth: String = "2026-01",
        periods: Int = 12,
        settled: Boolean = false,
    ) = InstallmentPlan(
        recordUid = "11111111-1111-4111-8111-111111111111",
        totalCents = 1_200_000L,
        periods = periods,
        startMonth = startMonth,
        settled = settled,
        settledAt = if (settled) 1L else 0L,
    )

    private val fixedCycle = CreditCardCycle("acc-1", statementDay = 5, dueMode = CreditCardCycle.MODE_FIXED_DAY, dueDay = 20)
    private val daysAfterCycle = CreditCardCycle("acc-2", statementDay = 10, dueMode = CreditCardCycle.MODE_DAYS_AFTER, dueDay = 20)

    @Test fun settledAndPaidOffShortCircuit() {
        assertEquals(
            OverdueState.SETTLED,
            InstallmentOverdue.derive(plan(settled = true), fixedCycle, paidPeriods = 2, today = LocalDate.of(2026, 4, 10)).state,
        )
        val paidOff = InstallmentOverdue.derive(plan(), fixedCycle, paidPeriods = 12, today = LocalDate.of(2026, 4, 10))
        assertEquals(OverdueState.PAID_OFF, paidOff.state)
        assertEquals(0, paidOff.missedPeriods)
    }

    @Test fun withoutCycleNeverReportsOverdue() {
        // Mid-period, far from month end: no evidence to call anything overdue or due soon.
        assertEquals(
            OverdueState.NONE,
            InstallmentOverdue.derive(plan(), null, paidPeriods = 0, today = LocalDate.of(2026, 6, 15)).state,
        )
        // Before the plan starts: still no overdue.
        assertEquals(
            OverdueState.NONE,
            InstallmentOverdue.derive(plan(), null, paidPeriods = 0, today = LocalDate.of(2025, 12, 15)).state,
        )
        // After the plan ends without full repayment: still no overdue (no due-date evidence).
        assertEquals(
            OverdueState.NONE,
            InstallmentOverdue.derive(plan(), null, paidPeriods = 6, today = LocalDate.of(2027, 6, 15)).state,
        )
        // Near month end with the current period unpaid: due soon, with month end as the date.
        val nearEnd = InstallmentOverdue.derive(plan(), null, paidPeriods = 0, today = LocalDate.of(2026, 6, 28))
        assertEquals(OverdueState.DUE_SOON, nearEnd.state)
        assertEquals(LocalDate.of(2026, 6, 30), nearEnd.dueDate)
        // Already paid the current period: nothing due.
        assertEquals(
            OverdueState.NONE,
            InstallmentOverdue.derive(plan(), null, paidPeriods = 6, today = LocalDate.of(2026, 6, 28)).state,
        )
    }

    @Test fun missedPeriodsWithCycleReportsOverdue() {
        // April is period 4, only 1 period paid: two periods behind.
        val result = InstallmentOverdue.derive(plan(), fixedCycle, paidPeriods = 1, today = LocalDate.of(2026, 4, 10))
        assertEquals(OverdueState.OVERDUE, result.state)
        assertEquals(2, result.missedPeriods)
        assertEquals(LocalDate.of(2026, 4, 20), result.dueDate)
    }

    @Test fun dueSoonOnFixedDayWithinThreeDays() {
        val result = InstallmentOverdue.derive(plan(), fixedCycle, paidPeriods = 3, today = LocalDate.of(2026, 4, 18))
        assertEquals(OverdueState.DUE_SOON, result.state)
        assertEquals(LocalDate.of(2026, 4, 20), result.dueDate)
        val far = InstallmentOverdue.derive(plan(), fixedCycle, paidPeriods = 3, today = LocalDate.of(2026, 4, 10))
        assertEquals(OverdueState.NONE, far.state)
        assertEquals(LocalDate.of(2026, 4, 20), far.dueDate)
    }

    @Test fun daysAfterStatementModeResolvesAcrossMonths() {
        // On May 2 the April statement (Apr 10 + 20 days) already passed, so the next due is May 30.
        val result = InstallmentOverdue.derive(plan(), daysAfterCycle, paidPeriods = 4, today = LocalDate.of(2026, 5, 2))
        assertEquals(LocalDate.of(2026, 5, 30), result.dueDate)
        assertEquals(OverdueState.NONE, result.state)
        // May is period 5; 4 paid leaves no missed period, and May 28 is within 3 days of May 30.
        assertEquals(
            OverdueState.DUE_SOON,
            InstallmentOverdue.derive(plan(), daysAfterCycle, paidPeriods = 4, today = LocalDate.of(2026, 5, 28)).state,
        )
    }

    @Test fun leapMonthBoundaryUsesRealMonthEnd() {
        val leapPlan = plan(startMonth = "2028-01")
        val leap = InstallmentOverdue.derive(leapPlan, null, paidPeriods = 0, today = LocalDate.of(2028, 2, 26))
        assertEquals(OverdueState.DUE_SOON, leap.state)
        assertEquals(LocalDate.of(2028, 2, 29), leap.dueDate)
        val notYet = InstallmentOverdue.derive(leapPlan, null, paidPeriods = 0, today = LocalDate.of(2028, 2, 25))
        assertEquals(OverdueState.NONE, notYet.state)
        assertEquals(LocalDate.of(2028, 2, 29), notYet.dueDate)
    }

    @Test fun afterPlanEndWithCycleReportsMissedPeriods() {
        // Plan ran 2026-01..2026-12; in Feb 2027 with 10 paid, two periods remain missed.
        val result = InstallmentOverdue.derive(plan(), fixedCycle, paidPeriods = 10, today = LocalDate.of(2027, 2, 10))
        assertEquals(OverdueState.OVERDUE, result.state)
        assertEquals(2, result.missedPeriods)
    }
}
