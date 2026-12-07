package net.ankio.ledger

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.RefundInfo
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.AskLedgerStore
import net.ankio.ledger.data.CustomCategory
import net.ankio.ledger.data.IngestResult
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerInstallments
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.PayeeAliasAndTrialReport
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class AskLedgerIntegrationTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()

    private fun testImage(color: Int): ByteArray {
        val bitmap = Bitmap.createBitmap(64, 120, Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(color)
        Canvas(bitmap).drawText(
            UUID.randomUUID().toString(),
            1f,
            60f,
            Paint().apply {
                this.color = Color.WHITE
                textSize = 8f
            },
        )
        return ByteArrayOutputStream().use { stream ->
            bitmap.compress(Bitmap.CompressFormat.JPEG, 90, stream)
            bitmap.recycle()
            stream.toByteArray()
        }
    }

    @Test
    fun askLedgerStoreQueriesSqliteSub50msAndDrilldownsMatchFingerprints() {
        val dbName = "ask-ledger-int-${UUID.randomUUID()}.db"
        val zone = ZoneId.of("Asia/Shanghai")
        val nowMs = LocalDateTime.of(2026, 11, 24, 21, 0).atZone(zone).toInstant().toEpochMilli()
        val ms = { y: Int, m: Int, d: Int, h: Int, min: Int ->
            LocalDateTime.of(y, m, d, h, min).atZone(zone).toInstant().toEpochMilli()
        }

        try {
            LedgerStore(app, dbName).use { store ->
                val tripBook = store.saveBook(LedgerBook(name = "出差账本", icon = "travel"))
                store.addCategory(CustomCategory(name = "猫主子", direction = Direction.EXPENSE))
                PayeeAliasAndTrialReport.saveAlias(
                    store = store,
                    rawPayee = "上海茶姬餐饮管理有限公司",
                    displayName = "霸王茶姬",
                    applyHistory = false,
                    nowMs = nowMs,
                )

                // Coffee cluster across months + alias + extra book
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.OCR, "com.tencent.mm", "微信", ms(2026, 11, 24, 8, 25)),
                        bill = ParsedBill(1_800L, Direction.EXPENSE, "美团-瑞幸咖啡(科技园店)", "餐饮", ms(2026, 11, 24, 8, 25), null, true, "", true),
                        state = RecordState.POSTED,
                        note = "生椰拿铁",
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.IMAGE, "com.eg.android.AlipayGphone", "支付宝", ms(2026, 10, 18, 15, 0)),
                        bill = ParsedBill(2_200L, Direction.EXPENSE, "上海茶姬餐饮管理有限公司", "餐饮", ms(2026, 10, 18, 15, 0), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 9, 12, 14, 0)),
                        bill = ParsedBill(3_500L, Direction.EXPENSE, "星巴克(机场店)", "餐饮", ms(2026, 9, 12, 14, 0), null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = tripBook.uid,
                        note = "#出差",
                    ),
                )

                // Refunded partial + full refund (ingested via official LedgerStore.ingest flow)
                val partialRes = store.ingest(
                    Capture(Source.OCR, "com.tencent.mm", "已退款30元", ms(2026, 11, 10, 11, 0)),
                    ParsedBill(
                        amountCents = 7_000L,
                        direction = Direction.EXPENSE,
                        merchant = "淘宝旗舰店",
                        category = "购物",
                        occurredAt = ms(2026, 11, 10, 11, 0),
                        transactionId = "TX-PARTIAL-${UUID.randomUUID()}",
                        reliable = true,
                        reason = "",
                        timeExplicit = true,
                        refund = RefundInfo("wechat", 10_000L, 3_000L),
                    ),
                    screenshot = testImage(Color.GREEN),
                )
                assertTrue(partialRes is IngestResult.Saved)

                val fullTx = "TX-FULL-${UUID.randomUUID()}"
                val fullOrigBill = ParsedBill(
                    amountCents = 5_000L,
                    direction = Direction.EXPENSE,
                    merchant = "拼多多全额退",
                    category = "购物",
                    occurredAt = ms(2026, 11, 11, 11, 0),
                    transactionId = fullTx,
                    reliable = true,
                    reason = "",
                    timeExplicit = true,
                )
                assertTrue(
                    store.ingest(
                        Capture(Source.OCR, "com.tencent.mm", "付款", ms(2026, 11, 11, 11, 0)),
                        fullOrigBill,
                        screenshot = testImage(Color.BLUE),
                    ) is IngestResult.Saved,
                )
                assertTrue(
                    store.ingest(
                        Capture(Source.OCR, "com.tencent.mm", "全部退款", ms(2026, 11, 11, 11, 5)),
                        fullOrigBill.copy(amountCents = 0L, refund = RefundInfo("wechat", 5_000L, 5_000L)),
                        screenshot = testImage(Color.CYAN),
                    ) is IngestResult.Saved,
                )

                // Late night (>= 3) & Small <= ¥35 (>= 10) & Weekend vs Rent + Installment
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 11, 20, 23, 20)),
                        bill = ParsedBill(6_800L, Direction.EXPENSE, "美团外卖-烧烤", "餐饮", ms(2026, 11, 20, 23, 20), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 11, 21, 22, 45)),
                        bill = ParsedBill(8_200L, Direction.EXPENSE, "饿了么-炒饭", "餐饮", ms(2026, 11, 21, 22, 45), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 11, 22, 0, 40)),
                        bill = ParsedBill(12_000L, Direction.EXPENSE, "京东夜淘", "购物", ms(2026, 11, 22, 0, 40), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )

                repeat(10) { idx ->
                    val d = 2 + idx
                    store.saveEdited(
                        LedgerRecord(
                            capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 11, d, 13, 15)),
                            bill = ParsedBill(2_100L, Direction.EXPENSE, "便利店小食", "日用", ms(2026, 11, d, 13, 15), null, true, "", true),
                            state = RecordState.POSTED,
                        ),
                    )
                }
                // Subway (must not enter Latte) + Housing rent + Installment principal (must not enter Weekend ratio)
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 11, 3, 8, 30)),
                        bill = ParsedBill(500L, Direction.EXPENSE, "深圳地铁", "交通", ms(2026, 11, 3, 8, 30), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 11, 14, 19, 0)),
                        bill = ParsedBill(55_000L, Direction.EXPENSE, "周末海鲜自助", "餐饮", ms(2026, 11, 14, 19, 0), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 11, 5, 9, 0)),
                        bill = ParsedBill(420_000L, Direction.EXPENSE, "房东", "居住", ms(2026, 11, 5, 9, 0), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                val instRec = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(2026, 11, 9, 10, 0)),
                        bill = ParsedBill(240_000L, Direction.EXPENSE, "旗舰手机", "购物", ms(2026, 11, 9, 10, 0), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                LedgerInstallments.saveInstallment(
                    store = store,
                    recordUid = instRec.uid,
                    periods = 6,
                    feePerPeriodCents = 0L,
                    budgetAmortized = false,
                    nowMs = nowMs,
                    zone = zone,
                )

                // 1. Coffee query on current book vs allBooks + < 50ms latency check
                val warmTimings = listOf(
                    "今天花了多少",
                    "上个月外卖花了多少",
                    "近三个月打车花了多少",
                    "这个月买药花了多少",
                    "待报销账单",
                ).map { q ->
                    AskLedgerStore.executeAsk(
                        store = store,
                        request = JSONObject().put("query", q),
                        nowMs = nowMs,
                        zone = zone,
                    ).getDouble("elapsedMs")
                }
                val askCurrent = AskLedgerStore.executeAsk(
                    store = store,
                    request = JSONObject().put("query", "今年喝咖啡花了多少").put("allBooks", false),
                    nowMs = nowMs,
                    zone = zone,
                )
                assertTrue(askCurrent.getBoolean("ok"))
                assertTrue(askCurrent.getBoolean("isAskStats"))
                assertEquals(2, askCurrent.getJSONObject("summary").getInt("matchedCount"))
                assertEquals(4_000L, askCurrent.getJSONObject("summary").getLong("primaryTotalCents"))
                assertTrue(
                    "Expected elapsedMs < 50.0, got ${askCurrent.getDouble("elapsedMs")} (phase=${askCurrent.optJSONObject("phaseMs")}, warm=$warmTimings)",
                    askCurrent.getDouble("elapsedMs") < 50.0,
                )

                val askAllBooks = AskLedgerStore.executeAsk(
                    store = store,
                    request = JSONObject().put("query", "今年喝咖啡花了多少").put("allBooks", true),
                    nowMs = nowMs,
                    zone = zone,
                )
                assertEquals(3, askAllBooks.getJSONObject("summary").getInt("matchedCount"))
                assertEquals(7_500L, askAllBooks.getJSONObject("summary").getLong("primaryTotalCents"))
                assertEquals("MONTHLY_BARS", askAllBooks.getJSONObject("distribution").getString("mode"))

                // 2. Remove [今年] chip and recompute
                val removedDate = AskLedgerStore.executeAsk(
                    store = store,
                    request = JSONObject()
                        .put("query", "今年喝咖啡花了多少")
                        .put("allBooks", false)
                        .put("removedChips", JSONArray().put("date")),
                    nowMs = nowMs,
                    zone = zone,
                )
                val chips = removedDate.getJSONArray("chips")
                val chipKeys = (0 until chips.length()).map { chips.getJSONObject(it).getString("key") }
                assertFalse("date" in chipKeys)

                // 3. Refunded query includes full refund + partial refund
                val refundRes = AskLedgerStore.executeAsk(
                    store = store,
                    request = JSONObject().put("query", "退过款的账单有哪些").put("allBooks", false),
                    nowMs = nowMs,
                    zone = zone,
                )
                assertEquals(2, refundRes.getJSONObject("summary").getInt("matchedCount"))
                assertEquals(7_000L, refundRes.getJSONObject("summary").getLong("primaryTotalCents"))
                assertEquals(8_000L, refundRes.getJSONObject("summary").getLong("totalRefundedCents"))

                // 4. Habit Fingerprints and exact drill-down parity on real SQLite
                val fps = AskLedgerStore.computeMonthHabitFingerprints(store, "2026-11", nowMs, zone)
                assertEquals(3, fps.length())
                for (i in 0 until fps.length()) {
                    val fp = fps.getJSONObject(i)
                    val drill = AskLedgerStore.executeAsk(
                        store = store,
                        request = JSONObject()
                            .put("query", fp.getString("askQuery"))
                            .put("allBooks", false)
                            .put("presetFilter", fp.getJSONObject("presetFilter")),
                        nowMs = nowMs,
                        zone = zone,
                    )
                    assertEquals(
                        "SQLite drill-down count mismatch for ${fp.getString("kind")}",
                        fp.getInt("count"),
                        drill.getJSONObject("summary").getInt("matchedCount"),
                    )
                    assertEquals(
                        "SQLite drill-down total mismatch for ${fp.getString("kind")}",
                        fp.getLong("totalCents"),
                        drill.getJSONObject("summary").getLong("primaryTotalCents"),
                    )
                    assertTrue(
                        "Expected drill elapsedMs < 50.0, got ${drill.getDouble("elapsedMs")} (phase=${drill.optJSONObject("phaseMs")})",
                        drill.getDouble("elapsedMs") < 50.0,
                    )
                }
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }
}
