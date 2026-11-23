package net.ankio.ledger.ui.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews
import net.ankio.ledger.R
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.ledger
import java.time.Instant
import java.time.ZoneId

data class CompactWidgetState(
    val bookName: String,
    val todayTag: String,
    val amountText: String,
    val countText: String,
    val hasExpenseToday: Boolean,
)

class CompactRecordAppWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        val state = readWidgetState(context)
        val views = buildRemoteViews(context, state)
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, views)
        }
    }

    companion object {
        private const val REQUEST_CODE_COMPACT_HOME = 3200
        private const val REQUEST_CODE_COMPACT_MANUAL = 3201

        fun computeState(
            bookName: String,
            todayExpenseCents: Long,
            todayExpenseCount: Int,
            capturePaused: Boolean = false,
        ): CompactWidgetState {
            val safeBook = bookName.trim().ifEmpty { LedgerBook.DEFAULT_NAME }
            val safeCents = todayExpenseCents.coerceAtLeast(0L)
            val safeCount = todayExpenseCount.coerceAtLeast(0)
            val countLabel = if (capturePaused) {
                "自动记账已暂停·点此恢复"
            } else if (safeCount == 0) {
                "今日暂无支出"
            } else {
                "今日 $safeCount 笔"
            }
            return CompactWidgetState(
                bookName = safeBook,
                todayTag = "今日",
                amountText = "¥${BudgetAppWidgetProvider.formatGroupedYuan(safeCents)}",
                countText = countLabel,
                hasExpenseToday = safeCount > 0 && safeCents > 0L,
            )
        }

        internal fun readFromStore(
            store: LedgerStore,
            nowMs: Long = System.currentTimeMillis(),
            zone: ZoneId = ZoneId.systemDefault(),
        ): CompactWidgetState {
            val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
            val todayStartMs = today.atStartOfDay(zone).toInstant().toEpochMilli()
            val todayEndMs = today.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()

            val activeBookUid = store.activeBookUid()
            val activeBookName = activeBookUid?.let(store::getBook)?.name ?: LedgerBook.DEFAULT_NAME
            val cleanBookKey = store.normalizeBookUid(activeBookUid).orEmpty()

            var todayExpense = 0L
            var todayCount = 0
            store.readableDatabase.rawQuery(
                """SELECT COALESCE(SUM(r.amount), 0), COUNT(*) FROM records r
                   WHERE r.state='POSTED' AND r.direction='EXPENSE'
                     AND r.occurred_at>=? AND r.occurred_at<?
                     AND COALESCE(r.book_uid, '')=?
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
                arrayOf(todayStartMs.toString(), todayEndMs.toString(), cleanBookKey),
            ).use { cursor ->
                if (cursor.moveToFirst()) {
                    todayExpense = cursor.getLong(0)
                    todayCount = cursor.getInt(1)
                }
            }

            return computeState(
                bookName = activeBookName,
                todayExpenseCents = todayExpense,
                todayExpenseCount = todayCount,
                capturePaused = store.widgetContext().ledger.channels.capturePermissionLost(),
            )
        }

        fun readWidgetState(context: Context): CompactWidgetState = runCatching {
            val app = context.ledger
            synchronized(app.store) {
                readFromStore(app.store)
            }
        }.getOrElse {
            computeState(
                bookName = LedgerBook.DEFAULT_NAME,
                todayExpenseCents = 0L,
                todayExpenseCount = 0,
            )
        }

        fun buildRemoteViews(context: Context, state: CompactWidgetState): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_compact_record)
            views.setTextViewText(R.id.compact_widget_book_name, state.bookName)
            views.setTextViewText(R.id.compact_widget_today_tag, state.todayTag)
            views.setTextViewText(R.id.compact_widget_amount, state.amountText)
            views.setTextViewText(R.id.compact_widget_count, state.countText)

            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val homePending = PendingIntent.getActivity(
                context,
                REQUEST_CODE_COMPACT_HOME,
                BudgetAppWidgetProvider.buildOpenScreenIntent(context, BudgetAppWidgetProvider.SCREEN_HOME),
                flags,
            )
            val manualPending = PendingIntent.getActivity(
                context,
                REQUEST_CODE_COMPACT_MANUAL,
                BudgetAppWidgetProvider.buildOpenScreenIntent(context, BudgetAppWidgetProvider.SCREEN_QUICK_MANUAL),
                flags,
            )
            views.setOnClickPendingIntent(R.id.compact_widget_root, homePending)
            views.setOnClickPendingIntent(R.id.compact_widget_top_area, homePending)
            views.setOnClickPendingIntent(R.id.compact_widget_btn_manual, manualPending)
            return views
        }

        fun notifyChanged(context: Context) {
            runCatching {
                val appContext = context.applicationContext ?: context
                val manager = AppWidgetManager.getInstance(appContext) ?: return
                val component = ComponentName(appContext, CompactRecordAppWidgetProvider::class.java)
                val ids = manager.getAppWidgetIds(component)
                if (ids == null || ids.isEmpty()) return
                val state = readWidgetState(appContext)
                val views = buildRemoteViews(appContext, state)
                for (id in ids) {
                    manager.updateAppWidget(id, views)
                }
            }
        }
    }
}
