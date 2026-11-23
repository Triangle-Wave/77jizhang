package net.ankio.ledger.data

import net.ankio.ledger.core.Money
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

class AccountSnapshotHistoryTest {
    private val shanghai = ZoneId.of("Asia/Shanghai")

    private fun dayNoon(year: Int, month: Int, day: Int): Long =
        LocalDate.of(year, month, day).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()

    private fun dayEnd(year: Int, month: Int, day: Int): Long =
        LocalDate.of(year, month, day).plusDays(1).atStartOfDay(shanghai).toInstant().toEpochMilli() - 1L

    @Test
    fun snapshotValidationEnforcesFieldInvariants() {
        val icbc = LedgerAccount(
            id = 1,
            uid = UUID.randomUUID().toString(),
            name = "工商储蓄卡",
            description = "工资卡",
            amountCents = 10_000_00L,
            kind = "bank_icbc",
            type = AccountType.ASSET,
        )
        val created = AccountSnapshot.created(icbc, dayNoon(2026, 6, 1))
        assertNull(created.previousCents)
        assertEquals(AccountSnapshot.EVENT_CREATED, created.eventType)

        // CREATED cannot carry previousCents
        assertThrows(IllegalArgumentException::class.java) {
            created.copy(previousCents = 0L).validate()
        }
        // UPDATED requires previousCents
        assertThrows(IllegalArgumentException::class.java) {
            created.copy(eventType = AccountSnapshot.EVENT_UPDATED, previousCents = null).validate()
        }
        // DELETED must set amountCents = 0L and carry previousCents
        val deleted = AccountSnapshot.deleted(icbc, dayNoon(2026, 7, 1))
        assertEquals(0L, deleted.amountCents)
        assertEquals(10_000_00L, deleted.previousCents)
        assertThrows(IllegalArgumentException::class.java) {
            deleted.copy(amountCents = 1L).validate()
        }
        // Invalid UUID, kind, description length, and timestamp bounds
        assertThrows(IllegalArgumentException::class.java) {
            created.copy(uid = "not-a-uuid").validate()
        }
        assertThrows(IllegalArgumentException::class.java) {
            created.copy(batchUid = "bad-batch").validate()
        }
        assertThrows(IllegalArgumentException::class.java) {
            created.copy(accountKind = "unknown_kind").validate()
        }
        assertThrows(IllegalArgumentException::class.java) {
            created.copy(description = "x".repeat(81)).validate()
        }
        assertThrows(IllegalArgumentException::class.java) {
            created.copy(amountCents = Money.MAX_CENTS + 1).validate()
        }
        assertThrows(IllegalArgumentException::class.java) {
            created.copy(recordedAt = 0L).validate()
        }
    }

    @Test
    fun createUpdateCheckupAndDeletePreserveHistoricalNetWorthWithoutDistortion() {
        val snapshots = mutableListOf<AccountSnapshot>()
        var nextSnapshotId = 1L
        fun append(snapshot: AccountSnapshot) {
            snapshots.add(snapshot.copy(id = nextSnapshotId++))
        }

        // Day 1 (2026-05-10): Create 2 asset accounts + 1 liability account
        // Net worth = 100,000 + 90,750 - 15,550 = 175,200.00 (17,520,000 cents)
        var bankCard = LedgerAccount(
            id = 1,
            uid = UUID.randomUUID().toString(),
            name = "招商储蓄卡",
            description = "日常储蓄",
            amountCents = 10_000_000L,
            kind = "bank_cmb",
            type = AccountType.ASSET,
        )
        var cryptoAcct = LedgerAccount(
            id = 2,
            uid = UUID.randomUUID().toString(),
            name = "币安 Binance",
            description = "现货 · 12,500 USDT @ 7.26",
            amountCents = 9_075_000L,
            kind = "cry_binance",
            type = AccountType.ASSET,
        )
        var creditCard = LedgerAccount(
            id = 3,
            uid = UUID.randomUUID().toString(),
            name = "交通银行信用卡",
            description = "账单分期",
            amountCents = 1_555_000L,
            kind = "bank_bocom",
            type = AccountType.LIABILITY,
        )
        val tCreate = dayNoon(2026, 5, 10)
        append(AccountSnapshot.created(bankCard, tCreate))
        append(AccountSnapshot.created(cryptoAcct, tCreate + 1_000))
        append(AccountSnapshot.created(creditCard, tCreate + 2_000))

        // Initial pulse before any subsequent update/checkup has previousNetWorthCents = null
        val initialPulse = AssetHistoryCalculator.computePulse(snapshots)
        assertNull(initialPulse.previousNetWorthCents)
        assertNull(initialPulse.lastCheckupAt)
        assertEquals(3, initialPulse.snapshotCount)

        // Day 2 (2026-06-15): Update single account balance (bankCard +5,000 -> 105,000)
        // Net worth = 105,000 + 90,750 - 15,550 = 180,200.00 (18,020,000 cents)
        val tUpdate = dayNoon(2026, 6, 15)
        val updatedBank = bankCard.copy(amountCents = 10_500_000L)
        append(AccountSnapshot.updated(bankCard, updatedBank, tUpdate))
        bankCard = updatedBank

        // Day 3 (2026-08-20): Batch Checkup across all 3 accounts
        // bankCard unchanged (105,000), cryptoAcct -> 108,900 (15,000 USDT @ 7.26), creditCard -> 10,550 (-5,000 debt!)
        // Net worth = 105,000 + 108,900 - 10,550 = 203,350.00 (20,335,000 cents)
        val tCheckup = dayNoon(2026, 8, 20)
        val batchUid = UUID.randomUUID().toString()
        val plan = AssetHistoryCalculator.prepareCheckup(
            currentAccounts = listOf(bankCard, cryptoAcct, creditCard),
            existingSnapshotAccountUids = setOf(bankCard.uid, cryptoAcct.uid, creditCard.uid),
            items = listOf(
                AccountCheckupItem(bankCard.id, bankCard.uid, expectedCents = 10_500_000L, amountCents = 10_500_000L),
                AccountCheckupItem(
                    cryptoAcct.id,
                    cryptoAcct.uid,
                    expectedCents = 9_075_000L,
                    amountCents = 10_890_000L,
                    description = "现货+理财 · 15,000 USDT @ 7.26",
                ),
                AccountCheckupItem(creditCard.id, creditCard.uid, expectedCents = 1_555_000L, amountCents = 1_055_000L),
            ),
            batchUid = batchUid,
            recordedAt = tCheckup,
        )
        assertEquals(3, plan.summary.checkedCount)
        assertEquals(2, plan.summary.changedCount)
        assertEquals(18_020_000L, plan.summary.beforeNetCents)
        assertEquals(20_335_000L, plan.summary.afterNetCents)
        // Top delta by net impact should be crypto (+1,815,000), then credit debt reduction (+500,000), then unchanged bank (0)
        assertEquals(cryptoAcct.uid, plan.summary.deltas[0].uid)
        assertEquals(1_815_000L, plan.summary.deltas[0].netImpactCents)
        assertEquals(creditCard.uid, plan.summary.deltas[1].uid)
        assertEquals(500_000L, plan.summary.deltas[1].netImpactCents)

        plan.checkupSnapshots.forEach(::append)
        cryptoAcct = plan.updatedAccounts.first { it.uid == cryptoAcct.uid }
        creditCard = plan.updatedAccounts.first { it.uid == creditCard.uid }

        val afterCheckupPulse = AssetHistoryCalculator.computePulse(snapshots)
        assertEquals(tCheckup, afterCheckupPulse.lastCheckupAt)
        assertEquals(18_020_000L, afterCheckupPulse.previousNetWorthCents)

        // Day 4 (2026-11-01): Close and delete bankCard (105,000 removed from current assets)
        // Current net worth after deletion = 0 + 108,900 - 10,550 = 98,350.00 (9,835,000 cents)
        val tDelete = dayNoon(2026, 11, 1)
        append(AccountSnapshot.deleted(bankCard, tDelete))

        // Verify historical net worth on past dates is 100% preserved and NEVER distorted by the Nov 1 deletion!
        val mayPoint = AssetHistoryCalculator.evaluateAt(snapshots, dayEnd(2026, 5, 20))
        assertEquals(19_075_000L, mayPoint.assetsCents)
        assertEquals(1_555_000L, mayPoint.debtCents)
        assertEquals(17_520_000L, mayPoint.netCents)

        val julyPoint = AssetHistoryCalculator.evaluateAt(snapshots, dayEnd(2026, 7, 1))
        assertEquals(19_575_000L, julyPoint.assetsCents)
        assertEquals(1_555_000L, julyPoint.debtCents)
        assertEquals(18_020_000L, julyPoint.netCents)

        val septPoint = AssetHistoryCalculator.evaluateAt(snapshots, dayEnd(2026, 9, 15))
        assertEquals(21_390_000L, septPoint.assetsCents)
        assertEquals(1_055_000L, septPoint.debtCents)
        assertEquals(20_335_000L, septPoint.netCents)

        val novPoint = AssetHistoryCalculator.evaluateAt(snapshots, dayEnd(2026, 11, 5))
        assertEquals(10_890_000L, novPoint.assetsCents)
        assertEquals(1_055_000L, novPoint.debtCents)
        assertEquals(9_835_000L, novPoint.netCents)

        // Verify chart time-series downsampling stays <= 120 points across all ranges
        val nowMs = dayNoon(2026, 11, 21)
        for (range in listOf("3m", "6m", "1y", "all")) {
            val series = AssetHistoryCalculator.buildSeries(snapshots, range, nowMs, shanghai)
            assertTrue("Series $range exceeded 120 points: ${series.points.size}", series.points.size in 2..120)
            assertEquals(9_835_000L, series.points.last().netCents)
            assertNotNull(series.lastCheckup)
            assertEquals(batchUid, series.lastCheckup?.batchUid)
        }
    }

    @Test
    fun checkupRejectsConcurrentBalanceConflictAtomically() {
        val acct = LedgerAccount(
            id = 7,
            uid = UUID.randomUUID().toString(),
            name = "富途牛牛",
            description = "港美股",
            amountCents = 8_000_000L,
            kind = "inv_futu",
            type = AccountType.ASSET,
        )
        val conflict = assertThrows(AccountBalanceConflictException::class.java) {
            AssetHistoryCalculator.prepareCheckup(
                currentAccounts = listOf(acct),
                existingSnapshotAccountUids = setOf(acct.uid),
                items = listOf(
                    AccountCheckupItem(acct.id, acct.uid, expectedCents = 7_500_000L, amountCents = 8_200_000L),
                ),
            )
        }
        assertEquals(7L, conflict.accountId)
        assertEquals(8_000_000L, conflict.currentCents)
    }

    @Test
    fun legacyAndV2ZipBackupCompatibilityAndBaselineBackfill() {
        // Old v2 ZIP without account_snapshots.json is valid
        assertTrue(WishBackup.validPlanDocumentNames(setOf("wishes.json", "wish_records.json", "payment_plans.json")))
        // New v2 ZIP with account_snapshots.json is valid
        assertTrue(
            WishBackup.validPlanDocumentNames(
                setOf("wishes.json", "wish_records.json", "payment_plans.json", "account_snapshots.json")
            )
        )
        // Missing required plan file or unknown file is rejected
        assertFalse(WishBackup.validPlanDocumentNames(setOf("wishes.json", "payment_plans.json", "account_snapshots.json")))
        assertFalse(
            WishBackup.validPlanDocumentNames(
                setOf("wishes.json", "wish_records.json", "payment_plans.json", "unexpected.json")
            )
        )

        // Restoring legacy accounts without snapshots backfills CREATED baselines only for missing accounts
        val existingWithHistory = LedgerAccount(
            id = 1,
            uid = UUID.randomUUID().toString(),
            name = "已有历史卡",
            amountCents = 5_000_00L,
            kind = "bank_icbc",
            type = AccountType.ASSET,
        )
        val restoredLegacyAccount = LedgerAccount(
            id = 2,
            uid = UUID.randomUUID().toString(),
            name = "旧备份恢复卡",
            amountCents = 3_200_00L,
            kind = "alipay",
            type = AccountType.ASSET,
        )
        val tRestore = dayNoon(2026, 11, 21)
        val backfilled = AssetHistoryCalculator.ensureBaselineSnapshots(
            accounts = listOf(existingWithHistory, restoredLegacyAccount),
            existingSnapshotAccountUids = setOf(existingWithHistory.uid),
            recordedAt = tRestore,
        )
        assertEquals(1, backfilled.size)
        assertEquals(restoredLegacyAccount.uid, backfilled.single().accountUid)
        assertEquals(AccountSnapshot.EVENT_CREATED, backfilled.single().eventType)
        assertNull(backfilled.single().previousCents)
        assertEquals(3_200_00L, backfilled.single().amountCents)
    }
}
