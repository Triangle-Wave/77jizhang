package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class InstallmentScheduleTest {
    @Test fun installmentConservesTotalPrincipalAndComputesMonthlyBudgetDeltas() {
        val plan = InstallmentPlan(
            recordUid = "11111111-1111-4111-8111-111111111111",
            totalCents = 899_900L, // ¥8,999.00 over 12 months
            periods = 12,
            feePerPeriodCents = 100L, // ¥1.00/mo
            startMonth = "2026-11",
            budgetAmortized = true,
        )
        val principalSum = (1..12).sumOf { plan.principalForPeriod(it) }
        assertEquals(899_900L, principalSum)
        assertEquals(74_991L, plan.basePrincipalCents)
        assertEquals(8L, plan.firstRemainderCents)
        assertEquals(74_999L, plan.principalForPeriod(1))
        assertEquals(75_099L, plan.paymentForPeriod(1))
        assertEquals(74_991L, plan.principalForPeriod(2))
        assertEquals(75_091L, plan.paymentForPeriod(2))

        // Cross-year period resolution
        assertNull(plan.periodIndexIn("2026-10"))
        assertEquals(1, plan.periodIndexIn("2026-11"))
        assertEquals(2, plan.periodIndexIn("2026-12"))
        assertEquals(3, plan.periodIndexIn("2027-01"))
        assertEquals(12, plan.periodIndexIn("2027-10"))
        assertNull(plan.periodIndexIn("2027-11"))

        assertEquals(0, plan.completedPeriods("2026-10"))
        assertEquals(899_900L, plan.remainingPrincipalCents("2026-10"))
        assertEquals(2, plan.completedPeriods("2026-12"))
        assertEquals(899_900L - 74_999L - 74_991L, plan.remainingPrincipalCents("2026-12"))
        assertEquals(12, plan.completedPeriods("2028-01"))
        assertEquals(0L, plan.remainingPrincipalCents("2028-01"))

        // Budget delta swaps first month lump sum (899,900) for first installment (75,099), adds 75,091 in month 2
        assertEquals(75_099L - 899_900L, plan.budgetDeltaForMonth("2026-11", "2026-11", 899_900L))
        assertEquals(75_091L, plan.budgetDeltaForMonth("2026-12", "2026-11", 899_900L))
        assertEquals(0L, plan.budgetDeltaForMonth("2027-11", "2026-11", 899_900L))
        assertEquals(0L, plan.copy(budgetAmortized = false).budgetDeltaForMonth("2026-11", "2026-11", 899_900L))
    }

    @Test fun creditCardScheduleHandlesFixedDayAndDaysAfterStatement() {
        val fixed = CreditCardCycle("acc-1", statementDay = 5, dueMode = CreditCardCycle.MODE_FIXED_DAY, dueDay = 20)
        assertEquals(LocalDate.of(2026, 11, 20), CreditCardSchedule.nextDueDate(fixed, LocalDate.of(2026, 11, 17)))
        assertEquals(3, CreditCardSchedule.daysUntilDue(fixed, LocalDate.of(2026, 11, 17)))
        assertEquals("距还款日 3 天", CreditCardSchedule.statusLabel(fixed, LocalDate.of(2026, 11, 17)))
        assertEquals("今日最后还款日", CreditCardSchedule.statusLabel(fixed, LocalDate.of(2026, 11, 20)))
        assertEquals(LocalDate.of(2026, 12, 20), CreditCardSchedule.nextDueDate(fixed, LocalDate.of(2026, 11, 21)))
        assertEquals("每月 20 日还款", CreditCardSchedule.statusLabel(fixed, LocalDate.of(2026, 11, 21)))

        val after = CreditCardCycle("acc-2", statementDay = 10, dueMode = CreditCardCycle.MODE_DAYS_AFTER, dueDay = 20)
        // Statement Nov 10 -> Due Nov 30
        assertEquals(LocalDate.of(2026, 11, 30), CreditCardSchedule.nextDueDate(after, LocalDate.of(2026, 11, 22)))
        // On Dec 2, latest statement was Nov 10 (due Nov 30 already passed), so next due is Dec 10 + 20 = Dec 30
        assertEquals(LocalDate.of(2026, 12, 30), CreditCardSchedule.nextDueDate(after, LocalDate.of(2026, 12, 2)))
    }
}
