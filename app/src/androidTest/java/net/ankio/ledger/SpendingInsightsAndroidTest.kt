package net.ankio.ledger

import android.graphics.Bitmap
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.DenoiseFilterMode
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.RefundInfo
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.IngestResult
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.PayeeAliasAndTrialReport
import net.ankio.ledger.ui.LedgerWebBridge
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.theme.AppAppearance
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class SpendingInsightsAndroidTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()
    private val zone: ZoneId = ZoneId.systemDefault()

    private fun ms(ym: YearMonth, day: Int, hour: Int = 12, minute: Int = 0): Long {
        val safeDay = day.coerceIn(1, ym.lengthOfMonth())
        return LocalDateTime.of(ym.year, ym.monthValue, safeDay, hour, minute)
            .atZone(zone)
            .toInstant()
            .toEpochMilli()
    }

    private fun saveShot(scenario: ActivityScenario<MainActivity>, web: WebUiProbe, name: String) {
        awaitWeb(
            web,
            """(() => {
                const s = document.querySelector('#sheet');
                if (s && s.open) {
                    if (s._morph || s.classList.contains('fluid-pending') || s.classList.contains('sheet-entering') || s.classList.contains('sheet-animating') || s.classList.contains('sheet-closing')) return false;
                    if (parseFloat(getComputedStyle(s).opacity || '0') < 0.99) return false;
                    if (parseFloat(getComputedStyle(s, '::backdrop').opacity || '0') < 0.99) return false;
                    if (s.getBoundingClientRect().height < 120) return false;
                }
                return [...document.getAnimations()].every(a => {
                    if (a.playState !== 'running') return true;
                    const t = a.effect?.getComputedTiming?.() || a.effect?.getTiming?.();
                    return t?.iterations === Infinity;
                });
            })()""",
        )
        web.run(
            """window.__shotReady = false;
               requestAnimationFrame(() => requestAnimationFrame(() => {
                   void document.body.offsetHeight;
                   const s = document.querySelector('#sheet');
                   if (s && s.open) void s.getBoundingClientRect();
                   window.__shotReady = true;
               }));""",
        )
        awaitWeb(web, "window.__shotReady === true")
        scenario.onActivity { act ->
            act.webView.invalidate()
            act.webView.postInvalidateOnAnimation()
            act.window.decorView.postInvalidateOnAnimation()
        }
        web.run("window.__shotFlushed = false; requestAnimationFrame(() => { window.__shotFlushed = true; });")
        awaitWeb(web, "window.__shotFlushed === true")
        val dir = File(app.externalCacheDir ?: app.cacheDir, "ui-review").apply { mkdirs() }
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        automation.waitForIdle(250, 3_000)
        SystemClock.sleep(450)
        val bmp = automation.takeScreenshot() ?: return
        try {
            File(dir, name).outputStream().use { out ->
                bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
            }
        } finally {
            bmp.recycle()
        }
    }

    private fun awaitWeb(web: WebUiProbe, condition: String, timeoutMs: Long = 20_000L) {
        val deadline = SystemClock.elapsedRealtime() + timeoutMs
        while (SystemClock.elapsedRealtime() < deadline) {
            val rem = (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(1_500L)
            val ok = runCatching { web.value("Boolean($condition)", rem) == "true" }.getOrDefault(false)
            if (ok) return
            SystemClock.sleep(60)
        }
        throw IllegalStateException("WebView condition timed out: $condition")
    }

    private fun elementScreenBox(
        scenario: ActivityScenario<MainActivity>,
        web: WebUiProbe,
        selector: String,
    ): FloatArray {
        val rectJson = JSONObject(
            web.text(
                """JSON.stringify((() => {
                    const el = document.querySelector('$selector');
                    el.scrollIntoView({ block: 'center', inline: 'nearest' });
                    const r = el.getBoundingClientRect();
                    return { left: r.left, top: r.top, width: r.width, height: r.height, vw: window.innerWidth };
                })())""",
            ),
        )
        SystemClock.sleep(120)
        val loc = IntArray(2)
        var wvWidth = 0
        scenario.onActivity { act ->
            act.webView.getLocationOnScreen(loc)
            wvWidth = act.webView.width
        }
        val scale = wvWidth.toFloat() / rectJson.getDouble("vw").toFloat().coerceAtLeast(1f)
        return floatArrayOf(
            loc[0] + rectJson.getDouble("left").toFloat() * scale,
            loc[1] + rectJson.getDouble("top").toFloat() * scale,
            rectJson.getDouble("width").toFloat() * scale,
            rectJson.getDouble("height").toFloat() * scale,
        )
    }

    private fun tapElement(
        scenario: ActivityScenario<MainActivity>,
        web: WebUiProbe,
        selector: String,
    ) {
        val box = elementScreenBox(scenario, web, selector)
        val cx = box[0] + box[2] * 0.5f
        val cy = box[1] + box[3] * 0.5f
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        val downTime = SystemClock.uptimeMillis()
        fun send(action: Int, eventTime: Long) {
            val ev = MotionEvent.obtain(downTime, eventTime, action, cx, cy, 0).apply {
                source = InputDevice.SOURCE_TOUCHSCREEN
            }
            automation.injectInputEvent(ev, true)
            ev.recycle()
        }
        send(MotionEvent.ACTION_DOWN, downTime)
        SystemClock.sleep(45)
        send(MotionEvent.ACTION_UP, downTime + 45L)
        SystemClock.sleep(120)
    }

    private fun swipeHorizontalOnElement(
        scenario: ActivityScenario<MainActivity>,
        web: WebUiProbe,
        selector: String,
        steps: Int = 8,
    ) {
        val box = elementScreenBox(scenario, web, selector)
        val startX = box[0] + box[2] * 0.14f
        val endX = box[0] + box[2] * 0.84f
        val y = box[1] + box[3] * 0.55f

        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        val downTime = SystemClock.uptimeMillis()
        fun send(action: Int, x: Float, eventTime: Long) {
            val ev = MotionEvent.obtain(downTime, eventTime, action, x, y, 0).apply {
                source = InputDevice.SOURCE_TOUCHSCREEN
            }
            automation.injectInputEvent(ev, true)
            ev.recycle()
        }
        send(MotionEvent.ACTION_DOWN, startX, downTime)
        for (i in 1..steps) {
            val t = downTime + i * 24L
            val x = startX + (endX - startX) * (i.toFloat() / steps.toFloat())
            send(MotionEvent.ACTION_MOVE, x, t)
            SystemClock.sleep(24)
        }
        send(MotionEvent.ACTION_UP, endX, downTime + (steps + 1) * 24L)
        SystemClock.sleep(180)
    }

    @Test
    fun sqliteStoreAggregatesAliasesPartialRefundsDenoiseAndMultiBookIsolation() {
        val dbName = "insights-store-${UUID.randomUUID()}.db"
        val curYm = YearMonth.of(2026, 11)
        val prevYm = curYm.minusMonths(1)

        try {
            LedgerStore(app, dbName).use { store ->
                val tripBook = store.saveBook(LedgerBook(name = "旅行账本", icon = "travel"))
                PayeeAliasAndTrialReport.saveAlias(
                    store = store,
                    rawPayee = "上海茶姬餐饮管理有限公司",
                    displayName = "霸王茶姬",
                    applyHistory = false,
                    nowMs = ms(curYm, 1),
                )

                // Current book bills for 霸王茶姬: channel-prefixed alias + branch + partial refund + full refund (excluded)
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.OCR, "com.eg.android.AlipayGphone", "支付宝", ms(curYm, 3, 10)),
                        bill = ParsedBill(2_200L, Direction.EXPENSE, "支付宝 - 上海茶姬餐饮管理有限公司", "餐饮", ms(curYm, 3, 10), null, true, "", true),
                        state = RecordState.POSTED,
                        note = "#下午茶",
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(curYm, 5, 14)),
                        bill = ParsedBill(1_800L, Direction.EXPENSE, "霸王茶姬(万象城店)", "餐饮", ms(curYm, 5, 14), null, true, "", true),
                        state = RecordState.POSTED,
                        note = "#下午茶 #聚餐",
                    ),
                )
                // Partial refund: 30.00 -> refund 10.00 -> net 20.00 (2000 cents)
                val partialOrig = ParsedBill(
                    amountCents = 3_000L,
                    direction = Direction.EXPENSE,
                    merchant = "霸王茶姬(科技园店)",
                    category = "餐饮",
                    occurredAt = ms(curYm, 7, 15),
                    transactionId = "TX-PARTIAL-${UUID.randomUUID()}",
                    reliable = true,
                    reason = "",
                    timeExplicit = true,
                )
                assertTrue(store.ingest(Capture(Source.OCR, "com.tencent.mm", "付款", ms(curYm, 7, 15)), partialOrig) is IngestResult.Saved)
                assertTrue(
                    store.ingest(
                        Capture(Source.OCR, "com.tencent.mm", "部分退款", ms(curYm, 7, 16)),
                        partialOrig.copy(amountCents = 2_000L, refund = RefundInfo("wechat", 3_000L, 1_000L)),
                    ) is IngestResult.Saved,
                )
                // Full refund (net 0) must be excluded from profile and stats
                val fullOrig = ParsedBill(
                    amountCents = 2_800L,
                    direction = Direction.EXPENSE,
                    merchant = "霸王茶姬(机场店)",
                    category = "餐饮",
                    occurredAt = ms(curYm, 8, 12),
                    transactionId = "TX-FULL-${UUID.randomUUID()}",
                    reliable = true,
                    reason = "",
                    timeExplicit = true,
                )
                assertTrue(store.ingest(Capture(Source.OCR, "com.tencent.mm", "付款", ms(curYm, 8, 12)), fullOrig) is IngestResult.Saved)
                assertTrue(
                    store.ingest(
                        Capture(Source.OCR, "com.tencent.mm", "全额退款", ms(curYm, 8, 13)),
                        fullOrig.copy(amountCents = 0L, refund = RefundInfo("wechat", 2_800L, 2_800L)),
                    ) is IngestResult.Saved,
                )
                // Different book record for same brand
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(curYm, 9, 9)),
                        bill = ParsedBill(2_600L, Direction.EXPENSE, "霸王茶姬(出差店)", "餐饮", ms(curYm, 9, 9), null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = tripBook.uid,
                    ),
                )

                // Shopping attribution + large/budget-excluded bills for denoise
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(prevYm, 10, 12)),
                        bill = ParsedBill(50_000L, Direction.EXPENSE, "山姆会员商店", "购物", ms(prevYm, 10, 12), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(curYm, 10, 18)),
                        bill = ParsedBill(80_000L, Direction.EXPENSE, "山姆会员商店(福田店)", "购物", ms(curYm, 10, 18), null, true, "", true),
                        state = RecordState.POSTED,
                        note = "#聚餐",
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(curYm, 11, 10)),
                        bill = ParsedBill(150_000L, Direction.EXPENSE, "果粉体验店", "数码", ms(curYm, 11, 10), null, true, "", true),
                        state = RecordState.POSTED,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", ms(curYm, 12, 10)),
                        bill = ParsedBill(30_000L, Direction.EXPENSE, "鲜花工坊", "人情", ms(curYm, 12, 10), null, true, "", true),
                        state = RecordState.POSTED,
                        excludeFromBudget = true,
                    ),
                )

                // 1. Merchant Profile (current book vs all books)
                val currentProfile = store.merchantProfile(
                    merchant = "支付宝 - 上海茶姬餐饮管理有限公司",
                    scope = "current",
                    direction = Direction.EXPENSE,
                    asOfMonth = curYm,
                    zone = zone,
                )
                assertTrue(currentProfile.getBoolean("ok"))
                assertEquals("霸王茶姬", currentProfile.getString("merchantName"))
                assertEquals(3, currentProfile.getInt("visitCount"))
                assertEquals(6_000L, currentProfile.getLong("totalNetCents"))
                assertEquals(2_000L, currentProfile.getLong("avgNetCents"))
                assertEquals(100.0, currentProfile.getDouble("categorySharePct"), 0.01)

                val allBooksProfile = store.merchantProfile(
                    merchant = "霸王茶姬",
                    scope = "all",
                    direction = Direction.EXPENSE,
                    asOfMonth = curYm,
                    zone = zone,
                )
                assertEquals(4, allBooksProfile.getInt("visitCount"))
                assertEquals(8_600L, allBooksProfile.getLong("totalNetCents"))

                // 2. Stats Insights + Denoise + Attribution + #Tags
                val statsOff = store.statsInsights(period = curYm.toString(), denoiseMode = DenoiseFilterMode.OFF, zone = zone)
                assertEquals(266_000L, statsOff.getJSONObject("totals").getLong("expense"))
                val expCats = statsOff.getJSONObject("categories").getJSONArray("expense")
                val shopping = (0 until expCats.length()).map { expCats.getJSONObject(it) }.first { it.getString("name") == "购物" }
                assertTrue(shopping.getJSONObject("attribution").getString("summaryText").contains("山姆"))

                val statsDenoised = store.statsInsights(period = curYm.toString(), denoiseMode = DenoiseFilterMode.THRESHOLD_1000, zone = zone)
                assertEquals(2, statsDenoised.getJSONObject("denoise").getInt("hiddenExpenseCount"))
                assertEquals(180_000L, statsDenoised.getJSONObject("denoise").getLong("hiddenExpenseCents"))
                assertEquals(86_000L, statsDenoised.getJSONObject("totals").getLong("expense"))

                // 3. Tag drill-down
                val tagRecords = store.statsDimensionRecords(
                    period = curYm.toString(),
                    direction = Direction.EXPENSE,
                    dimension = "tag",
                    key = "聚餐",
                    denoiseMode = DenoiseFilterMode.OFF,
                    zone = zone,
                )
                assertEquals(2, tagRecords.getInt("totalCount"))
                assertEquals(81_800L, tagRecords.getLong("totalAmountCents"))
                assertEquals(2, tagRecords.getInt("categoryCount"))

                // 4. Bulk recategorize preserves amounts & excludes deleted/other books
                val recat = store.recategorizeMerchantBills(
                    merchant = "霸王茶姬",
                    scope = "current",
                    direction = Direction.EXPENSE,
                    targetCategory = "日用",
                    rememberRule = false,
                )
                assertEquals(3, recat.getInt("matchedCount"))
                assertEquals(3, recat.getInt("updatedCount"))
                val afterRecat = store.merchantProfile(merchant = "霸王茶姬", scope = "current", asOfMonth = curYm, zone = zone)
                assertEquals("日用", afterRecat.getString("primaryCategory"))
                assertEquals(6_000L, afterRecat.getLong("totalNetCents"))
            }
        } finally {
            app.deleteDatabase(dbName)
        }
    }

    @Test
    fun realWebViewScenariosAcross393dpAnd320dpViewports() {
        val originalAppearance = AppAppearance.current(app).id
        val previousActiveBook = app.store.activeBookUid()
        var tempBookUid: String? = null
        val createdRecordIds = ArrayList<Long>()
        val createdAliases = ArrayList<String>()

        val today = LocalDate.now(zone)
        val curYm = YearMonth.from(today)
        val prevYm = curYm.minusMonths(1)
        val daySafe = minOf(today.dayOfMonth, curYm.lengthOfMonth())

        try {
            AppAppearance.select(app, "theme-2")
            app.store.books().filter { it.name.startsWith("洞察验收") }.forEach { stale ->
                app.store.recordsForBook(stale.uid).forEach { runCatching { app.store.delete(it.id) } }
                runCatching { app.store.deleteBook(stale.uid) }
            }
            val tempBook = app.store.saveBook(LedgerBook(name = "洞察验收账本", icon = "daily"))
            tempBookUid = tempBook.uid
            app.store.setActiveBookUid(tempBook.uid)

            PayeeAliasAndTrialReport.saveAlias(app.store, "Emu测试咖啡有限公司", "瑞幸咖啡", applyHistory = false, nowMs = ms(curYm, 1))
            createdAliases.add("Emu测试咖啡有限公司")

            val d1 = daySafe
            val d2 = maxOf(1, daySafe - 1)
            val d3 = maxOf(1, daySafe - 2)
            val d4 = maxOf(1, daySafe - 3)
            val seedSpecs = listOf(
                Triple("美团外卖-瑞幸咖啡(科技园店)", "餐饮", 1_800L) to Pair(ms(curYm, d1, 22, 10), "生椰拿铁 #咖啡"),
                Triple("支付宝 - Emu测试咖啡有限公司", "餐饮", 1_900L) to Pair(ms(curYm, d2, 14, 15), "标准美式 #咖啡 #下午茶"),
                Triple("luckin coffee 瑞幸咖啡(高新店)", "餐饮", 1_600L) to Pair(ms(curYm, d3, 10, 5), "早C #咖啡"),
                Triple("山姆会员商店(福田店)", "购物", 72_000L) to Pair(ms(curYm, d2, 18, 30), "家庭囤货 #聚餐"),
                Triple("美团外卖-生鲜超市", "购物", 46_000L) to Pair(ms(curYm, d3, 19, 20), "火锅食材 #聚餐"),
                Triple("果粉数码体验店", "数码", 129_900L) to Pair(ms(curYm, d4, 16, 40), "无线耳机"),
                Triple("城央寓所公寓", "住房", 280_000L) to Pair(ms(curYm, 1, 10, 0), "季度物业"),
                Triple("山姆会员商店", "购物", 50_000L) to Pair(ms(prevYm, 12, 17, 0), "上月采购"),
                Triple("美团优选", "购物", 30_000L) to Pair(ms(prevYm, 15, 12, 0), "上月日用"),
            )

            for ((meta, timeAndNote) in seedSpecs) {
                val (merchant, cat, cents) = meta
                val (atMs, note) = timeAndNote
                val saved = app.store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "手动", atMs),
                        bill = ParsedBill(cents, Direction.EXPENSE, merchant, cat, atMs, null, true, "", true),
                        state = RecordState.POSTED,
                        note = note,
                        bookUid = tempBook.uid,
                    ),
                )
                createdRecordIds.add(saved.id)
            }
            app.changed()

            val firstCoffeeId = createdRecordIds.first()
            val widthDp = app.resources.configuration.screenWidthDp
            val tagPrefix = if (widthDp <= 340) "320" else "393"

            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                val web = WebUiProbe(scenario)
                SystemClock.sleep(500)
                awaitWeb(web, "window.LedgerUI && document.readyState==='complete' && document.querySelector('#month h1')", 25_000L)
                web.run(
                    """localStorage.setItem('ledger.firstUse.completed', '1');
                       const fu = document.getElementById('first-use');
                       if (fu && fu.open) { fu.close(); fu.replaceChildren(); }""",
                )
                web.run("month='${curYm}'; refresh(true); go('ledger');")
                awaitWeb(web, "document.querySelector('#ledger').classList.contains('mobile-active') && document.querySelector('[data-record=\"$firstCoffeeId\"]')")

                // 1. Open bill -> 本店档案 › -> Merchant Profile Sheet
                web.run("document.querySelector('[data-record=\"$firstCoffeeId\"]').click()")
                awaitWeb(web, "!document.querySelector('#record-panel').hidden && !document.querySelector('#record-panel')._morph && document.querySelector('[data-open-merchant-profile]')")
                tapElement(scenario, web, "[data-open-merchant-profile]")
                awaitWeb(
                    web,
                    """(() => {
                        const s = document.querySelector('#sheet');
                        return Boolean(s && s.open && !s.classList.contains('sheet-entering') && !s.classList.contains('sheet-animating') && parseFloat(getComputedStyle(s).opacity || '0') >= 0.99 && document.querySelector('.mp-sheet-body') && document.querySelectorAll('.mp-kpi-card strong').length === 4);
                    })()""",
                )
                assertTrue(
                    "Merchant Profile must not overflow horizontally",
                    web.value("document.documentElement.scrollWidth <= window.innerWidth") == "true",
                )
                assertTrue(
                    "Merchant Profile sticky footer CTA must fit inside sheet and viewport",
                    web.value(
                        """(() => {
                            const s = document.querySelector('#sheet');
                            const cta = document.querySelector('#mp-open-recat');
                            if (!s || !cta) return false;
                            const sr = s.getBoundingClientRect();
                            const cr = cta.getBoundingClientRect();
                            return cr.height >= 40 && cr.top >= sr.top && cr.bottom <= sr.bottom + 1 && cr.bottom <= window.innerHeight + 1;
                        })()""",
                    ) == "true",
                )
                saveShot(scenario, web, "emu-${tagPrefix}-merchant-profile.png")

                // Close sheet & record detail, go to Stats
                web.run("closeSheet(false); closeRecordPanel(true); go('stats');")
                awaitWeb(web, "document.querySelector('#stats').classList.contains('mobile-active') && !document.querySelector('#stats-data').hidden")
                assertTrue(
                    "Stats screen must not overflow horizontally",
                    web.value("document.documentElement.scrollWidth <= window.innerWidth") == "true",
                )
                awaitWeb(web, "document.querySelector('.stats-rank-attribution') !== null")
                saveShot(scenario, web, "emu-${tagPrefix}-stats-category.png")

                // 2. Real finger swipe across Stats 6M trend bars & Annual 12M single-row bars
                swipeHorizontalOnElement(scenario, web, "#stats-trend .stats-trend-grid", steps = 7)
                awaitWeb(web, "!document.querySelector('#stats-trend .stats-trend-guide').hidden && !document.querySelector('#stats-trend .stats-trend-callout').hidden")
                saveShot(scenario, web, "emu-${tagPrefix}-stats-scrub.png")
                web.run("document.querySelector('#stats-total').click()")
                awaitWeb(web, "document.querySelector('#stats-trend .stats-trend-guide').hidden")

                web.run("document.querySelector('[data-stats-period=\"year\"]').click()")
                awaitWeb(web, "document.querySelectorAll('#stats-trend .stats-trend-point').length === 12")
                swipeHorizontalOnElement(scenario, web, "#stats-trend .stats-trend-grid", steps = 10)
                awaitWeb(web, "!document.querySelector('#stats-trend .stats-trend-guide').hidden && !document.querySelector('#stats-trend .stats-trend-callout').hidden")
                saveShot(scenario, web, "emu-${tagPrefix}-stats-annual-scrub.png")
                web.run("document.querySelector('#stats-total').click(); document.querySelector('[data-stats-period=\"month\"]').click()")
                awaitWeb(web, "document.querySelectorAll('#stats-trend .stats-trend-point').length === 6")

                // 3. Denoise toggle on
                web.run("localStorage.removeItem('ledger.stats.denoise.v1'); document.querySelector('#stats-denoise-toggle').click()")
                awaitWeb(web, "!document.querySelector('#stats-denoise-hint').hidden && document.querySelector('#stats-denoise-hint').textContent.includes('已临时隐藏')")
                saveShot(scenario, web, "emu-${tagPrefix}-stats-denoise.png")
                web.run("document.querySelector('#stats-denoise-toggle').click()")
                awaitWeb(web, "document.querySelector('#stats-denoise-hint').hidden")

                // 4. 3D switch -> #标签 -> drawer -> 按商户 (按频次)
                web.run("document.querySelector('[data-rank-dim=\"tag\"]').click()")
                awaitWeb(web, "document.querySelector('[data-ranking-tag=\"聚餐\"]') !== null")
                tapElement(scenario, web, "[data-ranking-tag=\"聚餐\"]")
                awaitWeb(
                    web,
                    """(() => {
                        const s = document.querySelector('#sheet');
                        return Boolean(s && s.open && !s.classList.contains('sheet-entering') && !s.classList.contains('sheet-animating') && parseFloat(getComputedStyle(s).opacity || '0') >= 0.99 && document.querySelector('#sheet[open] [data-category-record]'));
                    })()""",
                )
                saveShot(scenario, web, "emu-${tagPrefix}-tag-drawer.png")
                web.run("closeSheet(false); document.querySelector('[data-rank-dim=\"merchant\"]').click()")
                awaitWeb(web, "document.querySelector('[data-merchant-sort=\"count\"]') !== null")
                web.run("document.querySelector('[data-merchant-sort=\"count\"]').click()")
                awaitWeb(web, "document.querySelector('[data-ranking-merchant=\"瑞幸咖啡\"]') !== null")
                saveShot(scenario, web, "emu-${tagPrefix}-stats-merchants.png")

                // 5. #trend daily bar chart real finger swipe
                web.run("go('trend')")
                awaitWeb(web, "document.querySelector('#trend').classList.contains('mobile-active') && document.querySelectorAll('#trend-month-bars [data-month-day]').length > 0")
                swipeHorizontalOnElement(scenario, web, "#trend-month-bars", steps = 7)
                awaitWeb(web, "!document.querySelector('#trend-scrub-line').hidden && document.querySelector('#trend-month-metrics').textContent.includes('较前一日')")
                saveShot(scenario, web, "emu-${tagPrefix}-trend-scrub.png")

                // 6. #expense-category chart real finger swipe
                web.run("openExpenseCategory('餐饮')")
                awaitWeb(web, "document.querySelector('#expense-category').classList.contains('mobile-active') && document.querySelector('#expense-category-chart')")
                swipeHorizontalOnElement(scenario, web, "#expense-category-chart", steps = 6)
                awaitWeb(web, "!document.querySelector('#expense-category-callout').hidden")
                saveShot(scenario, web, "emu-${tagPrefix}-expense-category-scrub.png")
                assertTrue(
                    "Expense-category screen must not overflow horizontally",
                    web.value("document.documentElement.scrollWidth <= window.innerWidth") == "true",
                )
            }
        } finally {
            createdRecordIds.forEach { runCatching { app.store.delete(it) } }
            createdAliases.forEach { runCatching { PayeeAliasAndTrialReport.deleteAlias(app.store, it) } }
            app.store.setActiveBookUid(previousActiveBook)
            tempBookUid?.let { uid -> runCatching { app.store.deleteBook(uid) } }
            AppAppearance.select(app, originalAppearance)
            app.changed()
        }
    }
}
