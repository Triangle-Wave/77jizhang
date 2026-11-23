package net.ankio.ledger

import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import net.ankio.ledger.cloud.CloudItem
import net.ankio.ledger.cloud.CloudPlans
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.IngestResult
import net.ankio.ledger.data.LedgerAccount
import net.ankio.ledger.data.LedgerBackup
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerCsvExport
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerReadView
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.WishBackup
import net.ankio.ledger.ui.LedgerWebBridge
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.theme.AppAppearance
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class MultiBookAndRecoveryFlowTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()

    @Test
    fun sqliteV17UpgradesToV18PreservingRecordsInDefaultBook() {
        val dbName = "v17-upgrade-${UUID.randomUUID()}.db"
        val uid = UUID.randomUUID().toString()
        val now = 1_763_400_000_000L
        try {
            app.openOrCreateDatabase(dbName, Context.MODE_PRIVATE, null).use { db ->
                db.execSQL(
                    """CREATE TABLE records (
                        id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL UNIQUE,
                        source TEXT NOT NULL, origin TEXT NOT NULL, raw_text TEXT NOT NULL,
                        received_at INTEGER NOT NULL, amount INTEGER, direction TEXT,
                        merchant TEXT NOT NULL, category TEXT NOT NULL, occurred_at INTEGER NOT NULL,
                        transaction_id TEXT, reliable INTEGER NOT NULL, time_explicit INTEGER NOT NULL,
                        state TEXT NOT NULL, reason TEXT NOT NULL, duplicate_id INTEGER, note TEXT NOT NULL,
                        transaction_identities TEXT NOT NULL DEFAULT '[]',
                        refund_provider TEXT, refund_original INTEGER, refund_amount INTEGER,
                        refund_mode TEXT, refund_id TEXT,
                        source_type TEXT, source_ref_id TEXT, idempotency_key TEXT)"""
                )
                db.execSQL("CREATE TABLE capture_events (event_key TEXT PRIMARY KEY NOT NULL, received_at INTEGER NOT NULL)")
                db.execSQL("CREATE TABLE accounts (id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL, amount INTEGER NOT NULL, kind TEXT NOT NULL, type TEXT NOT NULL, bucket TEXT NOT NULL DEFAULT 'LIQUID')")
                db.execSQL("CREATE TABLE custom_categories (name TEXT NOT NULL, direction TEXT NOT NULL, UNIQUE(direction, name))")
                db.execSQL("CREATE TABLE capture_images (record_id INTEGER PRIMARY KEY, image BLOB)")
                db.execSQL("CREATE TABLE merchant_icons (record_id INTEGER PRIMARY KEY, merchant_key TEXT NOT NULL)")
                db.execSQL("CREATE TABLE merchant_icon_assets (merchant_key TEXT PRIMARY KEY, image BLOB NOT NULL)")
                db.execSQL("CREATE TABLE record_identities (scope TEXT NOT NULL, value TEXT NOT NULL, record_id INTEGER NOT NULL, PRIMARY KEY(scope, value))")
                db.execSQL("CREATE TABLE record_deletions (record_id INTEGER PRIMARY KEY, expires_at INTEGER NOT NULL)")
                db.execSQL("CREATE TABLE capture_history (id INTEGER PRIMARY KEY AUTOINCREMENT, record_id INTEGER NOT NULL, sequence INTEGER NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, amount INTEGER, refunded INTEGER NOT NULL DEFAULT 0, raw_text TEXT NOT NULL, refund_mode TEXT NOT NULL DEFAULT 'cumulative', refund_id TEXT, refund_amount INTEGER, UNIQUE(record_id, sequence))")
                db.execSQL("CREATE TABLE monthly_budgets(month TEXT PRIMARY KEY NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0), carry_forward INTEGER NOT NULL DEFAULT 0 CHECK(carry_forward IN (0,1)), warn_at_80 INTEGER NOT NULL DEFAULT 1 CHECK(warn_at_80 IN (0,1)))")
                db.execSQL("CREATE TABLE monthly_budget_category_limits(month TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0), PRIMARY KEY(month, category))")
                db.execSQL("CREATE TABLE wishes(id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, name TEXT NOT NULL, target INTEGER NOT NULL, icon TEXT NOT NULL DEFAULT 'pig', mode TEXT NOT NULL DEFAULT 'FREE', installment_day INTEGER, installment_amount INTEGER, target_date TEXT, remind INTEGER NOT NULL DEFAULT 0, notified_date TEXT, status TEXT NOT NULL DEFAULT 'ACTIVE', is_pinned INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, saved_cents INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL DEFAULT 1, fulfilled_at INTEGER, actual_spend_cents INTEGER, memorial_photo_key TEXT, fulfillment_bill_uid TEXT, terminated_at INTEGER, terminated_saved_cents INTEGER, transfer_to_wish_id TEXT)")
                db.execSQL("CREATE TABLE wish_records(id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, wish_id INTEGER NOT NULL, amount_cents INTEGER NOT NULL, created_at INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', deposit_account_id TEXT, account_name TEXT, record_type TEXT NOT NULL DEFAULT 'DEPOSIT', related_wish_id TEXT, updated_at INTEGER NOT NULL DEFAULT 1, deleted_at INTEGER)")
                db.execSQL("CREATE TABLE payment_plans(id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, name TEXT NOT NULL, amount INTEGER NOT NULL, kind TEXT NOT NULL, repeat_monthly INTEGER NOT NULL, due_date TEXT NOT NULL, day INTEGER NOT NULL, remind_days INTEGER, remind_at TEXT NOT NULL DEFAULT '09:00', auto_record INTEGER NOT NULL DEFAULT 0, account_uid TEXT, updated_at INTEGER NOT NULL DEFAULT 1, deleted_at INTEGER)")
                db.execSQL("CREATE TABLE payment_occurrences(plan_id INTEGER NOT NULL, period TEXT NOT NULL, due_date TEXT NOT NULL, name TEXT NOT NULL, amount INTEGER NOT NULL, kind TEXT NOT NULL, paid_at INTEGER, paid_amount INTEGER, record_uid TEXT, account_uid TEXT, account_name TEXT, PRIMARY KEY(plan_id, period))")
                db.execSQL("CREATE TABLE wechat_merchant_categories (merchant_key TEXT PRIMARY KEY NOT NULL, category TEXT NOT NULL)")
                db.execSQL("CREATE TABLE account_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL UNIQUE, account_uid TEXT NOT NULL, account_name TEXT NOT NULL, account_kind TEXT NOT NULL, account_type TEXT NOT NULL, previous_cents INTEGER, amount_cents INTEGER NOT NULL, description TEXT NOT NULL, event_type TEXT NOT NULL, batch_uid TEXT, recorded_at INTEGER NOT NULL)")
                db.execSQL("CREATE TABLE asset_checkup_reminder (id INTEGER PRIMARY KEY CHECK (id = 1), frequency TEXT NOT NULL DEFAULT 'OFF', day_of_month INTEGER NOT NULL DEFAULT 15, hour INTEGER NOT NULL DEFAULT 20, minute INTEGER NOT NULL DEFAULT 0, next_trigger_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)")
                db.execSQL(
                    """INSERT INTO records(uid, source, origin, raw_text, received_at, amount, direction, merchant, category, occurred_at, reliable, time_explicit, state, reason, note)
                       VALUES(?, 'MANUAL', 'manual', '', ?, 3600, 'EXPENSE', '老账单咖啡', '餐饮', ?, 1, 1, 'POSTED', '', '升级前记录')""",
                    arrayOf(uid, now, now),
                )
                db.version = 17
            }

            LedgerStore(app, dbName).use { upgraded ->
                assertEquals(18, upgraded.readableDatabase.version)
                val rows = upgraded.recordsForBook(null)
                assertEquals(1, rows.size)
                assertEquals("老账单咖啡", rows.single().bill.merchant)
                assertNull(rows.single().bookUid)
                assertTrue(upgraded.books().isEmpty())
            }
        } finally {
            app.deleteDatabase(dbName)
            app.getSharedPreferences("ledger_books", Context.MODE_PRIVATE).edit().remove("active_book:$dbName").commit()
        }
    }

    @Test
    fun backupRoundTripSupportsOptionalLedgerBooksAndRecordBookUid() {
        val bookUid = UUID.randomUUID().toString()
        val now = 1_763_400_000_000L
        val customRecord = LedgerRecord(
            uid = UUID.randomUUID().toString(),
            capture = Capture(Source.MANUAL, "manual", "", now),
            bill = ParsedBill(18_800L, Direction.EXPENSE, "高铁票", "交通", now, null, true, "", true),
            state = RecordState.POSTED,
            note = "去程",
            bookUid = bookUid,
        )
        val encoded = LedgerBackup.encode(listOf(customRecord), app.channels)
        val decoded = LedgerBackup.decode(ByteArrayInputStream(encoded.toByteArray(Charsets.UTF_8)))
        assertEquals(bookUid, decoded.records.single().bookUid)

        val bookItem = CloudItem(
            CloudPlans.LEDGER_BOOK,
            bookUid,
            JSONObject()
                .put("uid", bookUid)
                .put("name", "差旅账本")
                .put("icon", "travel")
                .put("sortOrder", 1)
                .put("createdAt", now)
                .put("updatedAt", now),
        )
        val planDocs = WishBackup.encode(listOf(bookItem))
        assertTrue(WishBackup.LEDGER_BOOKS in planDocs.keys)
        val decodedPlans = WishBackup.decode(planDocs)
        assertEquals(1, decodedPlans.size)
        assertEquals("差旅账本", CloudPlans.decodeLedgerBook(bookUid, decodedPlans.single().data!!).name)

        val legacyDocs = planDocs - WishBackup.LEDGER_BOOKS
        assertTrue(WishBackup.validPlanDocumentNames(legacyDocs.keys))
        assertTrue(WishBackup.decode(legacyDocs).isEmpty())
    }

    @Test
    fun multiBookVipThemeAndRecoveryCodeEndToEndAndScreenshots() {
        val vipCode = InstrumentationRegistry.getArguments().getString("testVipCode")
            ?.takeIf(String::isNotBlank)
            ?: error("Missing -Pandroid.testInstrumentationRunnerArguments.testVipCode=77VIP-...")

        val tag = UUID.randomUUID().toString().replace("-", "").take(8)
        val username = "u_014_$tag"
        val pass1 = "Pass12345!"
        val pass2 = "NewPass987!"
        var createdBookUid: String? = null

        AppAppearance.select(app, "classic")
        runBlocking { app.cloud.action("logout", JSONObject()) }
        app.store.setActiveBookUid(null)

        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                val web = WebUiProbe(scenario)
                web.ready()
                fun screenshot(name: String) = captureScreenshot(scenario, web, name)
                assertEquals("classic", web.text("LedgerThemes.current()"))

                // 1. Register new account & verify auto-issued 77REC code modal
                web.run(
                    """
                    go('settings');
                    $('cloud-account').click();
                    $('cloud-auth-switch').click();
                    $('cloud-username').value = ${JSONObject.quote(username)};
                    $('cloud-password').value = ${JSONObject.quote(pass1)};
                    $('cloud-submit').click();
                    """.trimIndent(),
                )
                web.await(
                    "document.querySelector('#sheet')?.open && " +
                        "/^77REC-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(document.querySelector('#recovery-issued-code')?.textContent || '')",
                )
                val initialRecoveryCode = web.text("document.querySelector('#recovery-issued-code').textContent")
                screenshot("classic_01_recovery_issued")

                web.run("$('recovery-copy-btn').click()")
                SystemClock.sleep(150)
                InstrumentationRegistry.getInstrumentation().runOnMainSync {
                    val cm = app.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    assertEquals(initialRecoveryCode, cm.primaryClip?.getItemAt(0)?.text?.toString())
                }
                SystemClock.sleep(3_200)
                web.run("$('recovery-ack-btn').click()")
                web.await("page === 'account-profile' && !document.querySelector('#sheet').open && /已启用/.test(document.querySelector('#account-recovery-status')?.textContent || '')")
                if (JSONObject(app.cloud.state.value.toString()).getBoolean("needsLink")) {
                    runBlocking { app.cloud.action("connect", JSONObject().put("importLocal", false)) }
                    web.await("!JSON.parse(LedgerNative.cloudState()).needsLink")
                }
                screenshot("classic_02_account_profile_recovery")

                // 2. Non-VIP guard: book switcher + theme-2 preview VIP unlock CTA + vip-plans perks promoted
                web.run("go('home'); $('home-book-chip').click();")
                web.await("document.querySelector('#book-create-btn') && /VIP 专属/.test(document.querySelector('#book-create-btn').textContent)")
                web.run("$('book-create-btn').click()")
                web.await("page === 'vip-plans' && document.querySelector('#vip-plans .vip-body')?.hidden === false")
                val vipPlansText = web.text("document.querySelector('#vip-plans .vip-preview-grid').textContent")
                assertTrue(vipPlansText, vipPlansText.contains("多账本管理"))
                assertTrue(vipPlansText, vipPlansText.contains("专属皮肤"))
                assertFalse(vipPlansText, vipPlansText.contains("未开放"))
                screenshot("classic_03_vip_plans")

                web.run("go('themes')")
                web.await("page === 'themes' && document.querySelector('#theme-list [data-theme=\"theme-2\"]')")
                assertFalse(web.text("Boolean(document.querySelector('#theme-list [data-theme=\"theme-2\"] [data-theme-vip]').hidden)").toBoolean())
                web.run("document.querySelector('#theme-list [data-theme=\"theme-2\"]').click()")
                web.await("page === 'theme-preview' && document.querySelector('#apply-theme').textContent === '开通 VIP 解锁主题'")
                screenshot("classic_04_theme2_preview_locked")

                scenario.onActivity { activity ->
                    val bridge = LedgerWebBridge(activity)
                    val blockedTheme = JSONObject(bridge.applyAppearanceTheme("theme-2", "{}"))
                    assertFalse(blockedTheme.getBoolean("ok"))
                    assertTrue(blockedTheme.getBoolean("vipRequired"))
                }

                // 3. Click VIP unlock CTA -> jump to vip-plans & redeem real VIP code
                web.run("$('apply-theme').click()")
                web.await("page === 'vip-plans' && document.querySelector('#vip-plans .vip-body')?.hidden === false")
                web.run(
                    """
                    $('vip-redeem-open').click();
                    $('vip-redeem-input').value = ${JSONObject.quote(vipCode)};
                    $('vip-redeem-submit').click();
                    """.trimIndent(),
                )
                web.await("page === 'vip-benefits' && document.querySelector('#vip-benefits .vip-body')?.hidden === false && !document.querySelector('#sheet').open")
                val benefitsGrid = web.text("document.querySelector('#vip-benefits .vip-perks-grid').textContent")
                assertTrue(benefitsGrid.contains("多账本管理"))
                assertTrue(benefitsGrid.contains("专属皮肤"))
                assertFalse(web.text("document.querySelector('#vip-perk-books').textContent").contains("未开放"))
                assertFalse(web.text("document.querySelector('#vip-perk-skins').textContent").contains("未开放"))
                web.await("document.querySelector('#vip-benefits').classList.contains('mobile-active') && !document.querySelector('#vip-benefits .vip-body').hidden")
                assertTrue(web.value("document.querySelector('#vip-benefits .vip-card').getBoundingClientRect().height").toDouble() > 80.0)
                screenshot("classic_05_vip_benefits")

                // 4. Create custom book "装修账本", isolate bills, budget, monthlyFinancialReview vs global assetRunway
                web.run("go('home'); $('home-book-chip').click();")
                web.await("document.querySelector('#book-create-btn') && !/VIP 专属/.test(document.querySelector('#book-create-btn').textContent)")
                web.run("$('book-create-btn').click()")
                web.await("document.querySelector('#book-name-input')")
                web.run(
                    """
                    $('book-name-input').value = '装修账本';
                    document.querySelector('[data-pick-book-icon="home"]').click();
                    """.trimIndent(),
                )
                screenshot("classic_06_book_editor")
                web.run("$('book-editor-submit').click()")
                web.await("!document.querySelector('#sheet').open && document.querySelector('#home-book-name')?.textContent === '装修账本'")

                val activeUid = requireNotNull(app.store.activeBookUid())
                createdBookUid = activeUid

                // Add asset account & bills in both books to verify isolation + global runway
                val shanghai = ZoneId.of("Asia/Shanghai")
                val now = System.currentTimeMillis()
                val currentMonth = YearMonth.now(shanghai).toString()
                app.store.saveAccount(
                    LedgerAccount(name = "测试储蓄卡", description = "储蓄", amountCents = 1_000_000L, kind = "bank_cmb", type = AccountType.ASSET),
                )
                val baselineDefaultExpense = app.store.monthlyFinancialReview(currentMonth, nowMs = now, zone = shanghai, bookUid = null).expenseCents
                val defaultRecord = app.store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", now),
                        bill = ParsedBill(5_000L, Direction.EXPENSE, "默认早餐", "餐饮", now, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )
                val customRecord = app.store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", now),
                        bill = ParsedBill(120_000L, Direction.EXPENSE, "瓷砖采购", "居住", now, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = activeUid,
                    ),
                )
                LedgerPlans(app.store, activeUid).setBudget(currentMonth, 500_000L)
                LedgerPlans(app.store, null).setBudget(currentMonth, 200_000L)

                val customReview = app.store.monthlyFinancialReview(currentMonth, nowMs = now + 1000L, zone = shanghai, bookUid = activeUid)
                val defaultReview = app.store.monthlyFinancialReview(currentMonth, nowMs = now + 1000L, zone = shanghai, bookUid = null)
                assertEquals(120_000L, customReview.expenseCents)
                assertEquals(500_000L, customReview.budgetCents)
                assertEquals(baselineDefaultExpense + 5_000L, defaultReview.expenseCents)
                assertEquals(200_000L, defaultReview.budgetCents)
                val globalRunway = app.store.assetRunway(nowMs = now + 1000L, zone = shanghai)
                assertEquals(globalRunway, customReview.runway)
                assertEquals(globalRunway, defaultReview.runway)
                assertTrue(globalRunway.monthlyBurnCents > 0L)

                app.changed()
                web.run("refresh(true); go('home')")
                web.await("document.querySelector('#home-book-name')?.textContent === '装修账本' && document.querySelector('#budget-limit')?.textContent?.includes('5,000')")
                assertTrue(web.value("document.querySelector('#home-book-name').getBoundingClientRect().width").toDouble() >= 40.0)
                screenshot("classic_07_home_book_bar")

                web.run("go('ledger')")
                web.await("page === 'ledger' && !document.querySelector('.tab-base') && document.querySelector('#entries')?.textContent?.includes('瓷砖采购') && !document.querySelector('#entries')?.textContent?.includes('默认早餐')")
                assertTrue(web.value("document.querySelector('#ledger-book-name').getBoundingClientRect().width").toDouble() >= 40.0)
                assertTrue(kotlin.math.abs(web.value("document.querySelector('#ledger').getBoundingClientRect().left").toDouble()) < 2.0)
                screenshot("classic_08_ledger_book_bar")

                web.run("$('ledger-book-chip').click()")
                web.await("document.querySelectorAll('.book-list-item').length >= 2")
                screenshot("classic_09_book_switcher")
                web.run("closeSheet(false)")

                // 5. Simulate expired VIP -> verify read/search/export + capture fallback to default + create/theme guards
                val activeAccountId = JSONObject(app.cloud.state.value.toString()).getString("accountId")
                app.cloud.session.saveVipState(activeAccountId, "expired", "yearly", Instant.now().minusSeconds(120).toString())
                assertFalse(app.cloud.isVipActive())
                assertNull(app.targetCaptureBookUid())

                // Capture falls back to default book (never drops)
                val captured = runBlocking {
                    app.coordinator.acceptRecognition(
                        Capture(Source.NOTIFICATION, "com.tencent.mm", "微信支付收款或付款测试 ${UUID.randomUUID()}", now + 2000L),
                        ParsedBill(1_500L, Direction.EXPENSE, "自动奶茶", "餐饮", now + 2000L, "TX_${tag}", true, "", true),
                        allowed = { true },
                    )
                } as IngestResult.Saved
                assertNull(captured.record.bookUid)

                // Existing custom book still viewable & exportable via CSV
                assertTrue(app.store.recordsForBook(activeUid).any { it.uid == customRecord.uid })
                val csvOut = ByteArrayOutputStream()
                assertEquals(1, LedgerCsvExport.write(app.store.recordsForBook(activeUid), LedgerCsvExport.Format.GENERAL, csvOut))
                assertTrue(csvOut.toString("UTF-8").contains("瓷砖采购"))

                scenario.onActivity { activity ->
                    val bridge = LedgerWebBridge(activity)
                    val deniedBook = JSONObject(bridge.saveBook(JSONObject().put("name", "到期新建").put("icon", "car").toString()))
                    assertFalse(deniedBook.getBoolean("ok"))
                    assertTrue(deniedBook.getBoolean("vipRequired"))

                    val deniedBill = JSONObject(
                        bridge.save(
                            JSONObject()
                                .put("id", 0)
                                .put("amount", "10.00")
                                .put("direction", "EXPENSE")
                                .put("merchant", "阻止入自定义")
                                .put("category", "餐饮")
                                .put("occurredAt", now)
                                .put("note", "")
                                .put("bookUid", activeUid)
                                .toString(),
                        ),
                    )
                    assertFalse(deniedBill.getBoolean("ok"))
                    assertTrue(deniedBill.getBoolean("vipRequired"))

                    val deniedTheme = JSONObject(bridge.applyAppearanceTheme("theme-2", "{}"))
                    assertFalse(deniedTheme.getBoolean("ok"))
                    assertTrue(deniedTheme.getBoolean("vipRequired"))
                }

                // 6. Restore real server VIP state -> switch to theme-2 via UI and capture theme-2 screenshots
                runBlocking { app.cloud.vipOverview() }
                assertTrue(app.cloud.isVipActive())

                web.run("go('themes')")
                web.await("page === 'themes' && document.querySelector('#theme-list [data-theme=\"theme-2\"]')")
                web.run("document.querySelector('#theme-list [data-theme=\"theme-2\"]').click()")
                web.await("page === 'theme-preview' && document.querySelector('#apply-theme').textContent === '应用主题'")
                web.run("$('apply-theme').click()")
                SystemClock.sleep(600)
                val reloadDeadline = SystemClock.elapsedRealtime() + 15_000
                while (true) {
                    val readyAfterReload = runCatching {
                        web.value(
                            "Boolean(window.LedgerThemes && LedgerThemes.current() === 'theme-2' && window.LedgerUI && document.readyState === 'complete' && document.querySelector('#home-book-chip') && document.querySelector('#home-book-name')?.textContent === '装修账本')",
                            1_500,
                        ) == "true"
                    }.getOrDefault(false)
                    if (readyAfterReload) break
                    if (SystemClock.elapsedRealtime() >= reloadDeadline) {
                        error("Timed out waiting for WebView reload into theme-2")
                    }
                    SystemClock.sleep(200)
                }

                web.run("go('home')")
                web.await("page === 'home' && !document.querySelector('.tab-base') && document.querySelector('#home-book-name')?.textContent === '装修账本'")
                assertTrue(web.value("document.querySelector('#home-book-name').getBoundingClientRect().width").toDouble() >= 40.0)
                screenshot("theme2_01_home_book_bar")

                web.run("go('ledger')")
                web.await("page === 'ledger' && !document.querySelector('.tab-base') && document.querySelector('#entries')?.textContent?.includes('瓷砖采购')")
                assertTrue(web.value("document.querySelector('#ledger-book-name').getBoundingClientRect().width").toDouble() >= 40.0)
                assertTrue(kotlin.math.abs(web.value("document.querySelector('#ledger').getBoundingClientRect().left").toDouble()) < 2.0)
                screenshot("theme2_02_ledger_book_bar")

                web.run("$('ledger-book-chip').click()")
                web.await("document.querySelectorAll('.book-list-item').length >= 2")
                screenshot("theme2_03_book_switcher")
                web.run("closeSheet(false)")

                web.run("document.querySelector('[data-record]')?.click()")
                web.await("document.querySelector('#record-page-edit') && document.querySelector('.record-page-facts')?.textContent?.includes('装修账本')")
                web.run("$('record-page-edit').click()")
                web.await("document.querySelector('#record-book-value')?.textContent === '装修账本'")
                screenshot("theme2_04_record_book_chip")
                web.run("window.LedgerUI.back(); window.LedgerUI.back();")
                web.await("!recordPanelOpen && !recordPanelClosing")

                web.run("window.LedgerVip.enter('settings')")
                web.await("page === 'vip-benefits' && document.querySelector('#vip-benefits').classList.contains('mobile-active') && document.querySelector('#vip-benefits .vip-body')?.hidden === false")
                assertTrue(web.value("document.querySelector('#vip-benefits .vip-card').getBoundingClientRect().height").toDouble() > 80.0)
                screenshot("theme2_05_vip_benefits")

                web.run("go('account-profile')")
                web.await("page === 'account-profile' && /已启用/.test(document.querySelector('#account-recovery-status')?.textContent || '')")
                screenshot("theme2_06_account_profile_recovery")

                // 7. Logout -> forgot password recovery reset -> auto-login + rotated recovery code
                runBlocking { app.cloud.action("logout", JSONObject()) }
                web.await("window.CloudAccount && $('profile-user').textContent === '未登录'")

                web.run("go('settings'); $('cloud-account').click();")
                web.await("document.querySelector('#cloud-forgot-password')")
                web.run("$('cloud-forgot-password').click()")
                web.await("document.querySelector('#recovery-reset-form')")
                screenshot("theme2_07_forgot_password")

                web.run(
                    """
                    $('recovery-username').value = ${JSONObject.quote(username)};
                    $('recovery-code').value = ${JSONObject.quote(initialRecoveryCode)};
                    $('recovery-new-password').value = ${JSONObject.quote(pass2)};
                    $('recovery-reset-submit').click();
                    """.trimIndent(),
                )
                web.await(
                    "document.querySelector('#sheet')?.open && " +
                        "document.querySelector('#sheet').dataset.sheetVariant === 'recovery-issued' && " +
                        "/^77REC-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(document.querySelector('#recovery-issued-code')?.textContent || '')",
                )
                val rotatedCode = web.text("document.querySelector('#recovery-issued-code').textContent")
                assertNotEquals(initialRecoveryCode, rotatedCode)
                screenshot("theme2_08_recovery_rotated")
                web.run("$('recovery-ack-btn').click()")

                // 8. Delete custom book & verify bill migrated back to 日常账本
                val moved = app.store.deleteBook(activeUid)
                assertTrue(moved >= 1)
                createdBookUid = null
                assertNull(app.store.activeBookUid())
                val migrated = app.store.recordsForBook(null).single { it.uid == customRecord.uid }
                assertNull(migrated.bookUid)
                assertTrue(app.store.get(defaultRecord.id) != null)
            }
        } finally {
            createdBookUid?.let { runCatching { app.store.deleteBook(it) } }
            app.store.setActiveBookUid(null)
            AppAppearance.select(app, "classic")
            runBlocking { runCatching { app.cloud.action("logout", JSONObject()) } }
            app.cloud.session.activeUser = ""
            app.cloud.session.activeUsername = ""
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
              const toast = document.querySelector('.toast.show');
              const settled = !document.querySelector('.tab-base')
                && !sheet?._morph
                && !sheet?.classList?.contains('fluid-pending')
                && !sheet?.classList?.contains('sheet-closing')
                && !panel?._morph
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
            const imgs = [...document.querySelectorAll('.screen.mobile-active img, dialog[open] img')]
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
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        automation.waitForIdle(250, 3_000)
        SystemClock.sleep(500)
        val bitmap = requireNotNull(automation.takeScreenshot()) { "Screenshot failed: $name" }
        try {
            File(app.cacheDir, "review_$name.png").outputStream().use {
                check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
        } finally {
            bitmap.recycle()
        }
    }
}
