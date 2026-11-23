package net.ankio.ledger.data

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.R
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.ui.MainActivity
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale
import java.util.UUID

internal data class SentinelReminderNotice(
    val at: LocalDateTime,
    val key: String,
    val title: String,
    val body: String,
    val markShown: () -> Unit,
)

/**
 * Subscription sentinel (auto-reconciles posted bills against payment plans + detects price hikes)
 * & 72h impulse cooling pool ("理性拔草省钱").
 */
internal object SubscriptionAndCoolingSentinel {
    const val CHANNEL_ID = "subscription_sentinel_alert"
    private val VALID_HOURS = setOf(24, 72, 168, 336)

    fun ensureTables(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS subscription_sentinel_alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                plan_id INTEGER NOT NULL,
                period TEXT NOT NULL,
                record_uid TEXT NOT NULL,
                plan_name TEXT NOT NULL,
                expected_cents INTEGER NOT NULL,
                actual_cents INTEGER NOT NULL,
                alert_type TEXT NOT NULL CHECK(alert_type IN ('PRICE_HIKE','AUTO_MATCHED')),
                dismissed INTEGER NOT NULL DEFAULT 0 CHECK(dismissed IN (0,1)),
                created_at INTEGER NOT NULL,
                UNIQUE(plan_id, period, alert_type)
            )""",
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS impulse_cooling_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                uid TEXT NOT NULL UNIQUE,
                book_uid TEXT,
                name TEXT NOT NULL,
                amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
                category TEXT NOT NULL DEFAULT '购物',
                reason TEXT NOT NULL DEFAULT '',
                cooling_hours INTEGER NOT NULL CHECK(cooling_hours IN (24,72,168,336)),
                status TEXT NOT NULL DEFAULT 'COOLING' CHECK(status IN ('COOLING','ABANDONED','PURCHASED')),
                created_at INTEGER NOT NULL,
                matures_at INTEGER NOT NULL,
                resolved_at INTEGER,
                reminded INTEGER NOT NULL DEFAULT 0 CHECK(reminded IN (0,1))
            )""",
        )
    }

    /**
     * When a new expense is saved (auto-capture, OCR, quick entry, import), match unpaid
     * payment occurrences in the bill's month to prevent duplicate auto-booking and detect price hikes.
     */
    fun onPostedExpenseSaved(
        context: Context?,
        store: LedgerStore,
        record: LedgerRecord,
        zone: ZoneId = ZoneId.systemDefault(),
    ) {
        if (record.state != RecordState.POSTED) return
        if (record.bill.direction != Direction.EXPENSE) return
        val actualCents = record.bill.amountCents ?: return
        if (actualCents <= 0L) return
        if (record.capture.origin == "payment-plan") return

        val billDate = Instant.ofEpochMilli(record.bill.occurredAt).atZone(zone).toLocalDate()
        val billMonth = YearMonth.from(billDate)
        val merchantNorm = normalizeText(record.bill.merchant)
        val noteNorm = normalizeText(record.note)
        if (merchantNorm.isEmpty() && noteNorm.isEmpty()) return

        var priceHikeAlert: Triple<String, Long, Long>? = null

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)

            val candidates = loadActiveExpenseOccurrences(db, billMonth, billDate)
            val matched = candidates.firstOrNull { occ ->
                val planNorm = normalizeText(occ.planName)
                planNorm.length >= 2 && (merchantNorm.contains(planNorm) || noteNorm.contains(planNorm) ||
                    (merchantNorm.length >= 2 && planNorm.contains(merchantNorm)))
            } ?: return

            db.beginTransaction()
            try {
                val stillUnpaid = db.rawQuery(
                    "SELECT paid_at FROM payment_occurrences WHERE plan_id = ? AND period = ?",
                    arrayOf(matched.planId.toString(), matched.period),
                ).use { c -> !c.moveToFirst() || c.isNull(0) }

                if (stillUnpaid) {
                    db.replaceOrThrow(
                        "payment_occurrences",
                        null,
                        ContentValues().apply {
                            put("plan_id", matched.planId)
                            put("period", matched.period)
                            put("due_date", matched.dueDate)
                            put("name", matched.planName)
                            put("amount", matched.expectedCents)
                            put("kind", matched.kind)
                            put("plan_direction", "EXPENSE")
                            put("paid_at", record.bill.occurredAt)
                            put("paid_amount", actualCents)
                            put("record_uid", record.uid)
                        },
                    )
                    val isHike = actualCents > matched.expectedCents
                    val alertType = if (isHike) "PRICE_HIKE" else "AUTO_MATCHED"
                    db.insertWithOnConflict(
                        "subscription_sentinel_alerts",
                        null,
                        ContentValues().apply {
                            put("plan_id", matched.planId)
                            put("period", matched.period)
                            put("record_uid", record.uid)
                            put("plan_name", matched.planName)
                            put("expected_cents", matched.expectedCents)
                            put("actual_cents", actualCents)
                            put("alert_type", alertType)
                            put("dismissed", 0)
                            put("created_at", System.currentTimeMillis())
                        },
                        SQLiteDatabase.CONFLICT_IGNORE,
                    )
                    if (isHike) {
                        priceHikeAlert = Triple(matched.planName, matched.expectedCents, actualCents)
                    }
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }

        val hike = priceHikeAlert
        if (context != null && hike != null) {
            runCatching {
                notifyPriceHike(context, store.databaseName, hike.first, hike.second, hike.third)
            }
        }
    }

    fun overview(
        store: LedgerStore,
        month: String,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val alerts = JSONArray()
        val renewals = JSONArray()
        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val ym = runCatching { YearMonth.parse(month) }.getOrElse { YearMonth.from(today) }

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                """SELECT id, plan_id, period, record_uid, plan_name, expected_cents, actual_cents, alert_type, created_at
                   FROM subscription_sentinel_alerts
                   WHERE dismissed = 0
                   ORDER BY CASE alert_type WHEN 'PRICE_HIKE' THEN 0 ELSE 1 END, created_at DESC
                   LIMIT 12""",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    alerts.put(
                        JSONObject()
                            .put("id", c.getLong(0))
                            .put("planId", c.getLong(1))
                            .put("period", c.getString(2))
                            .put("recordUid", c.getString(3))
                            .put("planName", c.getString(4))
                            .put("expectedCents", c.getLong(5))
                            .put("actualCents", c.getLong(6))
                            .put("alertType", c.getString(7))
                            .put("createdAt", c.getLong(8)),
                    )
                }
            }

            // Upcoming recurring subscription renewals within next 5 days (evaluated relative to real today)
            val occs = loadActiveExpenseOccurrences(db, YearMonth.from(today), today) +
                if (YearMonth.from(today.plusDays(5)) != YearMonth.from(today)) {
                    loadActiveExpenseOccurrences(db, YearMonth.from(today.plusDays(5)), today)
                } else {
                    emptyList()
                }
            val seen = HashSet<String>()
            for (occ in occs) {
                if (!occ.isRecurring) continue
                val key = "${occ.planId}:${occ.period}"
                if (!seen.add(key)) continue
                val due = LocalDate.parse(occ.dueDate)
                val daysLeft = ChronoUnit.DAYS.between(today, due).toInt()
                if (daysLeft !in 0..5) continue
                val paid = db.rawQuery(
                    "SELECT paid_at FROM payment_occurrences WHERE plan_id = ? AND period = ?",
                    arrayOf(occ.planId.toString(), occ.period),
                ).use { c -> c.moveToFirst() && !c.isNull(0) }
                if (!paid) {
                    renewals.put(
                        JSONObject()
                            .put("planId", occ.planId)
                            .put("period", occ.period)
                            .put("name", occ.planName)
                            .put("amountCents", occ.expectedCents)
                            .put("cycle", occ.cycle)
                            .put("dueDate", occ.dueDate)
                            .put("daysLeft", daysLeft),
                    )
                }
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("month", ym.toString())
            .put("alerts", alerts)
            .put("upcomingRenewals", renewals)
            .put("cooling", coolingOverview(store, nowMs))
    }

    fun dismissAlert(store: LedgerStore, alertId: Long): Boolean {
        if (alertId <= 0L) return false
        return synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.update(
                "subscription_sentinel_alerts",
                ContentValues().apply { put("dismissed", 1) },
                "id = ?",
                arrayOf(alertId.toString()),
            ) > 0
        }
    }

    fun coolingOverview(store: LedgerStore, nowMs: Long = System.currentTimeMillis()): JSONObject {
        val activeItems = JSONArray()
        val historyItems = JSONArray()
        var totalSavedCents = 0L
        var abandonedCount = 0
        var activeCount = 0

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                """SELECT id, uid, book_uid, name, amount_cents, category, reason, cooling_hours,
                          status, created_at, matures_at, resolved_at
                   FROM impulse_cooling_items
                   ORDER BY CASE status WHEN 'COOLING' THEN 0 ELSE 1 END, matures_at ASC, id DESC""",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val status = c.getString(8)
                    val amountCents = c.getLong(4)
                    val maturesAt = c.getLong(10)
                    val createdAt = c.getLong(9)
                    val totalSpan = (maturesAt - createdAt).coerceAtLeast(1L)
                    val elapsed = (nowMs - createdAt).coerceIn(0L, totalSpan)
                    val progressPct = ((elapsed * 100L) / totalSpan).toInt().coerceIn(0, 100)
                    val row = JSONObject()
                        .put("id", c.getLong(0))
                        .put("uid", c.getString(1))
                        .put("bookUid", if (c.isNull(2)) JSONObject.NULL else c.getString(2))
                        .put("name", c.getString(3))
                        .put("amountCents", amountCents)
                        .put("category", c.getString(5))
                        .put("reason", c.getString(6))
                        .put("coolingHours", c.getInt(7))
                        .put("status", status)
                        .put("createdAt", createdAt)
                        .put("maturesAt", maturesAt)
                        .put("matured", nowMs >= maturesAt)
                        .put("remainingMs", (maturesAt - nowMs).coerceAtLeast(0L))
                        .put("progressPct", progressPct)
                        .put("resolvedAt", if (c.isNull(11)) JSONObject.NULL else c.getLong(11))
                    if (status == "COOLING") {
                        activeCount++
                        activeItems.put(row)
                    } else {
                        if (status == "ABANDONED") {
                            abandonedCount++
                            totalSavedCents += amountCents
                        }
                        if (historyItems.length() < 15) historyItems.put(row)
                    }
                }
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("activeCount", activeCount)
            .put("abandonedCount", abandonedCount)
            .put("totalSavedCents", totalSavedCents)
            .put("activeItems", activeItems)
            .put("historyItems", historyItems)
    }

    fun addCoolingItem(
        store: LedgerStore,
        name: String,
        amountCents: Long,
        category: String = "购物",
        reason: String = "",
        coolingHours: Int = 72,
        nowMs: Long = System.currentTimeMillis(),
    ): Long {
        val cleanName = name.trim().take(60)
        require(cleanName.isNotEmpty()) { "请输入想买的商品或服务名称" }
        require(amountCents in 1L..Money.MAX_CENTS) { "金额须大于 0" }
        require(coolingHours in VALID_HOURS) { "冷静期时长须为 24 / 72 / 168 / 336 小时" }
        val cleanCat = category.trim().take(40).ifEmpty { "购物" }
        val cleanReason = reason.trim().take(120)
        val maturesAt = nowMs + coolingHours.toLong() * 3_600_000L

        return synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.insertOrThrow(
                "impulse_cooling_items",
                null,
                ContentValues().apply {
                    put("uid", UUID.randomUUID().toString())
                    put("book_uid", store.activeBookUid())
                    put("name", cleanName)
                    put("amount_cents", amountCents)
                    put("category", cleanCat)
                    put("reason", cleanReason)
                    put("cooling_hours", coolingHours)
                    put("status", "COOLING")
                    put("created_at", nowMs)
                    put("matures_at", maturesAt)
                    put("reminded", 0)
                },
            )
        }
    }

    fun resolveCoolingItem(
        store: LedgerStore,
        id: Long,
        resolution: String, // ABANDONED, PURCHASED, DELETE
        syncToLedger: Boolean = false,
        nowMs: Long = System.currentTimeMillis(),
    ): JSONObject {
        require(id > 0L) { "条目编号无效" }
        require(resolution in setOf("ABANDONED", "PURCHASED", "DELETE")) { "冷静池处理动作无效" }

        var itemName = ""
        var itemAmount = 0L
        var itemCategory = "购物"
        var itemReason = ""
        var itemBookUid: String? = null

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                "SELECT name, amount_cents, category, reason, book_uid, status FROM impulse_cooling_items WHERE id = ?",
                arrayOf(id.toString()),
            ).use { c ->
                require(c.moveToFirst()) { "冷静池条目不存在" }
                itemName = c.getString(0)
                itemAmount = c.getLong(1)
                itemCategory = c.getString(2)
                itemReason = c.getString(3)
                itemBookUid = if (c.isNull(4)) null else store.normalizeBookUid(c.getString(4))
                if (resolution != "DELETE") {
                    require(c.getString(5) == "COOLING") { "该条目已处理" }
                }
            }
            if (resolution == "DELETE") {
                db.delete("impulse_cooling_items", "id = ?", arrayOf(id.toString()))
                return JSONObject().put("ok", true).put("resolution", "DELETE")
            }
            db.update(
                "impulse_cooling_items",
                ContentValues().apply {
                    put("status", resolution)
                    put("resolved_at", nowMs)
                    put("reminded", 1)
                },
                "id = ?",
                arrayOf(id.toString()),
            )
        }

        var recordId: Long? = null
        if (resolution == "PURCHASED" && syncToLedger) {
            val noteText = if (itemReason.isBlank()) "冷静期后确认购买 #冷静池" else "$itemReason #冷静池"
            val saved = store.saveEdited(
                LedgerRecord(
                    capture = net.ankio.ledger.core.Capture(
                        net.ankio.ledger.core.Source.MANUAL,
                        "cooling-pool",
                        itemName,
                        nowMs,
                    ),
                    bill = net.ankio.ledger.core.ParsedBill(
                        amountCents = itemAmount,
                        direction = Direction.EXPENSE,
                        merchant = itemName,
                        category = itemCategory,
                        occurredAt = nowMs,
                        transactionId = null,
                        reliable = true,
                        reason = "",
                        timeExplicit = true,
                    ),
                    state = RecordState.POSTED,
                    note = noteText.take(500),
                    bookUid = itemBookUid ?: store.activeBookUid(),
                ),
            )
            recordId = saved.id
        }
        return JSONObject()
            .put("ok", true)
            .put("resolution", resolution)
            .put("recordId", recordId ?: JSONObject.NULL)
    }

    internal fun pendingNotices(store: LedgerStore, now: java.time.ZonedDateTime): List<SentinelReminderNotice> {
        val db = store.writableDatabase
        ensureTables(db)
        val out = ArrayList<SentinelReminderNotice>()
        db.rawQuery(
            """SELECT id, name, amount_cents, matures_at
               FROM impulse_cooling_items
               WHERE status = 'COOLING' AND reminded = 0""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val name = c.getString(1)
                val amount = c.getLong(2)
                val maturesAt = c.getLong(3)
                val at = Instant.ofEpochMilli(maturesAt).atZone(now.zone).toLocalDateTime()
                out.add(
                    SentinelReminderNotice(
                        at = at,
                        key = "cooling:$id",
                        title = "冲动冷静期已满",
                        body = "「$name」（¥${BudgetAlertEvaluator.formatYuan(amount)}）冷静倒计时结束，现在还想买吗？点此决定是否拔草省钱",
                    ) {
                        synchronized(store) {
                            store.writableDatabase.update(
                                "impulse_cooling_items",
                                ContentValues().apply { put("reminded", 1) },
                                "id = ?",
                                arrayOf(id.toString()),
                            )
                        }
                    },
                )
            }
        }
        return out
    }

    private data class PlanOcc(
        val planId: Long,
        val period: String,
        val dueDate: String,
        val planName: String,
        val expectedCents: Long,
        val kind: String,
        val cycle: String,
        val isRecurring: Boolean,
    )

    private fun loadActiveExpenseOccurrences(
        db: SQLiteDatabase,
        month: YearMonth,
        referenceToday: LocalDate,
    ): List<PlanOcc> {
        val out = ArrayList<PlanOcc>()
        db.rawQuery(
            """SELECT id, name, amount, kind, repeat_monthly, due_date, day,
                      COALESCE(cycle, CASE WHEN repeat_monthly = 1 THEN 'MONTHLY' ELSE 'ONCE' END)
               FROM payment_plans
               WHERE deleted_at IS NULL AND COALESCE(plan_direction, 'EXPENSE') = 'EXPENSE'""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val name = c.getString(1)
                val amount = c.getLong(2)
                val kind = c.getString(3)
                val repeat = c.getInt(4) == 1
                val starts = runCatching { LocalDate.parse(c.getString(5)) }.getOrNull() ?: continue
                val day = c.getInt(6)
                val cycle = c.getString(7)
                val rule = LedgerPayments.Rule(
                    id = id,
                    name = name,
                    amount = amount,
                    kind = kind,
                    repeat = repeat,
                    starts = starts,
                    day = day,
                    remindDays = null,
                    remindAt = LocalTime.of(9, 0),
                    autoRecord = false,
                    accountId = 0L,
                    cycle = cycle,
                    planDirection = "EXPENSE",
                )
                for (due in LedgerPayments.occurrencesForRuleInMonth(rule, month)) {
                    val periodKey = if (cycle == "WEEKLY") due.toString() else month.toString()
                    out.add(
                        PlanOcc(
                            planId = id,
                            period = periodKey,
                            dueDate = due.toString(),
                            planName = name,
                            expectedCents = amount,
                            kind = kind,
                            cycle = cycle,
                            isRecurring = cycle != "ONCE",
                        ),
                    )
                }
            }
        }
        return out
    }

    private fun normalizeText(raw: String): String =
        raw.trim().lowercase(Locale.ROOT).replace(Regex("\\s+"), "")

    private fun notifyPriceHike(
        context: Context,
        dbName: String,
        planName: String,
        expectedCents: Long,
        actualCents: Long,
    ) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (!manager.areNotificationsEnabled()) return
        val existingChannel = manager.getNotificationChannel(CHANNEL_ID)
        if (existingChannel?.importance == NotificationManager.IMPORTANCE_NONE) return
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "订阅扣款预警", NotificationManager.IMPORTANCE_HIGH),
        )
        val openIntent = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(SavingsReminders.OPEN_SCREEN, "plans")
        val pendingIntent = PendingIntent.getActivity(
            context,
            3401,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val title = "订阅扣款涨价提醒"
        val body = "「$planName」本期实扣 ¥${BudgetAlertEvaluator.formatYuan(actualCents)}，高于原定 ¥${BudgetAlertEvaluator.formatYuan(expectedCents)}"
        val notification = Notification.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_savings_reminder)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
            .build()
        manager.notify("$dbName:sentinel_hike:$planName", 3401, notification)
    }
}
