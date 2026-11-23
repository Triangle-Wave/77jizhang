package net.ankio.ledger

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.AdvancedBillSearch
import net.ankio.ledger.data.AnnualWrappedEngine
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerPayments
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.PayeeAliasAndTrialReport
import net.ankio.ledger.data.QuickSmartEntryStore
import net.ankio.ledger.data.SubscriptionAndCoolingSentinel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class NextGenGrowthFlowTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()

    @Test
    fun annualWrappedAndAdvancedSearchAggregateAcrossBooks() {
        val dbName = "nextgen-search-wrap-${UUID.randomUUID()}.db"
        val zone = ZoneId.systemDefault()
        val janMorning = LocalDateTime.of(2026, 1, 10, 6, 35).atZone(zone).toInstant().toEpochMilli()
        val augNight = LocalDateTime.of(2026, 8, 22, 23, 50).atZone(zone).toInstant().toEpochMilli()
        val augLateNight = LocalDateTime.of(2026, 8, 23, 1, 15).atZone(zone).toInstant().toEpochMilli()

        try {
            LedgerStore(app, dbName).use { store ->
                val travelBook = store.saveBook(LedgerBook(name = "旅行账本", icon = "travel"))
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.OCR, "com.tencent.mm", "微信支付", janMorning),
                        bill = ParsedBill(1_500L, Direction.EXPENSE, "清晨豆浆", "餐饮", janMorning, null, true, "", true),
                        state = RecordState.POSTED,
                        note = "#早餐",
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.IMAGE, "com.eg.android.AlipayGphone", "支付宝", augNight),
                        bill = ParsedBill(12_800L, Direction.EXPENSE, "山姆超市", "日用", augNight, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = travelBook.uid,
                        reimburseStatus = "PENDING",
                        excludeFromBudget = true,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", augLateNight),
                        bill = ParsedBill(6_800L, Direction.EXPENSE, "深夜烧烤", "餐饮", augLateNight, null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", augNight),
                        bill = ParsedBill(100_000L, Direction.INCOME, "月薪", "工资", augNight, null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )

                val wrapped = AnnualWrappedEngine.compute(store, 2026, allBooks = true, nowMs = augLateNight, zone = zone)
                assertTrue(wrapped.getBoolean("hasRecords"))
                assertEquals(4, wrapped.getInt("totalCount"))
                val moments = wrapped.getJSONObject("moments")
                assertEquals("清晨豆浆", moments.getJSONObject("earliestMorning").getString("merchant"))
                assertEquals("深夜烧烤", moments.getJSONObject("latestNight").getString("merchant"))
                val health = wrapped.getJSONObject("health")
                assertEquals(21_100L, health.getLong("expenseCents"))
                assertEquals(100_000L, health.getLong("incomeCents"))

                val searchAll = AdvancedBillSearch.search(
                    store,
                    AdvancedBillSearch.SearchFilter(
                        allBooks = true,
                        onlyReimbursePending = true,
                    ),
                )
                assertEquals(1, searchAll.getJSONObject("summary").getInt("matchedCount"))
                assertEquals(12_800L, searchAll.getJSONObject("summary").getLong("totalExpenseCents"))
                assertEquals("旅行账本", searchAll.getJSONArray("items").getJSONObject(0).getString("bookName"))

                val rangeSearch = AdvancedBillSearch.search(
                    store,
                    AdvancedBillSearch.SearchFilter(
                        allBooks = true,
                        direction = "EXPENSE",
                        minAmountCents = 5_000L,
                    ),
                )
                assertEquals(2, rangeSearch.getJSONObject("summary").getInt("matchedCount"))
                assertEquals(19_600L, rangeSearch.getJSONObject("summary").getLong("totalExpenseCents"))
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }

    @Test
    fun quickEntryTemplatesSentinelCoolingAndPayeeAliasFlow() {
        val dbName = "nextgen-ops-${UUID.randomUUID()}.db"
        val zone = ZoneId.systemDefault()
        val nowMs = LocalDateTime.of(2026, 11, 22, 10, 0).atZone(zone).toInstant().toEpochMilli()
        val ym = YearMonth.of(2026, 11)
        try {
            LedgerStore(app, dbName).use { store ->
                // 1. Payee alias creation & history retroactive update
                val rawMerchant = "上海茶姬餐饮管理有限公司"
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.OCR, "com.tencent.mm", "微信", nowMs),
                        bill = ParsedBill(2_200L, Direction.EXPENSE, rawMerchant, "餐饮", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                val aliasResult = PayeeAliasAndTrialReport.saveAlias(
                    store,
                    rawMerchant,
                    "霸王茶姬",
                    applyHistory = true,
                    nowMs = nowMs,
                )
                assertEquals(1, aliasResult.getInt("updatedRecordsCount"))
                assertEquals("霸王茶姬", PayeeAliasAndTrialReport.lookupDisplayName(store.readableDatabase, rawMerchant))

                // 2. Quick smart entry FX conversion & template lifecycle
                val preview = QuickSmartEntryStore.previewParse(store, "ChatGPT Plus 20 USD #AI")
                assertEquals(14_480L, preview.getLong("amountCents"))
                assertEquals("娱乐", preview.getString("category"))
                val tplId = QuickSmartEntryStore.saveTemplate(
                    store,
                    0L,
                    "地铁",
                    "地铁",
                    400L,
                    Direction.EXPENSE,
                    "交通",
                    "",
                    false,
                    nowMs,
                )
                assertTrue(tplId > 0L)
                QuickSmartEntryStore.executeQuickEntry(
                    store,
                    "地铁",
                    400L,
                    Direction.EXPENSE,
                    "交通",
                    "",
                    false,
                    nowMs,
                    tplId,
                )
                val tpls = QuickSmartEntryStore.listTemplates(store).getJSONArray("templates")
                assertEquals(1, tpls.length())
                assertEquals(1, tpls.getJSONObject(0).getInt("useCount"))

                // 3. Subscription sentinel auto-reconcile & price hike detection
                val payments = LedgerPayments(store)
                payments.save(
                    LedgerPayments.Rule(
                        id = 0L,
                        name = "iCloud",
                        amount = 600L,
                        kind = "subscription",
                        repeat = true,
                        starts = LocalDate.of(2026, 11, 1),
                        day = 22,
                        remindDays = 3,
                        remindAt = LocalTime.of(9, 0),
                        autoRecord = false,
                        accountId = 0L,
                        cycle = "MONTHLY",
                        planDirection = "EXPENSE",
                    ),
                )
                val hikedRecord = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.OCR, "com.eg.android.AlipayGphone", "支付宝", nowMs),
                        bill = ParsedBill(2_100L, Direction.EXPENSE, "Apple iCloud", "通讯", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                SubscriptionAndCoolingSentinel.onPostedExpenseSaved(null, store, hikedRecord, zone)
                val sentinel = SubscriptionAndCoolingSentinel.overview(store, ym.toString(), nowMs, zone)
                val alerts = sentinel.getJSONArray("alerts")
                assertEquals(1, alerts.length())
                assertEquals("PRICE_HIKE", alerts.getJSONObject(0).getString("alertType"))
                assertEquals(600L, alerts.getJSONObject(0).getLong("expectedCents"))
                assertEquals(2_100L, alerts.getJSONObject(0).getLong("actualCents"))

                // 4. Impulse cooling pool -> abandon saves money
                val coolId = SubscriptionAndCoolingSentinel.addCoolingItem(
                    store,
                    "机械键盘",
                    79_900L,
                    "购物",
                    "怕吃灰",
                    72,
                    nowMs,
                )
                SubscriptionAndCoolingSentinel.resolveCoolingItem(store, coolId, "ABANDONED", false, nowMs + 10_000L)
                val cooling = SubscriptionAndCoolingSentinel.coolingOverview(store, nowMs + 10_000L)
                assertEquals(1, cooling.getInt("abandonedCount"))
                assertEquals(79_900L, cooling.getLong("totalSavedCents"))

                // 5. VIP value report reflects everything
                val report = PayeeAliasAndTrialReport.computeVipValueReport(store, nowMs + 10_000L)
                assertEquals(3, report.getInt("totalBillsCount"))
                assertEquals(79_900L, report.getLong("coolingSavedCents"))
                assertFalse(report.getInt("aliasRulesCount") == 0)
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }
}
