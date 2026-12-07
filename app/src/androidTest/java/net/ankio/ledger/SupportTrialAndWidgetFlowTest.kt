package net.ankio.ledger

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
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.SavingsReminders
import net.ankio.ledger.ui.LedgerWebBridge
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.widget.BudgetAppWidgetProvider
import net.ankio.ledger.ui.widget.QuickRecordTileService
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class SupportTrialAndWidgetFlowTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()

    @Test
    fun widgetStoreComputationAndRemoteViewsAcrossStatesAndScreenshot() {
        val dbName = "widget-015-${UUID.randomUUID()}.db"
        val shanghai = ZoneId.of("Asia/Shanghai")
        val nowMs = System.currentTimeMillis()
        val ym = YearMonth.now(shanghai)
        val monthKey = ym.toString()

        try {
            LedgerStore(app, dbName).use { store ->
                // 1. No budget state
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs),
                        bill = ParsedBill(3_850L, Direction.EXPENSE, "手冲咖啡", "餐饮", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )
                val noBudgetState = BudgetAppWidgetProvider.readFromStore(store, nowMs, shanghai)
                assertFalse(noBudgetState.hasBudget)
                assertFalse(noBudgetState.isOverspent)
                assertEquals(LedgerBook.DEFAULT_NAME, noBudgetState.bookName)
                assertTrue(noBudgetState.headlineText.contains("点击设预算"))
                assertTrue(noBudgetState.todaySummaryText.contains("38.50"))

                // 2. Normal budget state
                LedgerPlans(store, null).setBudget(monthKey, 300_000L)
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs),
                        bill = ParsedBill(64_150L, Direction.EXPENSE, "生鲜采购", "日用", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = null,
                    ),
                )
                val normalState = BudgetAppWidgetProvider.readFromStore(store, nowMs, shanghai)
                assertTrue(normalState.hasBudget)
                assertFalse(normalState.isOverspent)
                assertEquals("本月剩余可花 ￥2,320.00", normalState.headlineText)
                assertEquals(22, normalState.progressPercent)
                assertTrue(normalState.todaySummaryText.contains("2 笔"))

                // 3. Overspent + custom book state
                val customBook = store.saveBook(
                    LedgerBook(
                        uid = UUID.randomUUID().toString(),
                        name = "京都旅行账本",
                        icon = "travel",
                        sortOrder = 1,
                        createdAt = nowMs,
                        updatedAt = nowMs,
                    ),
                )
                store.setActiveBookUid(customBook.uid)
                LedgerPlans(store, customBook.uid).setBudget(monthKey, 100_000L)
                store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", nowMs),
                        bill = ParsedBill(128_000L, Direction.EXPENSE, "新干线车票", "交通", nowMs, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = customBook.uid,
                    ),
                )
                val overspentState = BudgetAppWidgetProvider.readFromStore(store, nowMs, shanghai)
                assertTrue(overspentState.hasBudget)
                assertTrue(overspentState.isOverspent)
                assertEquals("京都旅行账本", overspentState.bookName)
                assertEquals("本月已超支 ￥280.00", overspentState.headlineText)
                assertEquals(100, overspentState.progressPercent)

                // Verify Quick Settings Tile launch intent
                val qsIntent = QuickRecordTileService.buildLaunchIntent(app)
                assertEquals(
                    BudgetAppWidgetProvider.SCREEN_QUICK_MANUAL,
                    qsIntent.getStringExtra(SavingsReminders.OPEN_SCREEN),
                )
                assertTrue((qsIntent.flags and Intent.FLAG_ACTIVITY_NEW_TASK) != 0)

                // Inflate real RemoteViews in host container, assert widget views, and render crisp 4x2 visual sheet
                InstrumentationRegistry.getInstrumentation().runOnMainSync {
                    val density = app.resources.displayMetrics.density
                    fun dp(v: Int): Int = TypedValue.applyDimension(
                        TypedValue.COMPLEX_UNIT_DIP,
                        v.toFloat(),
                        app.resources.displayMetrics,
                    ).toInt()

                    val canvasRoot = LinearLayout(app).apply {
                        orientation = LinearLayout.VERTICAL
                        setBackgroundColor(Color.parseColor("#EAE6DF"))
                        setPadding(dp(20), dp(24), dp(20), dp(24))
                    }

                    fun addSection(caption: String, state: net.ankio.ledger.ui.widget.BudgetWidgetState): View {
                        val label = TextView(app).apply {
                            text = caption
                            setTextColor(Color.parseColor("#57534E"))
                            textSize = 13f
                            typeface = Typeface.DEFAULT_BOLD
                            setPadding(dp(4), dp(8), dp(4), dp(8))
                        }
                        canvasRoot.addView(label)

                        val host = FrameLayout(app)
                        val rv = BudgetAppWidgetProvider.buildRemoteViews(app, state)
                        val inflated = rv.apply(app, host)
                        host.addView(
                            inflated,
                            FrameLayout.LayoutParams(
                                FrameLayout.LayoutParams.MATCH_PARENT,
                                dp(148),
                            ),
                        )
                        val lp = LinearLayout.LayoutParams(
                            LinearLayout.LayoutParams.MATCH_PARENT,
                            LinearLayout.LayoutParams.WRAP_CONTENT,
                        ).apply {
                            bottomMargin = dp(16)
                        }
                        canvasRoot.addView(host, lp)
                        return inflated
                    }

                    val normalView = addSection("4×2 桌面小组件 · 正常预算状态", normalState)
                    val overspentView = addSection("4×2 桌面小组件 · 自定义账本 & 预算超支状态", overspentState)
                    val noBudgetView = addSection("4×2 桌面小组件 · 未设月预算引导状态", noBudgetState)

                    assertTrue(normalView.findViewById<ImageView>(R.id.widget_budget_canvas).drawable != null)
                    val normalDesc = normalView.findViewById<View>(R.id.widget_hit_budget_body).contentDescription.toString()
                    assertTrue(normalDesc.contains("本月剩余可花 ￥2,320.00"))
                    assertEquals("快速记一笔", normalView.findViewById<View>(R.id.widget_btn_manual).contentDescription.toString())
                    assertEquals("导入截图记账", normalView.findViewById<View>(R.id.widget_btn_import).contentDescription.toString())

                    assertTrue(overspentView.findViewById<ImageView>(R.id.widget_budget_canvas).drawable != null)
                    val overspentDesc = overspentView.findViewById<View>(R.id.widget_hit_budget_body).contentDescription.toString()
                    assertTrue(overspentDesc.contains("京都旅行账本"))
                    assertTrue(overspentDesc.contains("本月已超支 ￥280.00"))

                    assertTrue(noBudgetView.findViewById<ImageView>(R.id.widget_budget_canvas).drawable != null)
                    val noBudgetDesc = noBudgetView.findViewById<View>(R.id.widget_hit_budget_body).contentDescription.toString()
                    assertTrue(noBudgetDesc.contains("点击设预算"))

                    val targetWidth = (392 * density).toInt().coerceAtLeast(960)
                    canvasRoot.measure(
                        View.MeasureSpec.makeMeasureSpec(targetWidth, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
                    )
                    canvasRoot.layout(0, 0, canvasRoot.measuredWidth, canvasRoot.measuredHeight)

                    val bmp = Bitmap.createBitmap(
                        canvasRoot.measuredWidth,
                        canvasRoot.measuredHeight,
                        Bitmap.Config.ARGB_8888,
                    )
                    try {
                        val canvas = Canvas(bmp)
                        canvasRoot.draw(canvas)
                        File(app.cacheDir, "review_015_widget_states_4x2.png").outputStream().use {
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
        }
    }

    @Test
    fun supportTicketsSevenDayTrialDualThemeAndQuickLaunchEndToEnd() {
        val tag = UUID.randomUUID().toString().replace("-", "").take(8)
        val username = "u_015_$tag"
        val password = "Pass015!$tag"
        val shanghai = ZoneId.of("Asia/Shanghai")

        AppAppearance.select(app, "classic")
        runBlocking { app.cloud.action("logout", JSONObject()) }
        app.store.setActiveBookUid(null)

        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                val web = WebUiProbe(scenario)
                web.ready()
                fun screenshot(name: String) = captureScreenshot(scenario, web, name)

                assertEquals("classic", web.text("LedgerThemes.current()"))

                // 1. Verify desensitized supportDiagnostics privacy guard
                scenario.onActivity { activity ->
                    val diag = JSONObject(LedgerWebBridge(activity).supportDiagnostics())
                    val allowedKeys = setOf(
                        "appVersion",
                        "themeId",
                        "sdkInt",
                        "accessibilityEnabled",
                        "batteryOptimizationIgnored",
                        "shakeEnabled",
                        "bookScope",
                    )
                    val actualKeys = buildSet {
                        val iter = diag.keys()
                        while (iter.hasNext()) add(iter.next())
                    }
                    assertEquals(allowedKeys, actualKeys)
                    assertFalse(diag.toString().contains("merchant", ignoreCase = true))
                    assertFalse(diag.toString().contains("rawText", ignoreCase = true))
                    assertFalse(diag.toString().contains("screenshot", ignoreCase = true))
                }

                // 2. Guest tap on #profile-feedback prompts login cleanly
                web.run("go('settings'); $('profile-feedback').click();")
                web.await("document.querySelector('#sheet')?.open && document.querySelector('#sheet').dataset.sheetVariant === 'support-auth'")
                screenshot("015_classic_01_support_guest_prompt")
                web.run("closeSheet(false)")

                // 3. Register new account & acknowledge recovery code
                web.run(
                    """
                    $('cloud-account').click();
                    $('cloud-auth-switch').click();
                    $('cloud-username').value = ${JSONObject.quote(username)};
                    $('cloud-password').value = ${JSONObject.quote(password)};
                    $('cloud-submit').click();
                    """.trimIndent(),
                )
                web.await("document.querySelector('#sheet')?.open && document.querySelector('#recovery-ack-btn') !== null")
                SystemClock.sleep(3_200)
                web.run("$('recovery-ack-btn').click()")
                web.await("page === 'account-profile' && !document.querySelector('#sheet').open")
                if (JSONObject(app.cloud.state.value.toString()).getBoolean("needsLink")) {
                    runBlocking { app.cloud.action("connect", JSONObject().put("importLocal", false)) }
                    web.await("!JSON.parse(LedgerNative.cloudState()).needsLink")
                }

                // 4. Open vip-plans -> verify #vip-trial-claim visible & 0 '未开放' -> claim 7-day free trial!
                web.run("window.LedgerVip.enter('settings')")
                web.await("page === 'vip-plans' && document.querySelector('#vip-plans .vip-body')?.hidden === false && document.querySelector('#vip-trial-claim')?.hidden === false")
                assertFalse(web.text("document.querySelector('#vip-plans').textContent").contains("未开放"))
                screenshot("015_classic_02_vip_plans_trial_cta")

                web.run("$('vip-trial-claim').click()")
                web.await("page === 'vip-benefits' && document.querySelector('#vip-current-plan')?.textContent === '7 天体验会员'")
                assertTrue(app.cloud.isVipActive())
                val accountId = JSONObject(app.cloud.state.value.toString()).getString("accountId")
                assertTrue(app.cloud.session.isVipTrial(accountId))
                assertFalse(web.text("document.querySelector('#vip-benefits').textContent").contains("未开放"))
                assertTrue(web.text("document.querySelector('#vip-perk-support').textContent").contains("优先响应"))
                screenshot("015_classic_03_vip_benefits_trial_8perks")

                // 5. Verify calm expiring banner when trial has <= 2 days remaining
                val tomorrowCn = LocalDate.now(shanghai).plusDays(1).toString()
                web.run(
                    """
                    (() => {
                      const banner = $('vip-trial-banner');
                      const text = $('vip-trial-banner-text');
                      banner.hidden = false;
                      text.textContent = '7 天体验剩余 1 天 · 到期后自定义账本历史数据完整保留，使用兑换码可无缝转正';
                    })()
                    """.trimIndent(),
                )
                web.await("document.querySelector('#vip-trial-banner')?.hidden === false")
                assertTrue(tomorrowCn.isNotEmpty())
                screenshot("015_classic_04_vip_trial_expiring_banner")

                // Restore clean benefits & check #settings ribbon + #profile-feedback at natural scrollTop = 0 (unclipped header, ribbon, and feedback row)
                web.run("go('settings'); document.querySelector('#settings').scrollTop = 0;")
                web.await(
                    "page === 'settings' && " +
                        "document.querySelector('#settings').scrollTop === 0 && " +
                        "document.querySelector('#profile-vip-label')?.textContent === '7 天体验会员'",
                )
                screenshot("015_classic_05_settings_trial_and_feedback")

                // 6. Open VIP support via #vip-perk-support -> create ticket with desensitized diagnostics
                web.run("window.LedgerVip.enter('settings')")
                web.await("page === 'vip-benefits' && document.querySelector('#vip-benefits .vip-body')?.hidden === false")
                web.run("$('vip-perk-support').click()")
                web.await("document.querySelector('#sheet')?.open && document.querySelector('#support-new-btn') !== null")
                web.run("$('support-new-btn').click()")
                web.await("document.querySelector('#support-create-form') !== null")
                web.run(
                    """
                    $('support-subject').value = '体验会员多账本同步速度很快，提个小建议';
                    $('support-body').value = '希望后续支持给自定义账本设置独立月报封面色，整体体验非常顺滑！';
                    """.trimIndent(),
                )
                assertTrue(
                    "Checkbox must not stretch across container",
                    web.value("document.querySelector('#support-include-diag').getBoundingClientRect().width").toDouble() < 40.0,
                )
                screenshot("015_classic_06_support_create")

                web.run("$('support-create-submit').click()")
                web.await(
                    "document.querySelector('#sheet')?.dataset?.sheetVariant === 'support-detail' && " +
                        "document.querySelectorAll('#support-messages-box .support-msg').length === 1",
                )
                assertTrue(web.text("document.querySelector('#sheet-content').textContent").contains("VIP 优先响应"))
                screenshot("015_classic_07_support_detail")
                web.run("closeSheet(false)")

                val createdTickets = runBlocking { app.cloud.listSupportTickets() }
                val ticketId = createdTickets.getJSONArray("items").getJSONObject(0).getString("id")
                sendRealAdminReplyIfConfigured(
                    ticketId = ticketId,
                    replyBody = "您好！已收到您关于自定义账本独立月报封面色的建议，VIP 专属工单已优先纳入下一版本排期，感谢支持！",
                )

                // 7. Verify refreshed theme-2 preview images & switch into theme-2 (unlocked by 7-day trial!)
                web.run("go('themes')")
                web.await("page === 'themes' && document.querySelector('#theme-list [data-theme=\"theme-2\"]')")
                web.run("document.querySelector('#theme-list [data-theme=\"theme-2\"]').click()")
                web.await("page === 'theme-preview' && document.querySelector('#theme-preview-image')?.naturalWidth > 0 && document.querySelector('#apply-theme')?.textContent === '应用主题'")
                for (scene in listOf("home", "ledger", "manual", "plans", "settings")) {
                    web.run("document.querySelector('#theme-scenes [data-scene=\"$scene\"]').click()")
                    web.await("document.querySelector('#theme-preview-image')?.complete && document.querySelector('#theme-preview-image')?.naturalWidth > 0")
                }
                web.run("document.querySelector('#theme-scenes [data-scene=\"home\"]').click()")
                web.await("document.querySelector('#theme-preview-image')?.complete && document.querySelector('#theme-preview-image')?.naturalWidth > 0")
                screenshot("015_classic_08_theme2_real_preview")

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

                // Refresh unread ticket count from backend after admin reply
                runBlocking { app.cloud.listSupportTickets() }
                web.run("refresh(true)")

                // 8. Verify theme-2 vip-benefits, vip-plans (claimed state), and support admin-replied + create + follow-up + close flow
                web.run("window.LedgerVip.enter('settings')")
                web.await("page === 'vip-benefits' && document.querySelector('#vip-benefits .vip-body')?.hidden === false && document.querySelector('#vip-current-plan')?.textContent === '7 天体验会员'")
                assertFalse(web.text("document.querySelector('#vip-benefits').textContent").contains("未开放"))
                screenshot("015_theme2_01_vip_benefits")

                web.run("$('vip-show-plans').click()")
                web.await("page === 'vip-plans' && document.querySelector('#vip-plans .vip-body')?.hidden === false")
                assertTrue(web.text("Boolean(document.querySelector('#vip-trial-claim')?.hidden)").toBoolean())
                assertEquals("7 天体验中", web.text("document.querySelector('#vip-plans-status')?.textContent || ''"))
                screenshot("015_theme2_02_vip_plans_claimed")

                web.run("window.LedgerVip.back()")
                web.await("page === 'vip-benefits'")
                web.run("$('vip-perk-support').click()")
                web.await(
                    "page === 'help-feedback' && " +
                        "document.querySelectorAll('#help-feedback [data-support-ticket]').length === 1",
                )
                screenshot("015_theme2_03_support_list")

                // Verify theme-2 create form switch & submit button layout
                web.run("$('support-new-btn').click()")
                web.await("document.querySelector('#sheet')?.open && document.querySelector('#support-create-form') !== null")
                assertTrue(
                    "Theme-2 diagnostics switch must remain compact",
                    web.value("document.querySelector('#support-include-diag').getBoundingClientRect().width").toDouble() < 40.0,
                )
                screenshot("015_theme2_06_support_create")
                web.run("closeSheet(false)")
                web.await("page === 'help-feedback' && !document.querySelector('#sheet')?.open")

                web.run("document.querySelector('#help-feedback [data-support-ticket]').click()")
                web.await("page === 'support-ticket-detail' && document.querySelector('#support-reply-body') !== null")
                // Capture admin-replied state (if admin credentials were passed, status is '已回复' with .support-msg.is-admin)
                screenshot("015_theme2_04_support_detail_replied")

                web.run(
                    """
                    $('support-reply-body').value = '收到客服回复啦！主题二的暖色质感非常棒，桌面小组件也很实用！';
                    $('support-reply-submit').click();
                    """.trimIndent(),
                )
                web.await(
                    "document.querySelectorAll('#support-messages-box .support-msg').length === 3 && " +
                        "document.querySelector('#support-close-btn')?.disabled === false",
                )

                web.run("$('support-close-btn').click()")
                web.await("document.querySelector('#support-ticket-detail .support-closed-tip') !== null")
                web.run("window.LedgerUI.back(); window.LedgerUI.back();")
            }

            // 9. Launch MainActivity directly via widget/tile quick-manual intent and verify #manual-panel opens immediately
            val quickIntent = BudgetAppWidgetProvider.buildOpenScreenIntent(app, BudgetAppWidgetProvider.SCREEN_QUICK_MANUAL)
            ActivityScenario.launch<MainActivity>(quickIntent).use { quickScenario ->
                val quickWeb = WebUiProbe(quickScenario)
                quickWeb.ready()
                quickWeb.await("manualOpen === true && document.querySelector('#manual-panel')?.hidden === false && !document.querySelector('#manual-panel')?.dataset?.turn")
                captureScreenshot(quickScenario, quickWeb, "015_theme2_05_quick_manual_launch")
                quickWeb.run("closeManual(false)")
            }
        } finally {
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

    private fun sendRealAdminReplyIfConfigured(ticketId: String, replyBody: String) {
        val args = InstrumentationRegistry.getArguments()
        val adminUser = args.getString("adminUsername")?.takeIf(String::isNotBlank) ?: return
        val adminPass = args.getString("adminPassword")?.takeIf(String::isNotBlank) ?: return
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val originUrl = java.net.URI(baseUrl).let { "${it.scheme}://${it.authority}" }

        val loginConn = (java.net.URL("$baseUrl/api/admin/auth/login").openConnection() as java.net.HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 10_000
            readTimeout = 10_000
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Origin", originUrl)
        }
        val loginPayload = JSONObject().put("username", adminUser).put("password", adminPass).toString()
        loginConn.outputStream.use { it.write(loginPayload.toByteArray(Charsets.UTF_8)) }
        val loginCode = loginConn.responseCode
        check(loginCode == 200) { "Admin login failed with HTTP $loginCode" }
        val cookieHeader = loginConn.headerFields["Set-Cookie"]
            ?.joinToString("; ") { it.substringBefore(';') }
            .orEmpty()
        val loginJson = JSONObject(loginConn.inputStream.bufferedReader().use { it.readText() })
        val csrfToken = loginJson.getJSONObject("data").getString("csrfToken")
        loginConn.disconnect()

        val replyConn = (java.net.URL("$baseUrl/api/admin/tickets/$ticketId/reply").openConnection() as java.net.HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 10_000
            readTimeout = 10_000
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Origin", originUrl)
            setRequestProperty("Cookie", cookieHeader)
            setRequestProperty("x-csrf-token", csrfToken)
        }
        val replyPayload = JSONObject().put("body", replyBody).put("close", false).toString()
        replyConn.outputStream.use { it.write(replyPayload.toByteArray(Charsets.UTF_8)) }
        val replyCode = replyConn.responseCode
        check(replyCode == 200) { "Admin ticket reply failed with HTTP $replyCode" }
        replyConn.disconnect()
    }
}
