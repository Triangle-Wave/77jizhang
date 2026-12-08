package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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

    @Test fun creditCardProfileSplitsStatementDueComputesLimitAndAnnualFeeWaiver() {
        val profile = CreditCardProfile(
            accountUid = "acc-cmb",
            creditLimitCents = 5_000_000L, // ¥50,000
            statementDueCents = 320_000L,  // ¥3,200 billed
            annualFeeMode = CreditCardProfile.ANNUAL_SWIPE_COUNT,
            annualFeeTarget = 6,
            annualFeeProgress = 4,
            annualFeeMonth = 12,
        )
        // Total debt ¥4,680 -> ¥3,200 billed due + ¥1,480 unbilled next cycle
        assertEquals(320_000L, profile.effectiveStatementDueCents(468_000L))
        assertEquals(148_000L, profile.unbilledCents(468_000L))
        assertEquals(4_532_000L, profile.availableLimitCents(468_000L))
        assertEquals(9, profile.utilizationPercent(468_000L))
        assertFalse(profile.isAnnualFeeMet())
        assertTrue(profile.copy(annualFeeProgress = 6).isAnnualFeeMet())

        // If total debt drops below statementDueCents, effectiveStatementDueCents clamps cleanly
        assertEquals(180_000L, profile.effectiveStatementDueCents(180_000L))
        assertEquals(0L, profile.unbilledCents(180_000L))

        // Unset limit & unset statement split
        val minimal = CreditCardProfile(accountUid = "acc-min")
        assertNull(minimal.availableLimitCents(100_000L))
        assertNull(minimal.utilizationPercent(100_000L))
        assertEquals(100_000L, minimal.effectiveStatementDueCents(100_000L))
        assertEquals(0L, minimal.unbilledCents(100_000L))
    }

    @Test fun creditCardProfileAutomaticallyRollsOverAcrossStatementDayAndAnnualCycle() {
        // Card with statement day 7: on Nov 24 user settled Nov statement (0) leaving ¥1,480 unbilled
        val novSettled = CreditCardProfile(
            accountUid = "acc-cmb",
            statementDueCents = 0L,
            statementPeriodKey = CreditCardProfile.currentStatementPeriodKey(7, LocalDate.of(2026, 11, 24)),
            annualFeeMode = CreditCardProfile.ANNUAL_SWIPE_COUNT,
            annualFeeTarget = 6,
            annualFeeProgress = 6,
            annualFeeMonth = 6,
            annualFeeCycleKey = CreditCardProfile.currentAnnualFeeCycleKey(6, LocalDate.of(2026, 5, 10)), // "2026-06"
        )
        assertEquals("2026-11", novSettled.statementPeriodKey)
        assertEquals("2026-06", novSettled.annualFeeCycleKey)

        // Dec 6 (before Dec 7 statement closes): still settled for Nov cycle!
        val onDec6 = novSettled.resolveForDate(LocalDate.of(2026, 12, 6), statementDay = 7)
        assertEquals(0L, onDec6.effectiveStatementDueCents(148_000L))
        assertEquals(148_000L, onDec6.unbilledCents(148_000L))

        // Dec 7 (new statement closes!): unbilled ¥1,480 rolls into active billed due automatically!
        // Also since Dec 2026 is past June 2026 ("2027-06" > "2026-06"), annual fee progress resets to 0!
        val onDec7 = novSettled.resolveForDate(LocalDate.of(2026, 12, 7), statementDay = 7)
        assertNull(onDec7.statementDueCents)
        assertEquals(148_000L, onDec7.effectiveStatementDueCents(148_000L))
        assertEquals(0L, onDec7.unbilledCents(148_000L))
        assertEquals(0, onDec7.annualFeeProgress)
        assertEquals("2027-06", onDec7.annualFeeCycleKey)
        assertFalse(onDec7.isAnnualFeeMet())
    }

    @Test fun yearRateInterestAccruesOnOutstandingPrincipalAndRoundsToCents() {
        val plan = InstallmentPlan(
            recordUid = "11111111-1111-4111-8111-111111111111",
            totalCents = 1_200_000L, // ¥12,000 over 12 months -> ¥1,000 principal/period
            periods = 12,
            startMonth = "2026-01",
            interestMode = InstallmentPlan.ANNUAL_RATE,
            annualRateBps = 1200, // 12% annual
        )
        // Remaining principal at period 1 is the full amount: 1,200,000 * 12% / 12 = 12,000
        assertEquals(12_000L, plan.interestForPeriod(1))
        assertEquals(112_000L, plan.paymentForPeriod(1))
        // Period 2 sees one period repaid: 1,100,000 * 12% / 12 = 11,000
        assertEquals(11_000L, plan.interestForPeriod(2))
        // Final period sees only its own principal outstanding.
        assertEquals(1_000L, plan.interestForPeriod(12))

        val rounded = InstallmentPlan(
            recordUid = "22222222-2222-4222-8222-222222222222",
            totalCents = 100_000L,
            periods = 3, // base 33,333 + remainder 1
            startMonth = "2026-05",
            interestMode = InstallmentPlan.ANNUAL_RATE,
            annualRateBps = 1000,
        )
        // Period 2 outstanding = 100,000 - 33,334 = 66,666; 66,666 * 10% / 12 = 555.55 -> 556
        assertEquals(556L, rounded.interestForPeriod(2))

        // Fee and no-interest modes never accrue interest; legacy fees stay in the payment.
        assertEquals(0L, plan.copy(interestMode = InstallmentPlan.NONE).interestForPeriod(1))
        assertEquals(0L, plan.copy(interestMode = InstallmentPlan.PERIOD_FEE).interestForPeriod(1))
        assertEquals(0L, plan.copy(annualRateBps = 0).interestForPeriod(1))
        assertEquals(100L, plan.copy(interestMode = InstallmentPlan.NONE, feePerPeriodCents = 100L).paymentForPeriod(1) - plan.copy(interestMode = InstallmentPlan.NONE).principalForPeriod(1))
    }

    @Test fun manualProgressOverridesScheduleAndSettlementZeroesRemaining() {
        val plan = InstallmentPlan(
            recordUid = "11111111-1111-4111-8111-111111111111",
            totalCents = 1_200_000L,
            periods = 12,
            startMonth = "2026-01",
            paidPeriods = 5,
            settlementFeeCents = 3_000L,
        )
        // Manual progress wins over the month-derived count.
        assertEquals(5, plan.effectivePaidPeriods("2026-01"))
        assertEquals(5, plan.effectivePaidPeriods("2026-09"))
        val remaining = 1_200_000L - 100_000L * 5
        assertEquals(remaining, plan.remainingPrincipalCents("2026-09"))
        assertEquals(remaining + 3_000L, plan.settlementAmountCents("2026-09"))

        // -1 keeps the existing schedule derivation.
        val derived = plan.copy(paidPeriods = -1)
        assertEquals(3, derived.effectivePaidPeriods("2026-03"))
        assertEquals(1_200_000L - 300_000L, derived.remainingPrincipalCents("2026-03"))

        // Settlement zeroes principal and leaves only the fee payable.
        val settled = plan.copy(settled = true, settledAt = 1L)
        assertEquals(0L, settled.remainingPrincipalCents("2026-09"))
        assertEquals(3_000L, settled.settlementAmountCents("2026-09"))
        assertEquals(0L, settled.interestForPeriod(1))
    }

    @Test fun extendedFieldsAreValidated() {
        fun plan(): InstallmentPlan = InstallmentPlan(
            recordUid = "11111111-1111-4111-8111-111111111111",
            totalCents = 1_200_000L,
            periods = 12,
            startMonth = "2026-01",
        )
        fun rejected(block: () -> Unit) {
            val failed = try { block(); false } catch (_: IllegalArgumentException) { true }
            assertTrue("应当拒绝非法参数", failed)
        }
        rejected { plan().copy(paidPeriods = 13) }
        rejected { plan().copy(paidPeriods = -2) }
        rejected { plan().copy(interestMode = "MONTHLY") }
        rejected { plan().copy(annualRateBps = 10_001) }
        rejected { plan().copy(settled = true) } // settled without a timestamp
        rejected { plan().copy(settledAt = 5L) } // timestamp without settlement
        rejected { plan().copy(settlementFeeCents = -1L) }
    }
}
