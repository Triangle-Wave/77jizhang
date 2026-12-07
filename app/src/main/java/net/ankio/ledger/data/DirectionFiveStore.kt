package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.BrandOverrideMode
import net.ankio.ledger.core.BrandOverrideRule
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.HabitBillRow
import net.ankio.ledger.core.HabitInsightsAnalyzer
import net.ankio.ledger.core.HolidayShiftPolicy
import net.ankio.ledger.core.MerchantBillSample
import net.ankio.ledger.core.MerchantBrandNormalizer
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.OfflineWorkdayCalendar
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.RecurringAutoMode
import net.ankio.ledger.core.RecurringPlanSpec
import net.ankio.ledger.core.RecurringQueueStatus
import net.ankio.ledger.core.RecurringScheduleEngine
import net.ankio.ledger.core.Source
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.Locale

/**
 * Local SQLite persistence & coordination for Direction 5:
 * 1. Chain merchant brand overrides & branch breakdown queries (never mutates records.merchant or refund bills)
 * 2. Local consumption habit insights query
 * 3. Recurring fixed income/expense auto-booking & pending-confirmation banner queue (never mutates account balances)
 */
internal object DirectionFiveStore {
    private const val MAX_OVERRIDES_BACKUP = 2000
    private const val MAX_ALIASES_BACKUP = 2000
    private const val MAX_QUEUE_BACKUP = 5000

    fun ensureTables(db: SQLiteDatabase) {
        PayeeAliasAndTrialReport.ensureTables(db)
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS merchant_brand_overrides (
                source_key TEXT PRIMARY KEY NOT NULL,
                raw_sample TEXT NOT NULL DEFAULT '',
                mode TEXT NOT NULL CHECK(mode IN ('ALIAS','SPLIT')),
                target_brand TEXT NOT NULL DEFAULT '',
                updated_at INTEGER NOT NULL
            )""",
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS recurring_booking_queue (
                plan_id INTEGER NOT NULL,
                period TEXT NOT NULL,
                scheduled_due TEXT NOT NULL,
                effective_due TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('PENDING_CONFIRM','AUTO_POSTED','CONFIRMED','SKIPPED')),
                expected_cents INTEGER NOT NULL,
                actual_cents INTEGER,
                record_uid TEXT,
                dismissed_notice INTEGER NOT NULL DEFAULT 0 CHECK(dismissed_notice IN (0,1)),
                created_at INTEGER NOT NULL,
                resolved_at INTEGER,
                PRIMARY KEY(plan_id, period)
            )""",
        )
        ensurePaymentPlanColumns(db)
    }

    private fun hasTable(db: SQLiteDatabase, table: String): Boolean =
        db.rawQuery("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1", arrayOf(table))
            .use { it.moveToFirst() }

    internal fun ensurePaymentPlanColumns(db: SQLiteDatabase) {
        if (!hasTable(db, "payment_plans")) return
        val cols = HashSet<String>()
        db.rawQuery("PRAGMA table_info(payment_plans)", null).use { c ->
            while (c.moveToNext()) cols.add(c.getString(1))
        }
        val addedAutoMode = "auto_mode" !in cols
        if (addedAutoMode) {
            db.execSQL("ALTER TABLE payment_plans ADD COLUMN auto_mode TEXT NOT NULL DEFAULT 'MANUAL'")
        }
        if ("holiday_shift" !in cols) {
            db.execSQL("ALTER TABLE payment_plans ADD COLUMN holiday_shift TEXT NOT NULL DEFAULT 'NONE'")
        }
        if ("auto_enabled_date" !in cols) {
            db.execSQL("ALTER TABLE payment_plans ADD COLUMN auto_enabled_date TEXT NOT NULL DEFAULT ''")
        }
        if ("book_uid" !in cols) {
            db.execSQL("ALTER TABLE payment_plans ADD COLUMN book_uid TEXT")
        }
        if (addedAutoMode) {
            // Existing auto_record=1 plans safely upgrade to CONFIRM_BANNER instead of silent posting.
            val todayStr = LocalDate.now().toString()
            db.execSQL(
                "UPDATE payment_plans SET auto_mode = 'CONFIRM_BANNER', auto_enabled_date = ? WHERE auto_record = 1 AND auto_mode = 'MANUAL'",
                arrayOf(todayStr),
            )
        }
    }

    fun loadBrandContext(db: SQLiteDatabase): Pair<Map<String, BrandOverrideRule>, Map<String, String>> {
        val overrides = LinkedHashMap<String, BrandOverrideRule>()
        if (hasTable(db, "merchant_brand_overrides")) {
            db.rawQuery(
                "SELECT source_key, mode, target_brand, updated_at FROM merchant_brand_overrides",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val rawKey = c.getString(0).trim()
                    if (rawKey.isEmpty()) continue
                    val key = MerchantBrandNormalizer.normalizeRawKey(rawKey).lowercase(Locale.ROOT)
                    val mode = if (c.getString(1) == "SPLIT") BrandOverrideMode.SPLIT else BrandOverrideMode.ALIAS
                    val target = c.getString(2).trim().take(80)
                    overrides[key] = BrandOverrideRule(key, mode, target, c.getLong(3))
                }
            }
        }
        val aliases = LinkedHashMap<String, String>()
        if (hasTable(db, "payee_aliases")) {
            db.rawQuery("SELECT raw_payee, display_name FROM payee_aliases", null).use { c ->
                while (c.moveToNext()) {
                    val rawPayee = c.getString(0).trim()
                    val disp = c.getString(1).trim().take(80)
                    if (rawPayee.isNotEmpty() && disp.isNotEmpty()) {
                        aliases[MerchantBrandNormalizer.normalizeRawKey(rawPayee).lowercase(Locale.ROOT)] = disp
                    }
                }
            }
        }
        return overrides to aliases
    }

    fun saveBrandOverride(
        store: LedgerStore,
        sourceRaw: String,
        mode: String,
        targetBrand: String = "",
        nowMs: Long = System.currentTimeMillis(),
    ): JSONObject {
        val cleanSource = MerchantBrandNormalizer.normalizeRawKey(sourceRaw)
        val sourceKey = cleanSource.lowercase(Locale.ROOT)
        require(cleanSource.isNotEmpty() && sourceKey != "未命名商户") { "商户名称无效" }

        val cleanMode = mode.trim().uppercase(Locale.ROOT)
        require(cleanMode in setOf("ALIAS", "SPLIT", "RESET")) { "品牌微调方式无效" }
        val cleanTarget = targetBrand.trim().take(80)
        if (cleanMode == "ALIAS") {
            require(cleanTarget.isNotEmpty()) { "请输入归并后的品牌名称" }
        }

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            if (cleanMode == "RESET") {
                db.delete("merchant_brand_overrides", "source_key = ?", arrayOf(sourceKey))
            } else {
                db.insertWithOnConflict(
                    "merchant_brand_overrides",
                    null,
                    ContentValues().apply {
                        put("source_key", sourceKey)
                        put("raw_sample", cleanSource)
                        put("mode", cleanMode)
                        put("target_brand", if (cleanMode == "SPLIT") cleanSource else cleanTarget)
                        put("updated_at", nowMs)
                    },
                    SQLiteDatabase.CONFLICT_REPLACE,
                )
            }
        }
        return JSONObject()
            .put("ok", true)
            .put("sourceKey", sourceKey)
            .put("mode", cleanMode)
            .put("targetBrand", if (cleanMode == "SPLIT") cleanSource else cleanTarget)
    }

    fun listBrandOverrides(store: LedgerStore): JSONObject {
        val items = JSONArray()
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                "SELECT source_key, raw_sample, mode, target_brand, updated_at FROM merchant_brand_overrides ORDER BY updated_at DESC",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    items.put(
                        JSONObject()
                            .put("sourceKey", c.getString(0))
                            .put("rawSample", c.getString(1))
                            .put("mode", c.getString(2))
                            .put("targetBrand", c.getString(3))
                            .put("updatedAt", c.getLong(4)),
                    )
                }
            }
        }
        return JSONObject().put("ok", true).put("items", items)
    }

    private fun periodBounds(period: String, zone: ZoneId): Pair<Long, Long> {
        val trimmed = period.trim()
        return when {
            Regex("\\d{4}-\\d{2}").matches(trimmed) -> {
                val ym = YearMonth.parse(trimmed)
                val start = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
                val end = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
                start to end
            }
            Regex("\\d{4}").matches(trimmed) -> {
                val year = trimmed.toInt()
                val startDay = LocalDate.of(year, 1, 1)
                val start = startDay.atStartOfDay(zone).toInstant().toEpochMilli()
                val end = startDay.plusYears(1).atStartOfDay(zone).toInstant().toEpochMilli()
                start to end
            }
            else -> throw IllegalArgumentException("周期格式须为 yyyy-MM 或 yyyy：$period")
        }
    }

    fun brandRecords(
        store: LedgerStore,
        period: String,
        direction: Direction = Direction.EXPENSE,
        brandKey: String,
        bookUid: String? = store.activeBookUid(),
        limit: Int = 60,
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val (startMs, endMs) = periodBounds(period, zone)
        val cleanKey = brandKey.trim().lowercase(Locale.ROOT)
        require(cleanKey.isNotEmpty()) { "品牌标识不能为空" }
        val cleanBook = store.normalizeBookUid(bookUid).orEmpty()
        val capped = limit.coerceIn(1, 120)

        val db = store.readableDatabase
        val (overrides, aliases) = loadBrandContext(db)
        val incomeOffsetSql = if (direction == Direction.INCOME) " AND COALESCE(r.reimburse_offset_batch_uid, '') = ''" else ""

        val matchedSamples = mutableListOf<MerchantBillSample>()
        val recordsJson = JSONArray()
        var displayBrandName = ""

        db.rawQuery(
            """SELECT r.id, r.uid, r.merchant, r.category, r.amount, r.occurred_at, r.note
               FROM records r
               WHERE r.state='POSTED' AND r.direction=? AND r.amount>0
                 AND r.occurred_at>=? AND r.occurred_at<?
                 AND COALESCE(r.book_uid,'')=?
                 $incomeOffsetSql
                 AND ${AaModels.NOT_SETTLEMENT_SQL}
                 AND NOT (r.direction='EXPENSE' AND COALESCE(r.reimburse_status,'NONE')='REIMBURSED')
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)
               ORDER BY r.occurred_at DESC, r.id DESC""",
            arrayOf(direction.name, startMs.toString(), endMs.toString(), cleanBook),
        ).use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val uid = c.getString(1)
                val rawMerchant = (if (c.isNull(2)) "" else c.getString(2)).trim().ifEmpty { "未命名商户" }
                val res = MerchantBrandNormalizer.resolveBrand(rawMerchant, overrides, aliases)
                if (res.brandKey != cleanKey) continue
                if (displayBrandName.isEmpty()) displayBrandName = res.brandName
                val cat = (if (c.isNull(3)) "" else c.getString(3)).trim().ifEmpty { "其他" }
                val amt = c.getLong(4)
                val at = c.getLong(5)
                val note = if (c.isNull(6)) "" else c.getString(6)
                matchedSamples.add(MerchantBillSample(id, rawMerchant, cat, amt, at))
                if (recordsJson.length() < capped) {
                    recordsJson.put(
                        JSONObject()
                            .put("id", id)
                            .put("uid", uid)
                            .put("merchant", rawMerchant)
                            .put("category", cat)
                            .put("amountCents", amt)
                            .put("occurredAt", at)
                            .put("note", note),
                    )
                }
            }
        }

        val aggregated = MerchantBrandNormalizer.aggregateMerchants(
            bills = matchedSamples,
            direction = direction,
            sortBy = "amount",
            overrides = overrides,
            payeeAliases = aliases,
        ).firstOrNull()

        val variantsJson = JSONArray()
        if (aggregated != null) {
            for (v in aggregated.variants) {
                variantsJson.put(
                    JSONObject()
                        .put("rawMerchant", v.rawMerchant)
                        .put("sourceKey", v.sourceKey)
                        .put("count", v.count)
                        .put("amountCents", v.amountCents)
                        .put("isOverridden", v.isOverridden)
                        .put("overrideMode", v.overrideMode ?: JSONObject.NULL),
                )
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("brandKey", cleanKey)
            .put("brandName", aggregated?.brandName ?: displayBrandName.ifEmpty { brandKey })
            .put("isSplitBrand", cleanKey.startsWith("split:"))
            .put("totalAmountCents", aggregated?.amountCents ?: 0L)
            .put("count", aggregated?.count ?: 0)
            .put("avgCents", aggregated?.avgCents ?: 0L)
            .put("variants", variantsJson)
            .put("records", recordsJson)
    }

    fun habitInsights(
        store: LedgerStore,
        period: String,
        bookUid: String? = store.activeBookUid(),
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val trimmed = period.trim()
        val (curStart, curEnd) = periodBounds(trimmed, zone)
        val prevPeriod = if (trimmed.length == 4) {
            (trimmed.toInt() - 1).toString()
        } else {
            YearMonth.parse(trimmed).minusMonths(1).toString()
        }
        val (prevStart, prevEnd) = periodBounds(prevPeriod, zone)
        val cleanBook = store.normalizeBookUid(bookUid).orEmpty()
        val db = store.readableDatabase
        val (overrides, aliases) = loadBrandContext(db)

        val currentRows = mutableListOf<HabitBillRow>()
        val rowLookup = LinkedHashMap<Long, HabitBillRow>()
        db.rawQuery(
            """SELECT r.id, r.amount, r.merchant, r.category, r.occurred_at, r.time_explicit
               FROM records r
               WHERE r.state='POSTED' AND r.direction='EXPENSE' AND r.amount>0
                 AND r.occurred_at>=? AND r.occurred_at<?
                 AND COALESCE(r.book_uid,'')=?
                 AND ${AaModels.NOT_SETTLEMENT_SQL}
                 AND COALESCE(r.reimburse_status,'NONE')<>'REIMBURSED'
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)
               ORDER BY r.occurred_at DESC, r.id DESC""",
            arrayOf(curStart.toString(), curEnd.toString(), cleanBook),
        ).use { c ->
            while (c.moveToNext()) {
                val row = HabitBillRow(
                    id = c.getLong(0),
                    amountCents = c.getLong(1),
                    merchant = (if (c.isNull(2)) "" else c.getString(2)).trim().ifEmpty { "未命名商户" },
                    category = (if (c.isNull(3)) "" else c.getString(3)).trim().ifEmpty { "其他" },
                    occurredAt = c.getLong(4),
                    timeExplicit = c.getInt(5) == 1,
                )
                currentRows.add(row)
                rowLookup[row.id] = row
            }
        }

        val previousRows = if (currentRows.size >= 5) {
            db.rawQuery(
                """SELECT r.id, r.amount, r.merchant, r.category, r.occurred_at, r.time_explicit
                   FROM records r
                   WHERE r.state='POSTED' AND r.direction='EXPENSE' AND r.amount>0
                     AND r.occurred_at>=? AND r.occurred_at<?
                     AND COALESCE(r.book_uid,'')=?
                     AND ${AaModels.NOT_SETTLEMENT_SQL}
                     AND COALESCE(r.reimburse_status,'NONE')<>'REIMBURSED'
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
                arrayOf(prevStart.toString(), prevEnd.toString(), cleanBook),
            ).use { c ->
                buildList {
                    while (c.moveToNext()) {
                        add(
                            HabitBillRow(
                                id = c.getLong(0),
                                amountCents = c.getLong(1),
                                merchant = (if (c.isNull(2)) "" else c.getString(2)).trim().ifEmpty { "未命名商户" },
                                category = (if (c.isNull(3)) "" else c.getString(3)).trim().ifEmpty { "其他" },
                                occurredAt = c.getLong(4),
                                timeExplicit = c.getInt(5) == 1,
                            ),
                        )
                    }
                }
            }
        } else {
            emptyList()
        }

        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val elapsedDays = if (trimmed.length == 4) {
            val y = trimmed.toInt()
            when {
                y < today.year -> if (LocalDate.of(y, 1, 1).isLeapYear) 366 else 365
                y == today.year -> today.dayOfYear
                else -> 0
            }
        } else {
            val ym = YearMonth.parse(trimmed)
            val currentYm = YearMonth.from(today)
            when {
                ym.isBefore(currentYm) -> ym.lengthOfMonth()
                ym == currentYm -> today.dayOfMonth
                else -> 0
            }
        }

        val insights = HabitInsightsAnalyzer.analyze(
            currentBills = currentRows,
            previousBills = previousRows,
            period = trimmed,
            elapsedDays = elapsedDays,
            zone = zone,
            overrides = overrides,
            payeeAliases = aliases,
        )

        val itemsArr = JSONArray()
        for (card in insights) {
            val recArr = JSONArray()
            for (rid in card.recordIds.take(30)) {
                val r = rowLookup[rid] ?: continue
                recArr.put(
                    JSONObject()
                        .put("id", r.id)
                        .put("merchant", r.merchant)
                        .put("category", r.category)
                        .put("amountCents", r.amountCents)
                        .put("occurredAt", r.occurredAt),
                )
            }
            itemsArr.put(
                JSONObject()
                    .put("id", card.id)
                    .put("kind", card.kind)
                    .put("tone", card.tone)
                    .put("badge", card.badge)
                    .put("title", card.title)
                    .put("summary", card.summary)
                    .put("metricLabel", card.metricLabel)
                    .put("records", recArr),
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("period", trimmed)
            .put("eligibleCount", currentRows.size)
            .put("items", itemsArr)
    }

    // =========================================================================
    // 3. Recurring Fixed Income / Expense Auto-Booking & Confirmation Banner
    // =========================================================================

    private fun loadAutoSpecs(db: SQLiteDatabase): List<RecurringPlanSpec> {
        ensureTables(db)
        return db.rawQuery(
            """SELECT p.id, p.uid, p.name, p.amount, p.kind,
                      COALESCE(p.cycle, CASE WHEN p.repeat_monthly=1 THEN 'MONTHLY' ELSE 'ONCE' END),
                      COALESCE(p.plan_direction, 'EXPENSE'),
                      p.due_date, p.day,
                      COALESCE(p.auto_mode, CASE WHEN p.auto_record=1 THEN 'CONFIRM_BANNER' ELSE 'MANUAL' END),
                      COALESCE(p.holiday_shift, 'NONE'),
                      COALESCE(p.auto_enabled_date, ''),
                      p.book_uid, p.account_uid, a.name
               FROM payment_plans p
               LEFT JOIN accounts a ON a.uid = p.account_uid AND a.type = 'ASSET'
               WHERE p.deleted_at IS NULL
                 AND COALESCE(p.auto_mode, CASE WHEN p.auto_record=1 THEN 'CONFIRM_BANNER' ELSE 'MANUAL' END) <> 'MANUAL'""",
            null,
        ).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val starts = runCatching { LocalDate.parse(c.getString(7)) }.getOrNull() ?: continue
                    val mode = RecurringAutoMode.parse(c.getString(9))
                    if (mode == RecurringAutoMode.MANUAL) continue
                    val enabledDate = c.getString(11).trim().takeIf { it.isNotEmpty() }?.let {
                        runCatching { LocalDate.parse(it) }.getOrNull()
                    }
                    add(
                        RecurringPlanSpec(
                            planId = c.getLong(0),
                            planUid = c.getString(1),
                            name = c.getString(2),
                            amountCents = c.getLong(3),
                            kind = c.getString(4),
                            cycle = c.getString(5),
                            planDirection = c.getString(6),
                            starts = starts,
                            day = c.getInt(8),
                            autoMode = mode,
                            holidayShift = HolidayShiftPolicy.parse(c.getString(10)),
                            autoEnabledDate = enabledDate,
                            bookUid = if (c.isNull(12)) null else c.getString(12),
                            accountUid = if (c.isNull(13)) null else c.getString(13),
                            accountName = if (c.isNull(14)) null else c.getString(14),
                        ),
                    )
                }
            }
        }
    }

    private fun loadHandledPeriods(db: SQLiteDatabase): Map<Long, MutableSet<String>> {
        val map = HashMap<Long, MutableSet<String>>()
        db.rawQuery(
            "SELECT plan_id, period FROM payment_occurrences WHERE paid_at IS NOT NULL",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                map.getOrPut(c.getLong(0)) { HashSet() }.add(c.getString(1))
            }
        }
        db.rawQuery(
            "SELECT plan_id, period FROM recurring_booking_queue",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                map.getOrPut(c.getLong(0)) { HashSet() }.add(c.getString(1))
            }
        }
        return map
    }

    private fun findExistingExternalMatch(
        db: SQLiteDatabase,
        store: LedgerStore,
        spec: RecurringPlanSpec,
        periodKey: String,
        scheduledDue: LocalDate,
        zone: ZoneId,
    ): String? {
        val planNorm = spec.name.trim().lowercase(Locale.ROOT).replace(Regex("\\s+"), "")
        if (planNorm.length < 2) return null
        val (startMs, endMs) = if (periodKey.length == 10) {
            val anchor = runCatching { LocalDate.parse(periodKey) }.getOrDefault(scheduledDue)
            val s = anchor.minusDays(2).atStartOfDay(zone).toInstant().toEpochMilli()
            val e = anchor.plusDays(4).atStartOfDay(zone).toInstant().toEpochMilli()
            s to e
        } else {
            val ym = if (periodKey.length == 7) YearMonth.parse(periodKey) else YearMonth.from(scheduledDue)
            val s = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
            val e = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
            s to e
        }
        val cleanBook = store.normalizeBookUid(spec.bookUid).orEmpty()

        db.rawQuery(
            """SELECT r.uid, COALESCE(r.merchant, ''), COALESCE(r.note, '')
               FROM records r
               WHERE r.state = 'POSTED'
                 AND r.direction = ?
                 AND COALESCE(r.origin, '') <> 'payment-plan'
                 AND r.occurred_at >= ? AND r.occurred_at < ?
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               ORDER BY r.occurred_at DESC
               LIMIT 100""",
            arrayOf(spec.planDirection, startMs.toString(), endMs.toString(), cleanBook),
        ).use { c ->
            while (c.moveToNext()) {
                val uid = c.getString(0)
                val m = c.getString(1).trim().lowercase(Locale.ROOT).replace(Regex("\\s+"), "")
                val n = c.getString(2).trim().lowercase(Locale.ROOT).replace(Regex("\\s+"), "")
                if (m.contains(planNorm) || n.contains(planNorm) || (m.length >= 2 && planNorm.contains(m))) {
                    return uid
                }
            }
        }
        return null
    }

    private fun occurredTimestampFor(
        effectiveDue: LocalDate,
        today: LocalDate,
        nowMs: Long,
        zone: ZoneId,
    ): Long {
        if (!effectiveDue.isBefore(today)) return nowMs
        val target = effectiveDue.atTime(9, 0).atZone(zone).toInstant().toEpochMilli()
        return minOf(nowMs, target)
    }

    fun reconcileRecurringPlans(
        store: LedgerStore,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        var autoPostedCount = 0
        var newlyQueuedCount = 0

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val specs = loadAutoSpecs(db)
            if (specs.isEmpty()) {
                return JSONObject().put("ok", true).put("autoPostedCount", 0).put("newlyQueuedCount", 0)
            }
            val handled = loadHandledPeriods(db)
            val decisions = RecurringScheduleEngine.planCatchUp(
                specs = specs,
                today = today,
                handledPeriodsByPlan = handled,
            )
            if (decisions.isEmpty()) {
                return JSONObject().put("ok", true).put("autoPostedCount", 0).put("newlyQueuedCount", 0)
            }

            db.beginTransaction()
            try {
                for (decision in decisions) {
                    val spec = decision.spec
                    val cand = decision.candidate

                    // Double-check idempotency inside transaction
                    val alreadyPaid = db.rawQuery(
                        "SELECT paid_at FROM payment_occurrences WHERE plan_id = ? AND period = ?",
                        arrayOf(spec.planId.toString(), cand.periodKey),
                    ).use { c -> c.moveToFirst() && !c.isNull(0) }
                    val alreadyQueued = db.rawQuery(
                        "SELECT 1 FROM recurring_booking_queue WHERE plan_id = ? AND period = ?",
                        arrayOf(spec.planId.toString(), cand.periodKey),
                    ).use { it.moveToFirst() }
                    if (alreadyPaid || alreadyQueued) continue

                    // Check if an external bill in this period already fulfills this plan
                    val externalUid = findExistingExternalMatch(db, store, spec, cand.periodKey, cand.scheduledDue, zone)
                    if (externalUid != null) {
                        db.insertWithOnConflict(
                            "recurring_booking_queue",
                            null,
                            ContentValues().apply {
                                put("plan_id", spec.planId)
                                put("period", cand.periodKey)
                                put("scheduled_due", cand.scheduledDue.toString())
                                put("effective_due", cand.effectiveDue.toString())
                                put("status", RecurringQueueStatus.CONFIRMED.name)
                                put("expected_cents", spec.amountCents)
                                put("actual_cents", spec.amountCents)
                                put("record_uid", externalUid)
                                put("dismissed_notice", 1)
                                put("created_at", nowMs)
                                put("resolved_at", nowMs)
                            },
                            SQLiteDatabase.CONFLICT_IGNORE,
                        )
                        continue
                    }

                    if (decision.action == RecurringQueueStatus.AUTO_POSTED) {
                        val isIncome = spec.planDirection == "INCOME"
                        val direction = if (isIncome) Direction.INCOME else Direction.EXPENSE
                        val category = LedgerPayments.billCategoryFor(spec.kind, spec.planDirection)
                        val note = (if (isIncome) "周期自动入账 · " else "周期自动扣款 · ") + cand.effectiveDue
                        val occurredMs = occurredTimestampFor(cand.effectiveDue, today, nowMs, zone)
                        // CRITICAL: Never call saveAccount() and never set sourceType != null.
                        val saved = store.saveEdited(
                            LedgerRecord(
                                capture = Capture(Source.MANUAL, "payment-plan", "", nowMs),
                                bill = ParsedBill(
                                    amountCents = spec.amountCents,
                                    direction = direction,
                                    merchant = spec.name,
                                    category = category,
                                    occurredAt = occurredMs,
                                    transactionId = null,
                                    reliable = true,
                                    reason = "",
                                    timeExplicit = true,
                                ),
                                state = RecordState.POSTED,
                                note = note.take(500),
                                bookUid = spec.bookUid,
                            ),
                        )
                        db.replaceOrThrow(
                            "payment_occurrences",
                            null,
                            ContentValues().apply {
                                put("plan_id", spec.planId)
                                put("period", cand.periodKey)
                                put("due_date", cand.scheduledDue.toString())
                                put("name", spec.name)
                                put("amount", spec.amountCents)
                                put("kind", spec.kind)
                                put("plan_direction", spec.planDirection)
                                put("paid_at", nowMs)
                                put("paid_amount", spec.amountCents)
                                put("record_uid", saved.uid)
                                if (spec.accountUid == null) putNull("account_uid") else put("account_uid", spec.accountUid)
                                if (spec.accountName == null) putNull("account_name") else put("account_name", spec.accountName)
                            },
                        )
                        db.insertWithOnConflict(
                            "recurring_booking_queue",
                            null,
                            ContentValues().apply {
                                put("plan_id", spec.planId)
                                put("period", cand.periodKey)
                                put("scheduled_due", cand.scheduledDue.toString())
                                put("effective_due", cand.effectiveDue.toString())
                                put("status", RecurringQueueStatus.AUTO_POSTED.name)
                                put("expected_cents", spec.amountCents)
                                put("actual_cents", spec.amountCents)
                                put("record_uid", saved.uid)
                                put("dismissed_notice", 0)
                                put("created_at", nowMs)
                                put("resolved_at", nowMs)
                            },
                            SQLiteDatabase.CONFLICT_IGNORE,
                        )
                        autoPostedCount++
                    } else {
                        db.insertWithOnConflict(
                            "recurring_booking_queue",
                            null,
                            ContentValues().apply {
                                put("plan_id", spec.planId)
                                put("period", cand.periodKey)
                                put("scheduled_due", cand.scheduledDue.toString())
                                put("effective_due", cand.effectiveDue.toString())
                                put("status", RecurringQueueStatus.PENDING_CONFIRM.name)
                                put("expected_cents", spec.amountCents)
                                put("dismissed_notice", 0)
                                put("created_at", nowMs)
                            },
                            SQLiteDatabase.CONFLICT_IGNORE,
                        )
                        newlyQueuedCount++
                    }
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("autoPostedCount", autoPostedCount)
            .put("newlyQueuedCount", newlyQueuedCount)
    }

    fun recurringBannerOverview(
        store: LedgerStore,
        bookUid: String? = store.activeBookUid(),
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        reconcileRecurringPlans(store, nowMs, zone)
        val cleanBook = store.normalizeBookUid(bookUid).orEmpty()
        val recentCutoffMs = nowMs - 7L * 86_400_000L
        val pendingItems = JSONArray()
        val autoPostedNotices = JSONArray()

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                """SELECT q.plan_id, q.period, q.scheduled_due, q.effective_due, q.status,
                          q.expected_cents, q.actual_cents, q.record_uid, q.dismissed_notice, q.created_at,
                          p.name, p.kind, COALESCE(p.plan_direction, 'EXPENSE'),
                          COALESCE(p.cycle, CASE WHEN p.repeat_monthly=1 THEN 'MONTHLY' ELSE 'ONCE' END),
                          COALESCE(p.holiday_shift, 'NONE'), a.name,
                          (SELECT o.paid_at FROM payment_occurrences o WHERE o.plan_id = q.plan_id AND o.period = q.period LIMIT 1),
                          (SELECT r.id FROM records r WHERE r.uid = q.record_uid AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id) LIMIT 1)
                   FROM recurring_booking_queue q
                   JOIN payment_plans p ON p.id = q.plan_id
                   LEFT JOIN accounts a ON a.uid = p.account_uid AND a.type = 'ASSET'
                   WHERE p.deleted_at IS NULL
                     AND (COALESCE(p.book_uid, '') = '' OR COALESCE(p.book_uid, '') = ?)
                     AND q.status IN ('PENDING_CONFIRM', 'AUTO_POSTED')
                   ORDER BY q.effective_due DESC, q.plan_id ASC""",
                arrayOf(cleanBook),
            ).use { c ->
                while (c.moveToNext()) {
                    val planId = c.getLong(0)
                    val period = c.getString(1)
                    val scheduledDue = c.getString(2)
                    val effectiveDue = c.getString(3)
                    val status = c.getString(4)
                    val expectedCents = c.getLong(5)
                    val actualCents = if (c.isNull(6)) expectedCents else c.getLong(6)
                    val recordUid = if (c.isNull(7)) null else c.getString(7)
                    val dismissed = c.getInt(8) == 1
                    val createdAt = c.getLong(9)
                    val planName = c.getString(10)
                    val kind = c.getString(11)
                    val planDirection = c.getString(12)
                    val cycle = c.getString(13)
                    val holidayShift = c.getString(14)
                    val accountName = if (c.isNull(15)) null else c.getString(15)
                    val paidAt = if (c.isNull(16)) null else c.getLong(16)
                    val liveRecordId = if (c.isNull(17)) null else c.getLong(17)

                    val row = JSONObject()
                        .put("planId", planId)
                        .put("period", period)
                        .put("scheduledDue", scheduledDue)
                        .put("effectiveDue", effectiveDue)
                        .put("shifted", scheduledDue != effectiveDue)
                        .put("holidayShift", holidayShift)
                        .put("name", planName)
                        .put("kind", kind)
                        .put("planDirection", planDirection)
                        .put("cycle", cycle)
                        .put("expectedCents", expectedCents)
                        .put("actualCents", actualCents)
                        .put("accountName", accountName ?: JSONObject.NULL)
                        .put("billCategory", LedgerPayments.billCategoryFor(kind, planDirection))
                        .put("recordId", liveRecordId ?: JSONObject.NULL)

                    if (status == "PENDING_CONFIRM") {
                        if (paidAt != null) continue
                        pendingItems.put(row)
                    } else if (status == "AUTO_POSTED" && !dismissed && createdAt >= recentCutoffMs && liveRecordId != null && recordUid != null) {
                        autoPostedNotices.put(row)
                    }
                }
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("pendingItems", pendingItems)
            .put("autoPostedNotices", autoPostedNotices)
    }

    fun confirmRecurringQueueItem(
        store: LedgerStore,
        planId: Long,
        period: String,
        actualCents: Long,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        require(planId > 0L) { "计划编号无效" }
        require(actualCents in 1L..Money.MAX_CENTS) { "金额须大于 0" }
        val cleanPeriod = period.trim()
        require(cleanPeriod.isNotEmpty()) { "账期标识无效" }

        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        var savedRecordId = 0L

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.beginTransaction()
            try {
                val paidAlready = db.rawQuery(
                    "SELECT paid_at FROM payment_occurrences WHERE plan_id = ? AND period = ?",
                    arrayOf(planId.toString(), cleanPeriod),
                ).use { c -> c.moveToFirst() && !c.isNull(0) }
                require(!paidAlready) { "本期已入账，请勿重复确认" }

                var name = ""
                var kind = "other"
                var planDirection = "EXPENSE"
                var bookUid: String? = null
                var accountUid: String? = null
                var accountName: String? = null
                db.rawQuery(
                    """SELECT p.name, p.kind, COALESCE(p.plan_direction, 'EXPENSE'), p.book_uid, p.account_uid, a.name
                       FROM payment_plans p
                       LEFT JOIN accounts a ON a.uid = p.account_uid AND a.type = 'ASSET'
                       WHERE p.id = ? AND p.deleted_at IS NULL""",
                    arrayOf(planId.toString()),
                ).use { c ->
                    require(c.moveToFirst()) { "周期计划不存在或已删除" }
                    name = c.getString(0)
                    kind = c.getString(1)
                    planDirection = c.getString(2)
                    bookUid = if (c.isNull(3)) null else c.getString(3)
                    accountUid = if (c.isNull(4)) null else c.getString(4)
                    accountName = if (c.isNull(5)) null else c.getString(5)
                }

                var scheduledDue = today.toString()
                var effectiveDue = today.toString()
                var expectedCents = actualCents
                db.rawQuery(
                    "SELECT scheduled_due, effective_due, expected_cents FROM recurring_booking_queue WHERE plan_id = ? AND period = ?",
                    arrayOf(planId.toString(), cleanPeriod),
                ).use { c ->
                    if (c.moveToFirst()) {
                        scheduledDue = c.getString(0)
                        effectiveDue = c.getString(1)
                        expectedCents = c.getLong(2)
                    }
                }

                val effectiveDate = runCatching { LocalDate.parse(effectiveDue) }.getOrDefault(today)
                val occurredMs = occurredTimestampFor(effectiveDate, today, nowMs, zone)
                val isIncome = planDirection == "INCOME"
                val direction = if (isIncome) Direction.INCOME else Direction.EXPENSE
                val category = LedgerPayments.billCategoryFor(kind, planDirection)
                val note = (if (isIncome) "固定入账 · " else "固定扣款 · ") + effectiveDue

                // CRITICAL: Never modify accounts.amount_cents; only save the bill & occurrence link.
                val saved = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "payment-plan", "", nowMs),
                        bill = ParsedBill(
                            amountCents = actualCents,
                            direction = direction,
                            merchant = name,
                            category = category,
                            occurredAt = occurredMs,
                            transactionId = null,
                            reliable = true,
                            reason = "",
                            timeExplicit = true,
                        ),
                        state = RecordState.POSTED,
                        note = note.take(500),
                        bookUid = bookUid ?: store.activeBookUid(),
                    ),
                )
                savedRecordId = saved.id

                db.replaceOrThrow(
                    "payment_occurrences",
                    null,
                    ContentValues().apply {
                        put("plan_id", planId)
                        put("period", cleanPeriod)
                        put("due_date", scheduledDue)
                        put("name", name)
                        put("amount", expectedCents)
                        put("kind", kind)
                        put("plan_direction", planDirection)
                        put("paid_at", nowMs)
                        put("paid_amount", actualCents)
                        put("record_uid", saved.uid)
                        if (accountUid == null) putNull("account_uid") else put("account_uid", accountUid)
                        if (accountName == null) putNull("account_name") else put("account_name", accountName)
                    },
                )
                if (db.update(
                        "recurring_booking_queue",
                        ContentValues().apply {
                            put("status", RecurringQueueStatus.CONFIRMED.name)
                            put("actual_cents", actualCents)
                            put("record_uid", saved.uid)
                            put("dismissed_notice", 1)
                            put("resolved_at", nowMs)
                        },
                        "plan_id = ? AND period = ?",
                        arrayOf(planId.toString(), cleanPeriod),
                    ) == 0
                ) {
                    db.insertOrThrow(
                        "recurring_booking_queue",
                        null,
                        ContentValues().apply {
                            put("plan_id", planId)
                            put("period", cleanPeriod)
                            put("scheduled_due", scheduledDue)
                            put("effective_due", effectiveDue)
                            put("status", RecurringQueueStatus.CONFIRMED.name)
                            put("expected_cents", expectedCents)
                            put("actual_cents", actualCents)
                            put("record_uid", saved.uid)
                            put("dismissed_notice", 1)
                            put("created_at", nowMs)
                            put("resolved_at", nowMs)
                        },
                    )
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }
        return JSONObject()
            .put("ok", true)
            .put("planId", planId)
            .put("period", cleanPeriod)
            .put("recordId", savedRecordId)
    }

    fun skipRecurringQueueItem(
        store: LedgerStore,
        planId: Long,
        period: String,
        nowMs: Long = System.currentTimeMillis(),
    ): JSONObject {
        require(planId > 0L) { "计划编号无效" }
        val cleanPeriod = period.trim()
        require(cleanPeriod.isNotEmpty()) { "账期标识无效" }
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.update(
                "recurring_booking_queue",
                ContentValues().apply {
                    put("status", RecurringQueueStatus.SKIPPED.name)
                    put("dismissed_notice", 1)
                    put("resolved_at", nowMs)
                },
                "plan_id = ? AND period = ?",
                arrayOf(planId.toString(), cleanPeriod),
            )
        }
        return JSONObject().put("ok", true).put("planId", planId).put("period", cleanPeriod)
    }

    fun undoAutoPostedRecurringItem(
        store: LedgerStore,
        planId: Long,
        period: String,
        nowMs: Long = System.currentTimeMillis(),
    ): JSONObject {
        require(planId > 0L) { "计划编号无效" }
        val cleanPeriod = period.trim()
        require(cleanPeriod.isNotEmpty()) { "账期标识无效" }

        var recordIdToDelete: Long? = null
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val recordUid = db.rawQuery(
                "SELECT record_uid FROM recurring_booking_queue WHERE plan_id = ? AND period = ? AND status = 'AUTO_POSTED'",
                arrayOf(planId.toString(), cleanPeriod),
            ).use { if (it.moveToFirst() && !it.isNull(0)) it.getString(0) else null }

            if (!recordUid.isNullOrBlank()) {
                recordIdToDelete = db.rawQuery(
                    "SELECT r.id FROM records r WHERE r.uid = ? AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id) LIMIT 1",
                    arrayOf(recordUid),
                ).use { if (it.moveToFirst()) it.getLong(0) else null }
            }
            recordIdToDelete?.let { store.delete(it) }

            db.beginTransaction()
            try {
                db.delete("payment_occurrences", "plan_id = ? AND period = ?", arrayOf(planId.toString(), cleanPeriod))
                db.update(
                    "recurring_booking_queue",
                    ContentValues().apply {
                        put("status", RecurringQueueStatus.SKIPPED.name)
                        putNull("actual_cents")
                        putNull("record_uid")
                        put("dismissed_notice", 1)
                        put("resolved_at", nowMs)
                    },
                    "plan_id = ? AND period = ?",
                    arrayOf(planId.toString(), cleanPeriod),
                )
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }
        return JSONObject().put("ok", true).put("planId", planId).put("period", cleanPeriod)
    }

    fun dismissAutoPostedNotice(
        store: LedgerStore,
        planId: Long,
        period: String,
    ): Boolean {
        if (planId <= 0L || period.isBlank()) return false
        return synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.update(
                "recurring_booking_queue",
                ContentValues().apply { put("dismissed_notice", 1) },
                "plan_id = ? AND period = ?",
                arrayOf(planId.toString(), period.trim()),
            ) > 0
        }
    }

    // =========================================================================
    // 4. Backup Export & Merge Support (embedded under personalFinance JSON)
    // =========================================================================

    fun exportBackupSection(db: SQLiteDatabase, target: JSONObject) {
        val aliasesArr = JSONArray()
        if (hasTable(db, "payee_aliases")) {
            db.rawQuery(
                "SELECT raw_payee, display_name, updated_at, hit_count FROM payee_aliases ORDER BY updated_at DESC",
                null,
            ).use { c ->
                while (c.moveToNext() && aliasesArr.length() < MAX_ALIASES_BACKUP) {
                    aliasesArr.put(
                        JSONObject()
                            .put("rawPayee", c.getString(0))
                            .put("displayName", c.getString(1))
                            .put("updatedAt", c.getLong(2))
                            .put("hitCount", c.getInt(3)),
                    )
                }
            }
        }
        target.put("payeeAliases", aliasesArr)

        val overridesArr = JSONArray()
        if (hasTable(db, "merchant_brand_overrides")) {
            db.rawQuery(
                "SELECT source_key, raw_sample, mode, target_brand, updated_at FROM merchant_brand_overrides ORDER BY updated_at DESC",
                null,
            ).use { c ->
                while (c.moveToNext() && overridesArr.length() < MAX_OVERRIDES_BACKUP) {
                    overridesArr.put(
                        JSONObject()
                            .put("sourceKey", c.getString(0))
                            .put("rawSample", c.getString(1))
                            .put("mode", c.getString(2))
                            .put("targetBrand", c.getString(3))
                            .put("updatedAt", c.getLong(4)),
                    )
                }
            }
        }
        target.put("merchantBrandOverrides", overridesArr)

        val queueArr = JSONArray()
        if (hasTable(db, "recurring_booking_queue") && hasTable(db, "payment_plans")) {
            db.rawQuery(
                """SELECT p.uid, q.period, q.scheduled_due, q.effective_due, q.status,
                          q.expected_cents, q.actual_cents, q.record_uid, q.dismissed_notice, q.created_at, q.resolved_at
                   FROM recurring_booking_queue q
                   JOIN payment_plans p ON p.id = q.plan_id
                   ORDER BY q.created_at ASC""",
                null,
            ).use { c ->
                while (c.moveToNext() && queueArr.length() < MAX_QUEUE_BACKUP) {
                    queueArr.put(
                        JSONObject()
                            .put("planUid", c.getString(0))
                            .put("period", c.getString(1))
                            .put("scheduledDue", c.getString(2))
                            .put("effectiveDue", c.getString(3))
                            .put("status", c.getString(4))
                            .put("expectedCents", c.getLong(5))
                            .put("actualCents", if (c.isNull(6)) JSONObject.NULL else c.getLong(6))
                            .put("recordUid", if (c.isNull(7)) JSONObject.NULL else c.getString(7))
                            .put("dismissedNotice", c.getInt(8))
                            .put("createdAt", c.getLong(9))
                            .put("resolvedAt", if (c.isNull(10)) JSONObject.NULL else c.getLong(10)),
                    )
                }
            }
        }
        target.put("recurringBookingQueue", queueArr)
    }

    fun mergeBackupSection(db: SQLiteDatabase, root: JSONObject) {
        ensureTables(db)

        val aliasesArr = root.optJSONArray("payeeAliases") ?: JSONArray()
        for (i in 0 until minOf(aliasesArr.length(), MAX_ALIASES_BACKUP)) {
            val row = aliasesArr.optJSONObject(i) ?: continue
            val raw = PayeeAliasAndTrialReport.normalizePayee(row.optString("rawPayee", ""))
            val disp = PayeeAliasAndTrialReport.normalizePayee(row.optString("displayName", ""))
            if (raw.isEmpty() || disp.isEmpty() || raw == disp) continue
            db.insertWithOnConflict(
                "payee_aliases",
                null,
                ContentValues().apply {
                    put("raw_payee", raw)
                    put("display_name", disp)
                    put("updated_at", row.optLong("updatedAt", System.currentTimeMillis()))
                    put("hit_count", row.optInt("hitCount", 0).coerceAtLeast(0))
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }

        val overridesArr = root.optJSONArray("merchantBrandOverrides") ?: JSONArray()
        for (i in 0 until minOf(overridesArr.length(), MAX_OVERRIDES_BACKUP)) {
            val row = overridesArr.optJSONObject(i) ?: continue
            val key = row.optString("sourceKey", "").trim().lowercase(Locale.ROOT).take(80)
            val mode = row.optString("mode", "").trim().uppercase(Locale.ROOT)
            if (key.isEmpty() || mode !in setOf("ALIAS", "SPLIT")) continue
            val rawSample = row.optString("rawSample", key).trim().take(80)
            val targetBrand = row.optString("targetBrand", rawSample).trim().take(80)
            if (mode == "ALIAS" && targetBrand.isEmpty()) continue
            db.insertWithOnConflict(
                "merchant_brand_overrides",
                null,
                ContentValues().apply {
                    put("source_key", key)
                    put("raw_sample", rawSample)
                    put("mode", mode)
                    put("target_brand", targetBrand)
                    put("updated_at", row.optLong("updatedAt", System.currentTimeMillis()))
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }

        val queueArr = root.optJSONArray("recurringBookingQueue") ?: JSONArray()
        if (queueArr.length() > 0 && hasTable(db, "payment_plans")) {
            val planIdByUid = HashMap<String, Long>()
            db.rawQuery("SELECT uid, id FROM payment_plans", null).use { c ->
                while (c.moveToNext()) planIdByUid[c.getString(0)] = c.getLong(1)
            }
            for (i in 0 until minOf(queueArr.length(), MAX_QUEUE_BACKUP)) {
                val row = queueArr.optJSONObject(i) ?: continue
                val planUid = row.optString("planUid", "").trim()
                val planId = planIdByUid[planUid] ?: continue
                val period = row.optString("period", "").trim().take(16)
                val status = row.optString("status", "").trim().uppercase(Locale.ROOT)
                if (period.isEmpty() || status !in setOf("PENDING_CONFIRM", "AUTO_POSTED", "CONFIRMED", "SKIPPED")) continue
                val expected = row.optLong("expectedCents", 0L).takeIf { it in 1L..Money.MAX_CENTS } ?: continue
                db.insertWithOnConflict(
                    "recurring_booking_queue",
                    null,
                    ContentValues().apply {
                        put("plan_id", planId)
                        put("period", period)
                        put("scheduled_due", row.optString("scheduledDue", period).take(10))
                        put("effective_due", row.optString("effectiveDue", period).take(10))
                        put("status", status)
                        put("expected_cents", expected)
                        if (row.isNull("actualCents")) putNull("actual_cents") else put("actual_cents", row.optLong("actualCents"))
                        if (row.isNull("recordUid")) putNull("record_uid") else put("record_uid", row.optString("recordUid").take(64))
                        put("dismissed_notice", if (row.optInt("dismissedNotice", 0) == 1) 1 else 0)
                        put("created_at", row.optLong("createdAt", System.currentTimeMillis()))
                        if (row.isNull("resolvedAt")) putNull("resolved_at") else put("resolved_at", row.optLong("resolvedAt"))
                    },
                    SQLiteDatabase.CONFLICT_IGNORE,
                )
            }
        }
    }
}
