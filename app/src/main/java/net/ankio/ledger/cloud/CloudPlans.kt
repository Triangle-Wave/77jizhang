package net.ankio.ledger.cloud

import android.content.ContentValues
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.CreditCardCycle
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.InstallmentPlan
import net.ankio.ledger.core.Money
import net.ankio.ledger.data.AccountSnapshot
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.CustomSubcategoryRow
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerInstallments
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.MilestoneVaultStore
import net.ankio.ledger.data.SubcategoryCatalog
import org.json.JSONObject
import java.security.MessageDigest
import java.time.YearMonth
import java.util.Locale
import java.util.UUID

internal object CloudPlans {
    const val GOAL = "savings_goal"
    const val MOVEMENT = "savings_movement"
    const val PAYMENT = "payment_plan"
    const val PAID = "payment_paid"
    const val ACCOUNT_SNAPSHOT = "account_snapshot"
    const val LEDGER_BOOK = "ledger_book"
    const val MERCHANT_RULE = "merchant_rule"
    const val MONTHLY_BUDGET = "monthly_budget"
    const val INSTALLMENT_PLAN = "installment_plan"
    const val INSTALLMENT_LINK = "installment_link"
    const val CREDIT_CARD_CYCLE = "credit_card_cycle"
    const val USER_MILESTONE = "user_milestone"
    const val SUBCATEGORY = "subcategory"

    private val shaHexPattern = Regex("^[0-9a-f]{32,64}$")
    private val monthPattern = Regex("^[0-9]{4}-(0[1-9]|1[0-2])$")
    private val lowerUuidPattern = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

    internal data class MerchantRulePayload(
        val key: String,
        val merchantKey: String,
        val merchantName: String,
        val category: String,
        val updatedAt: Long,
        val matchMode: String = "EXACT",
        val targetBookUid: String = "",
        val autoTag: String = "",
        val autoReimburse: Boolean = false,
        val minAmountCents: Long = 0L,
        val afterHour: Int = -1,
        val subCategory: String = "",
    )

    internal data class MonthlyBudgetPayload(
        val key: String,
        val bookUid: String,
        val month: String,
        val amountCents: Long,
        val carryForward: Boolean,
        val warnAt80: Boolean,
        val limits: Map<String, Long>,
    )

    fun ruleKey(merchantKey: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(merchantKey.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
            .take(32)

    fun subcategoryKey(direction: Direction, parentCategory: String, name: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest("${direction.name}\u0000$parentCategory\u0000$name".toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
            .take(32)

    fun budgetKey(bookUid: String?, month: String): String =
        "${bookUid?.takeIf { it.isNotBlank() } ?: "default"}:$month"

    private const val GOALS = """SELECT uid,name,target,icon,mode,installment_day,installment_amount,target_date,remind,
        status,is_pinned,sort_order,saved_cents,created_at,updated_at,fulfilled_at,actual_spend_cents,memorial_photo_key,
        fulfillment_bill_uid,terminated_at,terminated_saved_cents,transfer_to_wish_id FROM wishes"""
    private const val PAYMENTS = """SELECT uid,name,amount,kind,repeat_monthly,due_date,day,remind_days,remind_at,auto_record,account_uid,updated_at,deleted_at,
        COALESCE(cycle,CASE WHEN repeat_monthly=1 THEN 'MONTHLY' ELSE 'ONCE' END),COALESCE(plan_direction,'EXPENSE'),
        COALESCE(auto_mode,CASE WHEN auto_record=1 THEN 'CONFIRM_BANNER' ELSE 'MANUAL' END),
        COALESCE(holiday_shift,'NONE'),COALESCE(auto_enabled_date,''),book_uid
        FROM payment_plans"""
    private const val BOOKS = """SELECT uid,name,icon,sort_order,created_at,updated_at,total_budget_cents FROM ledger_books WHERE deleted_at IS NULL
        ORDER BY sort_order ASC, created_at ASC, uid ASC"""

    fun owner(item: CloudItem): String? = when (item.kind) {
        MOVEMENT -> "$GOAL:${requireNotNull(item.data).getString("goalUid")}"
        PAID -> "$PAYMENT:${item.key.substringBefore(':')}"
        else -> null
    }

    fun settings(store: LedgerStore, action: String, id: Long): CloudItem {
        val payment = action == "paid"
        return store.readableDatabase.rawQuery(
            (if (payment) PAYMENTS else GOALS) + " WHERE id=?", arrayOf(id.toString())
        ).use {
            require(it.moveToFirst()) { if (payment) "缴费计划不存在" else "心愿不存在" }
            if (payment) payment(it) else goal(it)
        }
    }

    fun addSnapshot(db: SQLiteDatabase, items: MutableMap<String, CloudItem>) {
        if (!db.isReadOnly) net.ankio.ledger.data.DirectionFiveStore.ensurePaymentPlanColumns(db)
        fun scan(sql: String, decode: (Cursor) -> CloudItem) {
            db.rawQuery(sql, null).use { c ->
                while (c.moveToNext()) decode(c).let { items[it.id] = it }
            }
        }
        scan(GOALS, ::goal)
        scan(PAYMENTS, ::payment)
        scan("""SELECT m.uid,g.uid,m.amount_cents,m.created_at,m.note,m.deposit_account_id,m.account_name,
            m.record_type,m.related_wish_id,m.updated_at,m.deleted_at FROM wish_records m JOIN wishes g ON g.id=m.wish_id""") { c ->
            CloudItem(MOVEMENT, c.getString(0), JSONObject().put("goalUid", c.getString(1))
                .put("amount", c.getLong(2)).put("at", c.getLong(3)).put("note", c.getString(4))
                .put("accountUid", c.text(5)).put("accountName", c.text(6)).put("recordType", c.getString(7))
                .put("relatedWishUid", c.text(8)).put("updatedAt", c.getLong(9)).put("deletedAt", c.number(10)))
        }
        scan("""SELECT p.uid,o.period,o.due_date,o.name,o.amount,o.kind,o.paid_at,o.paid_amount,o.record_uid,o.account_uid,o.account_name,
            COALESCE(o.plan_direction,'EXPENSE')
            FROM payment_occurrences o JOIN payment_plans p ON p.id=o.plan_id WHERE o.paid_at IS NOT NULL""") { c ->
            CloudItem(PAID, "${c.getString(0)}:${c.getString(1)}", JSONObject().put("due", c.getString(2))
                .put("name", c.getString(3)).put("amount", c.getLong(4)).put("kind", c.getString(5))
                .put("paidAt", c.getLong(6)).put("paidAmount", c.getLong(7)).put("recordUid", c.text(8))
                .put("accountUid", c.text(9)).put("accountName", c.text(10))
                .put("planDirection", c.getString(11)))
        }
        scan("""SELECT uid,account_uid,account_name,account_kind,account_type,previous_cents,amount_cents,
            description,event_type,batch_uid,recorded_at FROM account_snapshots ORDER BY recorded_at ASC, id ASC""") { c ->
            CloudItem(ACCOUNT_SNAPSHOT, c.getString(0), JSONObject().put("uid", c.getString(0))
                .put("accountUid", c.getString(1)).put("accountName", c.getString(2))
                .put("accountKind", c.getString(3)).put("accountType", c.getString(4))
                .put("previousCents", c.number(5)).put("amountCents", c.getLong(6))
                .put("description", c.getString(7)).put("eventType", c.getString(8))
                .put("batchUid", c.text(9)).put("recordedAt", c.getLong(10)))
        }
        scan(BOOKS) { c ->
            val uid = c.getString(0)
            val json = JSONObject().put("uid", uid)
                .put("name", c.getString(1))
                .put("icon", c.getString(2))
                .put("sortOrder", c.getInt(3))
                .put("createdAt", c.getLong(4))
                .put("updatedAt", c.getLong(5))
            if (!c.isNull(6)) json.put("totalBudgetCents", c.getLong(6))
            CloudItem(LEDGER_BOOK, uid, json)
        }
        scan(
            """SELECT merchant_key,category,merchant_name,updated_at,
                      COALESCE(match_mode,'EXACT'),COALESCE(target_book_uid,''),COALESCE(auto_tag,''),
                      COALESCE(auto_reimburse,0),COALESCE(min_amount_cents,0),COALESCE(after_hour,-1),
                      COALESCE(sub_category,'')
               FROM wechat_merchant_categories
               ORDER BY merchant_key ASC""",
        ) { c ->
            val merchantKey = c.getString(0)
            val category = c.getString(1).trim().take(40)
            val merchantName = c.getString(2).take(80)
            val updatedAt = c.getLong(3).coerceIn(0L, 4102444800000L)
            val matchMode = c.getString(4).takeIf { it in setOf("EXACT", "CONTAINS") } ?: "EXACT"
            val targetBookUid = c.getString(5).trim().lowercase(Locale.ROOT).takeIf { lowerUuidPattern.matches(it) }.orEmpty()
            val autoTag = c.getString(6).trim().take(24)
            val autoReimburse = c.getInt(7) == 1
            val minAmountCents = c.getLong(8).coerceIn(0L, Money.MAX_CENTS)
            val afterHour = c.getInt(9).coerceIn(-1, 23)
            val subCategory = SubcategoryCatalog.sanitizeOptional(c.getString(10))
            val key = ruleKey(merchantKey)
            val json = JSONObject()
                .put("merchantKey", merchantKey.take(128))
                .put("merchantName", merchantName)
                .put("category", category)
                .put("updatedAt", updatedAt)
            if (matchMode != "EXACT") json.put("matchMode", matchMode)
            if (targetBookUid.isNotEmpty()) json.put("targetBookUid", targetBookUid)
            if (autoTag.isNotEmpty()) json.put("autoTag", autoTag)
            if (autoReimburse) json.put("autoReimburse", true)
            if (minAmountCents > 0L) json.put("minAmountCents", minAmountCents)
            if (afterHour in 0..23) json.put("afterHour", afterHour)
            if (subCategory.isNotEmpty()) json.put("subCategory", subCategory)
            CloudItem(MERCHANT_RULE, key, json)
        }
        scan(
            """SELECT direction,parent_category,name,sort_order,is_hidden,updated_at
               FROM custom_subcategories
               ORDER BY direction ASC, parent_category ASC, sort_order ASC, name ASC""",
        ) { c ->
            val direction = Direction.valueOf(c.getString(0))
            val parentCategory = c.getString(1).trim().take(40)
            val subName = c.getString(2).trim().take(40)
            val sortOrder = c.getInt(3).coerceAtLeast(0)
            val isHidden = c.getInt(4) == 1
            val updatedAt = c.getLong(5).coerceIn(0L, 4102444800000L)
            CloudItem(
                SUBCATEGORY,
                subcategoryKey(direction, parentCategory, subName),
                JSONObject()
                    .put("direction", direction.name)
                    .put("parentCategory", parentCategory)
                    .put("name", subName)
                    .put("sortOrder", sortOrder)
                    .put("isHidden", isHidden)
                    .put("updatedAt", updatedAt),
            )
        }
        val defaultLimitsByMonth = linkedMapOf<String, LinkedHashMap<String, Long>>()
        db.rawQuery(
            "SELECT month,category,amount FROM monthly_budget_category_limits ORDER BY month ASC, category ASC",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val month = c.getString(0)
                val cat = c.getString(1).trim().take(40)
                val amount = c.getLong(2)
                if (cat.isNotEmpty() && amount in 1L..Money.MAX_CENTS) {
                    defaultLimitsByMonth.getOrPut(month) { linkedMapOf() }[cat] = amount
                }
            }
        }
        scan("SELECT month,amount,carry_forward,warn_at_80 FROM monthly_budgets ORDER BY month ASC") { c ->
            val month = c.getString(0)
            val limitsJson = JSONObject()
            for ((cat, limitAmount) in defaultLimitsByMonth[month].orEmpty()) {
                limitsJson.put(cat, limitAmount)
            }
            CloudItem(
                MONTHLY_BUDGET,
                budgetKey(null, month),
                JSONObject()
                    .put("bookUid", "")
                    .put("month", month)
                    .put("amountCents", c.getLong(1))
                    .put("carryForward", c.getInt(2) == 1)
                    .put("warnAt80", c.getInt(3) == 1)
                    .put("limits", limitsJson),
            )
        }
        val bookLimitsByKey = linkedMapOf<String, LinkedHashMap<String, Long>>()
        db.rawQuery(
            """SELECT l.book_uid,l.month,l.category,l.amount
               FROM book_monthly_budget_category_limits l
               JOIN ledger_books b ON b.uid=l.book_uid
               WHERE b.deleted_at IS NULL
               ORDER BY l.book_uid ASC, l.month ASC, l.category ASC""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val bk = budgetKey(c.getString(0), c.getString(1))
                val cat = c.getString(2).trim().take(40)
                val amount = c.getLong(3)
                if (cat.isNotEmpty() && amount in 1L..Money.MAX_CENTS) {
                    bookLimitsByKey.getOrPut(bk) { linkedMapOf() }[cat] = amount
                }
            }
        }
        scan(
            """SELECT bm.book_uid,bm.month,bm.amount,bm.carry_forward,bm.warn_at_80
               FROM book_monthly_budgets bm
               JOIN ledger_books b ON b.uid=bm.book_uid
               WHERE b.deleted_at IS NULL
               ORDER BY bm.book_uid ASC, bm.month ASC""",
        ) { c ->
            val bUid = c.getString(0)
            val month = c.getString(1)
            val key = budgetKey(bUid, month)
            val limitsJson = JSONObject()
            for ((cat, limitAmount) in bookLimitsByKey[key].orEmpty()) {
                limitsJson.put(cat, limitAmount)
            }
            CloudItem(
                MONTHLY_BUDGET,
                key,
                JSONObject()
                    .put("bookUid", bUid)
                    .put("month", month)
                    .put("amountCents", c.getLong(2))
                    .put("carryForward", c.getInt(3) == 1)
                    .put("warnAt80", c.getInt(4) == 1)
                    .put("limits", limitsJson),
            )
        }
        val hasInstallmentTable = db.rawQuery(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='installment_plans'",
            null,
        ).use { it.moveToFirst() }
        if (hasInstallmentTable) {
            db.rawQuery(
                """SELECT record_uid,COALESCE(book_uid,''),total_cents,periods,fee_per_period_cents,
                          start_month,budget_amortized,updated_at,
                          paid_periods,interest_mode,annual_rate_bps,settled,settlement_fee_cents,settled_at
                   FROM installment_plans ORDER BY record_uid ASC""",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val recUid = c.getString(0).trim().lowercase(Locale.ROOT)
                    if (!lowerUuidPattern.matches(recUid)) continue
                    val rawBook = c.getString(1).trim().lowercase(Locale.ROOT)
                    val bookUid = if (lowerUuidPattern.matches(rawBook)) rawBook else ""
                    val totalCents = c.getLong(2)
                    val periods = c.getInt(3)
                    val fee = c.getLong(4)
                    val startMonth = c.getString(5)
                    val amortized = c.getInt(6) == 1
                    val updatedAt = c.getLong(7).coerceIn(0L, 4102444800000L)
                    if (totalCents !in 1L..Money.MAX_CENTS || periods !in 2..60 || fee !in 0L..10_000_000L || !monthPattern.matches(startMonth)) {
                        continue
                    }
                    val paidPeriods = c.getInt(8).coerceIn(-1, periods)
                    val interestMode = c.getString(9).takeIf { it in InstallmentPlan.ANNUAL_MODES } ?: InstallmentPlan.NONE
                    val annualRateBps = c.getInt(10).coerceIn(0, 10_000)
                    val settled = c.getInt(11) == 1 && !c.isNull(13) && c.getLong(13) > 0L
                    val settlementFee = c.getLong(12).coerceIn(0L, Money.MAX_CENTS)
                    val settledAt = if (settled) c.getLong(13) else 0L
                    val item = CloudItem(
                        INSTALLMENT_PLAN,
                        recUid,
                        JSONObject()
                            .put("recordUid", recUid)
                            .put("bookUid", bookUid)
                            .put("totalCents", totalCents)
                            .put("periods", periods)
                            .put("feePerPeriodCents", fee)
                            .put("startMonth", startMonth)
                            .put("budgetAmortized", amortized)
                            .put("updatedAt", updatedAt)
                            .put("paidPeriods", paidPeriods)
                            .put("interestMode", interestMode)
                            .put("annualRateBps", annualRateBps)
                            .put("settled", settled)
                            .put("settlementFeeCents", settlementFee)
                            .put("settledAt", if (settledAt > 0L) settledAt else JSONObject.NULL),
                    )
                    items[item.id] = item
                }
            }
        }
        val hasLinkTable = db.rawQuery(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='installment_card_links'",
            null,
        ).use { it.moveToFirst() }
        if (hasLinkTable) {
            db.rawQuery(
                "SELECT record_uid,account_uid,updated_at FROM installment_card_links ORDER BY record_uid ASC",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val recUid = c.getString(0).trim().lowercase(Locale.ROOT)
                    val accUid = c.getString(1).trim().lowercase(Locale.ROOT)
                    if (!lowerUuidPattern.matches(recUid) || !lowerUuidPattern.matches(accUid)) continue
                    val updatedAt = c.getLong(2).coerceIn(0L, 4102444800000L)
                    val item = CloudItem(
                        INSTALLMENT_LINK,
                        recUid,
                        JSONObject()
                            .put("recordUid", recUid)
                            .put("accountUid", accUid)
                            .put("updatedAt", updatedAt),
                    )
                    items[item.id] = item
                }
            }
        }
        val hasCycleTable = db.rawQuery(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='credit_card_cycles'",
            null,
        ).use { it.moveToFirst() }
        if (hasCycleTable) {
            db.rawQuery(
                """SELECT account_uid,statement_day,due_mode,due_day,remind_days_before,updated_at
                   FROM credit_card_cycles ORDER BY account_uid ASC""",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val acctUid = c.getString(0).trim().lowercase(Locale.ROOT)
                    if (!lowerUuidPattern.matches(acctUid)) continue
                    val statementDay = c.getInt(1)
                    val dueMode = c.getString(2)
                    val dueDay = c.getInt(3)
                    val remindDays = c.getInt(4)
                    val updatedAt = c.getLong(5).coerceIn(0L, 4102444800000L)
                    if (statementDay !in 1..28 || dueMode !in setOf("FIXED_DAY", "DAYS_AFTER") ||
                        (dueMode == "FIXED_DAY" && dueDay !in 1..28) ||
                        (dueMode == "DAYS_AFTER" && dueDay !in 1..30) ||
                        remindDays !in setOf(0, 1, 3, 5)
                    ) continue
                    val item = CloudItem(
                        CREDIT_CARD_CYCLE,
                        acctUid,
                        JSONObject()
                            .put("accountUid", acctUid)
                            .put("statementDay", statementDay)
                            .put("dueMode", dueMode)
                            .put("dueDay", dueDay)
                            .put("remindDaysBefore", remindDays)
                            .put("updatedAt", updatedAt),
                    )
                    items[item.id] = item
                }
            }
        }
        val hasMilestoneTable = db.rawQuery(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='user_milestones'",
            null,
        ).use { it.moveToFirst() }
        if (hasMilestoneTable) {
            for (milestone in MilestoneVaultStore.listUnlocked(db)) {
                val item = CloudItem(
                    USER_MILESTONE,
                    milestone.code,
                    JSONObject()
                        .put("code", milestone.code)
                        .put("uid", milestone.uid)
                        .put("unlockedAt", milestone.unlockedAt)
                        .put("snapshotSummary", milestone.snapshotSummary),
                )
                items[item.id] = item
            }
        }
    }

    internal fun monthlyBudgetsForBook(db: SQLiteDatabase, bookUid: String): Map<String, JSONObject> {
        val limitsByMonth = linkedMapOf<String, LinkedHashMap<String, Long>>()
        db.rawQuery(
            """SELECT month,category,amount
               FROM book_monthly_budget_category_limits
               WHERE book_uid=?
               ORDER BY month ASC, category ASC""",
            arrayOf(bookUid),
        ).use { c ->
            while (c.moveToNext()) {
                val month = c.getString(0)
                val cat = c.getString(1).trim().take(40)
                val amount = c.getLong(2)
                if (cat.isNotEmpty() && amount in 1L..Money.MAX_CENTS) {
                    limitsByMonth.getOrPut(month) { linkedMapOf() }[cat] = amount
                }
            }
        }
        val result = linkedMapOf<String, JSONObject>()
        db.rawQuery(
            """SELECT month,amount,carry_forward,warn_at_80
               FROM book_monthly_budgets
               WHERE book_uid=?
               ORDER BY month ASC""",
            arrayOf(bookUid),
        ).use { c ->
            while (c.moveToNext()) {
                val month = c.getString(0)
                val key = budgetKey(bookUid, month)
                val limitsJson = JSONObject()
                for ((cat, limitAmount) in limitsByMonth[month].orEmpty()) {
                    limitsJson.put(cat, limitAmount)
                }
                result[key] = JSONObject()
                    .put("bookUid", bookUid)
                    .put("month", month)
                    .put("amountCents", c.getLong(1))
                    .put("carryForward", c.getInt(2) == 1)
                    .put("warnAt80", c.getInt(3) == 1)
                    .put("limits", limitsJson)
            }
        }
        return result
    }

    internal fun validateMerchantRuleFields(
        key: String,
        merchantKey: String,
        merchantName: String,
        category: String,
        updatedAt: Long,
        matchMode: String = "EXACT",
        targetBookUid: String = "",
        autoTag: String = "",
        autoReimburse: Boolean = false,
        minAmountCents: Long = 0L,
        afterHour: Int = -1,
        subCategory: String = "",
    ): MerchantRulePayload {
        require(shaHexPattern.matches(key)) { "商户分类规则标识无效" }
        require(merchantKey.length in 1..128) { "商户规则键长度无效" }
        require(merchantName.length <= 80) { "商户名称过长" }
        require(category.trim() == category && category.length in 1..40) { "商户默认分类无效" }
        require(subCategory.trim() == subCategory && subCategory.length <= 40 && '\n' !in subCategory && '\r' !in subCategory) {
            "商户默认二级分类无效"
        }
        require(updatedAt in 0L..4102444800000L) { "商户规则更新时间超出范围" }
        require(matchMode in setOf("EXACT", "CONTAINS")) { "规则匹配模式无效" }
        require(targetBookUid.isEmpty() || lowerUuidPattern.matches(targetBookUid)) { "规则目标账本无效" }
        require(autoTag.length <= 24 && !Regex("[\\s#]").containsMatchIn(autoTag)) { "规则自动标签无效" }
        if (autoTag.isNotEmpty()) {
            requireNotNull(BillTags.normalizeTagName(autoTag)) { "规则自动标签无效" }
        }
        require(minAmountCents in 0L..Money.MAX_CENTS) { "规则最低金额超出范围" }
        require(afterHour in -1..23) { "规则触发时段无效" }
        return MerchantRulePayload(
            key = key,
            merchantKey = merchantKey,
            merchantName = merchantName,
            category = category,
            updatedAt = updatedAt,
            matchMode = matchMode,
            targetBookUid = targetBookUid,
            autoTag = autoTag,
            autoReimburse = autoReimburse,
            minAmountCents = minAmountCents,
            afterHour = afterHour,
            subCategory = subCategory,
        )
    }

    internal fun decodeMerchantRule(key: String, data: JSONObject): MerchantRulePayload {
        require(shaHexPattern.matches(key)) { "商户分类规则标识无效" }
        val req = setOf("merchantKey", "merchantName", "category", "updatedAt")
        val allowed = req + setOf("matchMode", "targetBookUid", "autoTag", "autoReimburse", "minAmountCents", "afterHour", "subCategory")
        val keys = data.keys().asSequence().toSet()
        require(keys.containsAll(req) && allowed.containsAll(keys)) { "商户分类规则字段无效" }
        val merchantKey = (data.get("merchantKey") as? String) ?: error("商户规则键无效")
        val merchantName = (data.get("merchantName") as? String) ?: error("商户名称无效")
        val category = (data.get("category") as? String) ?: error("商户默认分类无效")
        val updatedRaw = data.get("updatedAt")
        require(updatedRaw is Int || updatedRaw is Long) { "商户规则更新时间无效" }
        val matchMode = if (data.has("matchMode")) {
            (data.get("matchMode") as? String) ?: error("规则匹配模式无效")
        } else "EXACT"
        val targetBookUid = if (data.has("targetBookUid")) {
            (data.get("targetBookUid") as? String) ?: error("规则目标账本无效")
        } else ""
        val autoTag = if (data.has("autoTag")) {
            (data.get("autoTag") as? String) ?: error("规则自动标签无效")
        } else ""
        val autoReimburse = if (data.has("autoReimburse")) {
            (data.get("autoReimburse") as? Boolean) ?: error("规则自动待报销无效")
        } else false
        val minAmountCents = if (data.has("minAmountCents")) {
            val v = data.get("minAmountCents")
            require(v is Int || v is Long) { "规则最低金额无效" }
            (v as Number).toLong()
        } else 0L
        val afterHour = if (data.has("afterHour")) {
            val v = data.get("afterHour")
            require(v is Int || v is Long) { "规则触发时段无效" }
            val l = (v as Number).toLong()
            require(l in -1L..23L) { "规则触发时段无效" }
            l.toInt()
        } else -1
        val subCategory = if (data.has("subCategory") && !data.isNull("subCategory")) {
            (data.get("subCategory") as? String) ?: error("商户默认二级分类无效")
        } else ""
        return validateMerchantRuleFields(
            key = key,
            merchantKey = merchantKey,
            merchantName = merchantName,
            category = category,
            updatedAt = (updatedRaw as Number).toLong(),
            matchMode = matchMode,
            targetBookUid = targetBookUid,
            autoTag = autoTag,
            autoReimburse = autoReimburse,
            minAmountCents = minAmountCents,
            afterHour = afterHour,
            subCategory = subCategory,
        )
    }

    internal fun decodeSubcategory(key: String, data: JSONObject): CustomSubcategoryRow {
        require(shaHexPattern.matches(key)) { "二级分类标识无效" }
        val req = setOf("direction", "parentCategory", "name", "sortOrder", "isHidden", "updatedAt")
        val keys = data.keys().asSequence().toSet()
        require(keys.containsAll(req) && req.containsAll(keys)) { "二级分类字段无效" }
        val direction = Direction.valueOf((data.get("direction") as? String) ?: error("二级分类方向无效"))
        val parentCategory = (data.get("parentCategory") as? String) ?: error("一级分类无效")
        val name = (data.get("name") as? String) ?: error("二级分类名称无效")
        val sortRaw = data.get("sortOrder")
        require(sortRaw is Int || sortRaw is Long) { "二级分类排序无效" }
        val sortOrder = (sortRaw as Number).toLong()
        require(sortOrder in 0L..100_000L) { "二级分类排序超出范围" }
        val isHidden = (data.get("isHidden") as? Boolean) ?: error("二级分类隐藏标志无效")
        val updatedRaw = data.get("updatedAt")
        require(updatedRaw is Int || updatedRaw is Long) { "二级分类更新时间无效" }
        val updatedAt = (updatedRaw as Number).toLong()
        require(updatedAt in 0L..4102444800000L) { "二级分类更新时间超出范围" }
        return CustomSubcategoryRow(
            direction = direction,
            parentCategory = parentCategory,
            name = name,
            sortOrder = sortOrder.toInt(),
            isHidden = isHidden,
            updatedAt = updatedAt,
        ).also { it.validate() }
    }

    internal fun decodeInstallmentPlan(key: String, data: JSONObject): InstallmentPlan {
        require(lowerUuidPattern.matches(key)) { "分期计划标识无效" }
        val req = setOf(
            "recordUid", "bookUid", "totalCents", "periods",
            "feePerPeriodCents", "startMonth", "budgetAmortized", "updatedAt",
        )
        val optional = setOf(
            "paidPeriods", "interestMode", "annualRateBps", "settled", "settlementFeeCents", "settledAt",
        )
        val keys = data.keys().asSequence().toSet()
        // Old backups carry only the original eight fields; the extended ones fall back to defaults.
        require(keys.containsAll(req) && (req + optional).containsAll(keys)) { "分期计划字段无效" }
        val recordUid = (data.get("recordUid") as? String) ?: error("分期关联账单无效")
        require(recordUid == key) { "分期关联账单标识不一致" }
        val rawBookUid = (data.get("bookUid") as? String) ?: error("分期账本字段无效")
        require(rawBookUid.isEmpty() || lowerUuidPattern.matches(rawBookUid)) { "分期账本标识无效" }
        fun reqLong(field: String): Long {
            val v = data.get(field)
            require(v is Int || v is Long) { "分期数值字段无效：$field" }
            return (v as Number).toLong()
        }
        fun optLong(field: String, def: Long): Long {
            val v = data.opt(field)
            if (v == null || v == JSONObject.NULL) return def
            require(v is Int || v is Long) { "分期数值字段无效：$field" }
            return (v as Number).toLong()
        }
        val totalCents = reqLong("totalCents")
        val periodsLong = reqLong("periods")
        require(periodsLong in 2L..60L) { "分期期数须为 2 至 60 期" }
        val periods = periodsLong.toInt()
        val feeCents = reqLong("feePerPeriodCents")
        val startMonth = (data.get("startMonth") as? String) ?: error("分期起始月份无效")
        val budgetAmortized = (data.get("budgetAmortized") as? Boolean) ?: error("分期预算摊销设置无效")
        val updatedAt = reqLong("updatedAt")
        require(updatedAt in 0L..4102444800000L) { "分期更新时间超出范围" }
        val paidPeriods = optLong("paidPeriods", -1L).toInt().coerceIn(-1, periods)
        val interestMode = (data.opt("interestMode") as? String)
            ?.takeIf { it in InstallmentPlan.ANNUAL_MODES } ?: InstallmentPlan.NONE
        val annualRateBps = optLong("annualRateBps", 0L).toInt().coerceIn(0, 10_000)
        val settlementFeeCents = optLong("settlementFeeCents", 0L).coerceIn(0L, Money.MAX_CENTS)
        val rawSettledAt = optLong("settledAt", 0L)
        val settled = data.opt("settled") == true && rawSettledAt > 0L
        return InstallmentPlan(
            recordUid = recordUid,
            bookUid = rawBookUid.ifEmpty { null },
            totalCents = totalCents,
            periods = periods,
            feePerPeriodCents = feeCents,
            startMonth = startMonth,
            budgetAmortized = budgetAmortized,
            updatedAt = updatedAt,
            paidPeriods = paidPeriods,
            interestMode = interestMode,
            annualRateBps = annualRateBps,
            settled = settled,
            settlementFeeCents = settlementFeeCents,
            settledAt = if (settled) rawSettledAt else 0L,
        )
    }

    internal fun decodeInstallmentLink(key: String, data: JSONObject): Pair<String, String> {
        require(lowerUuidPattern.matches(key)) { "分期关联标识无效" }
        val req = setOf("recordUid", "accountUid", "updatedAt")
        val keys = data.keys().asSequence().toSet()
        require(keys == req) { "分期关联字段无效" }
        val recordUid = (data.get("recordUid") as? String) ?: error("分期关联账单无效")
        require(recordUid == key) { "分期关联账单标识不一致" }
        val accountUid = (data.get("accountUid") as? String) ?: error("分期关联账户无效")
        require(lowerUuidPattern.matches(accountUid)) { "分期关联账户标识无效" }
        val updatedRaw = data.get("updatedAt")
        require(updatedRaw is Int || updatedRaw is Long) { "分期关联更新时间无效" }
        val updatedAt = (updatedRaw as Number).toLong()
        require(updatedAt in 0L..4102444800000L) { "分期关联更新时间超出范围" }
        return recordUid to accountUid
    }

    internal fun decodeCreditCardCycle(key: String, data: JSONObject): CreditCardCycle {
        require(lowerUuidPattern.matches(key)) { "信用卡周期标识无效" }
        val req = setOf("accountUid", "statementDay", "dueMode", "dueDay", "remindDaysBefore", "updatedAt")
        val keys = data.keys().asSequence().toSet()
        require(keys.containsAll(req) && req.containsAll(keys)) { "信用卡账单日字段无效" }
        val accountUid = (data.get("accountUid") as? String) ?: error("信用卡账户标识无效")
        require(accountUid == key) { "信用卡账户标识不一致" }
        fun reqLong(field: String): Long {
            val v = data.get(field)
            require(v is Int || v is Long) { "信用卡数值字段无效：$field" }
            return (v as Number).toLong()
        }
        val statementDay = reqLong("statementDay")
        require(statementDay in 1L..28L) { "信用卡账单日无效" }
        val dueMode = (data.get("dueMode") as? String) ?: error("还款规则无效")
        val dueDay = reqLong("dueDay")
        require(dueDay in 1L..30L) { "还款日数值无效" }
        val remindDays = reqLong("remindDaysBefore")
        require(remindDays in 0L..5L) { "提前提醒天数无效" }
        val updatedAt = reqLong("updatedAt")
        require(updatedAt in 0L..4102444800000L) { "信用卡周期更新时间超出范围" }
        return CreditCardCycle(
            accountUid = accountUid,
            statementDay = statementDay.toInt(),
            dueMode = dueMode,
            dueDay = dueDay.toInt(),
            remindDaysBefore = remindDays.toInt(),
            updatedAt = updatedAt,
        )
    }

    internal fun decodeUserMilestone(key: String, data: JSONObject): MilestoneVaultStore.UnlockedMilestone {
        require(key in MilestoneVaultStore.ALL_CODES) { "勋章标识无效" }
        val req = setOf("code", "uid", "unlockedAt", "snapshotSummary")
        val keys = data.keys().asSequence().toSet()
        require(keys.containsAll(req) && req.containsAll(keys)) { "勋章数据字段无效" }
        val code = (data.get("code") as? String) ?: error("勋章代码无效")
        require(code == key) { "勋章代码不一致" }
        val uid = (data.get("uid") as? String) ?: error("勋章唯一标识无效")
        require(lowerUuidPattern.matches(uid)) { "勋章唯一标识格式无效" }
        val unlockedRaw = data.get("unlockedAt")
        require(unlockedRaw is Int || unlockedRaw is Long) { "勋章解锁时间无效" }
        val unlockedAt = (unlockedRaw as Number).toLong()
        require(unlockedAt in 1L..MilestoneVaultStore.MAX_UNLOCKED_AT) { "勋章解锁时间超出范围" }
        val summary = (data.get("snapshotSummary") as? String) ?: error("勋章摘要格式无效")
        require(summary.length <= MilestoneVaultStore.MAX_SUMMARY_LENGTH) { "勋章摘要过长" }
        return MilestoneVaultStore.UnlockedMilestone(
            code = code,
            uid = uid,
            unlockedAt = unlockedAt,
            snapshotSummary = summary,
        ).also { it.validate() }
    }

    internal fun parseMonthlyBudgetKey(key: String): Pair<String, String> {
        val idx = key.indexOf(':')
        require(idx > 0 && idx < key.length - 1) { "月预算标识无效" }
        val rawBook = key.substring(0, idx)
        val month = key.substring(idx + 1)
        require(monthPattern.matches(month)) { "月预算月份无效" }
        YearMonth.parse(month)
        val bookUid = if (rawBook == "default") {
            ""
        } else {
            val parsed = UUID.fromString(rawBook).toString()
            require(parsed == rawBook) { "月预算账本标识无效" }
            rawBook
        }
        return bookUid to month
    }

    internal fun validateMonthlyBudgetFields(
        key: String,
        bookUid: String,
        month: String,
        amountCents: Long,
        carryForward: Boolean,
        warnAt80: Boolean,
        limits: Map<String, Long>,
        updatedAt: Long? = null,
    ): MonthlyBudgetPayload {
        val (expectedBook, expectedMonth) = parseMonthlyBudgetKey(key)
        require(bookUid == expectedBook) { "月预算账本归属不一致" }
        require(month == expectedMonth) { "月预算月份不一致" }
        require(amountCents in 1L..Money.MAX_CENTS) { "月预算金额超出范围" }
        require(limits.size <= 50) { "分类限额数量过多" }
        val cleanLimits = linkedMapOf<String, Long>()
        for ((cat, cents) in limits) {
            require(cat.trim() == cat && cat.length in 1..40) { "分类限额名称无效" }
            require(cents in 1L..Money.MAX_CENTS) { "分类限额超出范围" }
            cleanLimits[cat] = cents
        }
        if (updatedAt != null) {
            require(updatedAt in 0L..4102444800000L) { "月预算更新时间超出范围" }
        }
        return MonthlyBudgetPayload(key, bookUid, month, amountCents, carryForward, warnAt80, cleanLimits)
    }

    internal fun decodeMonthlyBudget(key: String, data: JSONObject): MonthlyBudgetPayload {
        val req = setOf("bookUid", "month", "amountCents", "carryForward", "warnAt80", "limits")
        val allowed = req + "updatedAt"
        val keys = data.keys().asSequence().toSet()
        require(keys.containsAll(req) && allowed.containsAll(keys)) { "月预算字段无效" }
        val bookUid = (data.get("bookUid") as? String) ?: error("月预算账本字段无效")
        val month = (data.get("month") as? String) ?: error("月预算月份字段无效")
        val amountRaw = data.get("amountCents")
        require(amountRaw is Int || amountRaw is Long) { "月预算金额无效" }
        val amountCents = (amountRaw as Number).toLong()
        val carryForward = (data.get("carryForward") as? Boolean) ?: error("月预算结转开关无效")
        val warnAt80 = (data.get("warnAt80") as? Boolean) ?: error("月预算预警开关无效")
        val limitsObj = data.optJSONObject("limits") ?: error("分类限额格式无效")
        val limits = linkedMapOf<String, Long>()
        for (cat in limitsObj.keys()) {
            val v = limitsObj.get(cat)
            require(v is Int || v is Long) { "分类限额数值无效" }
            limits[cat] = (v as Number).toLong()
        }
        val updatedAt = if (data.has("updatedAt")) {
            val u = data.get("updatedAt")
            require(u is Int || u is Long) { "月预算更新时间无效" }
            (u as Number).toLong()
        } else {
            null
        }
        return validateMonthlyBudgetFields(key, bookUid, month, amountCents, carryForward, warnAt80, limits, updatedAt)
    }

    internal fun decodeLedgerBook(key: String, data: JSONObject): LedgerBook {
        val required = setOf("uid", "name", "icon", "sortOrder", "createdAt", "updatedAt")
        val allowed = required + "totalBudgetCents"
        val keys = data.keys().asSequence().toSet()
        require(keys.containsAll(required) && allowed.containsAll(keys)) { "账本字段无效" }
        fun reqText(field: String): String = (data.get(field) as? String) ?: error("账本文本字段无效：$field")
        fun reqLong(field: String): Long {
            val v = data.get(field)
            require(v is Int || v is Long) { "账本数值字段无效：$field" }
            return (v as Number).toLong()
        }
        val uid = reqText("uid")
        require(uid == key) { "账本标识无效" }
        val sortLong = reqLong("sortOrder")
        require(sortLong in 0..999) { "账本参数超出范围" }
        val totalBudgetCents = if (!data.has("totalBudgetCents") || data.isNull("totalBudgetCents")) {
            null
        } else {
            reqLong("totalBudgetCents").also {
                require(it in 1L..Money.MAX_CENTS) { "专项账本总预算超出范围" }
            }
        }
        return LedgerBook(
            uid = uid,
            name = reqText("name"),
            icon = reqText("icon"),
            sortOrder = sortLong.toInt(),
            createdAt = reqLong("createdAt"),
            updatedAt = reqLong("updatedAt"),
            deletedAt = null,
            totalBudgetCents = totalBudgetCents,
        ).also { it.validate() }
    }

    internal fun decodeAccountSnapshot(key: String, data: JSONObject): AccountSnapshot {
        fun reqText(field: String): String = (data.get(field) as? String) ?: error("快照字段类型错误：$field")
        fun optText(field: String): String? = if (!data.has(field) || data.isNull(field)) null else reqText(field)
        fun reqLong(field: String): Long {
            val v = data.get(field)
            require(v is Int || v is Long) { "快照数值必须是整数：$field" }
            return (v as Number).toLong()
        }
        fun optLong(field: String): Long? = if (!data.has(field) || data.isNull(field)) null else reqLong(field)
        val uid = reqText("uid")
        require(uid == key) { "快照标识不一致" }
        return AccountSnapshot(
            uid = uid,
            accountUid = reqText("accountUid"),
            accountName = reqText("accountName"),
            accountKind = reqText("accountKind"),
            accountType = AccountType.valueOf(reqText("accountType")),
            previousCents = optLong("previousCents"),
            amountCents = reqLong("amountCents"),
            description = reqText("description"),
            eventType = reqText("eventType"),
            batchUid = optText("batchUid"),
            recordedAt = reqLong("recordedAt"),
        ).also { it.validate() }
    }

    private fun Cursor.text(column: Int): Any = getString(column) ?: JSONObject.NULL
    private fun Cursor.number(column: Int): Any = if (isNull(column)) JSONObject.NULL else getLong(column)

    private fun goal(c: Cursor) = CloudItem(GOAL, c.getString(0), JSONObject().put("name", c.getString(1))
        .put("target", c.getLong(2)).put("icon", c.getString(3)).put("mode", c.getString(4))
        .put("installmentDay", c.number(5)).put("installmentAmount", c.number(6))
        .put("targetDate", c.text(7)).put("remind", c.getInt(8) == 1)
        .put("status", c.getString(9)).put("isPinned", c.getInt(10) == 1).put("sortOrder", c.getInt(11))
        .put("savedCents", c.getLong(12)).put("createdAt", c.getLong(13)).put("updatedAt", c.getLong(14))
        .put("fulfilledAt", c.number(15)).put("actualSpendCents", c.number(16)).put("memorialPhotoKey", c.text(17))
        .put("fulfillmentBillUid", c.text(18)).put("terminatedAt", c.number(19)).put("terminatedSavedCents", c.number(20))
        .put("transferToWishUid", c.text(21)))

    private fun payment(c: Cursor) = CloudItem(PAYMENT, c.getString(0), JSONObject().put("name", c.getString(1))
        .put("amount", c.getLong(2)).put("kind", c.getString(3)).put("repeat", c.getInt(4) == 1)
        .put("cycle", c.getString(13)).put("planDirection", c.getString(14))
        .put("starts", c.getString(5)).put("day", c.getInt(6)).put("remindDays", c.number(7))
        .put("remindAt", c.getString(8)).put("autoRecord", c.getInt(9) == 1).put("accountUid", c.text(10))
        .put("updatedAt", c.getLong(11)).put("deletedAt", c.number(12))
        .put("autoMode", c.getString(15)).put("holidayShift", c.getString(16))
        .put("autoEnabledDate", c.getString(17)).put("bookUid", c.text(18)))

    fun apply(db: SQLiteDatabase, item: CloudItem) {
        if (item.kind == MERCHANT_RULE) {
            if (item.data == null) {
                val toDelete = mutableListOf<String>()
                db.rawQuery("SELECT merchant_key FROM wechat_merchant_categories", null).use { c ->
                    while (c.moveToNext()) {
                        val mk = c.getString(0)
                        if (mk == item.key || ruleKey(mk) == item.key) toDelete += mk
                    }
                }
                for (mk in toDelete) db.delete("wechat_merchant_categories", "merchant_key=?", arrayOf(mk))
                return
            }
            val rule = decodeMerchantRule(item.key, item.data)
            val staleKeys = mutableListOf<String>()
            db.rawQuery("SELECT merchant_key FROM wechat_merchant_categories", null).use { c ->
                while (c.moveToNext()) {
                    val mk = c.getString(0)
                    if (mk != rule.merchantKey && ruleKey(mk) == item.key) staleKeys += mk
                }
            }
            for (mk in staleKeys) db.delete("wechat_merchant_categories", "merchant_key=?", arrayOf(mk))
            db.insertWithOnConflict("wechat_merchant_categories", null, ContentValues().apply {
                put("merchant_key", rule.merchantKey)
                put("category", rule.category)
                put("sub_category", rule.subCategory)
                put("merchant_name", rule.merchantName)
                put("updated_at", rule.updatedAt)
                put("match_mode", rule.matchMode)
                if (rule.targetBookUid.isEmpty()) putNull("target_book_uid") else put("target_book_uid", rule.targetBookUid)
                put("auto_tag", rule.autoTag)
                put("auto_reimburse", if (rule.autoReimburse) 1 else 0)
                put("min_amount_cents", rule.minAmountCents)
                put("after_hour", rule.afterHour)
            }, SQLiteDatabase.CONFLICT_REPLACE)
            return
        }
        if (item.kind == SUBCATEGORY) {
            if (item.data == null) {
                db.rawQuery(
                    "SELECT direction,parent_category,name FROM custom_subcategories",
                    null,
                ).use { c ->
                    val stale = mutableListOf<Triple<String, String, String>>()
                    while (c.moveToNext()) {
                        val dirName = c.getString(0)
                        val parent = c.getString(1)
                        val name = c.getString(2)
                        if (subcategoryKey(Direction.valueOf(dirName), parent, name) == item.key) {
                            stale += Triple(dirName, parent, name)
                        }
                    }
                    for ((d, p, n) in stale) {
                        db.delete(
                            "custom_subcategories",
                            "direction=? AND parent_category=? AND name=?",
                            arrayOf(d, p, n),
                        )
                    }
                }
                return
            }
            val sub = decodeSubcategory(item.key, item.data)
            db.insertWithOnConflict(
                "custom_subcategories",
                null,
                ContentValues().apply {
                    put("direction", sub.direction.name)
                    put("parent_category", sub.parentCategory)
                    put("name", sub.name)
                    put("sort_order", sub.sortOrder)
                    put("is_hidden", if (sub.isHidden) 1 else 0)
                    put("updated_at", sub.updatedAt)
                },
                SQLiteDatabase.CONFLICT_REPLACE,
            )
            return
        }
        if (item.kind == INSTALLMENT_PLAN) {
            LedgerInstallments.ensureTables(db)
            if (item.data == null) {
                db.delete("installment_plans", "record_uid=?", arrayOf(item.key))
                db.delete("installment_card_links", "record_uid=?", arrayOf(item.key))
                return
            }
            val plan = decodeInstallmentPlan(item.key, item.data)
            db.insertWithOnConflict(
                "installment_plans",
                null,
                ContentValues().apply {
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
                },
                SQLiteDatabase.CONFLICT_REPLACE,
            )
            return
        }
        if (item.kind == INSTALLMENT_LINK) {
            LedgerInstallments.ensureTables(db)
            val data = item.data
            if (data == null) {
                db.delete("installment_card_links", "record_uid=?", arrayOf(item.key))
                return
            }
            val (recordUid, accountUid) = decodeInstallmentLink(item.key, data)
            db.insertWithOnConflict(
                "installment_card_links",
                null,
                ContentValues().apply {
                    put("record_uid", recordUid)
                    put("account_uid", accountUid)
                    put("updated_at", data.getLong("updatedAt"))
                },
                SQLiteDatabase.CONFLICT_REPLACE,
            )
            return
        }
        if (item.kind == CREDIT_CARD_CYCLE) {
            LedgerInstallments.ensureTables(db)
            if (item.data == null) {
                db.delete("credit_card_cycles", "account_uid=?", arrayOf(item.key))
                return
            }
            val cycle = decodeCreditCardCycle(item.key, item.data)
            val keepReminded = db.rawQuery(
                "SELECT statement_day, due_mode, due_day, last_reminded_due FROM credit_card_cycles WHERE account_uid=?",
                arrayOf(cycle.accountUid),
            ).use { c ->
                if (c.moveToFirst() && c.getInt(0) == cycle.statementDay && c.getString(1) == cycle.dueMode && c.getInt(2) == cycle.dueDay) {
                    c.getString(3)
                } else ""
            }
            db.insertWithOnConflict(
                "credit_card_cycles",
                null,
                ContentValues().apply {
                    put("account_uid", cycle.accountUid)
                    put("statement_day", cycle.statementDay)
                    put("due_mode", cycle.dueMode)
                    put("due_day", cycle.dueDay)
                    put("remind_days_before", cycle.remindDaysBefore)
                    put("last_reminded_due", keepReminded)
                    put("updated_at", cycle.updatedAt)
                },
                SQLiteDatabase.CONFLICT_REPLACE,
            )
            return
        }
        if (item.kind == MONTHLY_BUDGET) {
            if (item.data == null) {
                val (bookUid, month) = parseMonthlyBudgetKey(item.key)
                if (bookUid.isEmpty()) {
                    db.delete("monthly_budget_category_limits", "month=?", arrayOf(month))
                    db.delete("monthly_budgets", "month=?", arrayOf(month))
                } else {
                    db.delete("book_monthly_budget_category_limits", "book_uid=? AND month=?", arrayOf(bookUid, month))
                    db.delete("book_monthly_budgets", "book_uid=? AND month=?", arrayOf(bookUid, month))
                }
                return
            }
            val budget = decodeMonthlyBudget(item.key, item.data)
            val values = ContentValues().apply {
                put("amount", budget.amountCents)
                put("carry_forward", if (budget.carryForward) 1 else 0)
                put("warn_at_80", if (budget.warnAt80) 1 else 0)
            }
            if (budget.bookUid.isEmpty()) {
                if (db.update("monthly_budgets", values, "month=?", arrayOf(budget.month)) == 0) {
                    db.insertOrThrow("monthly_budgets", null, values.apply { put("month", budget.month) })
                }
                db.delete("monthly_budget_category_limits", "month=?", arrayOf(budget.month))
                for ((cat, limitAmount) in budget.limits) {
                    db.insertOrThrow("monthly_budget_category_limits", null, ContentValues().apply {
                        put("month", budget.month); put("category", cat); put("amount", limitAmount)
                    })
                }
            } else {
                val bookExists = db.rawQuery(
                    "SELECT 1 FROM ledger_books WHERE uid=? AND deleted_at IS NULL",
                    arrayOf(budget.bookUid),
                ).use { it.moveToFirst() }
                if (!bookExists) return
                if (db.update("book_monthly_budgets", values, "book_uid=? AND month=?", arrayOf(budget.bookUid, budget.month)) == 0) {
                    db.insertOrThrow("book_monthly_budgets", null, values.apply {
                        put("book_uid", budget.bookUid); put("month", budget.month)
                    })
                }
                db.delete("book_monthly_budget_category_limits", "book_uid=? AND month=?", arrayOf(budget.bookUid, budget.month))
                for ((cat, limitAmount) in budget.limits) {
                    db.insertOrThrow("book_monthly_budget_category_limits", null, ContentValues().apply {
                        put("book_uid", budget.bookUid); put("month", budget.month); put("category", cat); put("amount", limitAmount)
                    })
                }
            }
            return
        }
        val data = requireNotNull(item.data) { "计划记录不能删除" }
        fun ContentValues.text(column: String, key: String) =
            put(column, if (data.isNull(key)) null else data.getString(key))
        fun ContentValues.number(column: String, key: String) {
            val value=data.get(key)
            require(value==JSONObject.NULL || value is Int || value is Long) { "计划数值必须是整数" }
            put(column,(value as? Number)?.toLong())
        }
        fun localId(table: String, uid: String) =
            db.rawQuery("SELECT id FROM $table WHERE uid=?", arrayOf(uid)).use {
                check(it.moveToFirst()) { "找不到对应的计划，请重试同步" }
                it.getLong(0)
            }
        fun upsert(table: String, where: String, args: Array<String>, values: ContentValues) {
            if (db.update(table, values, where, args) == 0) db.insertOrThrow(table, null, values)
        }
        when (item.kind) {
            GOAL -> upsert("wishes", "uid=?", arrayOf(item.key), ContentValues().apply {
                put("uid", item.key); text("name", "name"); number("target", "target")
                text("icon", "icon"); text("mode", "mode"); number("installment_day", "installmentDay")
                number("installment_amount", "installmentAmount"); text("target_date", "targetDate")
                put("remind", data.getBoolean("remind"))
                text("status","status"); put("is_pinned",data.getBoolean("isPinned")); number("sort_order","sortOrder")
                number("saved_cents","savedCents"); number("created_at","createdAt"); number("updated_at","updatedAt")
                number("fulfilled_at","fulfilledAt"); number("actual_spend_cents","actualSpendCents")
                text("memorial_photo_key","memorialPhotoKey"); text("fulfillment_bill_uid","fulfillmentBillUid")
                number("terminated_at","terminatedAt"); number("terminated_saved_cents","terminatedSavedCents")
                text("transfer_to_wish_id","transferToWishUid")
            })
            PAYMENT -> {
                net.ankio.ledger.data.DirectionFiveStore.ensurePaymentPlanColumns(db)
                upsert("payment_plans", "uid=?", arrayOf(item.key), ContentValues().apply {
                    val repeat = data.getBoolean("repeat")
                    val cycle = data.optString("cycle").takeIf { it in setOf("ONCE", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY") }
                        ?: if (repeat) "MONTHLY" else "ONCE"
                    val planDirection = data.optString("planDirection").takeIf { it in setOf("EXPENSE", "INCOME") } ?: "EXPENSE"
                    val legacyAuto = data.getBoolean("autoRecord")
                    val autoMode = data.optString("autoMode", "").takeIf { it in setOf("MANUAL", "CONFIRM_BANNER", "AUTO_POST") }
                        ?: if (legacyAuto) "CONFIRM_BANNER" else "MANUAL"
                    val holidayShift = data.optString("holidayShift", "").takeIf { it in setOf("NONE", "NEXT_WORKDAY", "PREV_WORKDAY") }
                        ?: "NONE"
                    val autoEnabledDate = data.optString("autoEnabledDate", "").take(10)
                    put("uid", item.key); text("name", "name"); number("amount", "amount"); text("kind", "kind")
                    put("repeat_monthly", repeat)
                    put("cycle", cycle); put("plan_direction", planDirection)
                    text("due_date", "starts"); number("day", "day")
                    number("remind_days", "remindDays"); text("remind_at", "remindAt")
                    put("auto_record", autoMode != "MANUAL")
                    put("auto_mode", autoMode)
                    put("holiday_shift", holidayShift)
                    put("auto_enabled_date", autoEnabledDate)
                    text("book_uid", "bookUid")
                    text("account_uid", "accountUid")
                    number("updated_at","updatedAt"); number("deleted_at","deletedAt")
                })
            }
            MOVEMENT -> {
                val goalId = localId("wishes", data.getString("goalUid"))
                upsert("wish_records", "uid=?", arrayOf(item.key), ContentValues().apply {
                    put("uid", item.key); put("wish_id", goalId); number("amount_cents", "amount")
                    number("created_at", "at"); text("note", "note"); text("deposit_account_id", "accountUid"); text("account_name", "accountName")
                    text("record_type","recordType"); text("related_wish_id","relatedWishUid")
                    number("updated_at","updatedAt"); number("deleted_at","deletedAt")
                })
            }
            PAID -> {
                val planId = localId("payment_plans", item.key.substringBefore(':'))
                val period = item.key.substringAfter(':')
                val planDirection = data.optString("planDirection").takeIf { it in setOf("EXPENSE", "INCOME") } ?: "EXPENSE"
                upsert("payment_occurrences", "plan_id=? AND period=?", arrayOf(planId.toString(), period), ContentValues().apply {
                    put("plan_id", planId); put("period", period); text("due_date", "due"); text("name", "name")
                    number("amount", "amount"); text("kind", "kind"); put("plan_direction", planDirection)
                    number("paid_at", "paidAt")
                    number("paid_amount", "paidAmount"); text("record_uid", "recordUid")
                    text("account_uid", "accountUid"); text("account_name", "accountName")
                })
            }
            ACCOUNT_SNAPSHOT -> {
                val snapshot = decodeAccountSnapshot(item.key, data)
                db.insertWithOnConflict("account_snapshots", null, ContentValues().apply {
                    put("uid", snapshot.uid)
                    put("account_uid", snapshot.accountUid)
                    put("account_name", snapshot.accountName)
                    put("account_kind", snapshot.accountKind)
                    put("account_type", snapshot.accountType.name)
                    if (snapshot.previousCents == null) putNull("previous_cents") else put("previous_cents", snapshot.previousCents)
                    put("amount_cents", snapshot.amountCents)
                    put("description", snapshot.description)
                    put("event_type", snapshot.eventType)
                    if (snapshot.batchUid == null) putNull("batch_uid") else put("batch_uid", snapshot.batchUid)
                    put("recorded_at", snapshot.recordedAt)
                }, SQLiteDatabase.CONFLICT_IGNORE)
            }
            LEDGER_BOOK -> {
                val book = decodeLedgerBook(item.key, data)
                db.insertWithOnConflict("ledger_books", null, ContentValues().apply {
                    put("uid", book.uid)
                    put("name", book.name)
                    put("icon", book.icon)
                    put("sort_order", book.sortOrder)
                    put("created_at", book.createdAt)
                    put("updated_at", book.updatedAt)
                    if (book.totalBudgetCents == null) putNull("total_budget_cents") else put("total_budget_cents", book.totalBudgetCents)
                    putNull("deleted_at")
                }, SQLiteDatabase.CONFLICT_REPLACE)
            }
            USER_MILESTONE -> {
                val milestone = decodeUserMilestone(item.key, data)
                MilestoneVaultStore.mergeMilestone(db, milestone)
            }
            else -> error("同步记录类型无效")
        }
    }
}
