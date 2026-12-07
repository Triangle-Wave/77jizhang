package net.ankio.ledger.ui.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.RemoteViews
import net.ankio.ledger.R
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.ledger
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import kotlin.math.roundToInt

data class CompactWidgetState(
    val bookName: String,
    val todayTag: String,
    val amountText: String,
    val countText: String,
    val hasExpenseToday: Boolean,
    val hasDailyBudget: Boolean = false,
    val dailyRemainingCents: Long = 0L,
    val todayExpenseCents: Long = 0L,
    val todayExpenseCount: Int = 0,
    val cupLevelRatio: Float = 0.50f,
    val remainingPercent: Int = 100,
    val isLowAllowance: Boolean = false,
    val isPrivacyMasked: Boolean = false,
    val capturePaused: Boolean = false,
    val displayTitle: String = "今日支出",
    val displayAmountCents: Long = 0L,
    val displaySubText: String = countText,
)

class CompactRecordAppWidgetProvider : AppWidgetProvider() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == WidgetSharedSupport.ACTION_TOGGLE_WIDGET_PRIVACY) {
            val token = intent.getStringExtra(WidgetSharedSupport.EXTRA_WIDGET_TOKEN)
            if (WidgetSharedSupport.verifyAuthToken(context, token)) {
                WidgetSharedSupport.togglePrivacyMasked(context)
                BudgetAppWidgetProvider.notifyChanged(context)
            }
            return
        }
        super.onReceive(context, intent)
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        val state = readWidgetState(context)
        for (id in appWidgetIds) {
            val options = runCatching { appWidgetManager.getAppWidgetOptions(id) }.getOrNull()
            appWidgetManager.updateAppWidget(id, buildRemoteViews(context, state, options))
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle?,
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
        val state = readWidgetState(context)
        appWidgetManager.updateAppWidget(appWidgetId, buildRemoteViews(context, state, newOptions))
    }

    companion object {
        private const val REQUEST_CODE_COMPACT_HOME = 3200
        private const val REQUEST_CODE_COMPACT_MANUAL = 3201
        private const val REQUEST_CODE_COMPACT_PRIVACY = 3202

        fun computeState(
            bookName: String,
            todayExpenseCents: Long,
            todayExpenseCount: Int,
            capturePaused: Boolean = false,
            dailyRemainingCents: Long? = null,
            dailyCupCapacityCents: Long? = null,
            isPrivacyMasked: Boolean = false,
        ): CompactWidgetState {
            val safeBook = bookName.trim().ifEmpty { LedgerBook.DEFAULT_NAME }
            val safeCents = todayExpenseCents.coerceAtLeast(0L)
            val safeCount = todayExpenseCount.coerceAtLeast(0)
            val countLabel = when {
                capturePaused -> "自动记账已暂停·点此恢复"
                safeCount == 0 -> "今日暂无支出"
                else -> "今日 $safeCount 笔"
            }

            if (dailyRemainingCents != null) {
                val safeRemaining = dailyRemainingCents.coerceAtLeast(0L)
                val safeCapacity = (dailyCupCapacityCents ?: (safeRemaining + safeCents)).coerceAtLeast(1L)
                val rawRatio = if (safeRemaining == 0L) 0f else (safeRemaining.toFloat() / safeCapacity.toFloat()).coerceIn(0f, 1f)
                val remPct = (rawRatio * 100f).roundToInt().coerceIn(0, 100)
                val cupRatio = (0.16f + rawRatio * 0.38f).coerceIn(0.16f, 0.56f)
                val low = remPct <= 25
                val subText = when {
                    capturePaused -> "自动记账已暂停·点此恢复"
                    safeCount == 0 -> "今日零支出 · 满杯"
                    else -> "已花 ${WidgetSharedSupport.formatCompactCapsulePrice(safeCents)} · ${safeCount}笔"
                }
                return CompactWidgetState(
                    bookName = safeBook,
                    todayTag = "今日",
                    amountText = "¥${BudgetAppWidgetProvider.formatGroupedYuan(safeCents)}",
                    countText = countLabel,
                    hasExpenseToday = safeCount > 0 && safeCents > 0L,
                    hasDailyBudget = true,
                    dailyRemainingCents = safeRemaining,
                    todayExpenseCents = safeCents,
                    todayExpenseCount = safeCount,
                    cupLevelRatio = cupRatio,
                    remainingPercent = remPct,
                    isLowAllowance = low,
                    isPrivacyMasked = isPrivacyMasked,
                    capturePaused = capturePaused,
                    displayTitle = "今日安心花",
                    displayAmountCents = safeRemaining,
                    displaySubText = subText,
                )
            }

            return CompactWidgetState(
                bookName = safeBook,
                todayTag = "今日",
                amountText = "¥${BudgetAppWidgetProvider.formatGroupedYuan(safeCents)}",
                countText = countLabel,
                hasExpenseToday = safeCount > 0 && safeCents > 0L,
                hasDailyBudget = false,
                dailyRemainingCents = 0L,
                todayExpenseCents = safeCents,
                todayExpenseCount = safeCount,
                cupLevelRatio = if (safeCount == 0) 0.50f else 0.38f,
                remainingPercent = 100,
                isLowAllowance = false,
                isPrivacyMasked = isPrivacyMasked,
                capturePaused = capturePaused,
                displayTitle = "今日支出",
                displayAmountCents = safeCents,
                displaySubText = countLabel,
            )
        }

        internal fun readFromStore(
            store: LedgerStore,
            nowMs: Long = System.currentTimeMillis(),
            zone: ZoneId = ZoneId.systemDefault(),
            isPrivacyMasked: Boolean? = null,
        ): CompactWidgetState {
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
            var todayExpense = 0L
            var todayCount = 0
            db.rawQuery(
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

            var dailyRemainingCents: Long? = null
            var dailyCupCapacityCents: Long? = null
            if (budgetCents != null && budgetCents > 0L) {
                val monthBudgetExpense = db.rawQuery(
                    """SELECT COALESCE(SUM(r.amount), 0) FROM records r
                       WHERE r.state='POSTED' AND r.direction='EXPENSE'
                         AND COALESCE(r.exclude_from_budget, 0)=0
                         AND r.occurred_at>=? AND r.occurred_at<?
                         AND COALESCE(r.book_uid, '')=?
                         AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
                    arrayOf(monthStartMs.toString(), monthEndMs.toString(), cleanBookKey),
                ).use { c ->
                    if (c.moveToFirst()) c.getLong(0) else 0L
                }
                val todayBudgetExpense = db.rawQuery(
                    """SELECT COALESCE(SUM(r.amount), 0) FROM records r
                       WHERE r.state='POSTED' AND r.direction='EXPENSE'
                         AND COALESCE(r.exclude_from_budget, 0)=0
                         AND r.occurred_at>=? AND r.occurred_at<?
                         AND COALESCE(r.book_uid, '')=?
                         AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
                    arrayOf(todayStartMs.toString(), todayEndMs.toString(), cleanBookKey),
                ).use { c ->
                    if (c.moveToFirst()) c.getLong(0) else 0L
                }
                val monthRemaining = (budgetCents - monthBudgetExpense).coerceAtLeast(0L)
                val remainingDays = (ym.lengthOfMonth() - today.dayOfMonth + 1).coerceAtLeast(1)
                val dailyAvailable = monthRemaining / remainingDays
                dailyRemainingCents = dailyAvailable
                dailyCupCapacityCents = (dailyAvailable + todayBudgetExpense.coerceAtLeast(0L)).coerceAtLeast(1L)
            }

            val appContext = store.widgetContext()
            val masked = isPrivacyMasked ?: WidgetSharedSupport.isPrivacyMasked(appContext)
            return computeState(
                bookName = activeBookName,
                todayExpenseCents = todayExpense,
                todayExpenseCount = todayCount,
                capturePaused = appContext.ledger.channels.capturePermissionLost(),
                dailyRemainingCents = dailyRemainingCents,
                dailyCupCapacityCents = dailyCupCapacityCents,
                isPrivacyMasked = masked,
            )
        }

        fun readWidgetState(context: Context): CompactWidgetState = runCatching {
            val app = context.ledger
            val masked = WidgetSharedSupport.isPrivacyMasked(context)
            synchronized(app.store) {
                readFromStore(app.store, isPrivacyMasked = masked)
            }
        }.getOrElse {
            computeState(
                bookName = LedgerBook.DEFAULT_NAME,
                todayExpenseCents = 0L,
                todayExpenseCount = 0,
                isPrivacyMasked = runCatching { WidgetSharedSupport.isPrivacyMasked(context) }.getOrDefault(false),
            )
        }

        fun buildTogglePrivacyIntent(context: Context): Intent =
            Intent(context, CompactRecordAppWidgetProvider::class.java).apply {
                action = WidgetSharedSupport.ACTION_TOGGLE_WIDGET_PRIVACY
                putExtra(WidgetSharedSupport.EXTRA_WIDGET_TOKEN, WidgetSharedSupport.ensureAuthToken(context))
            }

        fun buildRemoteViews(
            context: Context,
            state: CompactWidgetState,
            options: Bundle? = null,
        ): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_compact_record)
            val (widthDp, heightDp) = ThemeTwoWidgetRenderer.extractWidgetSizeDp(
                context = context,
                options = options,
                defaultW = 171,
                defaultH = 176,
                minW = 110,
                maxW = 280,
                minH = 110,
                maxH = 280,
            )
            val bitmap = ThemeTwoWidgetRenderer.renderCompact2x2(context, state, widthDp, heightDp)
            views.setImageViewBitmap(R.id.compact_widget_canvas, bitmap)

            val amountDesc = if (state.isPrivacyMasked) {
                WidgetSharedSupport.MASKED_AMOUNT_TEXT
            } else {
                "¥${BudgetAppWidgetProvider.formatGroupedYuan(state.displayAmountCents)}"
            }
            views.setContentDescription(
                R.id.compact_widget_body_hit,
                "${state.bookName} ${state.displayTitle} $amountDesc，${state.displaySubText}",
            )
            views.setContentDescription(
                R.id.compact_widget_btn_privacy,
                if (state.isPrivacyMasked) "恢复显示桌面金额" else "隐藏桌面金额",
            )
            views.setContentDescription(R.id.compact_widget_btn_manual, "快速记一笔")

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
            val privacyPending = PendingIntent.getBroadcast(
                context,
                REQUEST_CODE_COMPACT_PRIVACY,
                buildTogglePrivacyIntent(context),
                flags,
            )
            views.setOnClickPendingIntent(R.id.compact_widget_root, homePending)
            views.setOnClickPendingIntent(R.id.compact_widget_body_hit, homePending)
            views.setOnClickPendingIntent(R.id.compact_widget_btn_privacy, privacyPending)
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
                for (id in ids) {
                    val options = runCatching { manager.getAppWidgetOptions(id) }.getOrNull()
                    manager.updateAppWidget(id, buildRemoteViews(appContext, state, options))
                }
            }
        }
    }
}
