package net.ankio.ledger

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.QuickSmartEntryStore
import net.ankio.ledger.ui.widget.BudgetAppWidgetProvider
import net.ankio.ledger.ui.widget.CompactRecordAppWidgetProvider
import net.ankio.ledger.ui.widget.QuickTapAppWidgetProvider
import net.ankio.ledger.ui.widget.QuickTapDebounceGuard
import net.ankio.ledger.ui.widget.ThemeTwoWidgetRenderer
import net.ankio.ledger.ui.widget.WidgetSharedSupport
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class WidgetFamilyV2InstrumentationTest {

    private val app: LedgerApp
        get() = ApplicationProvider.getApplicationContext()

    private fun countNonCreamPixels(bitmap: Bitmap): Int {
        var count = 0
        val w = bitmap.width
        val h = bitmap.height
        for (y in 0 until h step 4) {
            for (x in 0 until w step 4) {
                val p = bitmap.getPixel(x, y)
                if (Color.alpha(p) > 0 && p != ThemeTwoWidgetRenderer.COLOR_CANVAS_BASE) {
                    count++
                }
            }
        }
        return count
    }

    @Test
    fun offscreenCanvasRendersAllThreeWidgetsAcrossStatesWithinBinderByteLimit() {
        val shanghai = ZoneId.of("Asia/Shanghai")
        val today = LocalDate.of(2026, 11, 24)
        val ym = YearMonth.from(today)
        val nowMs = today.atTime(10, 30).atZone(shanghai).toInstant().toEpochMilli()
        val dbName = "widget_v2_render_${UUID.randomUUID().toString().replace("-", "").take(8)}.db"
        val store = LedgerStore(app, dbName)

        try {
            LedgerPlans(store, null).setBudget(ym.toString(), 400_000L)
            store.saveEdited(
                LedgerRecord(
                    capture = Capture(Source.MANUAL, "manual", "", nowMs),
                    bill = ParsedBill(5_950L, Direction.EXPENSE, "咖啡与地铁", "餐饮", nowMs, null, true, "", true),
                    state = RecordState.POSTED,
                ),
            )
            QuickSmartEntryStore.saveTemplate(store, 0L, "工作简餐", "食堂午餐", 1_800L, Direction.EXPENSE, "餐饮", "", false, nowMs, "三餐")
            QuickSmartEntryStore.saveTemplate(store, 0L, "日常咖啡", "美式", 990L, Direction.EXPENSE, "餐饮", "", false, nowMs, "咖啡茶饮")
            QuickSmartEntryStore.saveTemplate(store, 0L, "地铁通勤", "地铁", 400L, Direction.EXPENSE, "交通", "", false, nowMs, "公共交通")

            val compactNormal = CompactRecordAppWidgetProvider.readFromStore(store, nowMs, shanghai, isPrivacyMasked = false)
            val compactMasked = CompactRecordAppWidgetProvider.readFromStore(store, nowMs, shanghai, isPrivacyMasked = true)
            val budgetNormal = BudgetAppWidgetProvider.readFromStore(store, nowMs, shanghai, isPrivacyMasked = false)
            val budgetMasked = BudgetAppWidgetProvider.readFromStore(store, nowMs, shanghai, isPrivacyMasked = true)
            val quickTapState = QuickTapAppWidgetProvider.readFromStore(store, isPrivacyMasked = false)

            assertEquals(3, quickTapState.slots.size)
            assertTrue(quickTapState.slots.all { it.isConfiguredTemplate })
            assertEquals("metro", quickTapState.slots[0].iconId)
            assertEquals("coffee", quickTapState.slots[1].iconId)
            assertEquals("dining", quickTapState.slots[2].iconId)

            val bitmaps = listOf(
                ThemeTwoWidgetRenderer.renderCompact2x2(app, compactNormal, 170, 170),
                ThemeTwoWidgetRenderer.renderCompact2x2(app, compactMasked, 260, 260),
                ThemeTwoWidgetRenderer.renderBudget4x2(app, budgetNormal, 353, 170),
                ThemeTwoWidgetRenderer.renderBudget4x2(app, budgetMasked, 460, 240),
                ThemeTwoWidgetRenderer.renderQuickTap4x1(app, quickTapState, 353, 76),
                ThemeTwoWidgetRenderer.renderQuickTap4x1(app, quickTapState, 460, 110),
            )
            for (bmp in bitmaps) {
                assertTrue(bmp.width >= 64 && bmp.height >= 48)
                assertTrue("Bitmap exceeded safe Binder IPC threshold: ${bmp.allocationByteCount}", bmp.allocationByteCount <= ThemeTwoWidgetRenderer.MAX_BITMAP_BYTES)
                assertTrue("Expected rich non-blank offscreen rendering", countNonCreamPixels(bmp) > 40)
                bmp.recycle()
            }

            // Verify RemoteViews inflation with resized Bundle options
            val opts = Bundle().apply {
                putInt(android.appwidget.AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 340)
                putInt(android.appwidget.AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 78)
            }
            val host = FrameLayout(app)
            val view = QuickTapAppWidgetProvider.buildRemoteViews(app, quickTapState, opts).apply(app, host)
            assertNotNull(view.findViewById<ImageView>(R.id.quick_tap_widget_canvas).drawable)
        } finally {
            app.deleteDatabase(dbName)
            app.getSharedPreferences("ledger_books", Context.MODE_PRIVATE).edit().remove("active_book:$dbName").commit()
        }
    }

    @Test
    fun privacyBroadcastTogglesInPlaceAndRejectsForgedToken() {
        val original = WidgetSharedSupport.isPrivacyMasked(app)
        try {
            WidgetSharedSupport.setPrivacyMasked(app, false)
            val provider = CompactRecordAppWidgetProvider()

            // Forged broadcast without valid token must be ignored
            provider.onReceive(
                app,
                Intent(WidgetSharedSupport.ACTION_TOGGLE_WIDGET_PRIVACY).putExtra(WidgetSharedSupport.EXTRA_WIDGET_TOKEN, "forged"),
            )
            assertFalse(WidgetSharedSupport.isPrivacyMasked(app))

            // Authentic widget PendingIntent toggles state without starting Activity
            provider.onReceive(app, CompactRecordAppWidgetProvider.buildTogglePrivacyIntent(app))
            assertTrue(WidgetSharedSupport.isPrivacyMasked(app))

            // Toggling via 4x2 provider restores visibility
            BudgetAppWidgetProvider().onReceive(app, BudgetAppWidgetProvider.buildTogglePrivacyIntent(app))
            assertFalse(WidgetSharedSupport.isPrivacyMasked(app))
        } finally {
            WidgetSharedSupport.setPrivacyMasked(app, original)
        }
    }

    @Test
    fun quickTapBroadcastPostsOneRecordIncrementsUseCountAndDebouncesRepeatTap() {
        val now = System.currentTimeMillis()
        var createdTemplateId = 0L
        var beforeCount = 0
        QuickTapDebounceGuard.resetForTests(app)

        try {
            createdTemplateId = QuickSmartEntryStore.saveTemplate(
                store = app.store,
                id = 0L,
                title = "测试美式",
                merchant = "测试瑞幸",
                amountCents = 990L,
                direction = Direction.EXPENSE,
                category = "餐饮",
                note = "",
                reimbursePending = false,
                nowMs = now,
                subCategory = "咖啡茶饮",
            )
            beforeCount = app.store.readableDatabase.rawQuery(
                "SELECT COUNT(*) FROM records WHERE merchant = ?",
                arrayOf("测试瑞幸"),
            ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

            val provider = QuickTapAppWidgetProvider()
            // Untrusted broadcast is rejected
            provider.onReceive(
                app,
                Intent(WidgetSharedSupport.ACTION_EXECUTE_QUICK_TAP)
                    .putExtra(WidgetSharedSupport.EXTRA_TEMPLATE_ID, createdTemplateId)
                    .putExtra(WidgetSharedSupport.EXTRA_WIDGET_TOKEN, "invalid"),
            )
            val afterUntrusted = app.store.readableDatabase.rawQuery(
                "SELECT COUNT(*) FROM records WHERE merchant = ?",
                arrayOf("测试瑞幸"),
            ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
            assertEquals(beforeCount, afterUntrusted)

            // First valid tap succeeds and increments use_count
            val validIntent = QuickTapAppWidgetProvider.buildQuickTapBroadcastIntent(app, createdTemplateId)
            provider.onReceive(app, validIntent)
            val afterFirstTap = app.store.readableDatabase.rawQuery(
                "SELECT COUNT(*) FROM records WHERE merchant = ?",
                arrayOf("测试瑞幸"),
            ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
            assertEquals(beforeCount + 1, afterFirstTap)

            // Immediate repeat tap within 1200ms debounce window is dropped idempotently
            provider.onReceive(app, validIntent)
            val afterRapidRepeat = app.store.readableDatabase.rawQuery(
                "SELECT COUNT(*) FROM records WHERE merchant = ?",
                arrayOf("测试瑞幸"),
            ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
            assertEquals(beforeCount + 1, afterRapidRepeat)

            val useCount = app.store.readableDatabase.rawQuery(
                "SELECT use_count FROM quick_entry_templates WHERE id = ?",
                arrayOf(createdTemplateId.toString()),
            ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
            assertEquals(1, useCount)
        } finally {
            QuickTapDebounceGuard.resetForTests(app)
            if (createdTemplateId > 0L) {
                QuickSmartEntryStore.deleteTemplate(app.store, createdTemplateId)
            }
            app.store.writableDatabase.delete("records", "merchant = ?", arrayOf("测试瑞幸"))
            app.changed()
        }
    }
}
