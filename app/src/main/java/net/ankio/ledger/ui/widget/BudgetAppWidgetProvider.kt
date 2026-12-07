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

enum class HeatmapDayKind {
    ZERO,
    MODERATE,
    HIGH,
    FUTURE,
}

data class BudgetWidgetState(
    val bookName: String,
    val monthLabel: String,
    val headlineText: String,
    val isOverspent: Boolean,
    val hasBudget: Boolean,
    val progressPercent: Int,
    val dailyAllowanceText: String,
    val todaySummaryText: String,
    val remainingCents: Long = 0L,
    val overspentCents: Long = 0L,
    val monthExpenseCents: Long = 0L,
    val dailyAvailableCents: Long = 0L,
    val todayExpenseCents: Long = 0L,
    val todayExpenseCount: Int = 0,
    val daysInMonth: Int = 30,
    val dayOfMonth: Int = 1,
    val daysLeft: Int = 30,
    val heatmapDays: List<HeatmapDayKind> = emptyList(),
    val zeroSpendDays: Int = 0,
    val isPrivacyMasked: Boolean = false,
    val needsHealthFix: Boolean = false,
)

class BudgetAppWidgetProvider : AppWidgetProvider() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == WidgetSharedSupport.ACTION_TOGGLE_WIDGET_PRIVACY) {
            val token = intent.getStringExtra(WidgetSharedSupport.EXTRA_WIDGET_TOKEN)
            if (WidgetSharedSupport.verifyAuthToken(context, token)) {
                WidgetSharedSupport.togglePrivacyMasked(context)
                notifyChanged(context)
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
        const val SCREEN_HOME = "home"
        const val SCREEN_BUDGET_CENTER = "budget-center"
        const val SCREEN_QUICK_MANUAL = "quick-manual"
        const val SCREEN_QUICK_IMPORT = "quick-import"

        private const val REQUEST_CODE_HOME = 3100
        private const val REQUEST_CODE_MANUAL = 3101
        private const val REQUEST_CODE_IMPORT = 3102
        private const val REQUEST_CODE_BUDGET = 3103
        private const val REQUEST_CODE_PRIVACY = 3104
        private const val REQUEST_CODE_HEATMAP = 3105

        fun formatGroupedYuan(cents: Long): String {
            val symbols = DecimalFormatSymbols(Locale.US)
            val formatter = DecimalFormat("#,##0.00", symbols)
            return formatter.format(BigDecimal.valueOf(cents.coerceAtLeast(0L), 2))
        }

        fun computeHeatmapDays(
            daysInMonth: Int,
            dayOfMonth: Int,
            budgetCents: Long?,
            dailyExpenseByDay: Map<Int, Long>,
        ): List<HeatmapDayKind> {
            val safeDays = daysInMonth.coerceIn(28, 31)
            val safeToday = dayOfMonth.coerceIn(1, safeDays)
            val referenceDaily = if (budgetCents != null && budgetCents > 0L) {
                (budgetCents / safeDays).coerceAtLeast(1_000L)
            } else {
                10_000L
            }
            val highThreshold = (referenceDaily * 135L) / 100L
            return (1..safeDays).map { day ->
                if (day > safeToday) {
                    HeatmapDayKind.FUTURE
                } else {
                    val spent = dailyExpenseByDay[day] ?: 0L
                    when {
                        spent <= 0L -> HeatmapDayKind.ZERO
                        spent >= highThreshold -> HeatmapDayKind.HIGH
                        else -> HeatmapDayKind.MODERATE
                    }
                }
            }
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
            captureZombie: Boolean = false,
            dailyExpenseByDay: Map<Int, Long> = emptyMap(),
            isPrivacyMasked: Boolean = false,
        ): BudgetWidgetState {
            val safeBook = bookName.trim().ifEmpty { LedgerBook.DEFAULT_NAME }
            val safeDays = daysInMonth.coerceIn(28, 31)
            val safeToday = dayOfMonth.coerceIn(1, safeDays)
            val daysLeft = (safeDays - safeToday).coerceAtLeast(0)
            val monthLabel = "· ${monthValue}月"
            val needsHealthFix = capturePaused || captureZombie
            val todayText = when {
                capturePaused -> "自动记账已暂停·点此恢复"
                captureZombie -> "识别服务休眠·点此唤醒"
                else -> "今日支出 ￥${formatGroupedYuan(todayExpenseCents)}（${todayExpenseCount.coerceAtLeast(0)} 笔）"
            }
            val safeSpent = monthExpenseCents.coerceAtLeast(0L)
            val safeTodayExpense = todayExpenseCents.coerceAtLeast(0L)
            val safeTodayCount = todayExpenseCount.coerceAtLeast(0)
            val heatmap = computeHeatmapDays(safeDays, safeToday, budgetCents, dailyExpenseByDay)
            val zeroSpendDays = heatmap.count { it == HeatmapDayKind.ZERO }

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
                    remainingCents = 0L,
                    overspentCents = 0L,
                    monthExpenseCents = safeSpent,
                    dailyAvailableCents = 0L,
                    todayExpenseCents = safeTodayExpense,
                    todayExpenseCount = safeTodayCount,
                    daysInMonth = safeDays,
                    dayOfMonth = safeToday,
                    daysLeft = daysLeft,
                    heatmapDays = heatmap,
                    zeroSpendDays = zeroSpendDays,
                    isPrivacyMasked = isPrivacyMasked,
                    needsHealthFix = needsHealthFix,
                )
            }

            return if (safeSpent <= budgetCents) {
                val remaining = budgetCents - safeSpent
                val remainingDays = (safeDays - safeToday + 1).coerceAtLeast(1)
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
                    remainingCents = remaining,
                    overspentCents = 0L,
                    monthExpenseCents = safeSpent,
                    dailyAvailableCents = dailyAvailable,
                    todayExpenseCents = safeTodayExpense,
                    todayExpenseCount = safeTodayCount,
                    daysInMonth = safeDays,
                    dayOfMonth = safeToday,
                    daysLeft = daysLeft,
                    heatmapDays = heatmap,
                    zeroSpendDays = zeroSpendDays,
                    isPrivacyMasked = isPrivacyMasked,
                    needsHealthFix = needsHealthFix,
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
                    remainingCents = 0L,
                    overspentCents = overspent,
                    monthExpenseCents = safeSpent,
                    dailyAvailableCents = 0L,
                    todayExpenseCents = safeTodayExpense,
                    todayExpenseCount = safeTodayCount,
                    daysInMonth = safeDays,
                    dayOfMonth = safeToday,
                    daysLeft = daysLeft,
                    heatmapDays = heatmap,
                    zeroSpendDays = zeroSpendDays,
                    isPrivacyMasked = isPrivacyMasked,
                    needsHealthFix = needsHealthFix,
                )
            }
        }

        internal fun readFromStore(
            store: LedgerStore,
            nowMs: Long = System.currentTimeMillis(),
            zone: ZoneId = ZoneId.systemDefault(),
            isPrivacyMasked: Boolean? = null,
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
            var monthExpense = 0L
            val dailyExpenseByDay = HashMap<Int, Long>()
            db.rawQuery(
                """SELECT r.occurred_at, r.amount FROM records r
                   WHERE r.state='POSTED' AND r.direction='EXPENSE'
                     AND COALESCE(r.exclude_from_budget, 0)=0
                     AND r.occurred_at>=? AND r.occurred_at<?
                     AND COALESCE(r.book_uid, '')=?
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
                arrayOf(monthStartMs.toString(), monthEndMs.toString(), cleanBookKey),
            ).use { c ->
                while (c.moveToNext()) {
                    val occurredAt = c.getLong(0)
                    val amount = c.getLong(1).coerceAtLeast(0L)
                    monthExpense += amount
                    val day = Instant.ofEpochMilli(occurredAt).atZone(zone).dayOfMonth
                    dailyExpenseByDay[day] = (dailyExpenseByDay[day] ?: 0L) + amount
                }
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

            val appContext = store.widgetContext()
            val channels = appContext.ledger.channels
            val capturePaused = channels.capturePermissionLost()
            val captureZombie = !capturePaused &&
                channels.captureEnabled() &&
                channels.permitted(net.ankio.ledger.capture.ChannelSettings.Channel.OCR) &&
                net.ankio.ledger.capture.ScreenCaptureService.current == null
            val masked = isPrivacyMasked ?: WidgetSharedSupport.isPrivacyMasked(appContext)
            return computeState(
                bookName = activeBookName,
                monthValue = ym.monthValue,
                daysInMonth = ym.lengthOfMonth(),
                dayOfMonth = today.dayOfMonth,
                budgetCents = budgetCents,
                monthExpenseCents = monthExpense,
                todayExpenseCents = todayExpense,
                todayExpenseCount = todayCount,
                capturePaused = capturePaused,
                captureZombie = captureZombie,
                dailyExpenseByDay = dailyExpenseByDay,
                isPrivacyMasked = masked,
            )
        }

        fun readWidgetState(context: Context): BudgetWidgetState = runCatching {
            val app = context.ledger
            val masked = WidgetSharedSupport.isPrivacyMasked(context)
            synchronized(app.store) {
                readFromStore(app.store, isPrivacyMasked = masked)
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
                isPrivacyMasked = runCatching { WidgetSharedSupport.isPrivacyMasked(context) }.getOrDefault(false),
            )
        }

        fun buildOpenScreenIntent(context: Context, openScreen: String): Intent =
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(SavingsReminders.OPEN_SCREEN, openScreen)
            }

        fun buildTogglePrivacyIntent(context: Context): Intent =
            Intent(context, BudgetAppWidgetProvider::class.java).apply {
                action = WidgetSharedSupport.ACTION_TOGGLE_WIDGET_PRIVACY
                putExtra(WidgetSharedSupport.EXTRA_WIDGET_TOKEN, WidgetSharedSupport.ensureAuthToken(context))
            }

        fun buildRemoteViews(
            context: Context,
            state: BudgetWidgetState,
            options: Bundle? = null,
        ): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_budget)
            val (widthDp, heightDp) = ThemeTwoWidgetRenderer.extractWidgetSizeDp(
                context = context,
                options = options,
                defaultW = 356,
                defaultH = 176,
                minW = 220,
                maxW = 500,
                minH = 110,
                maxH = 300,
            )
            val bitmap = ThemeTwoWidgetRenderer.renderBudget4x2(context, state, widthDp, heightDp)
            views.setImageViewBitmap(R.id.widget_budget_canvas, bitmap)

            val visibleSummary = if (state.isPrivacyMasked) {
                "${state.bookName} ${state.monthLabel}，金额已隐藏"
            } else {
                "${state.bookName} ${state.monthLabel}，${state.headlineText}，${state.dailyAllowanceText}"
            }
            views.setContentDescription(R.id.widget_hit_budget_body, visibleSummary)
            views.setContentDescription(
                R.id.widget_hit_heatmap,
                "${state.monthLabel.removePrefix("· ")}自律节奏热力日历，${state.zeroSpendDays}天零消费",
            )
            views.setContentDescription(
                R.id.widget_btn_privacy,
                if (state.isPrivacyMasked) "恢复显示桌面金额" else "隐藏桌面金额",
            )
            views.setContentDescription(R.id.widget_btn_manual, "快速记一笔")
            views.setContentDescription(R.id.widget_btn_import, "导入截图记账")

            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val rootScreen = if (state.needsHealthFix) SCREEN_HOME else SCREEN_BUDGET_CENTER
            val rootCode = if (state.needsHealthFix) REQUEST_CODE_HOME else REQUEST_CODE_BUDGET
            val bodyPending = PendingIntent.getActivity(
                context,
                rootCode,
                buildOpenScreenIntent(context, rootScreen),
                flags,
            )
            val heatmapPending = PendingIntent.getActivity(
                context,
                REQUEST_CODE_HEATMAP,
                buildOpenScreenIntent(context, SCREEN_BUDGET_CENTER),
                flags,
            )
            val privacyPending = PendingIntent.getBroadcast(
                context,
                REQUEST_CODE_PRIVACY,
                buildTogglePrivacyIntent(context),
                flags,
            )

            views.setOnClickPendingIntent(R.id.widget_root, bodyPending)
            views.setOnClickPendingIntent(R.id.widget_hit_budget_body, bodyPending)
            views.setOnClickPendingIntent(R.id.widget_hit_heatmap, heatmapPending)
            views.setOnClickPendingIntent(R.id.widget_btn_privacy, privacyPending)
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
                    for (id in ids) {
                        val options = runCatching { manager.getAppWidgetOptions(id) }.getOrNull()
                        manager.updateAppWidget(id, buildRemoteViews(appContext, state, options))
                    }
                }
            }
            CompactRecordAppWidgetProvider.notifyChanged(context)
            QuickTapAppWidgetProvider.notifyChanged(context)
        }
    }
}
