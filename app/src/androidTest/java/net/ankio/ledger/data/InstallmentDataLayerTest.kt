package net.ankio.ledger.data

import android.database.sqlite.SQLiteDatabase
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.cloud.CloudPlans
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.InstallmentPlan
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class InstallmentDataLayerTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()

    private fun newRecord(store: LedgerStore, amountCents: Long = 120_000L): LedgerRecord {
        val ts = System.currentTimeMillis()
        return store.saveEdited(
            LedgerRecord(
                capture = Capture(Source.MANUAL, "manual", "", ts),
                bill = ParsedBill(amountCents, Direction.EXPENSE, "分期数据层测试", "购物", ts, null, true, "", true),
                state = RecordState.POSTED,
            ),
        )
    }

    @Test
    fun legacyInstallmentTableGainsExtendedColumnsWithSafeDefaults() {
        val dbName = "inst-migrate-${UUID.randomUUID()}.db"
        try {
            val recordUid: String
            LedgerStore(app, dbName).use { store ->
                val record = newRecord(store)
                recordUid = record.uid
                LedgerInstallments.saveInstallment(
                    store = store,
                    recordUid = record.uid,
                    periods = 3,
                    feePerPeriodCents = 100L,
                    budgetAmortized = true,
                )
            }
            val raw = SQLiteDatabase.openDatabase(app.getDatabasePath(dbName).path, null, SQLiteDatabase.OPEN_READWRITE)
            try {
                raw.execSQL("ALTER TABLE installment_plans RENAME TO installment_plans_legacy")
                raw.execSQL(
                    """CREATE TABLE installment_plans(
                        record_uid TEXT PRIMARY KEY NOT NULL, book_uid TEXT, total_cents INTEGER NOT NULL,
                        periods INTEGER NOT NULL CHECK(periods BETWEEN 2 AND 60),
                        fee_per_period_cents INTEGER NOT NULL DEFAULT 0 CHECK(fee_per_period_cents >= 0),
                        start_month TEXT NOT NULL,
                        budget_amortized INTEGER NOT NULL DEFAULT 1 CHECK(budget_amortized IN (0,1)),
                        updated_at INTEGER NOT NULL)""",
                )
                raw.execSQL(
                    """INSERT INTO installment_plans(record_uid,book_uid,total_cents,periods,fee_per_period_cents,start_month,budget_amortized,updated_at)
                       SELECT record_uid,book_uid,total_cents,periods,fee_per_period_cents,start_month,budget_amortized,updated_at
                       FROM installment_plans_legacy""",
                )
                raw.execSQL("DROP TABLE installment_plans_legacy")
            } finally {
                raw.close()
            }
            // Reopening runs onOpen -> ensureTables, which adds the missing columns idempotently.
            LedgerStore(app, dbName).use { store ->
                val columns = mutableSetOf<String>()
                store.readableDatabase.rawQuery("PRAGMA table_info(installment_plans)", null).use { c ->
                    while (c.moveToNext()) columns += c.getString(1)
                }
                assertTrue(
                    columns.toString(),
                    columns.containsAll(
                        setOf("paid_periods", "interest_mode", "annual_rate_bps", "settled", "settlement_fee_cents", "settled_at"),
                    ),
                )
                val plan = LedgerInstallments.getInstallment(store, recordUid)!!
                assertEquals(-1, plan.paidPeriods)
                assertEquals(InstallmentPlan.NONE, plan.interestMode)
                assertEquals(0, plan.annualRateBps)
                assertFalse(plan.settled)
                assertEquals(0L, plan.settlementFeeCents)
                assertEquals(0L, plan.settledAt)
                // Legacy values stay intact.
                assertEquals(100L, plan.feePerPeriodCents)
                assertEquals(3, plan.periods)
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }

    @Test
    fun progressAndSettlementUsePointUpdatesAndKeepOtherColumns() {
        val dbName = "inst-progress-${UUID.randomUUID()}.db"
        try {
            LedgerStore(app, dbName).use { store ->
                val record = newRecord(store)
                LedgerInstallments.saveInstallment(
                    store = store,
                    recordUid = record.uid,
                    periods = 6,
                    feePerPeriodCents = 500L,
                    budgetAmortized = true,
                    interestMode = InstallmentPlan.ANNUAL_RATE,
                    annualRateBps = 1200,
                )
                val progressed = LedgerInstallments.updateInstallmentProgress(store, record.uid, 3, nowMs = 1_000L)!!
                assertEquals(3, progressed.paidPeriods)
                assertEquals(InstallmentPlan.ANNUAL_RATE, progressed.interestMode)
                assertEquals(1200, progressed.annualRateBps)
                assertEquals(500L, progressed.feePerPeriodCents)
                assertEquals(1_000L, progressed.updatedAt)

                val settled = LedgerInstallments.settleInstallment(store, record.uid, 250L, nowMs = 2_000L)!!
                assertTrue(settled.settled)
                assertEquals(2_000L, settled.settledAt)
                assertEquals(250L, settled.settlementFeeCents)
                assertEquals(0L, settled.remainingPrincipalCents(settled.startMonth))

                // Repeated settlement keeps the first timestamp and only updates the fee.
                val again = LedgerInstallments.settleInstallment(store, record.uid, 400L, nowMs = 3_000L)!!
                assertTrue(again.settled)
                assertEquals(2_000L, again.settledAt)
                assertEquals(400L, again.settlementFeeCents)

                // Saving plan settings later does not drop progress or settlement.
                val resaved = LedgerInstallments.saveInstallment(
                    store = store,
                    recordUid = record.uid,
                    periods = 6,
                    feePerPeriodCents = 700L,
                    budgetAmortized = false,
                )
                assertTrue(resaved.settled)
                assertEquals(2_000L, resaved.settledAt)
                assertEquals(400L, resaved.settlementFeeCents)
                assertEquals(3, resaved.paidPeriods)

                val rejected = try {
                    LedgerInstallments.updateInstallmentProgress(store, record.uid, 7)
                    false
                } catch (_: IllegalArgumentException) {
                    true
                }
                assertTrue(rejected)
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }

    @Test
    fun legacyEightFieldBackupRestoresWithDefaultsAndUnknownFieldsStayRejected() {
        val key = "11111111-1111-4111-8111-111111111111"
        val legacy = JSONObject()
            .put("recordUid", key)
            .put("bookUid", "")
            .put("totalCents", 900_000L)
            .put("periods", 6)
            .put("feePerPeriodCents", 300L)
            .put("startMonth", "2026-01")
            .put("budgetAmortized", true)
            .put("updatedAt", 1_700_000_000_000L)
        val plan = CloudPlans.decodeInstallmentPlan(key, legacy)
        assertEquals(-1, plan.paidPeriods)
        assertEquals(InstallmentPlan.NONE, plan.interestMode)
        assertEquals(0, plan.annualRateBps)
        assertFalse(plan.settled)
        assertEquals(0L, plan.settlementFeeCents)
        assertEquals(0L, plan.settledAt)
        assertEquals(300L, plan.feePerPeriodCents)

        val unknownRejected = try {
            CloudPlans.decodeInstallmentPlan(key, JSONObject(legacy.toString()).put("unknown", 1))
            false
        } catch (_: IllegalArgumentException) {
            true
        }
        assertTrue(unknownRejected)

        val extended = JSONObject(legacy.toString())
            .put("paidPeriods", 3)
            .put("interestMode", InstallmentPlan.ANNUAL_RATE)
            .put("annualRateBps", 1200)
            .put("settled", true)
            .put("settlementFeeCents", 500)
            .put("settledAt", 1234L)
        val full = CloudPlans.decodeInstallmentPlan(key, extended)
        assertEquals(3, full.paidPeriods)
        assertEquals(InstallmentPlan.ANNUAL_RATE, full.interestMode)
        assertEquals(1200, full.annualRateBps)
        assertTrue(full.settled)
        assertEquals(500L, full.settlementFeeCents)
        assertEquals(1234L, full.settledAt)
    }

    @Test
    fun installmentCardLinksRoundTripThroughBackupDocuments() {
        val dbName = "inst-links-${UUID.randomUUID()}.db"
        try {
            LedgerStore(app, dbName).use { store ->
                val account = store.saveAccount(
                    LedgerAccount(
                        name = "分期关联信用卡",
                        amountCents = 0L,
                        kind = "bank_cmb",
                        type = AccountType.LIABILITY,
                        bucket = AccountBucket.DEBT,
                    ),
                )
                val record = newRecord(store)
                LedgerInstallments.saveInstallment(
                    store = store,
                    recordUid = record.uid,
                    periods = 3,
                    feePerPeriodCents = 100L,
                    budgetAmortized = true,
                    accountUid = account.uid,
                )
                val docs = WishBackup.encode(WishBackup.items(store.readableDatabase).values)
                val decoded = WishBackup.decode(docs)
                val links = decoded.filter { it.kind == CloudPlans.INSTALLMENT_LINK }
                assertEquals(1, links.size)
                assertEquals(record.uid, links[0].key)
                assertEquals(account.uid, links[0].data!!.getString("accountUid"))

                // Older backups without the link document still restore.
                val legacyDocs = docs - WishBackup.INSTALLMENT_LINKS
                assertTrue(WishBackup.decode(legacyDocs).none { it.kind == CloudPlans.INSTALLMENT_LINK })
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }
}
