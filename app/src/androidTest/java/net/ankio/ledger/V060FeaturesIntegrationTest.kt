package net.ankio.ledger

import android.content.ContentValues
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.cloud.CloudPlans
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.IngestResult
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class V060FeaturesIntegrationTest {
    private val context: Context get() = ApplicationProvider.getApplicationContext()
    private val shanghai = ZoneId.of("Asia/Shanghai")

    @Test
    fun decodeLedgerBookMaintainsBackwardCompatibilityAndValidatesTotalBudget() {
        val uid = UUID.randomUUID().toString()
        val legacyJson = JSONObject()
            .put("uid", uid)
            .put("name", "旧版旅行本")
            .put("icon", "travel")
            .put("sortOrder", 1)
            .put("createdAt", 1_763_000_000_000L)
            .put("updatedAt", 1_763_000_001_000L)

        val decodedLegacy = CloudPlans.decodeLedgerBook(uid, legacyJson)
        assertNull(decodedLegacy.totalBudgetCents)
        assertEquals("旧版旅行本", decodedLegacy.name)

        val decodedNull = CloudPlans.decodeLedgerBook(
            uid,
            JSONObject(legacyJson.toString()).put("totalBudgetCents", JSONObject.NULL),
        )
        assertNull(decodedNull.totalBudgetCents)

        val decodedBudget = CloudPlans.decodeLedgerBook(
            uid,
            JSONObject(legacyJson.toString()).put("totalBudgetCents", 800_000L),
        )
        assertEquals(800_000L, decodedBudget.totalBudgetCents)

        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.decodeLedgerBook(uid, JSONObject(legacyJson.toString()).put("totalBudgetCents", 0))
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.decodeLedgerBook(uid, JSONObject(legacyJson.toString()).put("totalBudgetCents", "8000"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.decodeLedgerBook(
                uid,
                JSONObject(legacyJson.toString()).put("totalBudgetCents", Money.MAX_CENTS + 1L),
            )
        }
    }

    @Test
    fun ledgerStoreUpgradesFromV18ToV19BackfillingBookBudgetAndMerchantRuleColumns() {
        val dbName = "upgrade-v18-${UUID.randomUUID()}.db"
        val bookUid = UUID.randomUUID().toString()
        try {
            val seedStore = LedgerStore(context, dbName)
            try {
                val db = seedStore.writableDatabase
                // Simulate v18 ledger_books (no total_budget_cents) and v18 wechat_merchant_categories (only merchant_key, category)
                db.execSQL("DROP TABLE ledger_books")
                db.execSQL(
                    """CREATE TABLE ledger_books (
                        uid TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        icon TEXT NOT NULL,
                        sort_order INTEGER NOT NULL DEFAULT 0,
                        created_at INTEGER NOT NULL,
                        updated_at INTEGER NOT NULL,
                        deleted_at INTEGER
                    )""",
                )
                db.insertOrThrow("ledger_books", null, ContentValues().apply {
                    put("uid", bookUid)
                    put("name", "装修基金")
                    put("icon", "home")
                    put("sort_order", 1)
                    put("created_at", 1_763_000_000_000L)
                    put("updated_at", 1_763_000_000_000L)
                })
                db.execSQL("DROP TABLE wechat_merchant_categories")
                db.execSQL(
                    """CREATE TABLE wechat_merchant_categories (
                        merchant_key TEXT PRIMARY KEY,
                        category TEXT NOT NULL
                    )""",
                )
                db.insertOrThrow("wechat_merchant_categories", null, ContentValues().apply {
                    put("merchant_key", "old_bakery")
                    put("category", "餐饮")
                })
                db.version = 18
            } finally {
                seedStore.close()
            }

            LedgerStore(context, dbName).use { upgraded ->
                val book = upgraded.getBook(bookUid)
                assertNotNull(book)
                assertEquals("装修基金", book?.name)
                assertNull(book?.totalBudgetCents)

                val rules = upgraded.merchantCategoryRules()
                assertEquals(1, rules.size)
                assertEquals("old_bakery", rules.single().merchantKey)
                assertEquals("old_bakery", rules.single().merchantName)
                assertEquals("餐饮", rules.single().category)
            }
        } finally {
            context.deleteDatabase(dbName)
        }
    }

    @Test
    fun merchantCategoryRulesManageBatchReclassifyAndAutoApplyOnIngest() {
        val dbName = "merchant-rules-${UUID.randomUUID()}.db"
        val now = 1_763_500_000_000L
        try {
            LedgerStore(context, dbName).use { store ->
                val expenseA = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", now),
                        bill = ParsedBill(3_500L, Direction.EXPENSE, "星巴克门店", "餐饮", now, null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                val expenseB = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", now + 60_000L),
                        bill = ParsedBill(4_200L, Direction.EXPENSE, "星巴克门店", "购物", now + 60_000L, null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                val incomeSameMerchant = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", now + 120_000L),
                        bill = ParsedBill(5_000L, Direction.INCOME, "星巴克门店", "其他", now + 120_000L, null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )

                assertEquals(
                    2,
                    store.countSameMerchantExpenseBills("星巴克门店", excludeId = 0L, targetCategory = "咖啡饮品"),
                )
                assertEquals(
                    1,
                    store.countSameMerchantExpenseBills("星巴克门店", excludeId = expenseA.id, targetCategory = "咖啡饮品"),
                )

                // 1. Save rule without applying to history
                val (rule1, updated0) = store.saveMerchantCategoryRule(
                    merchantName = "星巴克门店",
                    category = "餐饮",
                    applyToHistory = false,
                    nowMs = now + 200_000L,
                )
                assertEquals("星巴克门店", rule1.merchantName)
                assertEquals(0, updated0)
                assertEquals("购物", store.get(expenseB.id)?.bill?.category)

                // 2. Save rule WITH applying to history (using custom category added first) -> both expense bills update
                assertTrue(store.addCategory(net.ankio.ledger.data.CustomCategory("饮品", Direction.EXPENSE)))
                val (rule2, updatedCount) = store.saveMerchantCategoryRule(
                    merchantName = "星巴克门店",
                    category = "饮品",
                    applyToHistory = true,
                    nowMs = now + 300_000L,
                )
                assertEquals(2, updatedCount)
                assertEquals("饮品", rule2.category)
                assertEquals("饮品", store.get(expenseA.id)?.bill?.category)
                assertEquals("饮品", store.get(expenseB.id)?.bill?.category)
                assertEquals("其他", store.get(incomeSameMerchant.id)?.bill?.category)

                // 3. New capture ingest for same merchant auto-applies remembered rule
                val ingested = store.ingest(
                    capture = Capture(Source.OCR, "wechat", "星巴克门店 ¥38.00", now + 400_000L),
                    bill = ParsedBill(3_800L, Direction.EXPENSE, "星巴克门店", "餐饮", now + 400_000L, "ORD-RULE-1", true, "", true),
                )
                assertTrue(ingested is IngestResult.Saved)
                val savedId = (ingested as IngestResult.Saved).record.id
                assertEquals("饮品", store.get(savedId)?.bill?.category)

                // 4. Delete rule
                assertTrue(store.deleteMerchantCategoryRule(rule2.merchantKey))
                assertTrue(store.merchantCategoryRules().isEmpty())
                assertFalse(store.deleteMerchantCategoryRule(rule2.merchantKey))
            }
        } finally {
            context.deleteDatabase(dbName)
        }
    }

    @Test
    fun projectBookBudgetSummaryReportAndAnnualReviewAggregateAcrossMonths() {
        val dbName = "project-annual-${UUID.randomUUID()}.db"
        val bookUid = UUID.randomUUID().toString()
        val jan10 = LocalDate.of(2026, 1, 10).atTime(10, 0).atZone(shanghai).toInstant().toEpochMilli()
        val mar15 = LocalDate.of(2026, 3, 15).atTime(18, 0).atZone(shanghai).toInstant().toEpochMilli()
        try {
            LedgerStore(context, dbName).use { store ->
                store.saveBook(
                    LedgerBook(
                        uid = bookUid,
                        name = "关西旅拍",
                        icon = "travel",
                        sortOrder = 1,
                        createdAt = jan10,
                        updatedAt = jan10,
                        totalBudgetCents = 1_000_000L,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", jan10),
                        bill = ParsedBill(350_000L, Direction.EXPENSE, "航司机票", "交通", jan10, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = bookUid,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", mar15),
                        bill = ParsedBill(450_000L, Direction.EXPENSE, "京都酒店", "旅行", mar15, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = bookUid,
                    ),
                )
                // Default-book record in same year must NOT pollute custom book summary
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", mar15 + 3600_000L),
                        bill = ParsedBill(120_000L, Direction.INCOME, "兼职", "收入", mar15 + 3600_000L, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )

                val allStats = store.bookAllTimeStats()
                val projectStats = allStats[bookUid]
                assertNotNull(projectStats)
                assertEquals(800_000L, projectStats?.expenseCents)
                assertEquals(2, projectStats?.recordCount)

                val report = store.bookSummaryReport(bookUid, zone = shanghai)
                assertEquals(800_000L, report.expenseCents)
                assertEquals(0L, report.incomeCents)
                assertEquals(2, report.expenseCount)
                assertEquals(80.0, report.budgetUsedPct!!, 0.001)
                assertEquals(65, report.spanDays)
                assertEquals(2, report.topCategories.size)
                assertEquals("旅行", report.topCategories[0].name)

                val annualProject = store.annualFinancialReview(
                    year = 2026,
                    nowMs = mar15 + 7_200_000L,
                    zone = shanghai,
                    bookUid = bookUid,
                )
                assertEquals(800_000L, annualProject.expenseCents)
                assertEquals(0L, annualProject.incomeCents)
                assertEquals(2, annualProject.activeMonthsCount)
                assertEquals(3, annualProject.peakMonth)
                assertNull(annualProject.savingsRatePct)
            }
        } finally {
            context.deleteDatabase(dbName)
        }
    }
}
