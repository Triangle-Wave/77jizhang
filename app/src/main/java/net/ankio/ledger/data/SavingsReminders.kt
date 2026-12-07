package net.ankio.ledger.data

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlinx.coroutines.launch
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.R
import net.ankio.ledger.ledger
import net.ankio.ledger.ui.MainActivity
import java.time.Instant
import java.time.LocalTime
import java.time.ZonedDateTime

internal class SavingsReminders(private val app: LedgerApp) {
    companion object {
        const val DUE = "net.ankio.ledger.SAVINGS_DUE"
        const val BOOK = "savingsBook"
        const val OPEN_SCREEN = "net.ankio.ledger.OPEN_SCREEN"
        const val CHECKUP_SCREEN = "asset-checkup"
        private const val CHANNEL = "savings_deadline"
        private val morning = LocalTime.of(9, 0)
    }

    private val notifications = app.getSystemService(NotificationManager::class.java)
    private val alarms = app.getSystemService(AlarmManager::class.java)
    private data class Notice(
        val at: Instant,
        val key: String,
        val title: String,
        val name: String,
        val openScreen: String? = null,
        val markShown: () -> Unit,
    )

    fun allowed(): Boolean = notifications.areNotificationsEnabled() &&
        notifications.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE

    // The only alarm belongs to the active book; switching books invalidates even a queued broadcast.
    fun reconcile(dueBook: String? = null, clockChanged: Boolean = false) = synchronized(app.channels) {
        val store = app.store
        val intent = Intent(app, SavingsReminderReceiver::class.java).setAction(DUE).putExtra(BOOK, store.databaseName)
        val alarm = PendingIntent.getBroadcast(app, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        synchronized(store) reminderStore@{
            val now = ZonedDateTime.now()
            val recurringSync = runCatching { DirectionFiveStore.reconcileRecurringPlans(store) }.getOrNull()
            if (recurringSync != null && (recurringSync.optInt("autoPostedCount", 0) > 0 || recurringSync.optInt("newlyQueuedCount", 0) > 0)) {
                app.localChanged()
            }
            if (clockChanged) {
                store.recomputeCheckupReminderForClockChange(now)
            }
            if (!allowed()) {
                alarms.cancel(alarm)
                return@reminderStore
            }
            val plans = LedgerPlans(store)
            val payments = LedgerPayments(store)
            val events = buildList {
                for (goal in plans.pendingSavingsReminders(now.toLocalDate())) {
                    add(Notice(goal.date.atTime(morning).atZone(now.zone).toInstant(), "goal:${goal.id}", "心愿到期", goal.name) {
                        plans.recordSavingsReminder(goal)
                    })
                }
                for (reminder in payments.nextReminders(now.toLocalDate())) {
                    val period = reminder.occurrence
                    add(Notice(reminder.at.atZone(now.zone).toInstant(), "payment:${period.rule.id}:${period.periodKey}",
                        if (period.rule.planDirection == "INCOME") "固定入账提醒" else "缴费提醒", "${period.rule.name} · ${period.due} 到期") {
                        payments.recordReminder(reminder)
                    })
                }
                for (credit in LedgerInstallments.pendingCreditReminders(store, now)) {
                    val amtLabel = if (credit.dueCents > 0L) " · 待还 ¥${net.ankio.ledger.core.Money.format(credit.dueCents)}" else ""
                    add(
                        Notice(
                            credit.at.atZone(now.zone).toInstant(),
                            "credit:${credit.accountUid}:${credit.dueDate}",
                            "信用卡还款提醒",
                            "${credit.accountName}$amtLabel · ${credit.dueDate} 最后还款日",
                            openScreen = "credit-cycles",
                        ) {
                            LedgerInstallments.markCreditReminded(store, credit.accountUid, credit.dueDate.toString())
                        },
                    )
                }
                for (annual in LedgerInstallments.pendingAnnualFeeReminders(store, now)) {
                    add(
                        Notice(
                            annual.at.atZone(now.zone).toInstant(),
                            "credit_annual:${annual.accountUid}:${annual.year}",
                            "信用卡免年费提醒",
                            annual.body,
                            openScreen = "credit-cycles",
                        ) {
                            LedgerInstallments.markAnnualFeeReminded(store, annual.accountUid, annual.year)
                        },
                    )
                }
                for (sentinel in SubscriptionAndCoolingSentinel.pendingNotices(store, now)) {
                    add(
                        Notice(
                            at = sentinel.at.atZone(now.zone).toInstant(),
                            key = sentinel.key,
                            title = sentinel.title,
                            name = sentinel.body,
                            openScreen = if (sentinel.key.startsWith("cooling:")) sentinel.key else "plans",
                            markShown = sentinel.markShown,
                        ),
                    )
                }
            }.sortedBy(Notice::at)

            val deliver = if (dueBook == store.databaseName) events.takeWhile { it.at <= now.toInstant() } else emptyList()
            for (notice in deliver) {
                post(store.databaseName, notice)
                notice.markShown()
            }

            val checkupConfig = store.checkupReminder()
            val checkupEval = CheckupReminderScheduler.evaluate(
                config = checkupConfig,
                pulse = store.assetPulse(),
                now = now,
                allowDeliverNow = (dueBook == store.databaseName),
            )
            if (checkupEval.updatedNextTriggerAt != checkupConfig.nextTriggerAt) {
                store.updateCheckupReminderNextTrigger(
                    checkupEval.updatedNextTriggerAt,
                    now.toInstant().toEpochMilli().coerceAtLeast(1L),
                )
            }
            if (checkupEval.shouldNotify) {
                post(
                    store.databaseName,
                    Notice(
                        at = now.toInstant(),
                        key = "asset_checkup",
                        title = "资产盘点提醒",
                        name = "花 3 分钟核对一次账户余额，更新你的净资产曲线与自由跑道",
                        openScreen = CHECKUP_SCREEN,
                        markShown = {},
                    ),
                )
            }

            val remaining = events.getOrNull(deliver.size)?.at
            val nextPlanOrPayment = if (deliver.isEmpty()) remaining else {
                // A notified monthly period may expose the next cycle.
                val nextPayment = payments.nextReminders(now.toLocalDate()).minOfOrNull { it.at.atZone(now.zone).toInstant() }
                val nextCredit = LedgerInstallments.pendingCreditReminders(store, now).minOfOrNull { it.at.atZone(now.zone).toInstant() }
                val nextAnnual = LedgerInstallments.pendingAnnualFeeReminders(store, now).minOfOrNull { it.at.atZone(now.zone).toInstant() }
                val nextSentinel = SubscriptionAndCoolingSentinel.pendingNotices(store, now).minOfOrNull { it.at.atZone(now.zone).toInstant() }
                listOfNotNull(nextPayment, nextCredit, nextAnnual, nextSentinel, remaining).minOrNull()
            }
            val nextCheckup = checkupEval.scheduledAlarmAt?.takeIf { it > 0L }?.let(Instant::ofEpochMilli)
            val next = listOfNotNull(nextPlanOrPayment, nextCheckup).minOrNull()
            if (next == null) alarms.cancel(alarm)
            else alarms.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                maxOf(next.toEpochMilli(), now.toInstant().toEpochMilli() + 1_000L),
                alarm,
            )
        }
    }

    private fun post(book: String, notice: Notice) {
        val openIntent = Intent(app, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val open = if (notice.openScreen != null) {
            openIntent.putExtra(OPEN_SCREEN, notice.openScreen)
            PendingIntent.getActivity(app, 1, openIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        } else {
            PendingIntent.getActivity(app, 0, openIntent, PendingIntent.FLAG_IMMUTABLE)
        }
        notifications.createNotificationChannel(NotificationChannel(CHANNEL, "计划提醒", NotificationManager.IMPORTANCE_DEFAULT))
        notifications.notify(
            "$book:${notice.key}",
            0,
            Notification.Builder(app, CHANNEL)
                .setSmallIcon(R.drawable.ic_savings_reminder)
                .setContentTitle(notice.title)
                .setContentText(notice.name)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(open)
                .setAutoCancel(true)
                .build(),
        )
    }
}

class SavingsReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.ledger
        val pending = goAsync()
        val book = if (intent.action == SavingsReminders.DUE) intent.getStringExtra(SavingsReminders.BOOK) else null
        val clockChanged = intent.action == Intent.ACTION_TIME_CHANGED || intent.action == Intent.ACTION_TIMEZONE_CHANGED
        app.scope.launch {
            try { app.savingsReminders.reconcile(book, clockChanged) } finally { pending.finish() }
        }
    }
}
