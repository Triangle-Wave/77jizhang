package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.Direction
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** Savings and payment plans are separate from ledger income and expenses. */
internal class LedgerPlans(private val store: LedgerStore, private val bookUid: String? = store.activeBookUid()) {
    private val cleanBookUid = store.normalizeBookUid(bookUid)
    data class SavingsSettings(
        val icon: String, val mode: String, val day: Int?, val installment: Long?,
        val targetDate: LocalDate?, val remind: Boolean
    )

    data class DueGoal(val id: Long, val name: String, val date: LocalDate)
    data class BudgetSettings(val carryForward: Boolean, val warnAt80: Boolean, val limits: Map<String, Long>)
    private data class Budget(val month: String, val amount: Long, val carryForward: Boolean, val warnAt80: Boolean)

    companion object {
        val savingsIcons = setOf("pig", "travel", "camera", "gift", "laptop")
        val builtInExpenseCategories = setOf("餐饮", "交通", "购物", "娱乐", "居住", "医疗", "教育", "服饰", "日用", "通讯", "人情", "其他")

        fun createBudgetTable(db: SQLiteDatabase) {
            db.execSQL("CREATE TABLE monthly_budgets(month TEXT PRIMARY KEY NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0))")
        }

        fun addBudgetSettings(db: SQLiteDatabase) {
            db.execSQL("ALTER TABLE monthly_budgets ADD COLUMN carry_forward INTEGER NOT NULL DEFAULT 0 CHECK(carry_forward IN (0,1))")
            db.execSQL("ALTER TABLE monthly_budgets ADD COLUMN warn_at_80 INTEGER NOT NULL DEFAULT 1 CHECK(warn_at_80 IN (0,1))")
            db.execSQL("""CREATE TABLE monthly_budget_category_limits(
                month TEXT NOT NULL REFERENCES monthly_budgets(month) ON DELETE CASCADE,
                category TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
                PRIMARY KEY(month, category))""")
        }

        fun createTables(db: SQLiteDatabase) {
            createBudgetTable(db)
            db.execSQL("CREATE TABLE savings_goals(id INTEGER PRIMARY KEY, name TEXT NOT NULL, target INTEGER NOT NULL CHECK(target > 0))")
            db.execSQL("""CREATE TABLE savings_deposits(id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL REFERENCES savings_goals(id),
                amount INTEGER NOT NULL CHECK(amount > 0), recorded_at INTEGER NOT NULL)""")
            db.execSQL("CREATE INDEX deposits_by_goal ON savings_deposits(goal_id,id)")
        }

        fun addSavingsSettings(db: SQLiteDatabase) {
            db.execSQL("ALTER TABLE savings_goals ADD COLUMN icon TEXT NOT NULL DEFAULT 'pig'")
            db.execSQL("ALTER TABLE savings_goals ADD COLUMN mode TEXT NOT NULL DEFAULT 'FREE'")
            db.execSQL("ALTER TABLE savings_goals ADD COLUMN installment_day INTEGER CHECK(installment_day BETWEEN 1 AND 31)")
            db.execSQL("ALTER TABLE savings_goals ADD COLUMN installment_amount INTEGER CHECK(installment_amount > 0)")
            db.execSQL("ALTER TABLE savings_goals ADD COLUMN target_date TEXT")
            db.execSQL("ALTER TABLE savings_goals ADD COLUMN remind INTEGER NOT NULL DEFAULT 0 CHECK(remind IN (0,1))")
            db.execSQL("ALTER TABLE savings_goals ADD COLUMN notified_date TEXT")
            db.execSQL("ALTER TABLE savings_deposits ADD COLUMN note TEXT NOT NULL DEFAULT ''")
            db.execSQL("ALTER TABLE savings_deposits ADD COLUMN account_uid TEXT")
            db.execSQL("ALTER TABLE savings_deposits ADD COLUMN account_name TEXT")
        }

        fun createWithdrawals(db: SQLiteDatabase) {
            db.execSQL("""CREATE TABLE savings_withdrawals(id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL REFERENCES savings_goals(id),
                amount INTEGER NOT NULL CHECK(amount>0), recorded_at INTEGER NOT NULL, note TEXT NOT NULL,
                account_uid TEXT, account_name TEXT)""")
            db.execSQL("CREATE INDEX withdrawals_by_goal ON savings_withdrawals(goal_id,id)")
        }

    }

    fun overview(month: String, window: LedgerReadView.Window): JSONObject {
        val db = store.readableDatabase
        val budget = budgetForMonth(db, month)?.amount
        val rawBudgetSpent = db.rawQuery(
            """SELECT COALESCE(SUM(r.amount),0) FROM records r WHERE r.state='POSTED' AND r.direction='EXPENSE'
               AND COALESCE(r.exclude_from_budget,0)=0 AND r.occurred_at>=? AND r.occurred_at<?
               AND COALESCE(r.book_uid,'')=? AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
            arrayOf(window.start.toString(), window.end.toString(), cleanBookUid.orEmpty()),
        ).use { it.moveToFirst(); it.getLong(0) }
        val installmentSummary = LedgerInstallments.monthlyAmortizationSummary(store, cleanBookUid, month)
        val budgetSpent = (rawBudgetSpent + installmentSummary.budgetDeltaCents).coerceAtLeast(0L)
        val wishes = LedgerWishes(store).overview(db)
        val paymentEngine = LedgerPayments(store)
        val payments = paymentEngine.month(YearMonth.parse(month))
        val subscriptions = paymentEngine.amortizedSummary(db).toJson()
        val reimbursement = store.reimbursementSummary(cleanBookUid, filterByBook = false)
        val reimbursementJson = JSONObject()
            .put("pendingCount", reimbursement.pendingCount)
            .put("pendingAmountCents", reimbursement.pendingAmountCents)
            .put("settledMonthCount", reimbursement.settledMonthCount)
            .put("settledMonthAmountCents", reimbursement.settledMonthAmountCents)
        val reviewCount = db.rawQuery("""SELECT COUNT(*) FROM records r WHERE state='REVIEW' AND occurred_at>=? AND occurred_at<?
            AND COALESCE(r.book_uid,'')=?
            AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""", arrayOf(window.start.toString(), window.end.toString(), cleanBookUid.orEmpty())).use {
            it.moveToFirst(); it.getLong(0)
        }
        return wishes.put("book", store.databaseName).put("bookUid", cleanBookUid ?: JSONObject.NULL)
            .put("month", month).put("budget", budget ?: JSONObject.NULL)
            .put("budgetSpent", budgetSpent)
            .put(
                "installmentAmortization",
                JSONObject()
                    .put("activeCount", installmentSummary.activeCount)
                    .put("monthDueCents", installmentSummary.monthDueCents)
                    .put("budgetDeltaCents", installmentSummary.budgetDeltaCents),
            )
            .put("payments", payments)
            .put("subscriptions", subscriptions)
            .put("reimbursement", reimbursementJson)
            .put("reviewCount", reviewCount)
    }

    internal fun budgetAmountForMonth(month: String, db: SQLiteDatabase = store.readableDatabase): Long? =
        budgetForMonth(db, month)?.amount

    internal fun budgetConfigForMonth(month: String, db: SQLiteDatabase = store.readableDatabase): Pair<Long, Boolean>? =
        budgetForMonth(db, month)?.let { it.amount to it.warnAt80 }

    internal fun budgetCategoryLimitsForMonth(month: String, db: SQLiteDatabase = store.readableDatabase): Map<String, Long> =
        budgetLimits(db, budgetForMonth(db, month))

    private fun hasOwnBudgetRow(db: SQLiteDatabase, month: String): Boolean {
        val sql = if (cleanBookUid == null) {
            "SELECT 1 FROM monthly_budgets WHERE month=? LIMIT 1"
        } else {
            "SELECT 1 FROM book_monthly_budgets WHERE book_uid=? AND month=? LIMIT 1"
        }
        val args = if (cleanBookUid == null) arrayOf(month) else arrayOf(cleanBookUid, month)
        return db.rawQuery(sql, args).use { it.moveToFirst() }
    }

    private fun fallbackCarryBefore(db: SQLiteDatabase, month: String): Budget? {
        val sql = if (cleanBookUid == null) {
            "SELECT month,amount,carry_forward,warn_at_80 FROM monthly_budgets WHERE month<? ORDER BY month DESC LIMIT 1"
        } else {
            "SELECT month,amount,carry_forward,warn_at_80 FROM book_monthly_budgets WHERE book_uid=? AND month<? ORDER BY month DESC LIMIT 1"
        }
        val args = if (cleanBookUid == null) arrayOf(month) else arrayOf(cleanBookUid, month)
        return db.rawQuery(sql, args).use { row ->
            if (!row.moveToFirst()) return@use null
            Budget(row.getString(0), row.getLong(1), row.getInt(2) == 1, row.getInt(3) == 1)
                .takeIf { it.carryForward }
        }
    }

    private fun budgetForMonth(db: SQLiteDatabase, month: String): Budget? {
        val sql = if (cleanBookUid == null) {
            "SELECT month,amount,carry_forward,warn_at_80 FROM monthly_budgets WHERE month<=? ORDER BY month DESC LIMIT 1"
        } else {
            "SELECT month,amount,carry_forward,warn_at_80 FROM book_monthly_budgets WHERE book_uid=? AND month<=? ORDER BY month DESC LIMIT 1"
        }
        val args = if (cleanBookUid == null) arrayOf(month) else arrayOf(cleanBookUid, month)
        return db.rawQuery(sql, args).use { row ->
            if (!row.moveToFirst()) return@use null
            Budget(row.getString(0), row.getLong(1), row.getInt(2) == 1, row.getInt(3) == 1)
                .takeIf { it.month == month || it.carryForward }
        }
    }

    private fun budgetLimits(db: SQLiteDatabase, budget: Budget?): Map<String, Long> {
        if (budget == null) return emptyMap()
        val sql = if (cleanBookUid == null) {
            "SELECT category,amount FROM monthly_budget_category_limits WHERE month=? ORDER BY rowid"
        } else {
            "SELECT category,amount FROM book_monthly_budget_category_limits WHERE book_uid=? AND month=? ORDER BY rowid"
        }
        val args = if (cleanBookUid == null) arrayOf(budget.month) else arrayOf(cleanBookUid, budget.month)
        return db.rawQuery(sql, args).use { rows ->
            buildMap { while (rows.moveToNext()) put(rows.getString(0), rows.getLong(1)) }
        }
    }

    fun budgetSettings(month: String): JSONObject {
        val read = LedgerReadView(store, cleanBookUid)
        val window = read.window(month)
        val db = store.readableDatabase
        val budget = budgetForMonth(db, month)
        val hasOwnBudget = hasOwnBudgetRow(db, month)
        val inheritedFromMonth = budget?.month?.takeIf { it != month }
        val fallbackCarry = fallbackCarryBefore(db, month)
        val limits = JSONArray()
        for ((name, amount) in budgetLimits(db, budget)) limits.put(JSONObject().put("name", name).put("amount", amount))
        val totals = read.budgetCategoryTotals(window).filter { it.direction == Direction.EXPENSE.name }
        val expenses = JSONArray()
        for (row in totals) expenses.put(JSONObject().put("name", row.name).put("amount", row.amount))
        val settingsMonth = YearMonth.from(
            java.time.Instant.ofEpochMilli(window.start).atZone(java.time.ZoneId.systemDefault()),
        ).toString()
        val settingsInstallment = LedgerInstallments.monthlyAmortizationSummary(store, cleanBookUid, settingsMonth)
        val effectiveSpent = (totals.sumOf { it.amount } + settingsInstallment.budgetDeltaCents).coerceAtLeast(0L)

        val prevMonthStr = YearMonth.parse(settingsMonth).minusMonths(1).toString()
        val prevWindow = read.window(prevMonthStr)
        val prevTotals = read.budgetCategoryTotals(prevWindow).filter { it.direction == Direction.EXPENSE.name }
        val prevExpenses = JSONArray()
        for (row in prevTotals) prevExpenses.put(JSONObject().put("name", row.name).put("amount", row.amount))
        val prevInstallment = LedgerInstallments.monthlyAmortizationSummary(store, cleanBookUid, prevMonthStr)
        val prevEffectiveSpent = (prevTotals.sumOf { it.amount } + prevInstallment.budgetDeltaCents).coerceAtLeast(0L)

        var excludedCount = 0
        var excludedCents = 0L
        db.rawQuery(
            """SELECT COUNT(*), COALESCE(SUM(r.amount), 0) FROM records r
               WHERE r.state='POSTED' AND r.direction='EXPENSE'
                 AND COALESCE(r.exclude_from_budget, 0)=1
                 AND r.occurred_at>=? AND r.occurred_at<?
                 AND COALESCE(r.book_uid, '')=?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
            arrayOf(window.start.toString(), window.end.toString(), cleanBookUid.orEmpty()),
        ).use { c ->
            if (c.moveToFirst()) {
                excludedCount = c.getInt(0)
                excludedCents = c.getLong(1).coerceAtLeast(0L)
            }
        }
        val notificationsAllowed = runCatching { BudgetAlertNotifier.isNotificationAllowed(store.widgetContext()) }.getOrDefault(true)

        return JSONObject().put("amount", budget?.amount ?: JSONObject.NULL)
            .put("carryForward", budget?.carryForward ?: false).put("warnAt80", budget?.warnAt80 ?: true)
            .put("hasOwnBudget", hasOwnBudget)
            .put("inheritedFromMonth", inheritedFromMonth ?: JSONObject.NULL)
            .put("fallbackCarryMonth", fallbackCarry?.month ?: JSONObject.NULL)
            .put("fallbackCarryAmount", fallbackCarry?.amount ?: JSONObject.NULL)
            .put("limits", limits).put("expenses", expenses).put("spent", effectiveSpent)
            .put("prevMonth", prevMonthStr)
            .put("prevSpent", prevEffectiveSpent)
            .put("prevExpenses", prevExpenses)
            .put("excludedCount", excludedCount)
            .put("excludedCents", excludedCents)
            .put("notificationsAllowed", notificationsAllowed)
            .put(
                "installmentAmortization",
                JSONObject()
                    .put("activeCount", settingsInstallment.activeCount)
                    .put("monthDueCents", settingsInstallment.monthDueCents)
                    .put("budgetDeltaCents", settingsInstallment.budgetDeltaCents),
            )
    }

    fun setBudget(month: String, amount: Long, settings: BudgetSettings? = null) {
        LedgerReadView(store, cleanBookUid).window(month)
        if (cleanBookUid != null) requireNotNull(store.getBook(cleanBookUid)) { "账本不存在" }
        val db = store.writableDatabase
        db.beginTransaction()
        try {
            val existing = budgetForMonth(db, month)
            val oldLimits = budgetLimits(db, existing)
            val limits = settings?.limits ?: oldLimits
            require(limits.values.sum() <= amount) { "总预算不能低于分类限额合计" }
            if (settings != null) {
                val available = builtInExpenseCategories +
                    store.customCategories().filter { it.direction == Direction.EXPENSE }.map { it.name }
                require(limits.keys.all { it in available || it in oldLimits }) { "请选择现有的支出分类" }
            }
            val values = ContentValues().apply {
                put("amount", amount)
                put("carry_forward", settings?.carryForward ?: existing?.carryForward ?: false)
                put("warn_at_80", settings?.warnAt80 ?: existing?.warnAt80 ?: true)
            }
            if (cleanBookUid == null) {
                if (db.update("monthly_budgets", values, "month=?", arrayOf(month)) == 0) {
                    db.insertOrThrow("monthly_budgets", null, values.apply { put("month", month) })
                }
                // Saving an inherited month makes its budget independent of its source.
                if (settings != null || existing?.month != month) {
                    db.delete("monthly_budget_category_limits", "month=?", arrayOf(month))
                    for ((name, limit) in limits) {
                        db.insertOrThrow("monthly_budget_category_limits", null, ContentValues().apply {
                            put("month", month); put("category", name); put("amount", limit)
                        })
                    }
                }
            } else {
                if (db.update("book_monthly_budgets", values, "book_uid=? AND month=?", arrayOf(cleanBookUid, month)) == 0) {
                    db.insertOrThrow("book_monthly_budgets", null, values.apply {
                        put("book_uid", cleanBookUid); put("month", month)
                    })
                }
                if (settings != null || existing?.month != month) {
                    db.delete("book_monthly_budget_category_limits", "book_uid=? AND month=?", arrayOf(cleanBookUid, month))
                    for ((name, limit) in limits) {
                        db.insertOrThrow("book_monthly_budget_category_limits", null, ContentValues().apply {
                            put("book_uid", cleanBookUid); put("month", month); put("category", name); put("amount", limit)
                        })
                    }
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(store.widgetContext()) }
        runCatching { BudgetAlertNotifier.reconcileBook(store.widgetContext(), store, cleanBookUid, month) }
    }

    fun clearBudget(month: String, stopCarryForward: Boolean = true) {
        LedgerReadView(store, cleanBookUid).window(month)
        val db = store.writableDatabase
        db.beginTransaction()
        try {
            if (cleanBookUid == null) {
                db.delete("monthly_budget_category_limits", "month=?", arrayOf(month))
                db.delete("monthly_budgets", "month=?", arrayOf(month))
            } else {
                db.delete("book_monthly_budget_category_limits", "book_uid=? AND month=?", arrayOf(cleanBookUid, month))
                db.delete("book_monthly_budgets", "book_uid=? AND month=?", arrayOf(cleanBookUid, month))
            }
            if (stopCarryForward) {
                var guard = 0
                while (guard++ < 24) {
                    val inherited = budgetForMonth(db, month)
                    if (inherited == null || inherited.month >= month || !inherited.carryForward) break
                    val resetValues = ContentValues().apply { put("carry_forward", 0) }
                    if (cleanBookUid == null) {
                        db.update("monthly_budgets", resetValues, "month=?", arrayOf(inherited.month))
                    } else {
                        db.update("book_monthly_budgets", resetValues, "book_uid=? AND month=?", arrayOf(cleanBookUid, inherited.month))
                    }
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(store.widgetContext()) }
        runCatching { BudgetAlertNotifier.reconcileBook(store.widgetContext(), store, cleanBookUid, month) }
    }

    fun saveGoal(id: Long, name: String, target: Long, settings: SavingsSettings) {
        val values = ContentValues().apply {
            put("name", name); put("target", target)
            put("icon", settings.icon); put("mode", settings.mode)
            put("installment_day", settings.day); put("installment_amount", settings.installment)
            put("target_date", settings.targetDate?.toString()); put("remind", settings.remind)
        }
        val db = store.writableDatabase
        values.put("updated_at", System.currentTimeMillis())
        if (id == 0L) db.insertOrThrow("wishes", null, values.apply {
            put("uid", UUID.randomUUID().toString()); put("created_at", getAsLong("updated_at"))
        })
        else if (db.update("wishes", values, "id=? AND status='ACTIVE'", arrayOf(id.toString())) != 1)
            throw WishConflict("心愿不存在或已归档")
    }

    fun pendingSavingsReminders(today: LocalDate): List<DueGoal> =
        store.readableDatabase.rawQuery("""SELECT id,name,target_date FROM wishes
            WHERE status='ACTIVE' AND saved_cents<target AND remind=1 AND target_date>=? AND target_date IS NOT notified_date
            ORDER BY target_date,id""", arrayOf(today.toString())).use {
            buildList { while (it.moveToNext()) add(DueGoal(it.getLong(0), it.getString(1), LocalDate.parse(it.getString(2)))) }
        }

    fun recordSavingsReminder(goal: DueGoal) {
        store.writableDatabase.update("wishes", ContentValues().apply { put("notified_date", goal.date.toString()) },
            "id=? AND target_date=?", arrayOf(goal.id.toString(), goal.date.toString()))
    }
}
