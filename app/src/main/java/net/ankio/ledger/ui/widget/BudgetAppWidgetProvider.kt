package net.ankio.ledger.ui.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import net.ankio.ledger.R
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.SavingsReminders
import net.ankio.ledger.ledger
import net.ankio.ledger.ui.MainActivity
import java.math.BigDecimal
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import java.util.Locale

data class BudgetWidgetState(
    val bookName: String,
    val monthLabel: String,
    val headlineText: String,
    val isOverspent: Boolean,
    val hasBudget: Boolean,
    val progressPercent: Int,
    val dailyAllowanceText: String,
    val todaySummaryText: String,
)

class BudgetAppWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        val state = readWidgetState(context)
        val views = buildRemoteViews(context, state)
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, views)
        }
    }

    companion object {
        const val SCREEN_HOME = "home"
        const val SCREEN_QUICK_MANUAL = "quick-manual"
        const val SCREEN_QUICK_IMPORT = "quick-import"

        private const val REQUEST_CODE_HOME = 3100
        private const val REQUEST_CODE_MANUAL = 3101
        private const val REQUEST_CODE_IMPORT = 3102

        private const val COLOR_INK = 0xFF1C1917.toInt()
        private const val COLOR_OVERSPENT = 0xFFDC2626.toInt()

        fun formatGroupedYuan(cents: Long): String {
            val symbols = DecimalFormatSymbols(Locale.US)
            val formatter = DecimalFormat("#,##0.00", symbols)
            return formatter.format(BigDecimal.valueOf(cents.coerceAtLeast(0L), 2))
        }

        fun computeState(
            bookName: String,
            monthValue: Int,
            daysInMonth: Int,
            dayOfMonth: Int,
            budgetCents: Long?,
            monthExpenseCents: Long,
            todayExpenseCents: Long,
            todayExpenseCount: Int,
            capturePaused: Boolean = false,
        ): BudgetWidgetState {
            val safeBook = bookName.trim().ifEmpty { LedgerBook.DEFAULT_NAME }
            val monthLabel = "· ${monthValue}月"
            val todayText = if (capturePaused) {
                "自动记账已暂停·点此恢复"
            } else {
                "今日支出 ￥${formatGroupedYuan(todayExpenseCents)}（${todayExpenseCount.coerceAtLeast(0)} 笔）"
            }
            val safeSpent = monthExpenseCents.coerceAtLeast(0L)

            if (budgetCents == null || budgetCents <= 0L) {
                return BudgetWidgetState(
                    bookName = safeBook,
                    monthLabel = monthLabel,
                    headlineText = "本月支出 ￥${formatGroupedYuan(safeSpent)} · 点击设预算",
                    isOverspent = false,
                    hasBudget = false,
                    progressPercent = 0,
                    dailyAllowanceText = "",
                    todaySummaryText = todayText,
                )
            }

            return if (safeSpent <= budgetCents) {
                val remaining = budgetCents - safeSpent
                val remainingDays = (daysInMonth - dayOfMonth + 1).coerceAtLeast(1)
                val dailyAvailable = remaining / remainingDays
                val percent = ((safeSpent * 100L) / budgetCents).toInt().coerceIn(0, 100)
                BudgetWidgetState(
                    bookName = safeBook,
                    monthLabel = monthLabel,
                    headlineText = "本月剩余可花 ￥${formatGroupedYuan(remaining)}",
                    isOverspent = false,
                    hasBudget = true,
                    progressPercent = percent,
                    dailyAllowanceText = "日均可用 ￥${formatGroupedYuan(dailyAvailable)}",
                    todaySummaryText = todayText,
                )
            } else {
                val overspent = safeSpent - budgetCents
                BudgetWidgetState(
                    bookName = safeBook,
                    monthLabel = monthLabel,
                    headlineText = "本月已超支 ￥${formatGroupedYuan(overspent)}",
                    isOverspent = true,
                    hasBudget = true,
                    progressPercent = 100,
                    dailyAllowanceText = "日均可用 ￥0.00",
                    todaySummaryText = todayText,
                )
            }
        }

        internal fun readFromStore(
            store: LedgerStore,
            nowMs: Long = System.currentTimeMillis(),
            zone: ZoneId = ZoneId.systemDefault(),
        ): BudgetWidgetState {
            val zonedNow = Instant.ofEpochMilli(nowMs).atZone(zone)
            val today = zonedNow.toLocalDate()
            val ym = YearMonth.from(today)
            val monthKey = ym.toString()
            val monthStartMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
            val monthEndMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
            val todayStartMs = today.atStartOfDay(zone).toInstant().toEpochMilli()
            val todayEndMs = today.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()

            val activeBookUid = store.activeBookUid()
            val activeBookName = activeBookUid?.let(store::getBook)?.name ?: LedgerBook.DEFAULT_NAME
            val cleanBookKey = store.normalizeBookUid(activeBookUid).orEmpty()
            val budgetCents = LedgerPlans(store, activeBookUid).budgetAmountForMonth(monthKey)

            val db = store.readableDatabase
            val monthExpense = db.rawQuery(
                """SELECT COALESCE(SUM(r.amount), 0) FROM records r
                   WHERE r.state='POSTED' AND r.direction='EXPENSE'
                     AND COALESCE(r.exclude_from_budget, 0)=0
                     AND r.occurred_at>=? AND r.occurred_at<?
                     AND COALESCE(r.book_uid, '')=?
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
                arrayOf(monthStartMs.toString(), monthEndMs.toString(), cleanBookKey),
            ).use { c ->
                c.moveToFirst()
                c.getLong(0)
            }

            var todayExpense = 0L
            var todayCount = 0
            db.rawQuery(
                """SELECT COALESCE(SUM(r.amount), 0), COUNT(*) FROM records r
                   WHERE r.state='POSTED' AND r.direction='EXPENSE'
                     AND r.occurred_at>=? AND r.occurred_at<?
                     AND COALESCE(r.book_uid, '')=?
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
                arrayOf(todayStartMs.toString(), todayEndMs.toString(), cleanBookKey),
            ).use { c ->
                if (c.moveToFirst()) {
                    todayExpense = c.getLong(0)
                    todayCount = c.getInt(1)
                }
            }

            return computeState(
                bookName = activeBookName,
                monthValue = ym.monthValue,
                daysInMonth = ym.lengthOfMonth(),
                dayOfMonth = today.dayOfMonth,
                budgetCents = budgetCents,
                monthExpenseCents = monthExpense,
                todayExpenseCents = todayExpense,
                todayExpenseCount = todayCount,
                capturePaused = store.widgetContext().ledger.channels.capturePermissionLost(),
            )
        }

        fun readWidgetState(context: Context): BudgetWidgetState = runCatching {
            val app = context.ledger
            synchronized(app.store) {
                readFromStore(app.store)
            }
        }.getOrElse {
            val now = YearMonth.now()
            computeState(
                bookName = LedgerBook.DEFAULT_NAME,
                monthValue = now.monthValue,
                daysInMonth = now.lengthOfMonth(),
                dayOfMonth = 1,
                budgetCents = null,
                monthExpenseCents = 0L,
                todayExpenseCents = 0L,
                todayExpenseCount = 0,
            )
        }

        fun buildOpenScreenIntent(context: Context, openScreen: String): Intent =
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(SavingsReminders.OPEN_SCREEN, openScreen)
            }

        fun buildRemoteViews(context: Context, state: BudgetWidgetState): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_budget)
            views.setTextViewText(R.id.widget_book_name, state.bookName)
            views.setTextViewText(R.id.widget_month_label, state.monthLabel)
            views.setTextViewText(R.id.widget_today_summary, state.todaySummaryText)
            views.setTextViewText(R.id.widget_headline_text, state.headlineText)
            views.setTextColor(R.id.widget_headline_text, if (state.isOverspent) COLOR_OVERSPENT else COLOR_INK)

            if (state.hasBudget) {
                views.setViewVisibility(R.id.widget_progress_row, View.VISIBLE)
                views.setTextViewText(R.id.widget_daily_allowance, state.dailyAllowanceText)
                if (state.isOverspent) {
                    views.setViewVisibility(R.id.widget_budget_progress, View.GONE)
                    views.setViewVisibility(R.id.widget_budget_progress_overspent, View.VISIBLE)
                    views.setProgressBar(R.id.widget_budget_progress_overspent, 100, 100, false)
                } else {
                    views.setViewVisibility(R.id.widget_budget_progress_overspent, View.GONE)
                    views.setViewVisibility(R.id.widget_budget_progress, View.VISIBLE)
                    views.setProgressBar(R.id.widget_budget_progress, 100, state.progressPercent, false)
                }
            } else {
                views.setViewVisibility(R.id.widget_progress_row, View.GONE)
            }

            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            views.setOnClickPendingIntent(
                R.id.widget_root,
                PendingIntent.getActivity(context, REQUEST_CODE_HOME, buildOpenScreenIntent(context, SCREEN_HOME), flags),
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_manual,
                PendingIntent.getActivity(context, REQUEST_CODE_MANUAL, buildOpenScreenIntent(context, SCREEN_QUICK_MANUAL), flags),
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_import,
                PendingIntent.getActivity(context, REQUEST_CODE_IMPORT, buildOpenScreenIntent(context, SCREEN_QUICK_IMPORT), flags),
            )
            return views
        }

        fun notifyChanged(context: Context) {
            runCatching {
                val appContext = context.applicationContext ?: context
                val manager = AppWidgetManager.getInstance(appContext) ?: return@runCatching
                val component = ComponentName(appContext, BudgetAppWidgetProvider::class.java)
                val ids = manager.getAppWidgetIds(component)
                if (ids != null && ids.isNotEmpty()) {
                    val state = readWidgetState(appContext)
                    val views = buildRemoteViews(appContext, state)
                    for (id in ids) {
                        manager.updateAppWidget(id, views)
                    }
                }
            }
            CompactRecordAppWidgetProvider.notifyChanged(context)
        }
    }
}
