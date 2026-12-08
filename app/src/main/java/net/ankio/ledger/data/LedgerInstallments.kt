package net.ankio.ledger.data

import android.content.ContentValues
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.CreditCardCycle
import net.ankio.ledger.core.CreditCardProfile
import net.ankio.ledger.core.CreditCardSchedule
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.InstallmentPlan
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.RecordState
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZonedDateTime
import kotlin.math.abs

internal data class MonthlyInstallmentSummary(
    val activeCount: Int,
    val monthDueCents: Long,
    val budgetDeltaCents: Long,
)

internal data class InstallmentEntry(
    val plan: InstallmentPlan,
    val recordId: Long,
    val merchant: String,
    val category: String,
    val bookName: String,
    val excludeFromBudget: Boolean,
    val accountUid: String? = null,
    val accountName: String = "",
)

internal data class CardInstallmentSummary(
    val accountUid: String,
    val activeCount: Int,
    val monthPaymentCents: Long,
    val remainingPrincipalCents: Long,
)

internal data class CreditReminderNotice(
    val at: LocalDateTime,
    val accountUid: String,
    val accountName: String,
    val dueDate: LocalDate,
    val daysLeft: Int,
    val dueCents: Long = 0L,
)

internal data class AnnualFeeReminderNotice(
    val at: LocalDateTime,
    val accountUid: String,
    val accountName: String,
    val year: Int,
    val body: String,
)

/**
 * Local persistence for bill installment amortization schedules and credit-card due reminders.
 * Tables are created idempotently alongside v20 schema so database version remains untouched.
 */
internal object LedgerInstallments {
    fun ensureTables(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS installment_plans(
                record_uid TEXT PRIMARY KEY NOT NULL,
                book_uid TEXT,
                total_cents INTEGER NOT NULL,
                periods INTEGER NOT NULL CHECK(periods BETWEEN 2 AND 60),
                fee_per_period_cents INTEGER NOT NULL DEFAULT 0 CHECK(fee_per_period_cents >= 0),
                start_month TEXT NOT NULL,
                budget_amortized INTEGER NOT NULL DEFAULT 1 CHECK(budget_amortized IN (0,1)),
                updated_at INTEGER NOT NULL,
                paid_periods INTEGER NOT NULL DEFAULT -1 CHECK(paid_periods BETWEEN -1 AND 60),
                interest_mode TEXT NOT NULL DEFAULT 'NONE'
                    CHECK(interest_mode IN ('NONE','PERIOD_FEE','ANNUAL_RATE')),
                annual_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK(annual_rate_bps BETWEEN 0 AND 10000),
                settled INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1)),
                settlement_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK(settlement_fee_cents >= 0),
                settled_at INTEGER
            )""",
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS credit_card_cycles(
                account_uid TEXT PRIMARY KEY NOT NULL,
                statement_day INTEGER NOT NULL CHECK(statement_day BETWEEN 1 AND 28),
                due_mode TEXT NOT NULL DEFAULT 'FIXED_DAY' CHECK(due_mode IN ('FIXED_DAY','DAYS_AFTER')),
                due_day INTEGER NOT NULL CHECK(due_day BETWEEN 1 AND 30),
                remind_days_before INTEGER NOT NULL DEFAULT 3 CHECK(remind_days_before IN (0,1,3,5)),
                last_reminded_due TEXT NOT NULL DEFAULT '',
                updated_at INTEGER NOT NULL
            )""",
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS credit_card_profiles(
                account_uid TEXT PRIMARY KEY NOT NULL,
                credit_limit_cents INTEGER NOT NULL DEFAULT 0 CHECK(credit_limit_cents >= 0),
                statement_due_cents INTEGER CHECK(statement_due_cents IS NULL OR statement_due_cents >= 0),
                statement_period_key TEXT NOT NULL DEFAULT '',
                annual_fee_mode TEXT NOT NULL DEFAULT 'NONE' CHECK(annual_fee_mode IN ('NONE','SWIPE_COUNT','POINTS_OR_DATE')),
                annual_fee_target INTEGER NOT NULL DEFAULT 0 CHECK(annual_fee_target BETWEEN 0 AND 200),
                annual_fee_progress INTEGER NOT NULL DEFAULT 0 CHECK(annual_fee_progress BETWEEN 0 AND 999),
                annual_fee_month INTEGER NOT NULL DEFAULT 0 CHECK(annual_fee_month BETWEEN 0 AND 12),
                annual_fee_note TEXT NOT NULL DEFAULT '',
                annual_fee_cycle_key TEXT NOT NULL DEFAULT '',
                last_annual_reminded_year INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL
            )""",
        )
        val profileCols = db.rawQuery("PRAGMA table_info(credit_card_profiles)", null).use { cursor ->
            buildSet { while (cursor.moveToNext()) add(cursor.getString(1)) }
        }
        if ("statement_period_key" !in profileCols) {
            db.execSQL("ALTER TABLE credit_card_profiles ADD COLUMN statement_period_key TEXT NOT NULL DEFAULT ''")
        }
        if ("annual_fee_cycle_key" !in profileCols) {
            db.execSQL("ALTER TABLE credit_card_profiles ADD COLUMN annual_fee_cycle_key TEXT NOT NULL DEFAULT ''")
        }
        val planCols = db.rawQuery("PRAGMA table_info(installment_plans)", null).use { cursor ->
            buildSet { while (cursor.moveToNext()) add(cursor.getString(1)) }
        }
        if ("paid_periods" !in planCols) {
            db.execSQL("ALTER TABLE installment_plans ADD COLUMN paid_periods INTEGER NOT NULL DEFAULT -1 CHECK(paid_periods BETWEEN -1 AND 60)")
        }
        if ("interest_mode" !in planCols) {
            db.execSQL("ALTER TABLE installment_plans ADD COLUMN interest_mode TEXT NOT NULL DEFAULT 'NONE' CHECK(interest_mode IN ('NONE','PERIOD_FEE','ANNUAL_RATE'))")
        }
        if ("annual_rate_bps" !in planCols) {
            db.execSQL("ALTER TABLE installment_plans ADD COLUMN annual_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK(annual_rate_bps BETWEEN 0 AND 10000)")
        }
        if ("settled" !in planCols) {
            db.execSQL("ALTER TABLE installment_plans ADD COLUMN settled INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1))")
        }
        if ("settlement_fee_cents" !in planCols) {
            db.execSQL("ALTER TABLE installment_plans ADD COLUMN settlement_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK(settlement_fee_cents >= 0)")
        }
        if ("settled_at" !in planCols) {
            db.execSQL("ALTER TABLE installment_plans ADD COLUMN settled_at INTEGER")
        }
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS installment_card_links(
                record_uid TEXT PRIMARY KEY NOT NULL,
                account_uid TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            )""",
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS installment_card_links_acc ON installment_card_links(account_uid)")
    }

    fun saveInstallment(
        store: LedgerStore,
        recordUid: String,
        periods: Int,
        feePerPeriodCents: Long,
        budgetAmortized: Boolean,
        accountUid: String? = null,
        paidPeriods: Int = -1,
        interestMode: String = InstallmentPlan.NONE,
        annualRateBps: Int = 0,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): InstallmentPlan {
        val cleanUid = recordUid.trim()
        require(cleanUid.isNotEmpty()) { "账单标识无效" }
        var targetBookUid: String? = null
        var startMonth = ""
        val savedPlan = synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val cleanAccUid = accountUid?.trim()
            if (!cleanAccUid.isNullOrEmpty()) {
                val linkedAcc = store.accounts().firstOrNull { it.uid == cleanAccUid && it.type == AccountType.LIABILITY }
                requireNotNull(linkedAcc) { "关联的信用账户不存在" }
            }
            val record = store.all().firstOrNull { it.uid == cleanUid }
                ?: throw IllegalArgumentException("账单不存在或已删除")
            require(record.state == RecordState.POSTED) { "仅已入账支出支持设置分期摊销" }
            require(record.bill.direction == Direction.EXPENSE) { "仅支出账单支持设置分期摊销" }
            val amount = record.bill.amountCents ?: 0L
            require(amount > 0L) { "分期账单金额须大于 0" }
            targetBookUid = record.bookUid
            startMonth = YearMonth.from(Instant.ofEpochMilli(record.bill.occurredAt).atZone(zone)).toString()
            // Saving plan settings must not silently drop recorded progress or an early settlement.
            var existingPaidPeriods = -1
            var settled = false
            var settledAt = 0L
            var settlementFeeCents = 0L
            db.rawQuery(
                "SELECT paid_periods, settled, settled_at, settlement_fee_cents FROM installment_plans WHERE record_uid = ?",
                arrayOf(cleanUid),
            ).use { cursor ->
                if (cursor.moveToFirst()) {
                    existingPaidPeriods = if (cursor.isNull(0)) -1 else cursor.getInt(0)
                    settled = cursor.getInt(1) == 1 && !cursor.isNull(2) && cursor.getLong(2) > 0L
                    settledAt = if (settled) cursor.getLong(2) else 0L
                    settlementFeeCents = cursor.getLong(3).coerceIn(0L, Money.MAX_CENTS)
                }
            }
            // -1 keeps the stored manual progress; clearing it goes through updateInstallmentProgress.
            val finalPaidPeriods = if (paidPeriods < 0 && existingPaidPeriods >= 0) {
                existingPaidPeriods.coerceAtMost(periods)
            } else {
                paidPeriods
            }
            val plan = InstallmentPlan(
                recordUid = cleanUid,
                bookUid = record.bookUid,
                totalCents = amount,
                periods = periods,
                feePerPeriodCents = feePerPeriodCents,
                startMonth = startMonth,
                budgetAmortized = budgetAmortized,
                updatedAt = nowMs,
                paidPeriods = finalPaidPeriods,
                interestMode = interestMode,
                annualRateBps = annualRateBps,
                settled = settled,
                settlementFeeCents = settlementFeeCents,
                settledAt = settledAt,
            )
            val values = ContentValues().apply {
                put("record_uid", plan.recordUid)
                if (plan.bookUid == null) putNull("book_uid") else put("book_uid", plan.bookUid)
                put("total_cents", plan.totalCents)
                put("periods", plan.periods)
                put("fee_per_period_cents", plan.feePerPeriodCents)
                put("start_month", plan.startMonth)
                put("budget_amortized", if (plan.budgetAmortized) 1 else 0)
                put("updated_at", plan.updatedAt)
                put("paid_periods", plan.paidPeriods)
                put("interest_mode", plan.interestMode)
                put("annual_rate_bps", plan.annualRateBps)
                put("settled", if (plan.settled) 1 else 0)
                put("settlement_fee_cents", plan.settlementFeeCents)
                if (plan.settledAt > 0L) put("settled_at", plan.settledAt) else putNull("settled_at")
            }
            db.insertWithOnConflict("installment_plans", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            if (cleanAccUid != null) {
                if (cleanAccUid.isEmpty()) {
                    db.delete("installment_card_links", "record_uid = ?", arrayOf(cleanUid))
                } else {
                    db.insertWithOnConflict(
                        "installment_card_links",
                        null,
                        ContentValues().apply {
                            put("record_uid", cleanUid)
                            put("account_uid", cleanAccUid)
                            put("updated_at", nowMs)
                        },
                        SQLiteDatabase.CONFLICT_REPLACE,
                    )
                }
            }
            plan
        }
        reconcileBudgetAfterInstallmentChange(store, targetBookUid, startMonth)
        return savedPlan
    }

    /** Point update of manual progress; never rewrites interest or settlement columns. */
    fun updateInstallmentProgress(
        store: LedgerStore,
        recordUid: String,
        paidPeriods: Int,
        nowMs: Long = System.currentTimeMillis(),
    ): InstallmentPlan? {
        val cleanUid = recordUid.trim()
        require(cleanUid.isNotEmpty()) { "账单标识无效" }
        require(paidPeriods in -1..60) { "已还期数无效" }
        var bookUid: String? = null
        var startMonth = ""
        val updated = synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val existing = getInstallment(store, cleanUid) ?: throw IllegalArgumentException("分期计划不存在")
            require(paidPeriods < 0 || paidPeriods <= existing.periods) { "已还期数不能超过分期期数" }
            bookUid = existing.bookUid
            startMonth = existing.startMonth
            db.update(
                "installment_plans",
                ContentValues().apply {
                    put("paid_periods", paidPeriods)
                    put("updated_at", nowMs)
                },
                "record_uid = ?",
                arrayOf(cleanUid),
            )
            getInstallment(store, cleanUid)
        }
        // Progress changes year-rate interest and therefore the amortized budget.
        reconcileBudgetAfterInstallmentChange(store, bookUid, startMonth)
        return updated
    }

    /** Early settlement. Repeated calls are idempotent: the first settlement time is kept, only the fee changes. */
    fun settleInstallment(
        store: LedgerStore,
        recordUid: String,
        settlementFeeCents: Long = 0L,
        nowMs: Long = System.currentTimeMillis(),
    ): InstallmentPlan? {
        val cleanUid = recordUid.trim()
        require(cleanUid.isNotEmpty()) { "账单标识无效" }
        require(settlementFeeCents in 0L..Money.MAX_CENTS) { "结清手续费无效" }
        var bookUid: String? = null
        var startMonth = ""
        val updated = synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val existing = getInstallment(store, cleanUid) ?: throw IllegalArgumentException("分期计划不存在")
            bookUid = existing.bookUid
            startMonth = existing.startMonth
            db.update(
                "installment_plans",
                ContentValues().apply {
                    put("settled", 1)
                    put("settled_at", if (existing.settled && existing.settledAt > 0L) existing.settledAt else nowMs)
                    put("settlement_fee_cents", settlementFeeCents)
                    put("updated_at", nowMs)
                },
                "record_uid = ?",
                arrayOf(cleanUid),
            )
            getInstallment(store, cleanUid)
        }
        reconcileBudgetAfterInstallmentChange(store, bookUid, startMonth)
        return updated
    }

    fun deleteInstallment(store: LedgerStore, recordUid: String) {
        val cleanUid = recordUid.trim()
        if (cleanUid.isEmpty()) return
        var affectedBookUid: String? = null
        var affectedMonth: String? = null
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                "SELECT book_uid, start_month FROM installment_plans WHERE record_uid = ?",
                arrayOf(cleanUid),
            ).use { cursor ->
                if (cursor.moveToFirst()) {
                    affectedBookUid = if (cursor.isNull(0)) null else cursor.getString(0)
                    affectedMonth = cursor.getString(1)
                }
            }
            db.delete("installment_plans", "record_uid = ?", arrayOf(cleanUid))
            db.delete("installment_card_links", "record_uid = ?", arrayOf(cleanUid))
        }
        if (affectedMonth != null) {
            reconcileBudgetAfterInstallmentChange(store, affectedBookUid, affectedMonth!!)
        }
    }

    fun syncWithUpdatedRecord(store: LedgerStore, record: LedgerRecord) {
        val db = store.writableDatabase
        ensureTables(db)
        val existing = getInstallment(store, record.uid) ?: return
        val amount = record.bill.amountCents ?: 0L
        if (record.state != RecordState.POSTED || record.bill.direction != Direction.EXPENSE || amount <= 0L) {
            db.delete("installment_plans", "record_uid = ?", arrayOf(record.uid))
            return
        }
        val nextStartMonth = YearMonth.from(
            Instant.ofEpochMilli(record.bill.occurredAt).atZone(ZoneId.systemDefault()),
        ).toString()
        val values = ContentValues().apply {
            if (record.bookUid == null) putNull("book_uid") else put("book_uid", record.bookUid)
            put("total_cents", amount)
            put("start_month", nextStartMonth)
            put("updated_at", System.currentTimeMillis())
        }
        db.update("installment_plans", values, "record_uid = ? AND updated_at >= 0", arrayOf(record.uid))
        if (existing.budgetAmortized) {
            reconcileBudgetAfterInstallmentChange(store, record.bookUid, nextStartMonth)
        }
    }

    fun getInstallment(store: LedgerStore, recordUid: String): InstallmentPlan? =
        installmentsForRecords(store, listOf(recordUid))[recordUid]

    private fun Cursor.readPlan(): InstallmentPlan {
        fun strCol(name: String, def: String = ""): String {
            val idx = getColumnIndex(name)
            return if (idx >= 0 && !isNull(idx)) getString(idx).orEmpty() else def
        }
        fun intCol(name: String, def: Int = 0): Int {
            val idx = getColumnIndex(name)
            return if (idx >= 0 && !isNull(idx)) getInt(idx) else def
        }
        fun longCol(name: String, def: Long = 0L): Long {
            val idx = getColumnIndex(name)
            return if (idx >= 0 && !isNull(idx)) getLong(idx) else def
        }
        val periods = intCol("periods")
        val rawSettled = intCol("settled")
        val rawSettledAt = longCol("settled_at")
        // A settled flag without a timestamp is corrupt data: treat it as not settled instead of failing the whole list.
        val settled = rawSettled == 1 && rawSettledAt > 0L
        return InstallmentPlan(
            recordUid = strCol("record_uid"),
            bookUid = strCol("book_uid").takeIf { it.isNotEmpty() },
            totalCents = longCol("total_cents"),
            periods = periods,
            feePerPeriodCents = longCol("fee_per_period_cents"),
            startMonth = strCol("start_month"),
            budgetAmortized = intCol("budget_amortized", 1) == 1,
            updatedAt = longCol("updated_at"),
            paidPeriods = intCol("paid_periods", -1).coerceIn(-1, periods),
            interestMode = strCol("interest_mode", InstallmentPlan.NONE)
                .takeIf { it in InstallmentPlan.ANNUAL_MODES } ?: InstallmentPlan.NONE,
            annualRateBps = intCol("annual_rate_bps").coerceIn(0, 10_000),
            settled = settled,
            settlementFeeCents = longCol("settlement_fee_cents").coerceIn(0L, Money.MAX_CENTS),
            settledAt = if (settled) rawSettledAt else 0L,
        )
    }

    fun entries(store: LedgerStore): List<InstallmentEntry> {
        val db = store.readableDatabase
        if (!hasTable(db, "installment_plans")) return emptyList()
        val accountsByUid = store.accounts().filter { it.type == AccountType.LIABILITY }.associateBy { it.uid }
        val linksByRecord = installmentLinksByRecord(store)
        return db.rawQuery(
            """SELECT i.record_uid, i.book_uid, i.total_cents, i.periods, i.fee_per_period_cents,
                      i.start_month, i.budget_amortized, i.updated_at, r.id, r.merchant, r.category,
                      COALESCE(b.name, ?), r.exclude_from_budget,
                      i.paid_periods, i.interest_mode, i.annual_rate_bps, i.settled, i.settlement_fee_cents, i.settled_at
               FROM installment_plans i JOIN records r ON r.uid = i.record_uid
               LEFT JOIN ledger_books b ON b.uid = r.book_uid AND b.deleted_at IS NULL
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE' AND r.amount > 0
                 AND NOT EXISTS (SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               ORDER BY r.occurred_at DESC, r.id DESC""",
            arrayOf(LedgerBook.DEFAULT_NAME),
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val plan = cursor.readPlan()
                    val linkedAcc = linksByRecord[plan.recordUid]?.let { accountsByUid[it] }
                    add(
                        InstallmentEntry(
                            plan = plan,
                            recordId = cursor.getLong(8),
                            merchant = cursor.getString(9).orEmpty(),
                            category = cursor.getString(10).orEmpty(),
                            bookName = cursor.getString(11),
                            excludeFromBudget = cursor.getInt(12) == 1,
                            accountUid = linkedAcc?.uid,
                            accountName = linkedAcc?.name.orEmpty(),
                        ),
                    )
                }
            }
        }
    }

    fun installmentLinksByRecord(store: LedgerStore): Map<String, String> {
        val db = store.readableDatabase
        if (!hasTable(db, "installment_card_links")) return emptyMap()
        return db.rawQuery("SELECT record_uid, account_uid FROM installment_card_links", null).use { cursor ->
            buildMap {
                while (cursor.moveToNext()) {
                    put(cursor.getString(0), cursor.getString(1))
                }
            }
        }
    }

    fun cardInstallmentSummaries(store: LedgerStore, asOfMonth: String): Map<String, CardInstallmentSummary> {
        if (!InstallmentPlan.isValidMonth(asOfMonth)) return emptyMap()
        val grouped = LinkedHashMap<String, Triple<Int, Long, Long>>()
        for (entry in entries(store)) {
            val accUid = entry.accountUid ?: continue
            val pIdx = entry.plan.periodIndexIn(asOfMonth)
            val remaining = entry.plan.remainingPrincipalCents(asOfMonth)
            if (pIdx == null && remaining <= 0L) continue
            val monthPay = if (pIdx != null) entry.plan.paymentForPeriod(pIdx) else 0L
            val prev = grouped[accUid]
            grouped[accUid] = Triple(
                (prev?.first ?: 0) + 1,
                (prev?.second ?: 0L) + monthPay,
                (prev?.third ?: 0L) + remaining,
            )
        }
        return grouped.mapValues { (uid, agg) ->
            CardInstallmentSummary(
                accountUid = uid,
                activeCount = agg.first,
                monthPaymentCents = agg.second,
                remainingPrincipalCents = agg.third,
            )
        }
    }

    fun installmentsForRecords(store: LedgerStore, uids: Collection<String>): Map<String, InstallmentPlan> {
        val distinctUids = uids.filter { it.isNotBlank() }.distinct()
        if (distinctUids.isEmpty()) return emptyMap()
        val db = store.readableDatabase
        if (!hasTable(db, "installment_plans")) return emptyMap()
        val result = HashMap<String, InstallmentPlan>(distinctUids.size)
        for (chunk in distinctUids.chunked(400)) {
            val placeholders = chunk.joinToString(",") { "?" }
            db.rawQuery(
                """SELECT record_uid, book_uid, total_cents, periods, fee_per_period_cents, start_month, budget_amortized, updated_at,
                          paid_periods, interest_mode, annual_rate_bps, settled, settlement_fee_cents, settled_at
                   FROM installment_plans WHERE record_uid IN ($placeholders)""",
                chunk.toTypedArray(),
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    val plan = cursor.readPlan()
                    result[plan.recordUid] = plan
                }
            }
        }
        return result
    }

    fun monthlyAmortizationSummary(
        store: LedgerStore,
        bookUid: String?,
        month: String,
        zone: ZoneId = ZoneId.systemDefault(),
    ): MonthlyInstallmentSummary {
        val db = store.readableDatabase
        if (!hasTable(db, "installment_plans")) return MonthlyInstallmentSummary(0, 0L, 0L)
        val bookKey = store.normalizeBookUid(bookUid).orEmpty()
        var activeCount = 0
        var monthDueCents = 0L
        var budgetDeltaCents = 0L
        db.rawQuery(
            """SELECT i.record_uid, i.book_uid, i.total_cents, i.periods, i.fee_per_period_cents,
                      i.start_month, i.budget_amortized, i.updated_at, r.amount, r.occurred_at,
                      i.paid_periods, i.interest_mode, i.annual_rate_bps, i.settled, i.settlement_fee_cents, i.settled_at
               FROM installment_plans i
               JOIN records r ON r.uid = i.record_uid
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE' AND r.amount > 0
                 AND COALESCE(r.exclude_from_budget, 0) = 0
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            arrayOf(bookKey),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val plan = cursor.readPlan()
                val recordAmount = cursor.getLong(8)
                val occurredAt = cursor.getLong(9)
                val occurredMonth = YearMonth.from(Instant.ofEpochMilli(occurredAt).atZone(zone)).toString()
                val periodIndex = plan.periodIndexIn(month)
                if (periodIndex != null) {
                    activeCount++
                    monthDueCents += plan.paymentForPeriod(periodIndex)
                }
                budgetDeltaCents += plan.budgetDeltaForMonth(month, occurredMonth, recordAmount)
            }
        }
        return MonthlyInstallmentSummary(
            activeCount = activeCount,
            monthDueCents = monthDueCents,
            budgetDeltaCents = budgetDeltaCents,
        )
    }

    fun saveCreditCycle(
        store: LedgerStore,
        accountUid: String,
        statementDay: Int,
        dueMode: String,
        dueDay: Int,
        remindDaysBefore: Int,
        nowMs: Long = System.currentTimeMillis(),
    ): CreditCardCycle {
        val cleanUid = accountUid.trim()
        val cycle = CreditCardCycle(
            accountUid = cleanUid,
            statementDay = statementDay,
            dueMode = dueMode,
            dueDay = dueDay,
            remindDaysBefore = remindDaysBefore,
            updatedAt = nowMs,
        )
        synchronized(store) {
            val account = store.accounts().firstOrNull { it.uid == cleanUid }
                ?: throw IllegalArgumentException("账户不存在")
            require(account.type == AccountType.LIABILITY) { "仅负债或信用账户支持还款日提醒" }
            val db = store.writableDatabase
            ensureTables(db)
            val existing = creditCyclesByAccount(store)[cleanUid]
            val keepReminded = if (existing != null &&
                existing.statementDay == cycle.statementDay &&
                existing.dueMode == cycle.dueMode &&
                existing.dueDay == cycle.dueDay
            ) existing.lastRemindedDue else ""
            val values = ContentValues().apply {
                put("account_uid", cycle.accountUid)
                put("statement_day", cycle.statementDay)
                put("due_mode", cycle.dueMode)
                put("due_day", cycle.dueDay)
                put("remind_days_before", cycle.remindDaysBefore)
                put("last_reminded_due", keepReminded)
                put("updated_at", cycle.updatedAt)
            }
            db.insertWithOnConflict("credit_card_cycles", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            return cycle.copy(lastRemindedDue = keepReminded)
        }
    }

    fun deleteCreditCycle(store: LedgerStore, accountUid: String) {
        val cleanUid = accountUid.trim()
        if (cleanUid.isEmpty()) return
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.delete("credit_card_cycles", "account_uid = ?", arrayOf(cleanUid))
        }
    }

    fun creditCyclesByAccount(store: LedgerStore): Map<String, CreditCardCycle> {
        val db = store.readableDatabase
        if (!hasTable(db, "credit_card_cycles")) return emptyMap()
        return db.rawQuery(
            """SELECT c.account_uid, c.statement_day, c.due_mode, c.due_day, c.remind_days_before, c.last_reminded_due, c.updated_at
               FROM credit_card_cycles c
               JOIN accounts a ON a.uid = c.account_uid
               WHERE a.type = 'LIABILITY'""",
            null,
        ).use { cursor ->
            buildMap {
                while (cursor.moveToNext()) {
                    val item = CreditCardCycle(
                        accountUid = cursor.getString(0),
                        statementDay = cursor.getInt(1),
                        dueMode = cursor.getString(2),
                        dueDay = cursor.getInt(3),
                        remindDaysBefore = cursor.getInt(4),
                        lastRemindedDue = cursor.getString(5),
                        updatedAt = cursor.getLong(6),
                    )
                    put(item.accountUid, item)
                }
            }
        }
    }

    fun saveCreditProfile(
        store: LedgerStore,
        accountUid: String,
        creditLimitCents: Long,
        statementDueCents: Long?,
        annualFeeMode: String = CreditCardProfile.ANNUAL_NONE,
        annualFeeTarget: Int = 0,
        annualFeeProgress: Int = 0,
        annualFeeMonth: Int = 0,
        annualFeeNote: String = "",
        nowMs: Long = System.currentTimeMillis(),
    ): CreditCardProfile? {
        val cleanUid = accountUid.trim()
        val cleanNote = annualFeeNote.trim()
        synchronized(store) {
            val account = store.accounts().firstOrNull { it.uid == cleanUid }
                ?: throw IllegalArgumentException("账户不存在")
            require(account.type == AccountType.LIABILITY) { "仅负债或信用账户支持设置卡片档案" }
            val db = store.writableDatabase
            ensureTables(db)
            val today = Instant.ofEpochMilli(nowMs).atZone(ZoneId.systemDefault()).toLocalDate()
            val cycleStmtDay = creditCyclesByAccount(store)[cleanUid]?.statementDay
            val existing = creditProfilesByAccount(store, today)[cleanUid]
            val cappedStmtDue = statementDueCents?.coerceIn(0L, abs(account.amountCents))
            val cleanMode = if (annualFeeMode in CreditCardProfile.ANNUAL_MODES) annualFeeMode else CreditCardProfile.ANNUAL_NONE
            val cleanTarget = if (cleanMode == CreditCardProfile.ANNUAL_SWIPE_COUNT) annualFeeTarget.coerceIn(1, 200) else 0
            val cleanProgress = if (cleanMode == CreditCardProfile.ANNUAL_SWIPE_COUNT) annualFeeProgress.coerceIn(0, 999) else 0
            val cleanMonth = if (cleanMode != CreditCardProfile.ANNUAL_NONE) annualFeeMonth.coerceIn(0, 12) else 0
            val finalNote = if (cleanMode != CreditCardProfile.ANNUAL_NONE) cleanNote.take(40) else ""

            if (creditLimitCents <= 0L && cappedStmtDue == null && cleanMode == CreditCardProfile.ANNUAL_NONE) {
                db.delete("credit_card_profiles", "account_uid = ?", arrayOf(cleanUid))
                return null
            }

            val keepAnnualYear = if (existing != null &&
                existing.annualFeeMode == cleanMode &&
                existing.annualFeeMonth == cleanMonth
            ) existing.lastAnnualRemindedYear else 0

            val stmtPeriodKey = if (cappedStmtDue != null) {
                CreditCardProfile.currentStatementPeriodKey(cycleStmtDay, today)
            } else ""
            val annualCycleKey = if (cleanMode == CreditCardProfile.ANNUAL_SWIPE_COUNT) {
                CreditCardProfile.currentAnnualFeeCycleKey(cleanMonth, today)
            } else ""

            val profile = CreditCardProfile(
                accountUid = cleanUid,
                creditLimitCents = creditLimitCents.coerceIn(0L, Money.MAX_CENTS),
                statementDueCents = cappedStmtDue,
                statementPeriodKey = stmtPeriodKey,
                annualFeeMode = cleanMode,
                annualFeeTarget = cleanTarget,
                annualFeeProgress = cleanProgress,
                annualFeeMonth = cleanMonth,
                annualFeeNote = finalNote,
                annualFeeCycleKey = annualCycleKey,
                lastAnnualRemindedYear = keepAnnualYear,
                updatedAt = nowMs,
            )
            upsertCreditProfileRow(db, profile)
            return profile
        }
    }

    internal fun upsertCreditProfileRow(db: SQLiteDatabase, profile: CreditCardProfile) {
        ensureTables(db)
        val values = ContentValues().apply {
            put("account_uid", profile.accountUid)
            put("credit_limit_cents", profile.creditLimitCents)
            if (profile.statementDueCents == null) putNull("statement_due_cents") else put("statement_due_cents", profile.statementDueCents)
            put("statement_period_key", profile.statementPeriodKey)
            put("annual_fee_mode", profile.annualFeeMode)
            put("annual_fee_target", profile.annualFeeTarget)
            put("annual_fee_progress", profile.annualFeeProgress)
            put("annual_fee_month", profile.annualFeeMonth)
            put("annual_fee_note", profile.annualFeeNote)
            put("annual_fee_cycle_key", profile.annualFeeCycleKey)
            put("last_annual_reminded_year", profile.lastAnnualRemindedYear)
            put("updated_at", profile.updatedAt)
        }
        db.insertWithOnConflict("credit_card_profiles", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    private fun readStatementDay(db: SQLiteDatabase, accountUid: String): Int? {
        if (!hasTable(db, "credit_card_cycles")) return null
        return db.rawQuery(
            "SELECT statement_day FROM credit_card_cycles WHERE account_uid = ? LIMIT 1",
            arrayOf(accountUid),
        ).use { if (it.moveToFirst()) it.getInt(0) else null }
    }

    internal fun adjustStatementDueInTransaction(
        db: SQLiteDatabase,
        accountUid: String,
        previousDebtCents: Long,
        nextDebtCents: Long,
        explicitStatementDueCents: Long?,
        clearStatementSplit: Boolean,
        nowMs: Long,
    ) {
        ensureTables(db)
        val today = Instant.ofEpochMilli(nowMs).atZone(ZoneId.systemDefault()).toLocalDate()
        val stmtDay = readStatementDay(db, accountUid)
        val existing = readCreditProfileRow(db, accountUid)?.resolveForDate(today, stmtDay)
        if (clearStatementSplit) {
            if (existing == null) return
            val next = existing.copy(statementDueCents = null, statementPeriodKey = "", updatedAt = nowMs)
            if (next.creditLimitCents <= 0L && next.annualFeeMode == CreditCardProfile.ANNUAL_NONE) {
                db.delete("credit_card_profiles", "account_uid = ?", arrayOf(accountUid))
            } else {
                upsertCreditProfileRow(db, next)
            }
            return
        }
        val activePeriodKey = CreditCardProfile.currentStatementPeriodKey(stmtDay, today)
        if (explicitStatementDueCents != null) {
            val capped = explicitStatementDueCents.coerceIn(0L, nextDebtCents.coerceAtLeast(0L))
            val next = (existing ?: CreditCardProfile(accountUid = accountUid)).copy(
                statementDueCents = capped,
                statementPeriodKey = activePeriodKey,
                updatedAt = nowMs,
            )
            upsertCreditProfileRow(db, next)
            return
        }
        val currentStatementDue = existing?.statementDueCents
        if (currentStatementDue != null) {
            val deltaPaid = (previousDebtCents - nextDebtCents).coerceAtLeast(0L)
            val reduced = (currentStatementDue - deltaPaid).coerceIn(0L, nextDebtCents.coerceAtLeast(0L))
            if (reduced != currentStatementDue || existing.statementPeriodKey != activePeriodKey) {
                upsertCreditProfileRow(
                    db,
                    existing.copy(
                        statementDueCents = reduced,
                        statementPeriodKey = activePeriodKey,
                        updatedAt = nowMs,
                    ),
                )
            }
        }
    }

    fun incrementAnnualFeeSwipe(
        store: LedgerStore,
        accountUid: String,
        delta: Int = 1,
        nowMs: Long = System.currentTimeMillis(),
    ): CreditCardProfile {
        val cleanUid = accountUid.trim()
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val today = Instant.ofEpochMilli(nowMs).atZone(ZoneId.systemDefault()).toLocalDate()
            val stmtDay = readStatementDay(db, cleanUid)
            val existing = readCreditProfileRow(db, cleanUid)?.resolveForDate(today, stmtDay)
                ?: throw IllegalArgumentException("该卡片尚未开启免年费次数追踪")
            require(existing.annualFeeMode == CreditCardProfile.ANNUAL_SWIPE_COUNT) { "该卡片未设置按刷卡次数免年费" }
            val nextProgress = (existing.annualFeeProgress + delta).coerceIn(0, 999)
            val activeAnnualKey = CreditCardProfile.currentAnnualFeeCycleKey(existing.annualFeeMonth, today)
            val updated = existing.copy(
                annualFeeProgress = nextProgress,
                annualFeeCycleKey = activeAnnualKey,
                updatedAt = nowMs,
            )
            upsertCreditProfileRow(db, updated)
            return updated
        }
    }

    private fun readCreditProfileRow(db: SQLiteDatabase, accountUid: String): CreditCardProfile? {
        if (!hasTable(db, "credit_card_profiles")) return null
        return db.rawQuery(
            "SELECT * FROM credit_card_profiles WHERE account_uid = ? LIMIT 1",
            arrayOf(accountUid),
        ).use { cursor ->
            if (!cursor.moveToFirst()) null else cursor.readProfile()
        }
    }

    private fun Cursor.readProfile(): CreditCardProfile {
        fun strCol(name: String): String {
            val idx = getColumnIndex(name)
            return if (idx >= 0 && !isNull(idx)) getString(idx).orEmpty() else ""
        }
        fun intCol(name: String, def: Int = 0): Int {
            val idx = getColumnIndex(name)
            return if (idx >= 0 && !isNull(idx)) getInt(idx) else def
        }
        fun longCol(name: String, def: Long = 0L): Long {
            val idx = getColumnIndex(name)
            return if (idx >= 0 && !isNull(idx)) getLong(idx) else def
        }
        val stmtIdx = getColumnIndex("statement_due_cents")
        val stmtDue = if (stmtIdx >= 0 && !isNull(stmtIdx)) getLong(stmtIdx).coerceIn(0L, Money.MAX_CENTS) else null
        val rawStmtKey = strCol("statement_period_key")
        val rawAnnualKey = strCol("annual_fee_cycle_key")
        return CreditCardProfile(
            accountUid = strCol("account_uid"),
            creditLimitCents = longCol("credit_limit_cents").coerceIn(0L, Money.MAX_CENTS),
            statementDueCents = stmtDue,
            statementPeriodKey = if (rawStmtKey.matches(Regex("(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])"))) rawStmtKey else "",
            annualFeeMode = strCol("annual_fee_mode").takeIf { it in CreditCardProfile.ANNUAL_MODES } ?: CreditCardProfile.ANNUAL_NONE,
            annualFeeTarget = intCol("annual_fee_target").coerceIn(0, 200),
            annualFeeProgress = intCol("annual_fee_progress").coerceIn(0, 999),
            annualFeeMonth = intCol("annual_fee_month").coerceIn(0, 12),
            annualFeeNote = strCol("annual_fee_note").take(40),
            annualFeeCycleKey = if (rawAnnualKey.matches(Regex("(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])"))) rawAnnualKey else "",
            lastAnnualRemindedYear = intCol("last_annual_reminded_year"),
            updatedAt = longCol("updated_at"),
        )
    }

    fun creditProfilesByAccount(
        store: LedgerStore,
        today: LocalDate = LocalDate.now(),
    ): Map<String, CreditCardProfile> {
        val db = store.readableDatabase
        if (!hasTable(db, "credit_card_profiles")) return emptyMap()
        val cycles = creditCyclesByAccount(store)
        return db.rawQuery(
            """SELECT p.*
               FROM credit_card_profiles p
               JOIN accounts a ON a.uid = p.account_uid
               WHERE a.type = 'LIABILITY'""",
            null,
        ).use { cursor ->
            buildMap {
                while (cursor.moveToNext()) {
                    val raw = cursor.readProfile()
                    val resolved = raw.resolveForDate(today, cycles[raw.accountUid]?.statementDay)
                    put(resolved.accountUid, resolved)
                }
            }
        }
    }

    fun pendingCreditReminders(store: LedgerStore, now: ZonedDateTime): List<CreditReminderNotice> {
        val db = store.readableDatabase
        if (!hasTable(db, "credit_card_cycles")) return emptyList()
        val today = now.toLocalDate()
        val profiles = creditProfilesByAccount(store, today)
        return db.rawQuery(
            """SELECT c.account_uid, a.name, c.statement_day, c.due_mode, c.due_day, c.remind_days_before, c.last_reminded_due, c.updated_at, a.amount
               FROM credit_card_cycles c
               JOIN accounts a ON a.uid = c.account_uid
               WHERE a.type = 'LIABILITY' AND c.remind_days_before > 0""",
            null,
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val accountUid = cursor.getString(0)
                    val totalDebt = abs(cursor.getLong(8))
                    val effectiveDue = profiles[accountUid]?.effectiveStatementDueCents(totalDebt) ?: totalDebt
                    if (effectiveDue <= 0L) continue
                    val cycle = CreditCardCycle(
                        accountUid = accountUid,
                        statementDay = cursor.getInt(2),
                        dueMode = cursor.getString(3),
                        dueDay = cursor.getInt(4),
                        remindDaysBefore = cursor.getInt(5),
                        lastRemindedDue = cursor.getString(6),
                        updatedAt = cursor.getLong(7),
                    )
                    val accountName = cursor.getString(1)
                    val dueDate = CreditCardSchedule.nextDueDate(cycle, today)
                    if (cycle.lastRemindedDue == dueDate.toString()) continue
                    val triggerDate = dueDate.minusDays(cycle.remindDaysBefore.toLong())
                    val effectiveDate = if (triggerDate.isBefore(today)) today else triggerDate
                    add(
                        CreditReminderNotice(
                            at = effectiveDate.atTime(9, 0),
                            accountUid = cycle.accountUid,
                            accountName = accountName,
                            dueDate = dueDate,
                            daysLeft = CreditCardSchedule.daysUntilDue(cycle, today),
                            dueCents = effectiveDue,
                        ),
                    )
                }
            }.sortedBy(CreditReminderNotice::at)
        }
    }

    fun pendingAnnualFeeReminders(store: LedgerStore, now: ZonedDateTime): List<AnnualFeeReminderNotice> {
        val db = store.readableDatabase
        if (!hasTable(db, "credit_card_profiles")) return emptyList()
        val today = now.toLocalDate()
        val accountsByUid = store.accounts().filter { it.type == AccountType.LIABILITY }.associateBy { it.uid }
        val nextMonthVal = today.plusMonths(1).monthValue
        return buildList {
            for ((uid, profile) in creditProfilesByAccount(store, today)) {
                val acc = accountsByUid[uid] ?: continue
                if (profile.annualFeeMode == CreditCardProfile.ANNUAL_NONE) continue
                if (profile.annualFeeMonth !in 1..12) continue
                if (profile.lastAnnualRemindedYear >= today.year) continue
                if (profile.isAnnualFeeMet()) continue
                val inWindow = today.monthValue == profile.annualFeeMonth || nextMonthVal == profile.annualFeeMonth
                if (!inWindow) continue
                val body = if (profile.annualFeeMode == CreditCardProfile.ANNUAL_SWIPE_COUNT && profile.annualFeeTarget > 0) {
                    val remain = (profile.annualFeeTarget - profile.annualFeeProgress).coerceAtLeast(1)
                    "${acc.name} · ${profile.annualFeeMonth}月年费考核，还差 $remain 笔达标"
                } else {
                    val hint = profile.annualFeeNote.ifBlank { "请注意积分抵扣或年费账单" }
                    "${acc.name} · ${profile.annualFeeMonth}月年费提醒（$hint）"
                }
                add(
                    AnnualFeeReminderNotice(
                        at = today.atTime(9, 0),
                        accountUid = uid,
                        accountName = acc.name,
                        year = today.year,
                        body = body,
                    ),
                )
            }
        }
    }

    fun markAnnualFeeReminded(store: LedgerStore, accountUid: String, year: Int) {
        val db = store.writableDatabase
        ensureTables(db)
        db.update(
            "credit_card_profiles",
            ContentValues().apply { put("last_annual_reminded_year", year) },
            "account_uid = ?",
            arrayOf(accountUid),
        )
    }

    fun markCreditReminded(store: LedgerStore, accountUid: String, dueIso: String) {
        val db = store.writableDatabase
        ensureTables(db)
        db.update(
            "credit_card_cycles",
            ContentValues().apply { put("last_reminded_due", dueIso) },
            "account_uid = ?",
            arrayOf(accountUid),
        )
    }

    private fun hasTable(db: SQLiteDatabase, name: String): Boolean =
        db.rawQuery("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", arrayOf(name))
            .use { it.moveToFirst() }

    private fun reconcileBudgetAfterInstallmentChange(store: LedgerStore, bookUid: String?, month: String) {
        val ctx = runCatching { store.widgetContext() }.getOrNull() ?: return
        runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(ctx) }
        runCatching { BudgetAlertNotifier.reconcileBook(ctx, store, bookUid, month) }
    }
}
