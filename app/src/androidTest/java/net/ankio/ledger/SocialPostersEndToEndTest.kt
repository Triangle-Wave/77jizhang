package net.ankio.ledger

import android.content.ContentUris
import android.graphics.Bitmap
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.MediaStore
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.PersonalFinanceStore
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
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class SocialPostersEndToEndTest {
    private val app: LedgerApp get() = ApplicationProvider.getApplicationContext()

    @Test
    fun bookReceiptAndGearDiplomaPostersSaveAndShareEndToEnd() {
        val shanghai = ZoneId.of("Asia/Shanghai")
        val prevAppearance = AppAppearance.current(app).id
        val prevBookUid = app.store.activeBookUid()
        val tag = UUID.randomUUID().toString().replace("-", "").take(6)
        val tripBookUid = UUID.randomUUID().toString()
        val emptyBookUid = UUID.randomUUID().toString()
        val camUid = "cam$tag"
        val fitUid = "fit$tag"

        fun dayMs(dayOfMonth: Int, hour: Int): Long =
            LocalDate.of(2026, 11, dayOfMonth).atTime(hour, 15).atZone(shanghai).toInstant().toEpochMilli()

        val testStartMs = System.currentTimeMillis()
        AppAppearance.select(app, "theme-2")

        synchronized(app.store) {
            app.store.saveBook(
                LedgerBook(
                    uid = tripBookUid,
                    name = "泉州 5 天 4 晚逛吃总账",
                    icon = "travel",
                    sortOrder = 1,
                    createdAt = dayMs(18, 9),
                    updatedAt = dayMs(22, 20),
                    totalBudgetCents = 500_000L,
                ),
            )
            app.store.saveBook(
                LedgerBook(
                    uid = emptyBookUid,
                    name = "空白待开启账本",
                    icon = "decor",
                    sortOrder = 2,
                    createdAt = dayMs(18, 9),
                    updatedAt = dayMs(18, 9),
                    totalBudgetCents = 3_000_000L,
                ),
            )

            val entries = listOf(
                Triple(22_000L, "秉正堂石花膏" to "餐饮", dayMs(18, 14)),
                Triple(217_000L, "肃清门南音古城美宿" to "住宿", dayMs(18, 18)),
                Triple(22_000L, "秉正堂石花膏" to "餐饮", dayMs(19, 15)),
                Triple(27_250L, "西街钟楼肉粽老铺" to "餐饮", dayMs(19, 19)),
                Triple(20_000L, "巴浪鱼独立咖啡馆" to "饮品", dayMs(20, 10)),
                Triple(21_600L, "秉正堂石花膏" to "餐饮", dayMs(20, 16)),
                Triple(27_250L, "西街钟楼肉粽老铺" to "餐饮", dayMs(21, 12)),
                Triple(85_170L, "开元寺簪花围非遗馆" to "玩乐", dayMs(21, 15)),
                Triple(19_730L, "巴浪鱼独立咖啡馆" to "饮品", dayMs(22, 11)),
            )
            entries.forEach { (cents, pair, ts) ->
                app.store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", ts),
                        bill = ParsedBill(cents, Direction.EXPENSE, pair.first, pair.second, ts, null, true, "", true),
                        state = RecordState.POSTED,
                        bookUid = tripBookUid,
                    ),
                )
            }

            PersonalFinanceStore.saveGearItem(
                app.store,
                JSONObject()
                    .put("uid", camUid)
                    .put("name", "富士 X100VI 旁轴相机")
                    .put("category", "影像音频")
                    .put("icon", "camera")
                    .put("purchaseCents", 298_840L)
                    .put("purchasedDate", LocalDate.now(shanghai).minusDays(619).toString())
                    .put("mode", "DAILY")
                    .put("useCount", 86)
                    .put("targetUnitCents", 500L),
            )
            PersonalFinanceStore.saveGearItem(
                app.store,
                JSONObject()
                    .put("uid", fitUid)
                    .put("name", "私教健身年卡")
                    .put("category", "运动健身")
                    .put("icon", "dumbbell")
                    .put("purchaseCents", 240_000L)
                    .put("purchasedDate", LocalDate.now(shanghai).minusDays(84).toString())
                    .put("mode", "PER_USE")
                    .put("useCount", 24)
                    .put("targetUnitCents", 5_000L),
            )
        }

        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                val web = WebUiProbe(scenario)
                web.ready()
                web.run(
                    """
                    try { localStorage.setItem('ledger.firstUse.completed', '1'); } catch (_) {}
                    const fu = document.getElementById('first-use');
                    if (fu && fu.open && typeof fu.close === 'function') fu.close();
                    if (window.refresh) refresh();
                    """.trimIndent(),
                )
                web.await("window.ThemeTwoLedgerBooks && window.ThemeTwoGearStudio && window.ThemeTwoSocialPosters")

                // 1. Verify Kotlin topMerchants aggregation on tripBookUid
                val reportJson = JSONObject(web.text("LedgerNative.bookSummaryReport(${JSONObject.quote(tripBookUid)})"))
                assertTrue(reportJson.getBoolean("ok"))
                val merchants = reportJson.getJSONArray("topMerchants")
                assertEquals(5, merchants.length())
                assertEquals("秉正堂石花膏", merchants.getJSONObject(0).getString("merchant"))
                assertEquals(3, merchants.getJSONObject(0).getInt("count"))
                assertEquals(5, reportJson.getInt("spanDays"))

                // 2. Empty 0-record book guard must NOT open #sheet
                web.run("window.ThemeTwoLedgerBooks.open('home', ${JSONObject.quote(emptyBookUid)});")
                web.await("document.getElementById('lb-detail-receipt-pill') != null")
                web.run("document.getElementById('lb-detail-receipt-pill').click();")
                SystemClock.sleep(180)
                assertEquals("false", web.text("String(Boolean(document.getElementById('sheet')?.open))"))

                // 3. Populated book detail -> verify 30..34px capsule & capture detail screenshot
                web.run("window.ThemeTwoLedgerBooks.open('home', ${JSONObject.quote(tripBookUid)});")
                web.await("document.getElementById('lb-detail-receipt-pill') != null")
                val bookPillH = web.text("String(document.getElementById('lb-detail-receipt-pill').getBoundingClientRect().height)").toDouble()
                assertTrue("Book pill height $bookPillH not in 30..34", bookPillH in 30.0..34.0)
                captureScreenshot(scenario, web, "social_01_emu_book_detail")

                // 4. Open receipt drawer -> default hideAmounts ON, increment pax -> 2人, capture safe screenshot
                web.run("document.getElementById('lb-detail-receipt-pill').click();")
                web.await("document.querySelector('#sheet[open][data-sheet-variant=\"t2-book-poster\"]') != null")
                web.await("document.getElementById('sp-poster-canvas')?.width === 1080 && document.getElementById('sp-poster-canvas')?.height === 1440")
                assertEquals("true", web.text("document.getElementById('sp-privacy-toggle').getAttribute('aria-checked')"))
                web.run("document.getElementById('sp-pax-inc').click();")
                assertEquals("2人", web.text("document.getElementById('sp-pax-val').textContent"))
                captureScreenshot(scenario, web, "social_02_emu_book_receipt_safe")

                // 5. Toggle privacy OFF -> capture full screenshot -> toggle back ON & Save Album
                web.run("document.getElementById('sp-privacy-toggle').click();")
                assertEquals("false", web.text("document.getElementById('sp-privacy-toggle').getAttribute('aria-checked')"))
                captureScreenshot(scenario, web, "social_03_emu_book_receipt_full")

                web.run("document.getElementById('sp-privacy-toggle').click();")
                assertEquals("true", web.text("document.getElementById('sp-privacy-toggle').getAttribute('aria-checked')"))
                web.run("document.getElementById('sp-save-album').click();")
                SystemClock.sleep(300)
                val expectedBookPrefix = "77记账-book-${tripBookUid.take(8)}-receipt-safe"
                assertMediaStorePngSaved(expectedBookPrefix, testStartMs)

                // 6. Close sheet, navigate to Gear Studio detail for paid-off camera -> verify mint 30..34px capsule
                web.run("window.closeSheet();")
                web.await("!document.getElementById('sheet')?.open")
                web.run("window.ThemeTwoGearStudio.open('active');")
                web.await("document.querySelector('[data-open-gear=${JSONObject.quote(camUid)}]') != null")
                web.run("document.querySelector('[data-open-gear=${JSONObject.quote(camUid)}]').click();")
                web.await("document.getElementById('gs-det-poster') != null")
                assertEquals("true", web.text("String(document.getElementById('gs-det-poster').classList.contains('is-mint'))"))
                val gearPillH = web.text("String(document.getElementById('gs-det-poster').getBoundingClientRect().height)").toDouble()
                assertTrue("Gear pill height $gearPillH not in 30..34", gearPillH in 30.0..34.0)
                captureScreenshot(scenario, web, "social_04_emu_gear_detail")

                // 7. Open diploma drawer -> default hideAmounts ON, capture diploma & report cards, save album
                web.run("document.getElementById('gs-det-poster').click();")
                web.await("document.querySelector('#sheet[open][data-sheet-variant=\"t2-book-poster\"]') != null")
                web.await("document.getElementById('sp-poster-canvas')?.width === 1080")
                assertEquals("true", web.text("document.getElementById('sp-privacy-toggle').getAttribute('aria-checked')"))
                captureScreenshot(scenario, web, "social_05_emu_gear_diploma_safe")

                web.run("document.querySelector('[data-sp-style=\"report\"]').click();")
                assertEquals("true", web.text("document.querySelector('[data-sp-style=\"report\"]').getAttribute('aria-pressed')"))
                captureScreenshot(scenario, web, "social_06_emu_gear_report_safe")

                web.run("document.querySelector('[data-sp-style=\"diploma\"]').click();")
                web.run("document.getElementById('sp-save-album').click();")
                SystemClock.sleep(300)
                val expectedGearPrefix = "77记账-gear-${camUid.take(8)}-diploma-safe"
                assertMediaStorePngSaved(expectedGearPrefix, testStartMs)

                // 8. Tap Share Card -> verify Android native Chooser launches & capture screenshot
                web.run("document.getElementById('sp-share-card').click();")
                val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
                var chooserDump = ""
                for (attempt in 0 until 10) {
                    SystemClock.sleep(350)
                    chooserDump = ParcelFileDescriptor.AutoCloseInputStream(
                        automation.executeShellCommand("dumpsys activity activities"),
                    ).bufferedReader().use { it.readText() }
                    if (chooserDump.contains("ChooserActivity", ignoreCase = true)
                        || chooserDump.contains("ResolverActivity", ignoreCase = true)
                        || chooserDump.contains("sharesheet", ignoreCase = true)
                    ) {
                        break
                    }
                }
                assertTrue(
                    "Expected Android share chooser in activity stack",
                    chooserDump.contains("ChooserActivity", ignoreCase = true)
                        || chooserDump.contains("ResolverActivity", ignoreCase = true)
                        || chooserDump.contains("sharesheet", ignoreCase = true),
                )
                captureRawScreen("social_07_emu_share_chooser")
                automation.executeShellCommand("input keyevent 4").close()
                SystemClock.sleep(300)
                automation.executeShellCommand("input keyevent 4").close()
            }
        } finally {
            synchronized(app.store) {
                app.store.writableDatabase.delete("records", "book_uid IN (?, ?)", arrayOf(tripBookUid, emptyBookUid))
                app.store.deleteBook(tripBookUid)
                app.store.deleteBook(emptyBookUid)
                app.store.writableDatabase.delete("gear_items", "uid IN (?, ?)", arrayOf(camUid, fitUid))
                app.store.setActiveBookUid(prevBookUid)
            }
            AppAppearance.select(app, prevAppearance)
        }
    }

    private fun assertMediaStorePngSaved(displayNamePrefix: String, sinceMs: Long) {
        val resolver = app.contentResolver
        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.RELATIVE_PATH,
        )
        val selection = "${MediaStore.Images.Media.DISPLAY_NAME} LIKE ? AND ${MediaStore.Images.Media.DATE_ADDED} >= ?"
        val args = arrayOf("$displayNamePrefix%", ((sinceMs / 1000L) - 5L).toString())
        resolver.query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, projection, selection, args, "${MediaStore.Images.Media._ID} DESC")?.use { c ->
            assertTrue("Expected MediaStore row starting with $displayNamePrefix", c.moveToFirst())
            val id = c.getLong(0)
            val name = c.getString(1)
            val relPath = c.getString(2).orEmpty()
            assertTrue("Unexpected relative path: $relPath for $name", relPath.contains("77记账"))
            val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
            val header = ByteArray(8)
            val read = resolver.openInputStream(uri)?.use { it.read(header) } ?: -1
            assertEquals("Expected 8-byte PNG header in $name", 8, read)
            assertEquals(0x89.toByte(), header[0])
            assertEquals(0x50.toByte(), header[1])
            assertEquals(0x4E.toByte(), header[2])
            assertEquals(0x47.toByte(), header[3])
            return
        }
        error("MediaStore query returned null for $displayNamePrefix")
    }

    private fun captureRawScreen(name: String) {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        SystemClock.sleep(250)
        val bitmap = requireNotNull(automation.takeScreenshot()) { "Screenshot failed: $name" }
        try {
            val outDir = app.externalCacheDir ?: app.cacheDir
            File(outDir, "review_$name.png").outputStream().use {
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
        SystemClock.sleep(450)
        val bitmap = requireNotNull(automation.takeScreenshot()) { "Screenshot failed: $name" }
        try {
            val outDir = app.externalCacheDir ?: app.cacheDir
            File(outDir, "review_$name.png").outputStream().use {
                check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
        } finally {
            bitmap.recycle()
        }
    }
}
