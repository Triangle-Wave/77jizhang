package net.ankio.ledger

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.CreditCardCycle
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.AccountBucket
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.LedgerAccount
import net.ankio.ledger.data.LedgerInstallments
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerReadView
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class InstallmentsAndTagsFlowTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()

    @Test
    fun tagRankingFiltersPeriodsDirectionsAndReimbursedRecords() {
        val dbName = "tags-test-${UUID.randomUUID()}.db"
        val zone = ZoneId.systemDefault()
        val novTs = LocalDateTime.of(2026, 11, 10, 12, 0).atZone(zone).toInstant().toEpochMilli()
        val decTs = LocalDateTime.of(2026, 12, 5, 18, 30).atZone(zone).toInstant().toEpochMilli()
        try {
            LedgerStore(app, dbName).use { store ->
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", novTs),
                        bill = ParsedBill(35_000L, Direction.EXPENSE, "航司", "交通", novTs, null, true, "", true),
                        state = RecordState.POSTED,
                        note = "北京出差 #出差 #报销",
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", decTs),
                        bill = ParsedBill(15_000L, Direction.EXPENSE, "酒店", "居住", decTs, null, true, "", true),
                        state = RecordState.POSTED,
                        note = "标签：出差、住宿",
                    ),
                )
                // Reimbursed expense must be excluded from EXPENSE tag aggregation.
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", novTs),
                        bill = ParsedBill(99_900L, Direction.EXPENSE, "已报销打车", "交通", novTs, null, true, "", true),
                        state = RecordState.POSTED,
                        note = "#出差",
                        reimburseStatus = "REIMBURSED",
                    ),
                )
                // Income tag must only count under INCOME or null direction.
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", novTs),
                        bill = ParsedBill(50_000L, Direction.INCOME, "财务报销打款", "其他收入", novTs, null, true, "", true),
                        state = RecordState.POSTED,
                        note = "#出差",
                    ),
                )

                val novExpense = store.tagRanking("2026-11", Direction.EXPENSE, zone = zone)
                assertEquals(listOf("出差", "报销"), novExpense.map { it.tag })
                assertEquals(35_000L, novExpense[0].amountCents)
                assertEquals(1, novExpense[0].count)

                val yearExpense = store.tagRanking("2026", Direction.EXPENSE, zone = zone)
                assertEquals("出差", yearExpense[0].tag)
                assertEquals(50_000L, yearExpense[0].amountCents)
                assertEquals(2, yearExpense[0].count)

                val novAll = store.tagRanking("2026-11", null, zone = zone)
                val tripAll = novAll.first { it.tag == "出差" }
                assertEquals(85_000L, tripAll.amountCents)
                assertEquals(2, tripAll.count)

                val novIncome = store.tagRanking("2026-11", Direction.INCOME, zone = zone)
                assertEquals(1, novIncome.size)
                assertEquals(50_000L, novIncome[0].amountCents)

                val popular = store.popularTags(limit = 5)
                assertEquals("出差", popular.first())
                assertTrue("住宿" in popular)
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }

    @Test
    fun installmentAmortizationAndCreditCycleLifecycleIntegrateWithPlansAndReminders() {
        val dbName = "inst-cycle-${UUID.randomUUID()}.db"
        val zone = ZoneId.systemDefault()
        val purchaseTs = LocalDateTime.of(2026, 11, 8, 10, 0).atZone(zone).toInstant().toEpochMilli()
        try {
            LedgerStore(app, dbName).use { store ->
                val plans = LedgerPlans(store)
                val read = LedgerReadView(store)
                plans.setBudget("2026-11", 500_000L)
                plans.setBudget("2026-12", 500_000L)

                val bigPurchase = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", purchaseTs),
                        bill = ParsedBill(120_000L, Direction.EXPENSE, "电器商城", "购物", purchaseTs, null, true, "", true),
                        state = RecordState.POSTED,
                        note = "笔记本 #数码",
                    ),
                )

                val plan = LedgerInstallments.saveInstallment(
                    store = store,
                    recordUid = bigPurchase.uid,
                    periods = 3,
                    feePerPeriodCents = 1_000L,
                    budgetAmortized = true,
                    zone = zone,
                )
                assertEquals(41_000L, plan.paymentForPeriod(1))

                val novOverview = plans.overview("2026-11", read.window("2026-11"))
                assertEquals(41_000L, novOverview.getLong("budgetSpent"))
                val novAmort = novOverview.getJSONObject("installmentAmortization")
                assertEquals(1, novAmort.getInt("activeCount"))
                assertEquals(41_000L, novAmort.getLong("monthDueCents"))
                assertEquals(-79_000L, novAmort.getLong("budgetDeltaCents"))

                val novSettings = plans.budgetSettings("2026-11")
                assertEquals(41_000L, novSettings.getLong("spent"))

                val decOverview = plans.overview("2026-12", read.window("2026-12"))
                assertEquals(41_000L, decOverview.getLong("budgetSpent"))
                assertEquals(41_000L, decOverview.getJSONObject("installmentAmortization").getLong("budgetDeltaCents"))

                // Toggling budgetAmortized = false restores full purchase cost to purchase month only.
                LedgerInstallments.saveInstallment(
                    store = store,
                    recordUid = bigPurchase.uid,
                    periods = 3,
                    feePerPeriodCents = 1_000L,
                    budgetAmortized = false,
                    zone = zone,
                )
                assertEquals(120_000L, plans.overview("2026-11", read.window("2026-11")).getLong("budgetSpent"))
                assertEquals(0L, plans.overview("2026-12", read.window("2026-12")).getLong("budgetSpent"))

                // Editing record amount syncs installment totalCents cleanly.
                val updated = store.saveEdited(
                    bigPurchase.copy(bill = bigPurchase.bill.copy(amountCents = 150_000L)),
                )
                LedgerInstallments.syncWithUpdatedRecord(store, updated)
                assertEquals(150_000L, LedgerInstallments.getInstallment(store, updated.uid)?.totalCents)

                // Deleting record deletes associated installment plan row.
                store.delete(updated.id)
                assertNull(LedgerInstallments.getInstallment(store, updated.uid))

                // Credit card cycle persistence, reminder marking, and cascade delete with account.
                val card = store.saveAccount(
                    LedgerAccount(
                        name = "招行信用卡",
                        amountCents = 250_000L,
                        kind = "bank_cmb",
                        type = AccountType.LIABILITY,
                        bucket = AccountBucket.DEBT,
                    ),
                )
                LedgerInstallments.saveCreditCycle(
                    store = store,
                    accountUid = card.uid,
                    statementDay = 5,
                    dueMode = CreditCardCycle.MODE_FIXED_DAY,
                    dueDay = 25,
                    remindDaysBefore = 3,
                )
                assertNotNull(LedgerInstallments.creditCyclesByAccount(store)[card.uid])

                val now = ZonedDateTime.of(2026, 11, 22, 8, 0, 0, 0, zone)
                val reminders = LedgerInstallments.pendingCreditReminders(store, now)
                assertEquals(1, reminders.size)
                assertEquals(card.uid, reminders[0].accountUid)
                assertEquals("2026-11-25", reminders[0].dueDate.toString())

                LedgerInstallments.markCreditReminded(store, card.uid, reminders[0].dueDate.toString())
                assertTrue(LedgerInstallments.pendingCreditReminders(store, now).isEmpty())

                store.deleteAccount(card.id)
                assertNull(LedgerInstallments.creditCyclesByAccount(store)[card.uid])
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }
}
