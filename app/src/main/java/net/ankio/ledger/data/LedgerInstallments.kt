package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.CreditCardCycle
import net.ankio.ledger.core.CreditCardSchedule
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.InstallmentPlan
import net.ankio.ledger.core.RecordState
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZonedDateTime

internal data class MonthlyInstallmentSummary(
    val activeCount: Int,
    val monthDueCents: Long,
    val budgetDeltaCents: Long,
)

internal data class CreditReminderNotice(
    val at: LocalDateTime,
    val accountUid: String,
    val accountName: String,
    val dueDate: LocalDate,
    val daysLeft: Int,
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
                updated_at INTEGER NOT NULL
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
    }

    fun saveInstallment(
        store: LedgerStore,
        recordUid: String,
        periods: Int,
        feePerPeriodCents: Long,
        budgetAmortized: Boolean,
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
            val record = store.all().firstOrNull { it.uid == cleanUid }
                ?: throw IllegalArgumentException("账单不存在或已删除")
            require(record.state == RecordState.POSTED) { "仅已入账支出支持设置分期摊销" }
            require(record.bill.direction == Direction.EXPENSE) { "仅支出账单支持设置分期摊销" }
            val amount = record.bill.amountCents ?: 0L
            require(amount > 0L) { "分期账单金额须大于 0" }
            targetBookUid = record.bookUid
            startMonth = YearMonth.from(Instant.ofEpochMilli(record.bill.occurredAt).atZone(zone)).toString()
            val plan = InstallmentPlan(
                recordUid = cleanUid,
                bookUid = record.bookUid,
                totalCents = amount,
                periods = periods,
                feePerPeriodCents = feePerPeriodCents,
                startMonth = startMonth,
                budgetAmortized = budgetAmortized,
                updatedAt = nowMs,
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
            }
            db.insertWithOnConflict("installment_plans", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            plan
        }
        reconcileBudgetAfterInstallmentChange(store, targetBookUid, startMonth)
        return savedPlan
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

    fun installmentsForRecords(store: LedgerStore, uids: Collection<String>): Map<String, InstallmentPlan> {
        val distinctUids = uids.filter { it.isNotBlank() }.distinct()
        if (distinctUids.isEmpty()) return emptyMap()
        val db = store.readableDatabase
        if (!hasTable(db, "installment_plans")) return emptyMap()
        val result = HashMap<String, InstallmentPlan>(distinctUids.size)
        for (chunk in distinctUids.chunked(400)) {
            val placeholders = chunk.joinToString(",") { "?" }
            db.rawQuery(
                """SELECT record_uid, book_uid, total_cents, periods, fee_per_period_cents, start_month, budget_amortized, updated_at
                   FROM installment_plans WHERE record_uid IN ($placeholders)""",
                chunk.toTypedArray(),
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    val plan = InstallmentPlan(
                        recordUid = cursor.getString(0),
                        bookUid = if (cursor.isNull(1)) null else cursor.getString(1),
                        totalCents = cursor.getLong(2),
                        periods = cursor.getInt(3),
                        feePerPeriodCents = cursor.getLong(4),
                        startMonth = cursor.getString(5),
                        budgetAmortized = cursor.getInt(6) == 1,
                        updatedAt = cursor.getLong(7),
                    )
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
                      i.start_month, i.budget_amortized, i.updated_at, r.amount, r.occurred_at
               FROM installment_plans i
               JOIN records r ON r.uid = i.record_uid
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE' AND r.amount > 0
                 AND COALESCE(r.exclude_from_budget, 0) = 0
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            arrayOf(bookKey),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val plan = InstallmentPlan(
                    recordUid = cursor.getString(0),
                    bookUid = if (cursor.isNull(1)) null else cursor.getString(1),
                    totalCents = cursor.getLong(2),
                    periods = cursor.getInt(3),
                    feePerPeriodCents = cursor.getLong(4),
                    startMonth = cursor.getString(5),
                    budgetAmortized = cursor.getInt(6) == 1,
                    updatedAt = cursor.getLong(7),
                )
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

    fun pendingCreditReminders(store: LedgerStore, now: ZonedDateTime): List<CreditReminderNotice> {
        val db = store.readableDatabase
        if (!hasTable(db, "credit_card_cycles")) return emptyList()
        val today = now.toLocalDate()
        return db.rawQuery(
            """SELECT c.account_uid, a.name, c.statement_day, c.due_mode, c.due_day, c.remind_days_before, c.last_reminded_due, c.updated_at
               FROM credit_card_cycles c
               JOIN accounts a ON a.uid = c.account_uid
               WHERE a.type = 'LIABILITY' AND c.remind_days_before > 0""",
            null,
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val cycle = CreditCardCycle(
                        accountUid = cursor.getString(0),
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
                        ),
                    )
                }
            }.sortedBy(CreditReminderNotice::at)
        }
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
