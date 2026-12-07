package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.YearMonth

class PersonalFinanceToolkitTest {
    @Test
    fun billSplitPlannerConservesExactCentsAndRejectsMismatch() {
        val evenThree = BillSplitPlanner.evenSplit(10_000L, 3)
        assertEquals(listOf(3334L, 3333L, 3333L), evenThree)
        assertEquals(10_000L, evenThree.sum())

        val validated = BillSplitPlanner.validate(
            parentAmountCents = 56_000L,
            parentMerchant = "山姆会员商店",
            lines = listOf(
                BillSplitPlanner.SplitDraftLine(category = "餐饮", amountCents = 24_000L, note = "牛肉与牛奶"),
                BillSplitPlanner.SplitDraftLine(category = "日用", amountCents = 18_000L, note = "#纸品"),
                BillSplitPlanner.SplitDraftLine(category = "服饰", amountCents = 14_000L, merchant = "山姆服饰区"),
            ),
        )
        assertEquals(3, validated.size)
        assertEquals("山姆会员商店", validated[0].merchant)
        assertEquals("山姆服饰区", validated[2].merchant)
        assertEquals(56_000L, validated.sumOf { it.amountCents })

        val mismatchError = runCatching {
            BillSplitPlanner.validate(
                parentAmountCents = 10_000L,
                parentMerchant = "淘宝",
                lines = listOf(
                    BillSplitPlanner.SplitDraftLine(category = "餐饮", amountCents = 4_000L),
                    BillSplitPlanner.SplitDraftLine(category = "日用", amountCents = 5_000L),
                ),
            )
        }.exceptionOrNull()
        assertTrue(mismatchError is IllegalArgumentException)
        assertTrue(mismatchError!!.message!!.contains("还差 ¥10.00"))
    }

    @Test
    fun monthlyCashflowCalendarComputesZeroSpendHeatmapAndUpcomingEvents() {
        val ym = YearMonth.of(2026, 11) // 2026-11-01 is Sunday -> mondayFirstOffset = 6
        val today = LocalDate.of(2026, 11, 5)
        val cal = MonthlyCashflowCalendar.build(
            yearMonth = ym,
            today = today,
            dailyExpenses = mapOf(1 to 2_000L, 3 to 15_000L, 5 to 4_500L),
            dailyIncomes = mapOf(5 to 500_000L),
            dailyCounts = mapOf(1 to 1, 3 to 2, 5 to 2),
            scheduledEvents = listOf(
                ScheduledCashflowEvent(dayOfMonth = 2, title = "已过期待缴", amountCents = 3_000L),
                ScheduledCashflowEvent(dayOfMonth = 20, title = "房租", amountCents = 350_000L, direction = Direction.EXPENSE, kind = "PLAN"),
                ScheduledCashflowEvent(dayOfMonth = 25, title = "招行信用卡还款日", amountCents = 128_000L, direction = Direction.EXPENSE, kind = "CREDIT_DUE"),
            ),
        )

        assertEquals(6, cal.mondayFirstOffset)
        assertEquals(30, cal.daysInMonth)
        assertEquals(5, cal.elapsedDays)
        assertEquals(2, cal.zeroSpendDays) // Nov 2 & Nov 4 had 0 expense
        assertEquals(3, cal.peakDay)
        assertEquals(15_000L, cal.peakExpenseCents)
        assertEquals(478_000L, cal.upcomingScheduledExpenseCents)
        assertEquals(2, cal.upcomingEventCount)

        val day2 = cal.cells[1]
        assertTrue(day2.isZeroSpendDay)
        assertEquals(0, day2.heatLevel)

        val day3 = cal.cells[2]
        assertEquals(4, day3.heatLevel)

        val day5 = cal.cells[4]
        assertTrue(day5.isToday)
        assertEquals(495_500L, day5.netCents)
    }

    @Test
    fun gearCostCalculatorHandlesDailyPerUseAndResaleRecoup() {
        val daily = GearCostCalculator.evaluate(
            purchaseCents = 699_900L,
            resaleCents = 0L,
            purchasedDate = LocalDate.of(2025, 11, 24),
            today = LocalDate.of(2026, 11, 23), // 365 days inclusive
            mode = GearMode.DAILY,
            targetUnitCents = 2_000L, // target <= ¥20/day
        )
        assertEquals(365L, daily.holdingDays)
        assertEquals(1_918L, daily.dailyCostCents) // 6999 / 365 = ¥19.18/day
        assertTrue(daily.isPaidOffTarget)
        assertEquals(100, daily.targetProgressPct)

        val perUse = GearCostCalculator.evaluate(
            purchaseCents = 180_000L,
            resaleCents = 30_000L, // resold accessories for ¥300 -> net ¥1500
            purchasedDate = LocalDate.of(2026, 6, 1),
            today = LocalDate.of(2026, 11, 23),
            mode = GearMode.PER_USE,
            useCount = 30,
            targetUnitCents = 4_000L, // target <= ¥40/use, currently ¥50/use
        )
        assertEquals(150_000L, perUse.netCostCents)
        assertEquals(5_000L, perUse.perUseCostCents)
        assertFalse(perUse.isPaidOffTarget)
        assertEquals(80, perUse.targetProgressPct)
    }

    @Test
    fun socialLedgerSummarizesIouAndChineseGiftContacts() {
        assertEquals(120_000L, SocialLedgerCalculator.remainingIouCents(200_000L, 80_000L))

        val contacts = SocialLedgerCalculator.summarizeGiftsByContact(
            listOf(
                SocialLedgerCalculator.GiftEntryRow("张三", GiftDirection.SENT, 80_000L, "2025-10-01"),
                SocialLedgerCalculator.GiftEntryRow("张三", GiftDirection.SENT, 50_000L, "2026-05-12"),
                SocialLedgerCalculator.GiftEntryRow("张三", GiftDirection.RECEIVED, 100_000L, "2026-11-01"),
                SocialLedgerCalculator.GiftEntryRow("李四", GiftDirection.RECEIVED, 60_000L, "2026-11-10"),
            ),
        )
        assertEquals(2, contacts.size)
        assertEquals("李四", contacts[0].contactName)
        assertEquals(-60_000L, contacts[0].netBalanceCents)

        assertEquals("张三", contacts[1].contactName)
        assertEquals(130_000L, contacts[1].sentTotalCents)
        assertEquals(100_000L, contacts[1].receivedTotalCents)
        assertEquals(30_000L, contacts[1].netBalanceCents)
        assertEquals(3, contacts[1].eventCount)
    }

    @Test
    fun safeToSpendDeductsUnpaidFixedPlansAndRollsOverSavingsOrOverspend() {
        val unconfigured = SafeToSpendCalculator.evaluate(
            monthBudgetCents = null,
            spentBeforeTodayCents = 50_000L,
            todaySpentCents = 2_000L,
            unpaidFixedExpenseCents = 0L,
            todayDayOfMonth = 21,
            daysInMonth = 30,
        )
        assertFalse(unconfigured.configured)
        assertEquals(SafeSpendState.NO_BUDGET, unconfigured.state)

        // Budget ¥5,000, spent before today ¥2,000, unpaid rent/subscriptions ¥1,000 -> pool before today = ¥2,000
        // Day 21 of 30 -> 10 remaining days (21..30) -> todayAllowance = ¥200/day
        // Spent today ¥50 -> todayRemaining = ¥150, tomorrow projected = (2000 - 50) / 9 = ¥216.66/day!
        val comfortable = SafeToSpendCalculator.evaluate(
            monthBudgetCents = 500_000L,
            spentBeforeTodayCents = 200_000L,
            todaySpentCents = 5_000L,
            unpaidFixedExpenseCents = 100_000L,
            todayDayOfMonth = 21,
            daysInMonth = 30,
        )
        assertEquals(SafeSpendState.COMFORTABLE, comfortable.state)
        assertEquals(10, comfortable.remainingDaysIncludingToday)
        assertEquals(20_000L, comfortable.todayAllowanceCents)
        assertEquals(15_000L, comfortable.todayRemainingCents)
        assertEquals(21_666L, comfortable.tomorrowProjectedAllowanceCents)

        // If today overspent ¥350 (> ¥200 allowance, but < ¥2,000 monthly pool):
        val todayOver = SafeToSpendCalculator.evaluate(
            monthBudgetCents = 500_000L,
            spentBeforeTodayCents = 200_000L,
            todaySpentCents = 35_000L,
            unpaidFixedExpenseCents = 100_000L,
            todayDayOfMonth = 21,
            daysInMonth = 30,
        )
        assertEquals(SafeSpendState.TODAY_OVER, todayOver.state)
        assertEquals(-15_000L, todayOver.todayRemainingCents)
        assertEquals(18_333L, todayOver.tomorrowProjectedAllowanceCents)
    }
}
