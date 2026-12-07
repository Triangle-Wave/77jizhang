package net.ankio.ledger

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Typeface
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.BudgetAlertEvaluator
import net.ankio.ledger.data.BudgetAlertNotifier
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerCsvExport
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.SavingsReminders
import net.ankio.ledger.ui.LedgerWebBridge
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.widget.BudgetAppWidgetProvider
import net.ankio.ledger.ui.widget.CompactRecordAppWidgetProvider
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.File
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class OpsBatchBookAndCompactWidgetFlowTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()

    @Test
    fun compactAndBudgetWidgetsSynchronizedStatesAndBudgetAlertWatermarks() {
        val dbName = "widget-016-${UUID.randomUUID()}.db"
        val shanghai = ZoneId.of("Asia/Shanghai")
        val nowMs = System.currentTimeMillis()
        val ym = YearMonth.now(shanghai)
        val monthKey = ym.toString()
        val alertPrefs = app.getSharedPreferences(BudgetAlertEvaluator.PREFS_NAME, Context.MODE_PRIVATE)

        // Verify strict HTTPS download URL guard on MainActivity
        assertNull(MainActivity.parseSafeHttpsDownloadUri(""))
        assertNull(MainActivity.parseSafeHttpsDownloadUri("http://releases.huiming.app/app.apk"))
        assertNull(MainActivity.parseSafeHttpsDownloadUri("javascript:alert(1)"))
        assertNull(MainActivity.parseSafeHttpsDownloadUri("file:///sdcard/app.apk"))
        assertNull(MainActivity.parseSafeHttpsDownloadUri("https://releases.huiming.app/bad url.apk"))
        val validUri = MainActivity.parseSafeHttpsDownloadUri("https://releases.huiming.app/android/77ledger-0.6.0-v6.apk")
        assertNotNull(validUri)
        assertEquals("https", validUri?.scheme)

        try {
            LedgerStore(app, dbName).use { store ->
                // 1. 0-expense state on 2x2 CompactRecordAppWidgetProvider
                val zeroCompactState = CompactRecordAppWidgetProvider.readFromStore(store, nowMs, shanghai)
                assertEquals(LedgerBook.DEFAULT_NAME, zeroCompactState.bookName)
                assertEquals("今日", zeroCompactState.todayTag)
                assertEquals("¥0.00", zeroCompactState.amountText)
                assertEquals("今日暂无支出", zeroCompactState.countText)
                assertFalse(zeroCompactState.hasExpenseToday)

                // 2. Configure monthly budget (¥1,000.00, warn_at_80 = true) and verify 80% / 100% watermark + self-healing
                LedgerPlans(store, null).setBudget(
                    monthKey,
                    100_000L,
                    LedgerPlans.BudgetSettings(carryForward = false, warnAt80 = true, limits = emptyMap()),
                )

                val bill1 = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs),
                        bill = ParsedBill(84_000L, Direction.EXPENSE, "生鲜超市采购", "餐饮", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )
                assertTrue(bill1.id > 0L)

                val k80 = BudgetAlertEvaluator.watermarkKey(dbName, null, monthKey, 80)
                val k100 = BudgetAlertEvaluator.watermarkKey(dbName, null, monthKey, 100)
                val pure80 = BudgetAlertEvaluator.evaluate(
                    net.ankio.ledger.data.BudgetAlertInput(
                        dbName = dbName,
                        bookUid = null,
                        bookName = LedgerBook.DEFAULT_NAME,
                        month = monthKey,
                        monthNumber = ym.monthValue,
                        budgetCents = 100_000L,
                        warnAt80 = true,
                        monthExpenseCents = 84_000L,
                        notified80 = false,
                        notified100 = false,
                        notificationsAllowed = true,
                        allowTriggerNotification = true,
                    ),
                )
                assertTrue(pure80.shouldNotify)
                assertEquals(80, pure80.level)
                assertTrue(pure80.message.orEmpty().contains("84%"))
                assertTrue(pure80.message.orEmpty().contains("¥160.00"))

                // Seed watermark as notified, then raise budget to ¥2,000.00 -> ratio drops to 42% (< 80%) -> watermark self-clears!
                alertPrefs.edit().putBoolean(k80, true).commit()
                LedgerPlans(store, null).setBudget(monthKey, 200_000L)
                BudgetAlertNotifier.reconcileBook(app, store, null, monthKey, nowMs, shanghai)
                assertFalse(
                    "Raising budget so ratio < 80% must clear :80 watermark",
                    alertPrefs.getBoolean(k80, false),
                )

                // Add second bill pushing total to ¥2,120.00 (>= 100% of ¥2,000.00), seed :100, then softDelete -> :100 self-clears!
                val bill2 = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs),
                        bill = ParsedBill(128_000L, Direction.EXPENSE, "家电添置", "日用", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )
                alertPrefs.edit().putBoolean(k80, true).putBoolean(k100, true).commit()
                assertTrue(store.softDelete(bill2.id, nowMs))
                assertFalse(
                    "Deleting bill so ratio drops from 106% to 42% must clear :100 watermark",
                    alertPrefs.getBoolean(k100, false),
                )
                assertFalse(
                    "Deleting bill so ratio drops from 106% to 42% must also clear :80 watermark",
                    alertPrefs.getBoolean(k80, false),
                )
                assertTrue(store.undoDelete(bill2.id, nowMs + 100))

                val multiDefaultCompact = CompactRecordAppWidgetProvider.readFromStore(store, nowMs, shanghai)
                assertEquals("日常账本", multiDefaultCompact.bookName)
                assertEquals("¥2,120.00", multiDefaultCompact.amountText)
                assertEquals("今日 2 笔", multiDefaultCompact.countText)
                assertTrue(multiDefaultCompact.hasExpenseToday)

                // 3. Switch to custom book and verify synchronized 2x2 + 4x2 widget states
                val travelBook = store.saveBook(
                    LedgerBook(
                        uid = UUID.randomUUID().toString(),
                        name = "北海道冬日旅行",
                        icon = "travel",
                        sortOrder = 1,
                        createdAt = nowMs,
                        updatedAt = nowMs,
                    ),
                )
                store.setActiveBookUid(travelBook.uid)
                LedgerPlans(store, travelBook.uid).setBudget(monthKey, 500_000L)
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs),
                        bill = ParsedBill(36_800L, Direction.EXPENSE, "札幌拉面", "餐饮", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = travelBook.uid,
                    ),
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs),
                        bill = ParsedBill(91_200L, Direction.EXPENSE, "JR周游券", "交通", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = travelBook.uid,
                    ),
                )

                val customCompact = CompactRecordAppWidgetProvider.readFromStore(store, nowMs, shanghai)
                val customBudget4x2 = BudgetAppWidgetProvider.readFromStore(store, nowMs, shanghai)
                assertEquals("北海道冬日旅行", customCompact.bookName)
                assertEquals("¥1,280.00", customCompact.amountText)
                assertEquals("今日 2 笔", customCompact.countText)
                assertEquals("北海道冬日旅行", customBudget4x2.bookName)
                assertEquals("本月剩余可花 ￥3,720.00", customBudget4x2.headlineText)

                // Verify intent screen targets
                val homeIntent = BudgetAppWidgetProvider.buildOpenScreenIntent(app, BudgetAppWidgetProvider.SCREEN_HOME)
                assertEquals("home", homeIntent.getStringExtra(SavingsReminders.OPEN_SCREEN))
                val quickManualIntent = BudgetAppWidgetProvider.buildOpenScreenIntent(app, BudgetAppWidgetProvider.SCREEN_QUICK_MANUAL)
                assertEquals("quick-manual", quickManualIntent.getStringExtra(SavingsReminders.OPEN_SCREEN))

                // Render real RemoteViews sheet showing 2x2 (0-bill + multi-bill) side-by-side and synchronized 4x2 below
                InstrumentationRegistry.getInstrumentation().runOnMainSync {
                    val density = app.resources.displayMetrics.density
                    fun dp(v: Int): Int = TypedValue.applyDimension(
                        TypedValue.COMPLEX_UNIT_DIP,
                        v.toFloat(),
                        app.resources.displayMetrics,
                    ).toInt()

                    val root = LinearLayout(app).apply {
                        orientation = LinearLayout.VERTICAL
                        setBackgroundColor(Color.parseColor("#EAE6DF"))
                        setPadding(dp(20), dp(24), dp(20), dp(24))
                    }

                    fun addCaption(text: String) {
                        root.addView(
                            TextView(app).apply {
                                this.text = text
                                setTextColor(Color.parseColor("#57534E"))
                                textSize = 13f
                                typeface = Typeface.DEFAULT_BOLD
                                setPadding(dp(4), dp(6), dp(4), dp(8))
                            },
                        )
                    }

                    addCaption("2×2 今日速记小组件（左：0 笔空状态 · 右：自定义账本多笔支出）")
                    val row2x2 = LinearLayout(app).apply {
                        orientation = LinearLayout.HORIZONTAL
                        gravity = Gravity.CENTER_VERTICAL
                    }

                    val hostZero = FrameLayout(app)
                    val viewZero = CompactRecordAppWidgetProvider.buildRemoteViews(app, zeroCompactState).apply(app, hostZero)
                    hostZero.addView(viewZero, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(142)))

                    val hostCustom = FrameLayout(app)
                    val viewCustom = CompactRecordAppWidgetProvider.buildRemoteViews(app, customCompact).apply(app, hostCustom)
                    hostCustom.addView(viewCustom, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(142)))

                    row2x2.addView(hostZero, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                    row2x2.addView(FrameLayout(app), LinearLayout.LayoutParams(dp(12), dp(1)))
                    row2x2.addView(hostCustom, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                    root.addView(
                        row2x2,
                        LinearLayout.LayoutParams(
                            LinearLayout.LayoutParams.MATCH_PARENT,
                            LinearLayout.LayoutParams.WRAP_CONTENT,
                        ).apply { bottomMargin = dp(18) },
                    )

                    assertNotNull(viewZero.findViewById<ImageView>(R.id.compact_widget_canvas).drawable)
                    val zeroDesc = viewZero.findViewById<View>(R.id.compact_widget_body_hit).contentDescription.toString()
                    assertTrue(zeroDesc.contains("日常账本"))
                    assertTrue(zeroDesc.contains("今日暂无支出"))
                    assertEquals("快速记一笔", viewZero.findViewById<View>(R.id.compact_widget_btn_manual).contentDescription.toString())

                    assertNotNull(viewCustom.findViewById<ImageView>(R.id.compact_widget_canvas).drawable)
                    val customDesc = viewCustom.findViewById<View>(R.id.compact_widget_body_hit).contentDescription.toString()
                    assertTrue(customDesc.contains("北海道冬日旅行"))
                    assertTrue(customDesc.contains("今日安心花"))
                    assertTrue(customDesc.contains("2笔"))

                    addCaption("4×2 预算与快捷记账小组件（同账本联动刷新状态）")
                    val host4x2 = FrameLayout(app)
                    val view4x2 = BudgetAppWidgetProvider.buildRemoteViews(app, customBudget4x2).apply(app, host4x2)
                    host4x2.addView(view4x2, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, dp(148)))
                    root.addView(host4x2, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

                    assertNotNull(view4x2.findViewById<ImageView>(R.id.widget_budget_canvas).drawable)
                    val desc4x2 = view4x2.findViewById<View>(R.id.widget_hit_budget_body).contentDescription.toString()
                    assertTrue(desc4x2.contains("北海道冬日旅行"))
                    assertTrue(desc4x2.contains("本月剩余可花 ￥3,720.00"))

                    val targetWidth = (392 * density).toInt().coerceAtLeast(960)
                    root.measure(
                        View.MeasureSpec.makeMeasureSpec(targetWidth, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
                    )
                    root.layout(0, 0, root.measuredWidth, root.measuredHeight)

                    val bmp = Bitmap.createBitmap(root.measuredWidth, root.measuredHeight, Bitmap.Config.ARGB_8888)
                    try {
                        val canvas = Canvas(bmp)
                        root.draw(canvas)
                        File(app.cacheDir, "review_016_widgets_2x2_and_4x2.png").outputStream().use {
                            check(bmp.compress(Bitmap.CompressFormat.PNG, 100, it))
                        }
                    } finally {
                        bmp.recycle()
                    }
                }
            }
        } finally {
            app.deleteDatabase(dbName)
            app.getSharedPreferences("ledger_books", Context.MODE_PRIVATE)
                .edit()
                .remove("active_book:$dbName")
                .commit()
            alertPrefs.edit().clear().commit()
        }
    }

    @Test
    fun opsNoticeChannelGuideBatchBookMoveScopedCsvAndAboutUpdateDualTheme() {
        val tag = UUID.randomUUID().toString().replace("-", "").take(8)
        val username = "u_016_$tag"
        val password = "Synth016!$tag"
        val opsPrefs = app.getSharedPreferences("ledger_ops_config", Context.MODE_PRIVATE)

        AppAppearance.select(app, "classic")
        runBlocking { app.cloud.action("logout", JSONObject()) }
        app.store.setActiveBookUid(null)
        opsPrefs.edit()
            .remove("dismissed_notice_id")
            .remove("dismissed_notice_ids")
            .commit()

        // Fetch live ops config from local Supabase backend
        val liveOps = runBlocking { app.cloud.fetchAppOpsConfig() }
        assertTrue(liveOps.optJSONObject("vipChannel")?.optBoolean("enabled") == true)
        assertTrue(liveOps.optJSONObject("notice")?.optBoolean("enabled") == true)
        val liveNoticeId = liveOps.getJSONObject("notice").getString("noticeId")
        assertTrue(liveNoticeId.isNotBlank())

        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                val web = WebUiProbe(scenario)
                web.ready()
                fun screenshot(name: String) = captureScreenshot(scenario, web, name)

                assertEquals("classic", web.text("LedgerThemes.current()"))

                // 1. Classic Home lightweight ops notice + detail sheet + persistent dismiss
                web.run("refresh(true)")
                web.await("page === 'home' && document.querySelector('#home-ops-notice')?.hidden === false")
                assertTrue(
                    web.text("document.querySelector('#home-ops-notice-title')?.textContent || ''")
                        .contains("2×2"),
                )
                screenshot("016_classic_01_home_ops_notice")

                web.run("$('home-ops-notice-open').click()")
                web.await("document.querySelector('#sheet')?.open && document.querySelector('#sheet').dataset.sheetVariant === 'ops-notice'")
                assertTrue(web.text("document.querySelector('#sheet-content').textContent").contains("批量移入"))
                screenshot("016_classic_02_ops_notice_sheet")
                web.run("closeSheet(false)")

                web.run("$('home-ops-notice-close').click()")
                web.await("document.querySelector('#home-ops-notice')?.hidden === true")
                web.run("refresh(true)")
                assertEquals("true", web.value("Boolean(document.querySelector('#home-ops-notice')?.hidden)"))
                assertEquals(liveNoticeId, opsPrefs.getString("dismissed_notice_id", ""))

                // 2. Classic vip-plans purchase channel guide + copy to clipboard
                web.run("go('settings'); window.LedgerVip.enter('settings')")
                web.await(
                    "page === 'vip-plans' && " +
                        "document.querySelector('#vip-plans .vip-body')?.hidden === false && " +
                        "document.querySelector('#vip-channel-guide-btn')?.hidden === false",
                )
                screenshot("016_classic_03_vip_plans_guide_entry")

                web.run("$('vip-channel-guide-btn').click()")
                web.await(
                    "document.querySelector('#sheet')?.open && " +
                        "document.querySelector('#sheet').dataset.sheetVariant === 'vip-channel' && " +
                        "document.querySelector('#vip-channel-copy-btn') !== null",
                )
                assertTrue(web.text("document.querySelector('#sheet-content').textContent").contains("huiming77_vip"))
                screenshot("016_classic_04_vip_channel_sheet")

                web.run("$('vip-channel-copy-btn').click()")
                SystemClock.sleep(300)
                scenario.onActivity { activity ->
                    val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    val copied = cm.primaryClip?.getItemAt(0)?.text?.toString().orEmpty()
                    assertEquals("huiming77_vip", copied)
                }
                web.run("closeSheet(false); window.LedgerVip.back()")
                web.await("page === 'settings'")
                // Let Android system clipboard-access toast fade completely before next screenshot
                SystemClock.sleep(2_800)

                // 3. Native About page + "检查新版本" MintDialog
                web.run("document.querySelector('#settings').scrollTop = document.querySelector('#settings').scrollHeight;")
                SystemClock.sleep(250)
                web.run("$('profile-about').click()")
                val aboutDeadline = SystemClock.elapsedRealtime() + 5_000
                while (true) {
                    var opened = false
                    scenario.onActivity { activity -> opened = activity.modelPage != null }
                    if (opened) break
                    if (SystemClock.elapsedRealtime() >= aboutDeadline) {
                        scenario.onActivity { activity -> activity.showAbout() }
                        break
                    }
                    SystemClock.sleep(100)
                }
                SystemClock.sleep(850)
                InstrumentationRegistry.getInstrumentation().uiAutomation.waitForIdle(250, 3_000)
                takeRawDeviceScreenshot("016_classic_05_about_page")

                scenario.onActivity { activity -> activity.checkAppUpdate() }
                SystemClock.sleep(1_300)
                InstrumentationRegistry.getInstrumentation().uiAutomation.waitForIdle(250, 3_000)
                takeRawDeviceScreenshot("016_classic_06_about_update_dialog")

                // Dismiss update dialog (if shown) & about embedded page cleanly, then scroll #settings back to top
                scenario.onActivity { activity ->
                    MainActivity::class.java.getDeclaredField("updateCheckSheet").apply { isAccessible = true }
                        .let { field -> (field.get(activity) as? net.ankio.ledger.ui.MintDialog)?.dismiss() }
                    activity.modelPage?.dismiss(false)
                }
                SystemClock.sleep(400)
                web.run("document.querySelector('#settings').scrollTop = 0;")

                // 4. Register new account + claim 7-day VIP trial + create custom books + Classic batch move
                web.run(
                    """
                    go('settings');
                    $('cloud-account').click();
                    ($('entry-auth-switch') || $('cloud-auth-switch')).click();
                    $('cloud-username').value = ${JSONObject.quote(username)};
                    $('cloud-password').value = ${JSONObject.quote(password)};
                    $('cloud-submit').click();
                    """.trimIndent(),
                )
                web.await("document.querySelector('#sheet')?.open && document.querySelector('#recovery-ack-btn') !== null")
                SystemClock.sleep(3_200)
                web.run("$('recovery-ack-btn').click()")
                web.await("(page === 'account-profile' || page === 'home') && !document.querySelector('#sheet').open && JSON.parse(LedgerNative.cloudState()).loggedIn")
                if (JSONObject(app.cloud.state.value.toString()).getBoolean("needsLink")) {
                    runBlocking { app.cloud.action("connect", JSONObject().put("importLocal", false)) }
                    web.await("!JSON.parse(LedgerNative.cloudState()).needsLink")
                }

                web.run("window.LedgerVip.enter('settings')")
                web.await("page === 'vip-plans' && document.querySelector('#vip-plans .vip-body')?.hidden === false && document.querySelector('#vip-trial-claim')?.hidden === false")
                web.run("$('vip-trial-claim').click()")
                web.await("page === 'vip-benefits' && document.querySelector('#vip-current-plan')?.textContent === '7 天体验会员'")
                assertEquals("false", web.value("Boolean(document.querySelector('#vip-benefits-channel-guide')?.hidden)"))

                // Create two custom books and populate 3 bills in default book
                val nowMs = System.currentTimeMillis()
                val renoBook = app.store.saveBook(
                    LedgerBook(
                        uid = UUID.randomUUID().toString(),
                        name = "新家装修",
                        icon = "home",
                        sortOrder = 1,
                        createdAt = nowMs,
                        updatedAt = nowMs,
                    ),
                )
                val tripBook = app.store.saveBook(
                    LedgerBook(
                        uid = UUID.randomUUID().toString(),
                        name = "川西自驾",
                        icon = "travel",
                        sortOrder = 2,
                        createdAt = nowMs + 1,
                        updatedAt = nowMs + 1,
                    ),
                )
                app.store.setActiveBookUid(null)
                val b1 = app.store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs),
                        bill = ParsedBill(32_000L, Direction.EXPENSE, "宜家家居灯具", "居住", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )
                val b2 = app.store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs - 60_000L),
                        bill = ParsedBill(18_000L, Direction.EXPENSE, "五金插座配件", "居住", nowMs - 60_000L, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )
                val b3 = app.store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs - 120_000L),
                        bill = ParsedBill(3_600L, Direction.EXPENSE, "手冲美式咖啡", "餐饮", nowMs - 120_000L, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )
                assertTrue(b3.id > 0L)
                app.changed()

                web.run("go('ledger'); refresh(true)")
                web.await(
                    "page === 'ledger' && " +
                        "document.querySelector('#ledger-batch-strip')?.hidden === false && " +
                        "document.querySelectorAll('#entries [data-record]').length === 3",
                )

                // Enter batch mode & select b1 and b2 without opening single-bill detail!
                web.run("$('ledger-batch-move-toggle').click()")
                web.await("document.querySelector('#ledger')?.hasAttribute('data-batch-mode') === true")
                web.run(
                    """
                    document.querySelector('#entries [data-record="${b1.id}"]').click();
                    document.querySelector('#entries [data-record="${b2.id}"]').click();
                    """.trimIndent(),
                )
                web.await("document.querySelector('#ledger-batch-count')?.textContent === '已选 2 笔'")
                assertEquals("false", web.value("Boolean(recordPanelOpen)"))
                screenshot("016_classic_07_ledger_batch_select")

                web.run("$('ledger-batch-submit').click()")
                web.await(
                    "document.querySelector('#sheet')?.open && " +
                        "document.querySelector('#sheet').dataset.sheetVariant === 'book-batch-target'",
                )
                screenshot("016_classic_08_batch_target_sheet")

                web.run("document.querySelector('[data-batch-target-book=\"${renoBook.uid}\"]').click()")
                web.await(
                    "!document.querySelector('#sheet')?.open && " +
                        "!document.querySelector('#ledger')?.hasAttribute('data-batch-mode') && " +
                        "document.querySelectorAll('#entries [data-record]').length === 1",
                )
                assertEquals(1, app.store.recordsForBook(null).size)
                assertEquals(2, app.store.recordsForBook(renoBook.uid).size)

                // 5. Switch to "新家装修" (2 bills) & test scoped CSV export UI + real CSV output
                web.run("LedgerNative.selectBook(${JSONObject.quote(renoBook.uid)}); refresh(true)")
                web.await("document.querySelector('#ledger-book-name')?.textContent === '新家装修'")
                web.run("go('settings'); $('backup').click()")
                web.await("document.querySelector('#sheet')?.open && document.querySelector('#export-bills') !== null")
                web.run("$('export-bills').click()")
                web.await("document.querySelector('#export-scope-fieldset') !== null")
                assertTrue(
                    web.text("document.querySelector('#export-scope-summary')?.textContent || ''")
                        .contains("当前账本「新家装修」已入账收支，共 2 笔"),
                )
                screenshot("016_classic_09_export_scoped_sheet")

                // Toggle scope to 'all' and verify dynamic count update
                web.run(
                    """
                    const allRadio = document.querySelector('input[name="export-scope"][value="all"]');
                    allRadio.checked = true;
                    allRadio.dispatchEvent(new Event('change', { bubbles: true }));
                    """.trimIndent(),
                )
                assertTrue(
                    web.text("document.querySelector('#export-scope-summary')?.textContent || ''")
                        .contains("全部账本已入账收支，共 3 笔"),
                )
                web.run("closeSheet(false)")

                // Verify actual CSV export bytes for current scope vs all scope
                val bookNameMap = app.store.books().associate { it.uid.lowercase() to it.name }
                val currentCsv = ByteArrayOutputStream().also { out ->
                    assertEquals(2, LedgerCsvExport.write(app.store.recordsForBook(), LedgerCsvExport.Format.GENERAL, out, bookNameMap))
                }.toByteArray().toString(Charsets.UTF_8)
                assertTrue(currentCsv.contains("新家装修"))
                assertFalse(currentCsv.contains("手冲美式咖啡"))

                val allCsv = ByteArrayOutputStream().also { out ->
                    assertEquals(3, LedgerCsvExport.write(app.store.all(), LedgerCsvExport.Format.GENERAL, out, bookNameMap))
                }.toByteArray().toString(Charsets.UTF_8)
                assertTrue(allCsv.contains("新家装修"))
                assertTrue(allCsv.contains("日常账本"))
                assertTrue(allCsv.contains("手冲美式咖啡"))

                // 6. Switch into theme-2 and verify full dual-theme parity + screenshots!
                opsPrefs.edit()
                    .remove("dismissed_notice_id")
                    .remove("dismissed_notice_ids")
                    .commit()
                app.localChanged()

                web.run("go('themes')")
                web.await("page === 'themes' && document.querySelector('#theme-list [data-theme=\"theme-2\"]')")
                web.run("document.querySelector('#theme-list [data-theme=\"theme-2\"]').click()")
                web.await("page === 'theme-preview' && document.querySelector('#apply-theme') !== null")
                web.run("$('apply-theme').click()")
                SystemClock.sleep(600)
                val reloadDeadline = SystemClock.elapsedRealtime() + 15_000
                while (true) {
                    val readyAfterReload = runCatching {
                        web.value(
                            "Boolean(window.LedgerThemes && LedgerThemes.current() === 'theme-2' && window.LedgerUI && document.readyState === 'complete')",
                            1_500,
                        ) == "true"
                    }.getOrDefault(false)
                    if (readyAfterReload) break
                    if (SystemClock.elapsedRealtime() >= reloadDeadline) {
                        error("Timed out waiting for WebView reload into theme-2")
                    }
                    SystemClock.sleep(200)
                }

                // Theme-2 Home with lightweight ops notice
                web.run("go('home'); refresh(true)")
                web.await("page === 'home' && document.querySelector('#home-ops-notice')?.hidden === false")
                screenshot("016_theme2_01_home_ops_notice")

                // Theme-2 VIP channel guide sheet
                web.run("window.LedgerVip.enter('settings')")
                web.await("page === 'vip-benefits' && document.querySelector('#vip-benefits .vip-body')?.hidden === false")
                web.run("$('vip-show-plans').click()")
                web.await("page === 'vip-plans' && document.querySelector('#vip-channel-guide-btn')?.hidden === false")
                web.run("$('vip-channel-guide-btn').click()")
                web.await("document.querySelector('#sheet')?.open && document.querySelector('#sheet').dataset.sheetVariant === 'vip-channel'")
                screenshot("016_theme2_02_vip_channel_sheet")
                web.run("closeSheet(false)")

                // Theme-2 Ledger batch multi-select mode ("全选当前列表")
                web.run("go('ledger'); refresh(true)")
                web.await("page === 'ledger' && document.querySelector('#ledger-batch-strip')?.hidden === false")
                web.run("$('ledger-batch-move-toggle').click()")
                web.await("document.querySelector('#ledger')?.hasAttribute('data-batch-mode') === true")
                web.run("$('ledger-batch-select-all').click()")
                web.await("document.querySelector('#ledger-batch-count')?.textContent === '已选 2 笔'")
                screenshot("016_theme2_03_ledger_batch_select")
                web.run("$('ledger-batch-cancel').click()")
                web.await("!document.querySelector('#ledger')?.hasAttribute('data-batch-mode')")

                // Theme-2 Scoped CSV export page / sheet
                web.run("go('settings'); $('backup').click()")
                web.await("(document.querySelector('#sheet')?.open || page === 'backup-center') && document.querySelector('#export-bills') !== null")
                web.run("$('export-bills').click()")
                web.await("document.querySelector('#export-scope-fieldset') !== null")
                screenshot("016_theme2_04_export_scoped_sheet")
                web.run("if (document.querySelector('#sheet')?.open) closeSheet(false); else go('settings', null, false)")

                // 7. Critical non-VIP rule check: moving to custom book requires VIP, moving back to default book (null) MUST succeed without VIP!
                val userId = JSONObject(app.cloud.state.value.toString()).getString("accountId")
                app.cloud.session.saveVipState(userId, "expired", "monthly", "2020-01-01T00:00:00Z", true)
                assertFalse(app.cloud.isVipActive())

                scenario.onActivity { activity ->
                    val bridge = LedgerWebBridge(activity)
                    val blockedCustom = JSONObject(
                        bridge.moveRecordsToBook(
                            JSONObject()
                                .put("ids", JSONArray().put(b1.id).put(b2.id))
                                .put("targetBookUid", tripBook.uid)
                                .toString(),
                        ),
                    )
                    assertFalse(blockedCustom.getBoolean("ok"))
                    assertTrue(blockedCustom.optBoolean("vipRequired"))

                    val allowedBackToDefault = JSONObject(
                        bridge.moveRecordsToBook(
                            JSONObject()
                                .put("ids", JSONArray().put(b1.id).put(b2.id))
                                .put("targetBookUid", JSONObject.NULL)
                                .toString(),
                        ),
                    )
                    assertTrue(allowedBackToDefault.getBoolean("ok"))
                    assertEquals(2, allowedBackToDefault.getInt("movedCount"))
                    assertEquals(LedgerBook.DEFAULT_NAME, allowedBackToDefault.getString("targetBookName"))
                }
                assertEquals(3, app.store.recordsForBook(null).size)
                assertEquals(0, app.store.recordsForBook(renoBook.uid).size)
            }
        } finally {
            app.store.setActiveBookUid(null)
            AppAppearance.select(app, "classic")
            opsPrefs.edit()
                .remove("dismissed_notice_id")
                .remove("dismissed_notice_ids")
                .commit()
            runBlocking { runCatching { app.cloud.action("logout", JSONObject()) } }
            app.cloud.session.activeUser = ""
            app.cloud.session.activeUsername = ""
        }
    }

    @Test
    fun opsConfigDrivesUpdateReminderUnreadDotBannerDismissAndWhatsNewChangelog() {
        val opsPrefs = app.getSharedPreferences("ledger_ops_config", Context.MODE_PRIVATE)
        val prevCached = opsPrefs.getString("cached_ops_json", null)
        val prevSeen = opsPrefs.getInt("seen_update_version_code", 0)
        val prevDismissed = opsPrefs.getInt("dismissed_update_banner_code", 0)
        val prevPending = opsPrefs.getInt("pending_whats_new_version_code", 0)
        val prevAck = opsPrefs.getInt("seen_changelog_version_code", 0)

        try {
            val curCode = BuildConfig.VERSION_CODE
            val nextCode = curCode + 1

            // 1. Live RPC sync matches current version -> no update prompt, currentReleaseChangelog uses ops_config notes
            val liveOps = runBlocking { app.cloud.fetchAppOpsConfig() }
            val liveRelease = liveOps.optJSONObject("release")
            assertNotNull("Live ops-config must include release block", liveRelease)
            assertEquals(curCode, liveRelease!!.optInt("latestVersionCode"))
            assertNull("Same versionCode must not trigger update reminder", app.cloud.availableAppUpdate())

            opsPrefs.edit()
                .putInt("pending_whats_new_version_code", curCode)
                .putInt("seen_changelog_version_code", curCode - 1)
                .commit()
            val whatsNew = app.cloud.currentReleaseChangelog()
            assertEquals(curCode, whatsNew.getInt("versionCode"))
            assertEquals("ops_config", whatsNew.getString("source"))
            assertTrue(whatsNew.getString("releaseNotes").isNotBlank())
            assertTrue("Upgrade from lower versionCode should auto-popup What's New once", whatsNew.getBoolean("shouldAutoPopup"))

            app.cloud.ackCurrentChangelog(curCode)
            assertFalse("Acked What's New must not re-pop", app.cloud.currentReleaseChangelog().getBoolean("shouldAutoPopup"))

            // 2. Newer versionCode in ops-config -> unread badge + banner active -> seen clears unread -> dismiss hides banner
            opsPrefs.edit()
                .putInt("seen_update_version_code", curCode)
                .putInt("dismissed_update_banner_code", curCode)
                .commit()
            app.cloud.cacheOpsConfig(
                JSONObject(liveOps.toString()).put(
                    "release",
                    JSONObject()
                        .put("latestVersionCode", nextCode)
                        .put("latestVersionName", "0.6.1-v6")
                        .put("releaseNotes", "1. 优化支付页秒记；\n2. 更新日志弹窗闭环。")
                        .put("downloadUrl", "https://github.com/ssq123123/77jizhang/releases/latest"),
                ),
            )
            val updUnread = app.cloud.availableAppUpdate()
            assertNotNull(updUnread)
            assertEquals(nextCode, updUnread!!.getInt("latestVersionCode"))
            assertEquals("0.6.1-v6", updUnread.getString("latestVersionName"))
            assertTrue(updUnread.getBoolean("unread"))
            assertTrue(updUnread.getBoolean("hasNewBadge"))
            assertFalse(updUnread.getBoolean("bannerDismissed"))

            app.cloud.markUpdateBadgeSeen(nextCode)
            val updSeen = app.cloud.availableAppUpdate()!!
            assertFalse(updSeen.getBoolean("unread"))
            assertFalse(updSeen.getBoolean("hasNewBadge"))
            assertFalse(updSeen.getBoolean("bannerDismissed"))

            app.cloud.dismissUpdateBanner(nextCode)
            val updDismissed = app.cloud.availableAppUpdate()!!
            assertTrue(updDismissed.getBoolean("bannerDismissed"))
        } finally {
            opsPrefs.edit().apply {
                if (prevCached != null) putString("cached_ops_json", prevCached) else remove("cached_ops_json")
                putInt("seen_update_version_code", prevSeen)
                putInt("dismissed_update_banner_code", prevDismissed)
                putInt("pending_whats_new_version_code", prevPending)
                putInt("seen_changelog_version_code", prevAck)
            }.commit()
        }
    }

    private fun takeRawDeviceScreenshot(name: String) {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        automation.waitForIdle(250, 3_000)
        SystemClock.sleep(500)
        val bitmap = requireNotNull(automation.takeScreenshot()) { "Raw screenshot failed: $name" }
        try {
            File(app.cacheDir, "review_$name.png").outputStream().use {
                check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
        } finally {
            bitmap.recycle()
        }
    }

    private fun captureScreenshot(
        scenario: ActivityScenario<MainActivity>,
        web: WebUiProbe,
        name: String,
    ) {
        web.await(
            """
            (() => {
              const sheet = document.querySelector('#sheet');
              const panel = document.querySelector('#record-panel');
              const manual = document.querySelector('#manual-panel');
              const toast = document.querySelector('.toast.show');
              const settled = !document.querySelector('.tab-base')
                && !sheet?._morph
                && !sheet?.classList?.contains('fluid-pending')
                && !sheet?.classList?.contains('sheet-closing')
                && !panel?._morph
                && !manual?.dataset?.turn
                && !toast;
              if (!settled) return false;
              return [...document.getAnimations()].every(a => {
                if (a.playState !== 'running') return true;
                const timing = a.effect?.getComputedTiming?.() || a.effect?.getTiming?.();
                return timing?.iterations === Infinity;
              });
            })()
            """.trimIndent(),
        )
        web.run(
            """
            window.__shotReady = false;
            const imgs = [...document.querySelectorAll('.screen.mobile-active img, dialog[open] img, #manual-panel:not([hidden]) img')]
              .filter(img => !img.complete)
              .map(img => img.decode().catch(() => {}));
            Promise.race([
              Promise.all(imgs),
              new Promise(resolve => setTimeout(resolve, 1500)),
            ]).then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
              window.__shotReady = true;
            })));
            """.trimIndent(),
        )
        web.await("window.__shotReady === true")
        scenario.onActivity {
            it.webView.postInvalidateOnAnimation()
            it.window.decorView.postInvalidateOnAnimation()
        }
        takeRawDeviceScreenshot(name)
    }
}
