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
                original_amount_cents INTEGER NOT NULL DEFAULT 0,
                category TEXT NOT NULL DEFAULT '购物',
                reason TEXT NOT NULL DEFAULT '',
                cooling_hours INTEGER NOT NULL CHECK(cooling_hours IN (24,72,168,336)),
                status TEXT NOT NULL DEFAULT 'COOLING' CHECK(status IN ('COOLING','ABANDONED','PURCHASED')),
                created_at INTEGER NOT NULL,
                matures_at INTEGER NOT NULL,
                resolved_at INTEGER,
                reminded INTEGER NOT NULL DEFAULT 0 CHECK(reminded IN (0,1)),
                photo_key TEXT NOT NULL DEFAULT '',
                extended_count INTEGER NOT NULL DEFAULT 0,
                regret_feedback TEXT NOT NULL DEFAULT '',
                source_url TEXT NOT NULL DEFAULT '',
                linked_record_uid TEXT NOT NULL DEFAULT '',
                dismissed_match_uid TEXT NOT NULL DEFAULT ''
            )""",
        )
        val cols = HashSet<String>()
        db.rawQuery("PRAGMA table_info(impulse_cooling_items)", null).use { c ->
            while (c.moveToNext()) cols.add(c.getString(1))
        }
        if ("photo_key" !in cols) {
            db.execSQL("ALTER TABLE impulse_cooling_items ADD COLUMN photo_key TEXT NOT NULL DEFAULT ''")
        }
        if ("extended_count" !in cols) {
            db.execSQL("ALTER TABLE impulse_cooling_items ADD COLUMN extended_count INTEGER NOT NULL DEFAULT 0")
        }
        if ("regret_feedback" !in cols) {
            db.execSQL("ALTER TABLE impulse_cooling_items ADD COLUMN regret_feedback TEXT NOT NULL DEFAULT ''")
        }
        if ("original_amount_cents" !in cols) {
            db.execSQL("ALTER TABLE impulse_cooling_items ADD COLUMN original_amount_cents INTEGER NOT NULL DEFAULT 0")
            db.execSQL("UPDATE impulse_cooling_items SET original_amount_cents = amount_cents WHERE original_amount_cents <= 0")
        }
        if ("source_url" !in cols) {
            db.execSQL("ALTER TABLE impulse_cooling_items ADD COLUMN source_url TEXT NOT NULL DEFAULT ''")
        }
        if ("linked_record_uid" !in cols) {
            db.execSQL("ALTER TABLE impulse_cooling_items ADD COLUMN linked_record_uid TEXT NOT NULL DEFAULT ''")
        }
        if ("dismissed_match_uid" !in cols) {
            db.execSQL("ALTER TABLE impulse_cooling_items ADD COLUMN dismissed_match_uid TEXT NOT NULL DEFAULT ''")
        }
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

    private data class CandidateExpenseRow(
        val id: Long,
        val uid: String,
        val merchant: String,
        val category: String,
        val note: String,
        val amountCents: Long,
        val occurredAt: Long,
    )

    private val GENERIC_PAYEE_SET = setOf(
        "微信支付", "支付宝", "扫二维码付款", "二维码收款", "转账", "消费", "商户消费", "特约商户", "待补全商户", "未填写商户",
    )

    private fun extractMeaningfulTokens(itemName: String): List<String> {
        val cleaned = itemName.lowercase(Locale.ROOT)
            .replace(Regex("(?:官方|旗舰店|专卖店|专营店|正品|包邮|现货|新款|同款|套装|礼盒)"), " ")
        val out = LinkedHashSet<String>()
        for (m in Regex("[a-z0-9]{3,}").findAll(cleaned)) {
            out.add(m.value)
        }
        for (m in Regex("[\\u4e00-\\u9fa5]{2,}").findAll(cleaned)) {
            val w = m.value
            if (w.length <= 4) {
                out.add(w)
            } else {
                out.add(w.take(3))
                out.add(w.takeLast(2))
            }
        }
        return out.toList()
    }

    private fun matchesCoolingBill(
        itemName: String,
        itemCategory: String,
        itemAmountCents: Long,
        itemCreatedAt: Long,
        rec: CandidateExpenseRow,
    ): Boolean {
        if (rec.amountCents <= 0L || rec.occurredAt < itemCreatedAt - 600_000L) return false
        val merchClean = rec.merchant.trim().takeUnless { it in GENERIC_PAYEE_SET }.orEmpty()
        val haystack = "${merchClean.lowercase(Locale.ROOT)} ${rec.note.lowercase(Locale.ROOT)}"
        val tokens = extractMeaningfulTokens(itemName)
        val hasTokenHit = haystack.isNotBlank() && tokens.any { tok -> haystack.contains(tok) }
        if (hasTokenHit) {
            val minAmt = (itemAmountCents * 40L) / 100L
            val maxAmt = (itemAmountCents * 160L) / 100L + 2_000L
            if (rec.amountCents in minAmt..maxAmt) return true
        }
        if (itemAmountCents >= 10_000L && rec.occurredAt >= itemCreatedAt && rec.category == itemCategory) {
            val tolerance = maxOf(500L, itemAmountCents / 20L)
            if (kotlin.math.abs(rec.amountCents - itemAmountCents) <= tolerance) return true
        }
        return false
    }

    fun coolingStatsForYear(
        store: LedgerStore,
        year: Int,
        allBooks: Boolean,
        zone: ZoneId = ZoneId.systemDefault(),
    ): Pair<Int, Long> {
        val startMs = LocalDate.of(year, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli()
        val endMs = LocalDate.of(year + 1, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli()
        var abandonedCount = 0
        var savedCents = 0L
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val cleanBook = store.normalizeBookUid(store.activeBookUid()).orEmpty()
            val sql = if (allBooks) {
                """SELECT status, amount_cents, COALESCE(original_amount_cents, amount_cents)
                   FROM impulse_cooling_items
                   WHERE status IN ('ABANDONED', 'PURCHASED')
                     AND COALESCE(resolved_at, created_at) >= ? AND COALESCE(resolved_at, created_at) < ?"""
            } else {
                """SELECT status, amount_cents, COALESCE(original_amount_cents, amount_cents)
                   FROM impulse_cooling_items
                   WHERE status IN ('ABANDONED', 'PURCHASED')
                     AND COALESCE(resolved_at, created_at) >= ? AND COALESCE(resolved_at, created_at) < ?
                     AND COALESCE(book_uid, '') = ?"""
            }
            val args = if (allBooks) {
                arrayOf(startMs.toString(), endMs.toString())
            } else {
                arrayOf(startMs.toString(), endMs.toString(), cleanBook)
            }
            db.rawQuery(sql, args).use { c ->
                while (c.moveToNext()) {
                    val st = c.getString(0)
                    val amt = c.getLong(1)
                    val orig = c.getLong(2).let { if (it > 0L) it else amt }
                    if (st == "ABANDONED") {
                        abandonedCount++
                        savedCents += amt
                    } else if (st == "PURCHASED" && orig > amt) {
                        savedCents += (orig - amt)
                    }
                }
            }
        }
        return abandonedCount to savedCents
    }

    fun coolingOverview(store: LedgerStore, nowMs: Long = System.currentTimeMillis()): JSONObject {
        val activeItems = JSONArray()
        val historyItems = JSONArray()
        val regretByCategory = JSONObject()
        val regretByType = JSONObject()
        var abandonedSavedCents = 0L
        var downgradeSavedCents = 0L
        var downgradeCount = 0
        var abandonedCount = 0
        var activeCount = 0

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val cleanBook = store.normalizeBookUid(store.activeBookUid()).orEmpty()
            val activeDismissedMap = HashMap<Long, String>()
            var minActiveCreatedAt = Long.MAX_VALUE

            db.rawQuery(
                """SELECT id, uid, book_uid, name, amount_cents, category, reason, cooling_hours,
                          status, created_at, matures_at, resolved_at,
                          COALESCE(photo_key, ''), COALESCE(extended_count, 0), COALESCE(regret_feedback, ''),
                          COALESCE(original_amount_cents, amount_cents), COALESCE(source_url, ''),
                          COALESCE(linked_record_uid, ''), COALESCE(dismissed_match_uid, '')
                   FROM impulse_cooling_items
                   WHERE COALESCE(book_uid, '') = ?
                   ORDER BY CASE status WHEN 'COOLING' THEN 0 ELSE 1 END,
                            CASE WHEN status = 'COOLING' THEN matures_at ELSE 0 END ASC,
                            COALESCE(resolved_at, created_at) DESC, id DESC""",
                arrayOf(cleanBook),
            ).use { c ->
                while (c.moveToNext()) {
                    val id = c.getLong(0)
                    val status = c.getString(8)
                    val amountCents = c.getLong(4)
                    val originalAmountCents = c.getLong(15).let { if (it > 0L) it else amountCents }
                    val priceDropSavedCents = if (status == "PURCHASED" && originalAmountCents > amountCents) {
                        originalAmountCents - amountCents
                    } else 0L
                    val name = c.getString(3)
                    val category = c.getString(5)
                    val reason = c.getString(6)
                    val maturesAt = c.getLong(10)
                    val createdAt = c.getLong(9)
                    val regretFeedback = c.getString(14)
                    val sourceUrl = c.getString(16)
                    val linkedRecordUid = c.getString(17)
                    val dismissedMatchUid = c.getString(18)
                    val totalSpan = (maturesAt - createdAt).coerceAtLeast(1L)
                    val elapsed = (nowMs - createdAt).coerceIn(0L, totalSpan)
                    val progressPct = ((elapsed * 100L) / totalSpan).toInt().coerceIn(0, 100)
                    val row = JSONObject()
                        .put("id", id)
                        .put("uid", c.getString(1))
                        .put("bookUid", if (c.isNull(2)) JSONObject.NULL else c.getString(2))
                        .put("name", name)
                        .put("amountCents", amountCents)
                        .put("originalAmountCents", originalAmountCents)
                        .put("priceDropSavedCents", priceDropSavedCents)
                        .put("category", category)
                        .put("reason", reason)
                        .put("coolingHours", c.getInt(7))
                        .put("status", status)
                        .put("createdAt", createdAt)
                        .put("maturesAt", maturesAt)
                        .put("matured", nowMs >= maturesAt)
                        .put("remainingMs", (maturesAt - nowMs).coerceAtLeast(0L))
                        .put("progressPct", progressPct)
                        .put("resolvedAt", if (c.isNull(11)) JSONObject.NULL else c.getLong(11))
                        .put("photoKey", c.getString(12))
                        .put("extendedCount", c.getInt(13))
                        .put("regretFeedback", regretFeedback)
                        .put("sourceUrl", sourceUrl)
                        .put("linkedRecordUid", linkedRecordUid)
                    if (status == "COOLING") {
                        activeCount++
                        if (createdAt < minActiveCreatedAt) minActiveCreatedAt = createdAt
                        if (dismissedMatchUid.isNotEmpty()) activeDismissedMap[id] = dismissedMatchUid
                        activeItems.put(row)
                    } else {
                        if (status == "ABANDONED") {
                            abandonedCount++
                            abandonedSavedCents += amountCents
                        } else if (status == "PURCHASED") {
                            if (priceDropSavedCents > 0L) {
                                downgradeCount++
                                downgradeSavedCents += priceDropSavedCents
                            }
                            if (regretFeedback == "REGRET") {
                                regretByCategory.put(category, regretByCategory.optInt(category, 0) + 1)
                                val typeKey = inferFeedbackTypeKey(name, category, reason)
                                val bucket = regretByType.optJSONObject(typeKey) ?: JSONObject()
                                    .put("count", 0)
                                    .put("sampleName", name)
                                bucket.put("count", bucket.optInt("count", 0) + 1)
                                regretByType.put(typeKey, bucket)
                            }
                        }
                        if (historyItems.length() < 30) historyItems.put(row)
                    }
                }
            }

            if (activeCount > 0 && minActiveCreatedAt < Long.MAX_VALUE) {
                val alreadyLinked = HashSet<String>()
                db.rawQuery(
                    "SELECT linked_record_uid FROM impulse_cooling_items WHERE COALESCE(linked_record_uid, '') != ''",
                    null,
                ).use { lc ->
                    while (lc.moveToNext()) alreadyLinked.add(lc.getString(0))
                }
                val recentBills = ArrayList<CandidateExpenseRow>()
                db.rawQuery(
                    """SELECT r.id, r.uid, COALESCE(r.merchant, ''), COALESCE(r.category, ''), COALESCE(r.note, ''),
                              COALESCE(r.amount, 0), r.occurred_at
                       FROM records r
                       WHERE r.state = 'POSTED'
                         AND r.direction = 'EXPENSE'
                         AND COALESCE(r.origin, '') != 'cooling-pool'
                         AND r.occurred_at >= ?
                         AND COALESCE(r.book_uid, '') = ?
                         AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
                       ORDER BY r.occurred_at DESC
                       LIMIT 80""",
                    arrayOf((minActiveCreatedAt - 600_000L).coerceAtLeast(0L).toString(), cleanBook),
                ).use { rc ->
                    while (rc.moveToNext()) {
                        val uid = rc.getString(1)
                        if (uid in alreadyLinked) continue
                        recentBills.add(
                            CandidateExpenseRow(
                                id = rc.getLong(0),
                                uid = uid,
                                merchant = rc.getString(2),
                                category = rc.getString(3),
                                note = rc.getString(4),
                                amountCents = rc.getLong(5),
                                occurredAt = rc.getLong(6),
                            ),
                        )
                    }
                }
                if (recentBills.isNotEmpty()) {
                    val claimedInPass = HashSet<String>()
                    for (idx in 0 until activeItems.length()) {
                        val itemObj = activeItems.getJSONObject(idx)
                        val itemId = itemObj.getLong("id")
                        val dismissedUid = activeDismissedMap[itemId].orEmpty()
                        val hit = recentBills.firstOrNull { rec ->
                            rec.uid !in claimedInPass &&
                                rec.uid != dismissedUid &&
                                matchesCoolingBill(
                                    itemName = itemObj.getString("name"),
                                    itemCategory = itemObj.getString("category"),
                                    itemAmountCents = itemObj.getLong("amountCents"),
                                    itemCreatedAt = itemObj.getLong("createdAt"),
                                    rec = rec,
                                )
                        }
                        if (hit != null) {
                            claimedInPass.add(hit.uid)
                            itemObj.put(
                                "matchedRecord",
                                JSONObject()
                                    .put("id", hit.id)
                                    .put("uid", hit.uid)
                                    .put("merchant", hit.merchant.ifBlank { hit.category.ifBlank { "同款支出" } })
                                    .put("amountCents", hit.amountCents)
                                    .put("occurredAt", hit.occurredAt),
                            )
                        }
                    }
                }
            }
        }

        val totalSavedCents = abandonedSavedCents + downgradeSavedCents
        return JSONObject()
            .put("ok", true)
            .put("activeCount", activeCount)
            .put("abandonedCount", abandonedCount)
            .put("abandonedSavedCents", abandonedSavedCents)
            .put("downgradeCount", downgradeCount)
            .put("downgradeSavedCents", downgradeSavedCents)
            .put("totalSavedCents", totalSavedCents)
            .put("regretByCategory", regretByCategory)
            .put("regretByType", regretByType)
            .put("activeItems", activeItems)
            .put("historyItems", historyItems)
    }

    private fun inferFeedbackTypeKey(name: String, category: String, reason: String): String {
        val sample = "$name $category $reason"
        if (Regex("护肤|口红|精华|面霜|香水|美妆|面膜|防晒|洗护|吹风机|美容").containsMatchIn(sample)) return "beauty"
        if (category == "服饰" || Regex("鞋|靴|衣|裤|裙|外套|冲锋衣|羽绒服|穿搭|帽|围巾").containsMatchIn(sample)) return "fashion"
        if (category == "日用" || Regex("咖啡机|空气炸锅|扫地|洗地|投影|台灯|香薰|床品|四件套|收纳|锅|杯|家电|家具").containsMatchIn(sample)) return "home"
        if (category == "娱乐" || Regex("switch|ps5|xbox|steam|游戏|卡带|手办|盲盒|潮玩|周边|演唱会|演出|门票", RegexOption.IGNORE_CASE).containsMatchIn(sample)) return "game"
        if (category == "餐饮" || Regex("咖啡|奶茶|零食|蛋糕|甜品|巧克力|茶|酒|火锅|美食").containsMatchIn(sample)) return "food"
        return CoolingPhotos.inferCoolingTypeKey(sample)
    }

    fun markCoolingFeedback(
        store: LedgerStore,
        id: Long,
        feedback: String,
    ): JSONObject {
        require(id > 0L) { "条目编号无效" }
        val clean = feedback.trim().uppercase(Locale.ROOT)
        require(clean in setOf("", "WORTH_IT", "REGRET")) { "回访评价无效" }
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                "SELECT status FROM impulse_cooling_items WHERE id = ?",
                arrayOf(id.toString()),
            ).use { c ->
                require(c.moveToFirst()) { "冷静池条目不存在" }
                require(c.getString(0) == "PURCHASED") { "仅已入手的商品支持标记回访评价" }
            }
            db.update(
                "impulse_cooling_items",
                ContentValues().apply { put("regret_feedback", clean) },
                "id = ?",
                arrayOf(id.toString()),
            )
        }
        return JSONObject()
            .put("ok", true)
            .put("id", id)
            .put("regretFeedback", clean)
    }

    fun addCoolingItem(
        store: LedgerStore,
        name: String,
        amountCents: Long,
        category: String = "购物",
        reason: String = "",
        coolingHours: Int = 72,
        nowMs: Long = System.currentTimeMillis(),
        photoKey: String = "",
        sourceUrl: String = "",
    ): Long {
        val cleanName = name.trim().take(60)
        require(cleanName.isNotEmpty()) { "请输入想买的商品或服务名称" }
        require(amountCents in 1L..Money.MAX_CENTS) { "金额须大于 0" }
        require(coolingHours in VALID_HOURS) { "冷静期时长须为 24 / 72 / 168 / 336 小时" }
        val cleanPhoto = photoKey.trim()
        require(cleanPhoto.isEmpty() || CoolingPhotos.keyPattern.matches(cleanPhoto)) { "商品图片标识无效" }
        val cleanSourceUrl = CoolingPhotos.sanitizeCoolingSourceUrl(sourceUrl)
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
                    put("original_amount_cents", amountCents)
                    put("category", cleanCat)
                    put("reason", cleanReason)
                    put("cooling_hours", coolingHours)
                    put("status", "COOLING")
                    put("created_at", nowMs)
                    put("matures_at", maturesAt)
                    put("reminded", 0)
                    put("photo_key", cleanPhoto)
                    put("extended_count", 0)
                    put("source_url", cleanSourceUrl)
                },
            )
        }
    }

    fun updateCoolingItem(
        store: LedgerStore,
        id: Long,
        name: String,
        amountCents: Long,
        category: String = "购物",
        reason: String = "",
        coolingHours: Int = 72,
        photoKey: String = "",
        sourceUrl: String? = null,
        nowMs: Long = System.currentTimeMillis(),
    ) {
        require(id > 0L) { "条目编号无效" }
        val cleanName = name.trim().take(60)
        require(cleanName.isNotEmpty()) { "请输入想买的商品或服务名称" }
        require(amountCents in 1L..Money.MAX_CENTS) { "金额须大于 0" }
        require(coolingHours in VALID_HOURS) { "冷静期时长须为 24 / 72 / 168 / 336 小时" }
        val cleanPhoto = photoKey.trim()
        require(cleanPhoto.isEmpty() || CoolingPhotos.keyPattern.matches(cleanPhoto)) { "商品图片标识无效" }
        val cleanCat = category.trim().take(40).ifEmpty { "购物" }
        val cleanReason = reason.trim().take(120)

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            var createdAt = nowMs
            var oldHours = coolingHours
            var oldMatures = nowMs + coolingHours.toLong() * 3_600_000L
            db.rawQuery(
                "SELECT status, created_at, cooling_hours, matures_at FROM impulse_cooling_items WHERE id = ?",
                arrayOf(id.toString()),
            ).use { c ->
                require(c.moveToFirst()) { "冷静池条目不存在" }
                require(c.getString(0) == "COOLING") { "该条目已结束冷静" }
                createdAt = c.getLong(1)
                oldHours = c.getInt(2)
                oldMatures = c.getLong(3)
            }
            val nextMatures = if (coolingHours != oldHours) {
                createdAt + coolingHours.toLong() * 3_600_000L
            } else {
                oldMatures
            }
            db.update(
                "impulse_cooling_items",
                ContentValues().apply {
                    put("name", cleanName)
                    put("amount_cents", amountCents)
                    put("original_amount_cents", amountCents)
                    put("category", cleanCat)
                    put("reason", cleanReason)
                    put("cooling_hours", coolingHours)
                    put("matures_at", nextMatures)
                    put("photo_key", cleanPhoto)
                    if (sourceUrl != null) put("source_url", CoolingPhotos.sanitizeCoolingSourceUrl(sourceUrl))
                    if (nextMatures > nowMs && coolingHours != oldHours) put("reminded", 0)
                },
                "id = ?",
                arrayOf(id.toString()),
            )
        }
    }

    fun extendCoolingItem(
        store: LedgerStore,
        id: Long,
        extraHours: Int = 72,
        nowMs: Long = System.currentTimeMillis(),
    ): JSONObject {
        require(id > 0L) { "条目编号无效" }
        require(extraHours in setOf(24, 72, 168)) { "延长时间须为 24 / 72 / 168 小时" }
        var nextMatures = nowMs
        var nextExtended = 1
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                "SELECT status, matures_at, COALESCE(extended_count, 0) FROM impulse_cooling_items WHERE id = ?",
                arrayOf(id.toString()),
            ).use { c ->
                require(c.moveToFirst()) { "冷静池条目不存在" }
                require(c.getString(0) == "COOLING") { "该条目已处理" }
                val curMatures = c.getLong(1)
                nextExtended = c.getInt(2) + 1
                nextMatures = maxOf(nowMs, curMatures) + extraHours.toLong() * 3_600_000L
            }
            db.update(
                "impulse_cooling_items",
                ContentValues().apply {
                    put("matures_at", nextMatures)
                    put("extended_count", nextExtended)
                    put("reminded", 0)
                },
                "id = ?",
                arrayOf(id.toString()),
            )
        }
        return JSONObject()
            .put("ok", true)
            .put("maturesAt", nextMatures)
            .put("extendedCount", nextExtended)
    }

    fun resolveCoolingItem(
        store: LedgerStore,
        id: Long,
        resolution: String, // ABANDONED, PURCHASED, DELETE
        syncToLedger: Boolean = false,
        nowMs: Long = System.currentTimeMillis(),
        finalAmountCents: Long? = null,
        photoLookup: ((String) -> ByteArray?)? = null,
        linkedRecordUid: String = "",
    ): JSONObject {
        require(id > 0L) { "条目编号无效" }
        require(resolution in setOf("ABANDONED", "PURCHASED", "DELETE")) { "冷静池处理动作无效" }
        if (finalAmountCents != null) {
            require(finalAmountCents in 1L..Money.MAX_CENTS) { "实付金额须大于 0" }
        }
        val cleanLinkedUid = linkedRecordUid.trim().take(64)

        var itemName = ""
        var itemAmount = 0L
        var originalAmount = 0L
        var itemCategory = "购物"
        var itemReason = ""
        var itemPhotoKey = ""
        var itemBookUid: String? = null

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                """SELECT name, amount_cents, category, reason, book_uid, status, COALESCE(photo_key, ''),
                          COALESCE(original_amount_cents, amount_cents)
                   FROM impulse_cooling_items WHERE id = ?""",
                arrayOf(id.toString()),
            ).use { c ->
                require(c.moveToFirst()) { "冷静池条目不存在" }
                itemName = c.getString(0)
                val storedAmount = c.getLong(1)
                originalAmount = c.getLong(7).let { if (it > 0L) it else storedAmount }
                itemAmount = finalAmountCents ?: storedAmount
                itemCategory = c.getString(2)
                itemReason = c.getString(3)
                itemBookUid = if (c.isNull(4)) null else store.normalizeBookUid(c.getString(4))
                itemPhotoKey = c.getString(6)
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
                    put("amount_cents", itemAmount)
                    put("original_amount_cents", originalAmount)
                    put("resolved_at", nowMs)
                    put("reminded", 1)
                    if (cleanLinkedUid.isNotEmpty()) put("linked_record_uid", cleanLinkedUid)
                },
                "id = ?",
                arrayOf(id.toString()),
            )
        }

        var recordId: Long? = null
        var recordUid: String? = cleanLinkedUid.ifEmpty { null }
        if (resolution == "PURCHASED" && syncToLedger && cleanLinkedUid.isEmpty()) {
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
            if (itemPhotoKey.isNotEmpty()) {
                runCatching {
                    photoLookup?.invoke(itemPhotoKey)?.let { bytes ->
                        store.attachScreenshot(saved.id, bytes)
                    }
                }
            }
            recordId = saved.id
            recordUid = saved.uid
            synchronized(store) {
                store.writableDatabase.update(
                    "impulse_cooling_items",
                    ContentValues().apply { put("linked_record_uid", saved.uid) },
                    "id = ?",
                    arrayOf(id.toString()),
                )
            }
        }
        val savedDiff = if (resolution == "PURCHASED" && originalAmount > itemAmount) (originalAmount - itemAmount) else 0L
        return JSONObject()
            .put("ok", true)
            .put("resolution", resolution)
            .put("originalAmountCents", originalAmount)
            .put("savedDiffCents", savedDiff)
            .put("recordId", recordId ?: JSONObject.NULL)
            .put("recordUid", recordUid ?: JSONObject.NULL)
    }

    fun reopenCoolingItem(
        store: LedgerStore,
        id: Long,
        mode: String = "RESTART", // UNDO | RESTART
        nowMs: Long = System.currentTimeMillis(),
    ): JSONObject {
        require(id > 0L) { "条目编号无效" }
        val cleanMode = mode.trim().uppercase(Locale.ROOT)
        require(cleanMode in setOf("UNDO", "RESTART")) { "恢复模式无效" }

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            var coolingHours = 72
            var maturesAt = nowMs + 72L * 3_600_000L
            var restoredAmount = 0L
            db.rawQuery(
                """SELECT status, cooling_hours, matures_at, amount_cents, COALESCE(original_amount_cents, amount_cents)
                   FROM impulse_cooling_items WHERE id = ?""",
                arrayOf(id.toString()),
            ).use { c ->
                require(c.moveToFirst()) { "冷静池条目不存在" }
                require(c.getString(0) != "COOLING") { "该条目已在冷静中" }
                coolingHours = c.getInt(1)
                maturesAt = c.getLong(2)
                val curAmt = c.getLong(3)
                restoredAmount = c.getLong(4).let { if (it > 0L) it else curAmt }
            }
            val nextMatures = if (cleanMode == "UNDO") maturesAt else (nowMs + coolingHours.toLong() * 3_600_000L)
            db.update(
                "impulse_cooling_items",
                ContentValues().apply {
                    put("status", "COOLING")
                    put("amount_cents", restoredAmount)
                    put("original_amount_cents", restoredAmount)
                    putNull("resolved_at")
                    put("linked_record_uid", "")
                    if (cleanMode == "RESTART") {
                        put("created_at", nowMs)
                        put("matures_at", nextMatures)
                        put("reminded", 0)
                        put("regret_feedback", "")
                        put("dismissed_match_uid", "")
                    } else {
                        put("reminded", if (nowMs >= nextMatures) 1 else 0)
                    }
                },
                "id = ?",
                arrayOf(id.toString()),
            )
        }
        return JSONObject().put("ok", true).put("id", id).put("mode", cleanMode)
    }

    fun dismissCoolingMatch(
        store: LedgerStore,
        id: Long,
        recordUid: String,
    ): JSONObject {
        require(id > 0L) { "条目编号无效" }
        val cleanUid = recordUid.trim().take(64)
        require(cleanUid.isNotEmpty()) { "账单标识无效" }
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.update(
                "impulse_cooling_items",
                ContentValues().apply { put("dismissed_match_uid", cleanUid) },
                "id = ?",
                arrayOf(id.toString()),
            )
        }
        return JSONObject().put("ok", true).put("id", id)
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
