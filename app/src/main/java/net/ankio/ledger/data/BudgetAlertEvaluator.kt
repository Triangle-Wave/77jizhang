package net.ankio.ledger.data

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import net.ankio.ledger.R
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.widget.BudgetAppWidgetProvider
import java.math.BigDecimal
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import java.util.Locale

data class BudgetAlertInput(
    val dbName: String,
    val bookUid: String?,
    val bookName: String,
    val month: String,
    val monthNumber: Int,
    val budgetCents: Long?,
    val warnAt80: Boolean,
    val monthExpenseCents: Long,
    val notified80: Boolean,
    val notified100: Boolean,
    val notificationsAllowed: Boolean,
    val allowTriggerNotification: Boolean,
)

data class BudgetAlertDecision(
    val key80: String,
    val key100: String,
    val nextNotified80: Boolean,
    val nextNotified100: Boolean,
    val shouldNotify: Boolean,
    val level: Int?,
    val title: String?,
    val message: String?,
    val openScreen: String = BudgetAppWidgetProvider.SCREEN_HOME,
)

/**
 * Pure, deterministic monthly budget watermark & threshold evaluator (80% warning + 100% overspend).
 * Never schedules background polling alarms; evaluated strictly on local posted expense saves & budget/bill mutations.
 */
object BudgetAlertEvaluator {
    const val PREFS_NAME = "budget_alerts"
    const val CHANNEL_ID = "budget_threshold_alert"

    fun normalizeBookKey(bookUid: String?): String =
        bookUid?.trim()?.lowercase(Locale.ROOT)?.takeIf(String::isNotEmpty) ?: "default"

    fun watermarkKey(dbName: String, bookUid: String?, month: String, threshold: Int): String =
        "${dbName.trim().ifEmpty { "ledger.db" }}:${normalizeBookKey(bookUid)}:${month.trim()}:$threshold"

    fun formatYuan(cents: Long): String {
        val symbols = DecimalFormatSymbols(Locale.US)
        val formatter = DecimalFormat("#,##0.00", symbols)
        return formatter.format(BigDecimal.valueOf(cents.coerceAtLeast(0L), 2))
    }

    fun evaluate(input: BudgetAlertInput): BudgetAlertDecision {
        val k80 = watermarkKey(input.dbName, input.bookUid, input.month, 80)
        val k100 = watermarkKey(input.dbName, input.bookUid, input.month, 100)
        val safeBook = input.bookName.trim().ifEmpty { LedgerBook.DEFAULT_NAME }
        val budget = input.budgetCents ?: 0L
        val spent = input.monthExpenseCents.coerceAtLeast(0L)

        // If no valid positive budget exists, clear all high-water marks.
        if (budget <= 0L) {
            return BudgetAlertDecision(
                key80 = k80,
                key100 = k100,
                nextNotified80 = false,
                nextNotified100 = false,
                shouldNotify = false,
                level = null,
                title = null,
                message = null,
            )
        }

        val reached100 = spent >= budget
        val reached80 = spent * 100L >= budget * 80L

        // Self-healing watermarks when budget increases or bills are deleted/moved out.
        var next80 = if (reached80) input.notified80 else false
        var next100 = if (reached100) input.notified100 else false

        if (!input.allowTriggerNotification || !input.notificationsAllowed) {
            return BudgetAlertDecision(
                key80 = k80,
                key100 = k100,
                nextNotified80 = next80,
                nextNotified100 = next100,
                shouldNotify = false,
                level = null,
                title = null,
                message = null,
            )
        }

        if (reached100) {
            if (!input.notified100) {
                next80 = true
                next100 = true
                val overspent = spent - budget
                val body = if (overspent > 0L) {
                    "「$safeBook」${input.monthNumber}月预算已超支 ¥${formatYuan(overspent)}"
                } else {
                    "「$safeBook」${input.monthNumber}月预算已达上限，本月已花 ¥${formatYuan(spent)}"
                }
                return BudgetAlertDecision(
                    key80 = k80,
                    key100 = k100,
                    nextNotified80 = next80,
                    nextNotified100 = next100,
                    shouldNotify = true,
                    level = 100,
                    title = "月度预算提醒",
                    message = body,
                )
            }
            return BudgetAlertDecision(
                key80 = k80,
                key100 = k100,
                nextNotified80 = next80,
                nextNotified100 = next100,
                shouldNotify = false,
                level = null,
                title = null,
                message = null,
            )
        }

        if (reached80 && input.warnAt80 && !input.notified80) {
            next80 = true
            val usedPercent = ((spent * 100L) / budget).toInt().coerceIn(80, 99)
            val remaining = (budget - spent).coerceAtLeast(0L)
            val body = "「$safeBook」${input.monthNumber}月预算已用 ${usedPercent}%，剩余可花 ¥${formatYuan(remaining)}"
            return BudgetAlertDecision(
                key80 = k80,
                key100 = k100,
                nextNotified80 = next80,
                nextNotified100 = next100,
                shouldNotify = true,
                level = 80,
                title = "月度预算提醒",
                message = body,
            )
        }

        return BudgetAlertDecision(
            key80 = k80,
            key100 = k100,
            nextNotified80 = next80,
            nextNotified100 = next100,
            shouldNotify = false,
            level = null,
            title = null,
            message = null,
        )
    }
}

internal object BudgetAlertNotifier {
    private const val REQUEST_CODE_OPEN_HOME = 3300

    fun isNotificationAllowed(context: Context): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return false
        if (!manager.areNotificationsEnabled()) return false
        val channel = manager.getNotificationChannel(BudgetAlertEvaluator.CHANNEL_ID)
        return channel?.importance != NotificationManager.IMPORTANCE_NONE
    }

    fun onPostedExpenseSaved(
        context: Context,
        store: LedgerStore,
        record: LedgerRecord,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): BudgetAlertDecision? {
        if (record.state != RecordState.POSTED || record.bill.direction != Direction.EXPENSE) return null
        val currentYm = YearMonth.from(Instant.ofEpochMilli(nowMs).atZone(zone))
        val billYm = YearMonth.from(Instant.ofEpochMilli(record.bill.occurredAt).atZone(zone))
        val isCurrentMonth = billYm == currentYm
        return evaluateBookForMonth(
            context = context,
            store = store,
            bookUid = record.bookUid,
            ym = if (isCurrentMonth) currentYm else billYm,
            zone = zone,
            allowTriggerNotification = isCurrentMonth,
        )
    }

    fun onBatchExpensesSaved(
        context: Context,
        store: LedgerStore,
        bookUid: String?,
        occurredAtList: List<Long>,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): BudgetAlertDecision? {
        if (occurredAtList.isEmpty()) return null
        val currentYm = YearMonth.from(Instant.ofEpochMilli(nowMs).atZone(zone))
        val hasCurrentMonth = occurredAtList.any {
            YearMonth.from(Instant.ofEpochMilli(it).atZone(zone)) == currentYm
        }
        return evaluateBookForMonth(
            context = context,
            store = store,
            bookUid = bookUid,
            ym = currentYm,
            zone = zone,
            allowTriggerNotification = hasCurrentMonth,
        )
    }

    fun reconcileBook(
        context: Context,
        store: LedgerStore,
        bookUid: String?,
        monthKey: String? = null,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): BudgetAlertDecision {
        val ym = monthKey?.let { runCatching { YearMonth.parse(it) }.getOrNull() }
            ?: YearMonth.from(Instant.ofEpochMilli(nowMs).atZone(zone))
        return evaluateBookForMonth(
            context = context,
            store = store,
            bookUid = bookUid,
            ym = ym,
            zone = zone,
            allowTriggerNotification = false,
        )
    }

    internal fun evaluateBookForMonth(
        context: Context,
        store: LedgerStore,
        bookUid: String?,
        ym: YearMonth,
        zone: ZoneId = ZoneId.systemDefault(),
        allowTriggerNotification: Boolean,
    ): BudgetAlertDecision {
        val appContext = context.applicationContext ?: context
        val prefs = appContext.getSharedPreferences(BudgetAlertEvaluator.PREFS_NAME, Context.MODE_PRIVATE)
        val cleanBookUid = store.normalizeBookUid(bookUid)
        val bookName = cleanBookUid?.let(store::getBook)?.name ?: LedgerBook.DEFAULT_NAME
        val monthStr = ym.toString()
        val monthStartMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val monthEndMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()

        val plans = LedgerPlans(store, cleanBookUid)
        val budgetInfo = plans.budgetConfigForMonth(monthStr)
        val rawMonthExpense = store.readableDatabase.rawQuery(
            """SELECT COALESCE(SUM(r.amount), 0) FROM records r
               WHERE r.state='POSTED' AND r.direction='EXPENSE'
                 AND COALESCE(r.exclude_from_budget, 0)=0
                 AND r.occurred_at>=? AND r.occurred_at<?
                 AND COALESCE(r.book_uid, '')=?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
            arrayOf(monthStartMs.toString(), monthEndMs.toString(), cleanBookUid.orEmpty()),
        ).use { cursor ->
            cursor.moveToFirst()
            cursor.getLong(0)
        }
        val amortizationMonth = java.time.YearMonth.from(
            java.time.Instant.ofEpochMilli(monthStartMs).atZone(java.time.ZoneId.systemDefault()),
        ).toString()
        val monthExpense = (
            rawMonthExpense +
                LedgerInstallments.monthlyAmortizationSummary(store, cleanBookUid, amortizationMonth).budgetDeltaCents
            ).coerceAtLeast(0L)

        val k80 = BudgetAlertEvaluator.watermarkKey(store.databaseName, cleanBookUid, monthStr, 80)
        val k100 = BudgetAlertEvaluator.watermarkKey(store.databaseName, cleanBookUid, monthStr, 100)
        val decision = BudgetAlertEvaluator.evaluate(
            BudgetAlertInput(
                dbName = store.databaseName,
                bookUid = cleanBookUid,
                bookName = bookName,
                month = monthStr,
                monthNumber = ym.monthValue,
                budgetCents = budgetInfo?.first,
                warnAt80 = budgetInfo?.second ?: true,
                monthExpenseCents = monthExpense,
                notified80 = prefs.getBoolean(k80, false),
                notified100 = prefs.getBoolean(k100, false),
                notificationsAllowed = isNotificationAllowed(appContext),
                allowTriggerNotification = allowTriggerNotification,
            ),
        )

        prefs.edit().apply {
            if (decision.nextNotified80) putBoolean(decision.key80, true) else remove(decision.key80)
            if (decision.nextNotified100) putBoolean(decision.key100, true) else remove(decision.key100)
        }.apply()

        if (decision.shouldNotify && decision.title != null && decision.message != null) {
            postNotification(appContext, store.databaseName, cleanBookUid, monthStr, decision)
        }
        return decision
    }

    private fun postNotification(
        context: Context,
        dbName: String,
        bookUid: String?,
        monthStr: String,
        decision: BudgetAlertDecision,
    ) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.createNotificationChannel(
            NotificationChannel(
                BudgetAlertEvaluator.CHANNEL_ID,
                "月度预算提醒",
                NotificationManager.IMPORTANCE_DEFAULT,
            ),
        )
        val openIntent = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(SavingsReminders.OPEN_SCREEN, decision.openScreen)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            REQUEST_CODE_OPEN_HOME,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val tag = "${dbName}:${BudgetAlertEvaluator.normalizeBookKey(bookUid)}:$monthStr"
        val notification = Notification.Builder(context, BudgetAlertEvaluator.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_savings_reminder)
            .setContentTitle(decision.title)
            .setContentText(decision.message)
            .setStyle(Notification.BigTextStyle().bigText(decision.message))
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .build()
        manager.notify(tag, decision.level ?: 80, notification)
    }
}
