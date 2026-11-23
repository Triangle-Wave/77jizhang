package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import java.util.UUID

internal class LedgerPayments(private val store: LedgerStore) {
    data class Rule(
        val id: Long, val name: String, val amount: Long, val kind: String, val repeat: Boolean,
        val starts: LocalDate, val day: Int, val remindDays: Int?, val remindAt: LocalTime,
        val autoRecord: Boolean, val accountId: Long,
        val cycle: String = if (repeat) "MONTHLY" else "ONCE",
        val planDirection: String = "EXPENSE",
    ) {
        fun occurrencesInMonth(month: YearMonth): List<Occurrence> =
            occurrencesForRuleInMonth(this, month).map { due ->
                val periodKey = if (cycle == "WEEKLY") due.toString() else month.toString()
                Occurrence(this, month, due, periodKey)
            }

        fun occurrence(month: YearMonth): Occurrence? = occurrencesInMonth(month).firstOrNull()
    }
    data class Occurrence(val rule: Rule, val month: YearMonth, val due: LocalDate, val periodKey: String = month.toString())
    data class Reminder(val occurrence: Occurrence, val at: LocalDateTime)
    data class AmortizedSummary(
        val monthlyExpenseCents: Long,
        val dailyExpenseCents: Long,
        val monthlyIncomeCents: Long,
        val recurringExpenseCount: Int,
        val recurringIncomeCount: Int,
    ) {
        fun toJson(): JSONObject = JSONObject()
            .put("monthlyExpenseCents", monthlyExpenseCents)
            .put("dailyExpenseCents", dailyExpenseCents)
            .put("monthlyIncomeCents", monthlyIncomeCents)
            .put("recurringExpenseCount", recurringExpenseCount)
            .put("recurringIncomeCount", recurringIncomeCount)
    }

    companion object {
        val kinds = setOf("other", "rent", "utilities", "phone", "internet", "mortgage", "subscription", "membership", "salary")
        val cycles = setOf("ONCE", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY")
        val directions = setOf("EXPENSE", "INCOME")

        fun occurrencesForRuleInMonth(rule: Rule, month: YearMonth): List<LocalDate> {
            val first = YearMonth.from(rule.starts)
            if (month < first) return emptyList()
            return when (rule.cycle) {
                "ONCE" -> if (month == first) listOf(rule.starts) else emptyList()
                "WEEKLY" -> {
                    var d = maxOf(month.atDay(1), rule.starts)
                    val offset = ChronoUnit.DAYS.between(rule.starts, d)
                    val rem = ((offset % 7L) + 7L) % 7L
                    if (rem != 0L) d = d.plusDays(7L - rem)
                    val out = mutableListOf<LocalDate>()
                    while (YearMonth.from(d) == month) {
                        out.add(d)
                        d = d.plusDays(7L)
                    }
                    out
                }
                "MONTHLY" -> listOf(month.atDay(minOf(rule.day, month.lengthOfMonth())))
                "QUARTERLY" -> {
                    val monthsDiff = ChronoUnit.MONTHS.between(first, month)
                    if (monthsDiff % 3L == 0L) listOf(month.atDay(minOf(rule.day, month.lengthOfMonth()))) else emptyList()
                }
                "YEARLY" -> {
                    if (month.monthValue == first.monthValue) listOf(month.atDay(minOf(rule.day, month.lengthOfMonth()))) else emptyList()
                }
                else -> emptyList()
            }
        }

        fun computeAmortizedSummary(rules: List<Rule>): AmortizedSummary {
            var monthlyExp = 0L
            var monthlyInc = 0L
            var expCount = 0
            var incCount = 0
            for (r in rules) {
                if (r.cycle == "ONCE") continue
                val equiv = when (r.cycle) {
                    "WEEKLY" -> Math.round((r.amount.toDouble() * 52.0) / 12.0)
                    "MONTHLY" -> r.amount
                    "QUARTERLY" -> Math.round(r.amount.toDouble() / 3.0)
                    "YEARLY" -> Math.round(r.amount.toDouble() / 12.0)
                    else -> continue
                }
                if (r.planDirection == "INCOME") {
                    monthlyInc = Math.addExact(monthlyInc, equiv)
                    incCount++
                } else {
                    monthlyExp = Math.addExact(monthlyExp, equiv)
                    expCount++
                }
            }
            val dailyExp = Math.round(monthlyExp.toDouble() / 30.0)
            return AmortizedSummary(monthlyExp, dailyExp, monthlyInc, expCount, incCount)
        }

        fun billCategoryFor(kind: String, planDirection: String): String =
            if (planDirection == "INCOME") {
                if (kind == "salary") "工资" else "其他收入"
            } else {
                when (kind) {
                    "rent", "utilities", "mortgage" -> "居住"
                    "phone", "internet" -> "通讯"
                    "subscription", "membership" -> "娱乐"
                    else -> "其他"
                }
            }

        fun createTables(db: SQLiteDatabase) {
            db.execSQL("""CREATE TABLE payment_plans(
                id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, name TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
                kind TEXT NOT NULL DEFAULT 'other', repeat_monthly INTEGER NOT NULL DEFAULT 0 CHECK(repeat_monthly IN (0,1)),
                cycle TEXT NOT NULL DEFAULT 'MONTHLY', plan_direction TEXT NOT NULL DEFAULT 'EXPENSE',
                due_date TEXT NOT NULL, day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 31),
                remind_days INTEGER CHECK(remind_days BETWEEN 0 AND 30), remind_at TEXT NOT NULL DEFAULT '09:00',
                auto_record INTEGER NOT NULL DEFAULT 0 CHECK(auto_record IN (0,1)), account_uid TEXT)""")
            db.execSQL("""CREATE TABLE payment_occurrences(
                plan_id INTEGER NOT NULL REFERENCES payment_plans(id), period TEXT NOT NULL,
                due_date TEXT NOT NULL, name TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), kind TEXT NOT NULL,
                plan_direction TEXT NOT NULL DEFAULT 'EXPENSE',
                paid_at INTEGER, paid_amount INTEGER CHECK(paid_amount>0), record_uid TEXT, account_uid TEXT, account_name TEXT,
                reminded_for TEXT, PRIMARY KEY(plan_id,period), CHECK((paid_at IS NULL) = (paid_amount IS NULL)))""")
            db.execSQL("CREATE INDEX payment_occurrences_by_period ON payment_occurrences(period)")
        }

        fun migrateV10(db: SQLiteDatabase) {
            db.execSQL("ALTER TABLE payment_plans RENAME TO payment_plans_v10")
            createTables(db)
            db.execSQL("""INSERT INTO payment_plans(id,uid,name,amount,due_date,day)
                SELECT id,${PlanIdentity.SQL_UUID},name,amount,due_date,CAST(substr(due_date,9,2) AS INTEGER) FROM payment_plans_v10""")
            db.execSQL("""INSERT INTO payment_occurrences(plan_id,period,due_date,name,amount,kind,paid_at,paid_amount)
                SELECT id,substr(due_date,1,7),due_date,name,amount,'other',paid_at,CASE WHEN paid_at IS NOT NULL THEN amount END
                FROM payment_plans_v10""")
            db.execSQL("DROP TABLE payment_plans_v10")
        }

        fun migrateV11(db: SQLiteDatabase) {
            db.execSQL("ALTER TABLE payment_occurrences RENAME TO payment_occurrences_v11")
            db.execSQL("DROP INDEX payment_occurrences_by_period")
            db.execSQL("ALTER TABLE payment_plans RENAME TO payment_plans_v11")
            createTables(db)
            db.execSQL("""INSERT INTO payment_plans(id,uid,name,amount,kind,repeat_monthly,due_date,day,remind_days,remind_at,auto_record,account_uid)
                SELECT p.id,${PlanIdentity.SQL_UUID},p.name,p.amount,p.kind,p.repeat_monthly,p.due_date,p.day,p.remind_days,p.remind_at,p.auto_record,a.uid
                FROM payment_plans_v11 p LEFT JOIN accounts a ON a.id=p.account_id AND a.type='ASSET'""")
            db.execSQL("""INSERT INTO payment_occurrences(plan_id,period,due_date,name,amount,kind,paid_at,paid_amount,record_uid,account_name,reminded_for)
                SELECT plan_id,period,due_date,name,amount,kind,paid_at,paid_amount,record_uid,account_name,reminded_for
                FROM payment_occurrences_v11""")
            db.execSQL("DROP TABLE payment_occurrences_v11")
            db.execSQL("DROP TABLE payment_plans_v11")
        }
    }

    private fun rules(db: SQLiteDatabase, id: Long? = null): List<Rule> = db.rawQuery("""SELECT p.id,p.name,p.amount,p.kind,p.repeat_monthly,
        p.due_date,p.day,p.remind_days,p.remind_at,p.auto_record,CASE WHEN p.account_uid IS NULL THEN 0 ELSE COALESCE(a.id,-1) END,
        COALESCE(p.cycle,CASE WHEN p.repeat_monthly=1 THEN 'MONTHLY' ELSE 'ONCE' END),COALESCE(p.plan_direction,'EXPENSE')
        FROM payment_plans p LEFT JOIN accounts a ON a.uid=p.account_uid AND a.type='ASSET' WHERE p.deleted_at IS NULL""" +
        if (id == null) "" else " AND p.id=?", id?.let { arrayOf(it.toString()) }).use {
        buildList {
            while (it.moveToNext()) add(Rule(it.getLong(0), it.getString(1), it.getLong(2), it.getString(3), it.getInt(4)==1,
                LocalDate.parse(it.getString(5)), it.getInt(6), if (it.isNull(7)) null else it.getInt(7),
                LocalTime.parse(it.getString(8)), it.getInt(9)==1, it.getLong(10), it.getString(11), it.getString(12)))
        }
    }

    fun amortizedSummary(db: SQLiteDatabase = store.readableDatabase): AmortizedSummary =
        computeAmortizedSummary(rules(db))

    fun month(month: YearMonth): JSONArray {
        val db = store.readableDatabase
        val paid = db.rawQuery("""SELECT o.plan_id,o.period,o.due_date,o.name,o.amount,o.kind,o.paid_at,o.paid_amount,o.record_uid,o.account_name,
            COALESCE(o.plan_direction,'EXPENSE'),COALESCE(p.cycle,CASE WHEN p.repeat_monthly=1 THEN 'MONTHLY' ELSE 'ONCE' END)
            FROM payment_occurrences o LEFT JOIN payment_plans p ON p.id=o.plan_id
            WHERE (o.period=? OR o.period LIKE ?) AND o.paid_at IS NOT NULL ORDER BY o.due_date,o.plan_id""",
            arrayOf(month.toString(), "${month}-%")).use {
            buildList {
                while (it.moveToNext()) add(JSONObject().put("id", it.getLong(0)).put("periodKey", it.getString(1))
                    .put("due", it.getString(2))
                    .put("name", it.getString(3)).put("amount", it.getLong(4)).put("kind", it.getString(5)).put("paid", true)
                    .put("paidAt", it.getLong(6)).put("paidAmount", it.getLong(7)).put("recorded", !it.isNull(8))
                    .put("accountName", it.getString(9) ?: JSONObject.NULL)
                    .put("planDirection", it.getString(10)).put("cycle", it.getString(11)))
            }
        }
        val paidKeys = paid.mapTo(hashSetOf()) { "${it.getLong("id")}:${it.getString("periodKey")}" }
        val waiting = rules(db).flatMap { it.occurrencesInMonth(month) }
            .filter { "${it.rule.id}:${it.periodKey}" !in paidKeys }
            .sortedWith(compareBy({ it.due }, { it.rule.id }))
        return JSONArray().apply {
            for (period in waiting) {
                val r = period.rule
                put(JSONObject().put("id", r.id).put("periodKey", period.periodKey)
                    .put("due", period.due.toString()).put("name", r.name)
                    .put("amount", r.amount).put("kind", r.kind).put("paid", false).put("repeat", r.repeat)
                    .put("cycle", r.cycle).put("planDirection", r.planDirection)
                    .put("starts", r.starts.toString()).put("day", r.day).put("remindDays", r.remindDays ?: JSONObject.NULL)
                    .put("remindAt", r.remindAt.toString()).put("autoRecord", r.autoRecord).put("accountId", r.accountId))
            }
            paid.forEach { put(it) }
        }
    }

    fun save(rule: Rule) {
        require(rule.kind in kinds) { "缴费分类无效" }
        require(rule.cycle in cycles && (rule.cycle != "ONCE") == rule.repeat) { "计划周期设置无效" }
        require(rule.planDirection in directions) { "计划收支方向无效" }
        val db = store.writableDatabase
        db.beginTransaction()
        try {
            val accountUid = if (rule.accountId != 0L) asset(rule.accountId).uid else null
            val values = ContentValues().apply {
                put("name", rule.name); put("amount", rule.amount); put("kind", rule.kind)
                put("repeat_monthly", rule.repeat); put("cycle", rule.cycle); put("plan_direction", rule.planDirection)
                put("due_date", rule.starts.toString())
                put("day", rule.day); put("remind_days", rule.remindDays); put("remind_at", rule.remindAt.toString())
                put("auto_record", rule.autoRecord); put("account_uid", accountUid)
                put("updated_at", System.currentTimeMillis())
            }
            val id = if (rule.id == 0L) db.insertOrThrow("payment_plans", null, values.apply {
                put("uid", UUID.randomUUID().toString())
            }) else {
                require(db.update("payment_plans", values, "id=?", arrayOf(rule.id.toString()))==1) { "缴费计划不存在" }
                rule.id
            }
            val first = requireNotNull(rule.copy(id=id).occurrence(YearMonth.from(rule.starts)))
            db.insertWithOnConflict("payment_occurrences", null, snapshot(first), SQLiteDatabase.CONFLICT_IGNORE)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    private fun asset(id: Long): LedgerAccount {
        val account = requireNotNull(store.getAccount(id)) { "所选资产已不存在，请重新选择" }
        require(account.type==AccountType.ASSET) { "请选择资产账户" }
        return account
    }

    private fun snapshot(period: Occurrence) = ContentValues().apply {
        put("plan_id", period.rule.id); put("period", period.periodKey); put("due_date", period.due.toString())
        put("name", period.rule.name); put("amount", period.rule.amount); put("kind", period.rule.kind)
        put("plan_direction", period.rule.planDirection)
    }

    private fun state(db: SQLiteDatabase, period: Occurrence): Pair<Boolean, String?> =
        db.query("payment_occurrences", arrayOf("paid_at","reminded_for"), "plan_id=? AND period=?",
            arrayOf(period.rule.id.toString(), period.periodKey), null, null, null).use {
            if (it.moveToFirst()) !it.isNull(0) to it.getString(1) else false to null
        }

    fun confirm(id: Long, month: YearMonth, amount: Long, record: Boolean, accountId: Long) =
        confirm(id, month.toString(), amount, record, accountId)

    fun confirm(id: Long, periodKey: String, amount: Long, record: Boolean, accountId: Long) {
        val targetMonth = if (periodKey.length == 7) YearMonth.parse(periodKey) else YearMonth.from(LocalDate.parse(periodKey))
        val db = store.writableDatabase
        db.beginTransaction()
        try {
            val r = requireNotNull(rules(db, id).singleOrNull()) { "缴费计划不存在" }
            val period = requireNotNull(r.occurrencesInMonth(targetMonth).firstOrNull { it.periodKey == periodKey }) { "此期已变更，请刷新后重试" }
            val (paid, remindedFor) = state(db, period)
            require(!paid) { "本期已缴，请勿重复确认" }
            val now = System.currentTimeMillis()
            val isIncome = r.planDirection == "INCOME"
            val linkedAccount = if (record && accountId != 0L) asset(accountId).also {
                val nextCents = if (isIncome) {
                    require(it.amountCents + amount <= Money.MAX_CENTS) { "资产余额超出上限" }
                    it.amountCents + amount
                } else {
                    require(it.amountCents >= amount) { "资产余额不足" }
                    it.amountCents - amount
                }
                store.saveAccount(it.copy(amountCents = nextCents))
            } else null
            val bill = if (record) {
                val category = billCategoryFor(r.kind, r.planDirection)
                val direction = if (isIncome) Direction.INCOME else Direction.EXPENSE
                val note = (if (isIncome) "固定入账 · " else "缴费计划 · ") + period.due
                store.saveEdited(LedgerRecord(capture=Capture(Source.MANUAL, "payment-plan", "", now),
                    bill=ParsedBill(amount, direction, r.name, category, now, null, true, "", timeExplicit=true),
                    state=RecordState.POSTED, note=note))
            } else null
            db.replaceOrThrow("payment_occurrences", null, snapshot(period).apply {
                put("paid_at", now); put("paid_amount", amount); put("record_uid", bill?.uid)
                put("account_uid", linkedAccount?.uid); put("account_name", linkedAccount?.name); put("reminded_for", remindedFor)
            })
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    fun nextReminders(today: LocalDate): List<Reminder> {
        val db = store.readableDatabase
        return rules(db).mapNotNull { r ->
            val lead = r.remindDays ?: return@mapNotNull null
            var period = maxOf(YearMonth.from(today), YearMonth.from(r.starts))
            val limit = minOf(YearMonth.of(2100, 12), period.plusMonths(24))
            while (period <= limit) {
                for (entry in r.occurrencesInMonth(period)) {
                    val at = entry.due.minusDays(lead.toLong()).atTime(r.remindAt)
                    val (paid, reminded) = state(db, entry)
                    if (!paid && entry.due >= today && reminded != at.toString()) return@mapNotNull Reminder(entry, at)
                }
                if (!r.repeat) break
                period = period.plusMonths(1)
            }
            null
        }
    }

    fun recordReminder(reminder: Reminder) {
        store.writableDatabase.replaceOrThrow("payment_occurrences", null, snapshot(reminder.occurrence).apply {
            put("reminded_for", reminder.at.toString())
        })
    }
}
