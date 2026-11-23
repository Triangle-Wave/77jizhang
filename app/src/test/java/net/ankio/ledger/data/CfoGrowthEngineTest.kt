package net.ankio.ledger.data

import org.junit.Assert.*
import org.junit.Test
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

class CfoGrowthEngineTest {
    private val shanghai = ZoneId.of("Asia/Shanghai")

    @Test
    fun defaultBucketMapsAllAccountKindsAndEnforcesTypeInvariants() {
        // Every single supported kind must map cleanly for both ASSET and LIABILITY
        for (kind in LedgerAccount.KINDS) {
            val assetBucket = LedgerAccount.defaultBucket(kind, AccountType.ASSET)
            assertTrue(LedgerAccount.validBucket(assetBucket, AccountType.ASSET))
            assertNotEquals(AccountBucket.DEBT, assetBucket)

            val debtBucket = LedgerAccount.defaultBucket(kind, AccountType.LIABILITY)
            assertEquals(AccountBucket.DEBT, debtBucket)
            assertTrue(LedgerAccount.validBucket(debtBucket, AccountType.LIABILITY))
        }

        // Specific representative mappings per P1 spec
        assertEquals(AccountBucket.LIQUID, LedgerAccount.defaultBucket("bank_cmb", AccountType.ASSET))
        assertEquals(AccountBucket.LIQUID, LedgerAccount.defaultBucket("wechat", AccountType.ASSET))
        assertEquals(AccountBucket.LIQUID, LedgerAccount.defaultBucket("alipay", AccountType.ASSET))
        assertEquals(AccountBucket.LIQUID, LedgerAccount.defaultBucket("inv_yuebao", AccountType.ASSET))
        assertEquals(AccountBucket.LIQUID, LedgerAccount.defaultBucket("pre_transit", AccountType.ASSET))
        assertEquals(AccountBucket.LIQUID, LedgerAccount.defaultBucket("custom", AccountType.ASSET))

        assertEquals(AccountBucket.STEADY, LedgerAccount.defaultBucket("inv_wealth", AccountType.ASSET))
        assertEquals(AccountBucket.STEADY, LedgerAccount.defaultBucket("inv_bond", AccountType.ASSET))

        assertEquals(AccountBucket.GROWTH, LedgerAccount.defaultBucket("cry_binance", AccountType.ASSET))
        assertEquals(AccountBucket.GROWTH, LedgerAccount.defaultBucket("crypto", AccountType.ASSET))
        assertEquals(AccountBucket.GROWTH, LedgerAccount.defaultBucket("inv_futu", AccountType.ASSET))
        assertEquals(AccountBucket.GROWTH, LedgerAccount.defaultBucket("inv_fund", AccountType.ASSET))
        assertEquals(AccountBucket.GROWTH, LedgerAccount.defaultBucket("inv_gold", AccountType.ASSET))

        assertEquals(AccountBucket.RESERVE, LedgerAccount.defaultBucket("res_housing", AccountType.ASSET))
        assertEquals(AccountBucket.RESERVE, LedgerAccount.defaultBucket("res_insure", AccountType.ASSET))
        assertEquals(AccountBucket.RESERVE, LedgerAccount.defaultBucket("clm_deposit", AccountType.ASSET))
        assertEquals(AccountBucket.RESERVE, LedgerAccount.defaultBucket("fix_house", AccountType.ASSET))

        // Invalid cross-type buckets must fail validation
        assertThrows(IllegalArgumentException::class.java) {
            LedgerAccount(
                name = "错误资产分层",
                amountCents = 100_00L,
                kind = "bank_icbc",
                type = AccountType.ASSET,
                bucket = AccountBucket.DEBT,
            ).validate()
        }
        assertThrows(IllegalArgumentException::class.java) {
            LedgerAccount(
                name = "错误负债分层",
                amountCents = 100_00L,
                kind = "credit",
                type = AccountType.LIABILITY,
                bucket = AccountBucket.LIQUID,
            ).validate()
        }

        // Legacy backup / sync payload without bucket falls back to defaultBucket; invalid bucket is rejected
        assertEquals(AccountBucket.GROWTH, LedgerAccount.resolveBucket(null, "inv_stock", AccountType.ASSET))
        assertEquals(AccountBucket.DEBT, LedgerAccount.resolveBucket("", "dbt_huabei", AccountType.LIABILITY))
        assertEquals(AccountBucket.STEADY, LedgerAccount.resolveBucket("STEADY", "bank_cmb", AccountType.ASSET))
        assertThrows(IllegalArgumentException::class.java) {
            LedgerAccount.resolveBucket("DEBT", "bank_cmb", AccountType.ASSET)
        }
        assertThrows(IllegalArgumentException::class.java) {
            LedgerAccount.resolveBucket("UNKNOWN", "bank_cmb", AccountType.ASSET)
        }
    }

    @Test
    fun survivalRunwayDeductsWishEarmarksAndHandlesPast3mColdStartAndEmptyLedger() {
        val liquidCard = LedgerAccount(
            uid = UUID.randomUUID().toString(),
            name = "招行活期",
            amountCents = 10_000_000L, // ¥100,000
            kind = "bank_cmb",
            type = AccountType.ASSET,
            bucket = AccountBucket.LIQUID,
        )
        val steadyBond = LedgerAccount(
            uid = UUID.randomUUID().toString(),
            name = "国债稳健",
            amountCents = 5_000_000L, // ¥50,000
            kind = "inv_bond",
            type = AccountType.ASSET,
            bucket = AccountBucket.STEADY,
        )
        val growthCrypto = LedgerAccount(
            uid = UUID.randomUUID().toString(),
            name = "加密投资",
            amountCents = 8_000_000L, // ¥80,000 (excluded from safety cushion)
            kind = "cry_binance",
            type = AccountType.ASSET,
            bucket = AccountBucket.GROWTH,
        )
        val reserveHousing = LedgerAccount(
            uid = UUID.randomUUID().toString(),
            name = "住房公积金",
            amountCents = 12_000_000L, // ¥120,000 (excluded from safety cushion)
            kind = "res_housing",
            type = AccountType.ASSET,
            bucket = AccountBucket.RESERVE,
        )
        val creditDebt = LedgerAccount(
            uid = UUID.randomUUID().toString(),
            name = "信用卡",
            amountCents = 800_000L,
            kind = "credit",
            type = AccountType.LIABILITY,
            bucket = AccountBucket.DEBT,
        )
        val accounts = listOf(liquidCard, steadyBond, growthCrypto, reserveHousing, creditDebt)
        // Earmark ¥15,500 on liquidCard and ¥13,500 on steadyBond -> liquid = ¥84,500, steady = ¥36,500, safety = ¥121,000
        val earmarks = mapOf(
            liquidCard.uid to 1_550_000L,
            steadyBond.uid to 1_350_000L,
        )

        // 1. Standard PAST_3M with 2 active months and 1 unrecorded (0) month:
        // Divides by 2 (700,000 + 776,000) / 2 = 738,000 (¥7,380), NOT by 3!
        val standard = CfoGrowthCalculator.computeRunway(
            accounts = accounts,
            earmarks = earmarks,
            past3MonthlyExpensesCents = listOf(0L, 700_000L, 776_000L),
            currentMonthExpenseCents = 200_000L,
            currentMonthBudgetCents = 600_000L,
            dayOfMonth = 15,
        )
        assertEquals(8_450_000L, standard.liquidCents)
        assertEquals(3_650_000L, standard.steadyCents)
        assertEquals(12_100_000L, standard.safetyCents)
        assertEquals(738_000L, standard.monthlyBurnCents)
        assertEquals(AssetRunway.BASIS_PAST_3M, standard.basis)
        assertEquals(2, standard.sampledMonths)
        assertEquals(16.4, standard.months!!, 0.001)

        // 2. Cold-start with monthly budget: max(currentExp = ¥2,000, budget = ¥6,050) = ¥6,050 -> 121,000 / 6,050 = 20.0 months
        val budgetColdStart = CfoGrowthCalculator.computeRunway(
            accounts = accounts,
            earmarks = earmarks,
            past3MonthlyExpensesCents = listOf(0L, 0L, 0L),
            currentMonthExpenseCents = 200_000L,
            currentMonthBudgetCents = 605_000L,
            dayOfMonth = 3,
        )
        assertEquals(AssetRunway.BASIS_BUDGET_OR_CURRENT, budgetColdStart.basis)
        assertEquals(605_000L, budgetColdStart.monthlyBurnCents)
        assertEquals(20.0, budgetColdStart.months!!, 0.001)

        // 3. Cold-start without budget on day 1 (spent ¥1,400 on day 1 -> projected 1,400 * 30 / max(1, 7) = ¥6,000)
        val estimateColdStart = CfoGrowthCalculator.computeRunway(
            accounts = accounts,
            earmarks = earmarks,
            past3MonthlyExpensesCents = emptyList(),
            currentMonthExpenseCents = 140_000L,
            currentMonthBudgetCents = null,
            dayOfMonth = 1,
        )
        assertEquals(AssetRunway.BASIS_CURRENT_ESTIMATE, estimateColdStart.basis)
        assertEquals(600_000L, estimateColdStart.monthlyBurnCents)
        assertEquals(20.2, estimateColdStart.months!!, 0.001)

        // 4. Pure empty ledger (no past expenses, no current expense, no budget) -> unlocked guidance state
        val emptyLedger = CfoGrowthCalculator.computeRunway(
            accounts = accounts,
            earmarks = earmarks,
            past3MonthlyExpensesCents = listOf(0L, 0L, 0L),
            currentMonthExpenseCents = 0L,
            currentMonthBudgetCents = null,
            dayOfMonth = 10,
        )
        assertEquals(AssetRunway.BASIS_NONE, emptyLedger.basis)
        assertEquals(0L, emptyLedger.monthlyBurnCents)
        assertNull(emptyLedger.months)
    }

    @Test
    fun checkupReminderSchedulesBiweeklyAndMonthlyAndEnforcesFiveDayQuietGuard() {
        val nov10Noon = ZonedDateTime.of(2026, 11, 10, 12, 0, 0, 0, shanghai)
        val monthly15 = CheckupReminderConfig(frequency = CheckupFrequency.MONTHLY, dayOfMonth = 15, hour = 20, minute = 0)
        val firstMonthlyTrigger = CheckupReminderScheduler.nextTriggerAt(monthly15, nov10Noon)
        assertEquals(
            ZonedDateTime.of(2026, 11, 15, 20, 0, 0, 0, shanghai).toInstant().toEpochMilli(),
            firstMonthlyTrigger,
        )

        // At trigger moment (Nov 15 20:05), if user checked up 3 days ago (< 5 days), suppress notification & advance to Dec 15 20:00!
        val triggerNow = ZonedDateTime.of(2026, 11, 15, 20, 5, 0, 0, shanghai)
        val recentCheckupAt = triggerNow.minusDays(3).toInstant().toEpochMilli()
        val suppressed = CheckupReminderScheduler.evaluate(
            config = monthly15.copy(nextTriggerAt = firstMonthlyTrigger),
            pulse = AssetPulse(
                lastUpdatedAt = recentCheckupAt,
                lastCheckupAt = recentCheckupAt,
                previousNetWorthCents = 10_000_00L,
                snapshotCount = 4,
            ),
            now = triggerNow,
            allowDeliverNow = true,
        )
        assertFalse(suppressed.shouldNotify)
        assertTrue(suppressed.skippedByQuietGuard)
        assertEquals(
            ZonedDateTime.of(2026, 12, 15, 20, 0, 0, 0, shanghai).toInstant().toEpochMilli(),
            suppressed.updatedNextTriggerAt,
        )

        // At trigger moment, if last checkup was 6 days ago (>= 5 days), deliver notification & advance to Dec 15 20:00!
        val staleCheckupAt = triggerNow.minusDays(6).toInstant().toEpochMilli()
        val delivered = CheckupReminderScheduler.evaluate(
            config = monthly15.copy(nextTriggerAt = firstMonthlyTrigger),
            pulse = AssetPulse(
                lastUpdatedAt = staleCheckupAt,
                lastCheckupAt = staleCheckupAt,
                previousNetWorthCents = 10_000_00L,
                snapshotCount = 4,
            ),
            now = triggerNow,
            allowDeliverNow = true,
        )
        assertTrue(delivered.shouldNotify)
        assertFalse(delivered.skippedByQuietGuard)
        assertEquals(
            ZonedDateTime.of(2026, 12, 15, 20, 0, 0, 0, shanghai).toInstant().toEpochMilli(),
            delivered.updatedNextTriggerAt,
        )

        // Biweekly schedule always lands on Friday 20:00 and advances in 14-day increments
        val biweekly = CheckupReminderConfig(frequency = CheckupFrequency.BIWEEKLY, dayOfMonth = 15, hour = 20, minute = 0)
        val firstFridayMs = CheckupReminderScheduler.nextTriggerAt(biweekly, nov10Noon)
        val firstFridayZdt = Instant.ofEpochMilli(firstFridayMs).atZone(shanghai)
        assertEquals(DayOfWeek.FRIDAY, firstFridayZdt.dayOfWeek)
        assertEquals(20, firstFridayZdt.hour)

        val nextBiweeklyMs = CheckupReminderScheduler.nextTriggerAt(
            biweekly,
            firstFridayZdt.plusMinutes(1),
            anchorMs = firstFridayMs,
        )
        assertEquals(firstFridayZdt.plusWeeks(2).toInstant().toEpochMilli(), nextBiweeklyMs)
    }

    @Test
    fun monthlyReviewComputesSavingsRateDegradesGracefullyWithoutIncomeAndTracksNetWorth() {
        val bank = LedgerAccount(
            id = 1,
            uid = UUID.randomUUID().toString(),
            name = "招商储蓄",
            amountCents = 10_000_000L,
            kind = "bank_cmb",
            type = AccountType.ASSET,
        )
        val oct15 = LocalDate.of(2026, 10, 15).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()
        val nov20 = LocalDate.of(2026, 11, 20).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()
        val grownBank = bank.copy(amountCents = 10_620_000L)
        val snapshots = listOf(
            AccountSnapshot.created(bank, oct15).copy(id = 1),
            AccountSnapshot.updated(bank, grownBank, nov20).copy(id = 2),
        )
        val runway = AssetRunway(
            safetyCents = 10_620_000L,
            liquidCents = 10_620_000L,
            steadyCents = 0L,
            monthlyBurnCents = 565_000L,
            months = 18.8,
            basis = AssetRunway.BASIS_PAST_3M,
            sampledMonths = 3,
        )

        // 1. Month with income (¥20,000) and expense (¥11,300) -> surplus ¥8,700, savingsRate 43.5%, net worth +6.2%
        val withIncome = CfoGrowthCalculator.computeMonthlyReview(
            month = "2026-11",
            incomeCents = 2_000_000L,
            expenseCents = 1_130_000L,
            incomeCount = 2,
            expenseCount = 18,
            prevMonthExpenseCents = 1_200_000L,
            budgetCents = 1_500_000L,
            rawCategories = listOf(
                Triple("餐饮", 452_000L, 10),
                Triple("居住", 339_000L, 1),
                Triple("交通", 169_500L, 5),
                Triple("日用", 169_500L, 2),
            ),
            snapshots = snapshots,
            runway = runway,
            nowMs = nov20 + 60_000L,
            zone = shanghai,
        )
        assertEquals(870_000L, withIncome.surplusCents)
        assertEquals(43.5, withIncome.savingsRatePct!!, 0.001)
        assertEquals(3, withIncome.topCategories.size)
        assertEquals("餐饮", withIncome.topCategories[0].name)
        assertEquals(40.0, withIncome.topCategories[0].sharePct, 0.001)
        assertEquals(10_000_000L, withIncome.startNetWorthCents)
        assertEquals(10_620_000L, withIncome.endNetWorthCents)
        assertEquals(620_000L, withIncome.netWorthDeltaCents)
        assertEquals(6.2, withIncome.netWorthDeltaPct!!, 0.001)

        // 2. Month with ZERO income -> savingsRatePct MUST be null (never -Infinity or NaN!)
        val expenseOnly = CfoGrowthCalculator.computeMonthlyReview(
            month = "2026-11",
            incomeCents = 0L,
            expenseCents = 880_000L,
            incomeCount = 0,
            expenseCount = 9,
            prevMonthExpenseCents = 1_000_000L,
            budgetCents = 1_000_000L,
            rawCategories = listOf(Triple("餐饮", 880_000L, 9)),
            snapshots = emptyList(),
            runway = runway,
            nowMs = nov20,
            zone = shanghai,
        )
        assertNull(expenseOnly.savingsRatePct)
        assertFalse(expenseOnly.hasAssetSnapshots)
        assertNull(expenseOnly.netWorthDeltaPct)
    }

    @Test
    fun annualReviewComputes12MonthsPeakTop5AndHandlesZeroPrevYear() {
        val bank = LedgerAccount(
            id = 1,
            uid = UUID.randomUUID().toString(),
            name = "招商储蓄",
            amountCents = 12_000_000L,
            kind = "bank_cmb",
            type = AccountType.ASSET,
        )
        val decPrev = LocalDate.of(2025, 12, 20).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()
        val novCurr = LocalDate.of(2026, 11, 20).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()
        val snapshots = listOf(
            AccountSnapshot.created(bank, decPrev).copy(id = 1),
            AccountSnapshot.updated(bank, bank.copy(amountCents = 13_200_000L), novCurr).copy(id = 2),
        )
        val runway = AssetRunway(
            safetyCents = 13_200_000L,
            liquidCents = 13_200_000L,
            steadyCents = 0L,
            monthlyBurnCents = 500_000L,
            months = 26.4,
            basis = AssetRunway.BASIS_PAST_3M,
            sampledMonths = 3,
        )

        val review = CfoGrowthCalculator.computeAnnualReview(
            year = 2026,
            monthlyPoints = listOf(
                AnnualMonthPoint(1, 300_000L, 1_500_000L),
                AnnualMonthPoint(6, 920_000L, 1_500_000L),
                AnnualMonthPoint(11, 510_000L, 0L),
            ),
            incomeCents = 3_000_000L,
            expenseCents = 1_730_000L,
            incomeCount = 2,
            expenseCount = 24,
            prevYearExpenseCents = 0L,
            rawCategories = listOf(
                Triple("旅行", 600_000L, 5),
                Triple("餐饮", 450_000L, 10),
                Triple("居住", 300_000L, 3),
                Triple("购物", 200_000L, 3),
                Triple("交通", 100_000L, 2),
                Triple("其他", 80_000L, 1),
            ),
            snapshots = snapshots,
            runway = runway,
            nowMs = novCurr + 60_000L,
            zone = shanghai,
        )

        assertEquals(2026, review.year)
        assertEquals(12, review.months.size)
        assertEquals(3, review.activeMonthsCount)
        assertEquals(6, review.peakMonth)
        assertEquals(0L, review.prevYearExpenseCents)
        assertEquals(1_270_000L, review.surplusCents)
        assertEquals(42.3, review.savingsRatePct!!, 0.001)
        assertEquals(5, review.topCategories.size)
        assertEquals("旅行", review.topCategories[0].name)
        assertFalse(review.topCategories.any { it.name == "其他" })
        assertTrue(review.hasAssetSnapshots)
        assertEquals(1_200_000L, review.netWorthDeltaCents)
        assertEquals(10.0, review.netWorthDeltaPct!!, 0.001)

        val expenseOnly = CfoGrowthCalculator.computeAnnualReview(
            year = 2026,
            monthlyPoints = listOf(AnnualMonthPoint(5, 200_000L, 0L)),
            incomeCents = 0L,
            expenseCents = 200_000L,
            incomeCount = 0,
            expenseCount = 2,
            prevYearExpenseCents = 0L,
            rawCategories = listOf(Triple("餐饮", 200_000L, 2)),
            snapshots = emptyList(),
            runway = runway,
            nowMs = novCurr,
            zone = shanghai,
        )
        assertNull(expenseOnly.savingsRatePct)
        assertEquals(1, expenseOnly.activeMonthsCount)
        assertEquals(5, expenseOnly.peakMonth)
        assertFalse(expenseOnly.hasAssetSnapshots)
    }
}
