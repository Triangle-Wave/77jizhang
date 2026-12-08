package net.ankio.ledger.data

import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.cloud.CloudItem
import net.ankio.ledger.cloud.CloudPlans
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal object WishBackup {
    const val WISHES="wishes.json"
    const val RECORDS="wish_records.json"
    const val PAYMENTS="payment_plans.json"
    const val ACCOUNT_SNAPSHOTS="account_snapshots.json"
    const val LEDGER_BOOKS="ledger_books.json"
    const val MERCHANT_RULES="merchant_rules.json"
    const val MONTHLY_BUDGETS="monthly_budgets.json"
    const val INSTALLMENT_PLANS="installment_plans.json"
    const val INSTALLMENT_LINKS="installment_card_links.json"
    const val CREDIT_CARD_CYCLES="credit_card_cycles.json"
    const val USER_MILESTONES="user_milestones.json"
    const val SUBCATEGORIES="subcategories.json"
    val requiredNames=setOf(WISHES,RECORDS,PAYMENTS)
    val names=setOf(
        WISHES,RECORDS,PAYMENTS,ACCOUNT_SNAPSHOTS,LEDGER_BOOKS,
        MERCHANT_RULES,MONTHLY_BUDGETS,INSTALLMENT_PLANS,INSTALLMENT_LINKS,CREDIT_CARD_CYCLES,
        USER_MILESTONES,SUBCATEGORIES,
    )

    fun validPlanDocumentNames(present:Set<String>):Boolean =
        requiredNames.all { it in present } && names.containsAll(present)

    private fun uid(value:String) = value.also { require(UUID.fromString(it).toString()==it) { "计划标识无效" } }

    fun items(db:SQLiteDatabase):Map<String,CloudItem> = linkedMapOf<String,CloudItem>().also { CloudPlans.addSnapshot(db,it) }
    fun encode(items:Collection<CloudItem>):Map<String,String> {
        fun array(kind:String) = JSONArray().apply { items.filter { it.kind==kind }.forEach {
            put(JSONObject().put("key",it.key).put("data",requireNotNull(it.data)))
        } }
        return mapOf(WISHES to array(CloudPlans.GOAL).toString(), RECORDS to array(CloudPlans.MOVEMENT).toString(),
            PAYMENTS to JSONObject().put("plans",array(CloudPlans.PAYMENT)).put("occurrences",array(CloudPlans.PAID)).toString(),
            ACCOUNT_SNAPSHOTS to array(CloudPlans.ACCOUNT_SNAPSHOT).toString(),
            LEDGER_BOOKS to array(CloudPlans.LEDGER_BOOK).toString(),
            MERCHANT_RULES to array(CloudPlans.MERCHANT_RULE).toString(),
            MONTHLY_BUDGETS to array(CloudPlans.MONTHLY_BUDGET).toString(),
            INSTALLMENT_PLANS to array(CloudPlans.INSTALLMENT_PLAN).toString(),
            INSTALLMENT_LINKS to array(CloudPlans.INSTALLMENT_LINK).toString(),
            CREDIT_CARD_CYCLES to array(CloudPlans.CREDIT_CARD_CYCLE).toString(),
            USER_MILESTONES to array(CloudPlans.USER_MILESTONE).toString(),
            SUBCATEGORIES to array(CloudPlans.SUBCATEGORY).toString())
    }

    fun decode(documents:Map<String,String>):List<CloudItem> {
        require(validPlanDocumentNames(documents.keys)) { "备份计划文件不完整" }
        val payments=JSONObject(documents.getValue(PAYMENTS))
        val snapshots=documents[ACCOUNT_SNAPSHOTS]?.let(::JSONArray) ?: JSONArray()
        val books=documents[LEDGER_BOOKS]?.let(::JSONArray) ?: JSONArray()
        val merchantRules=documents[MERCHANT_RULES]?.let(::JSONArray) ?: JSONArray()
        val monthlyBudgets=documents[MONTHLY_BUDGETS]?.let(::JSONArray) ?: JSONArray()
        val installmentPlans=documents[INSTALLMENT_PLANS]?.let(::JSONArray) ?: JSONArray()
        val installmentLinks=documents[INSTALLMENT_LINKS]?.let(::JSONArray) ?: JSONArray()
        val creditCycles=documents[CREDIT_CARD_CYCLES]?.let(::JSONArray) ?: JSONArray()
        val userMilestones=documents[USER_MILESTONES]?.let(::JSONArray) ?: JSONArray()
        val subcategories=documents[SUBCATEGORIES]?.let(::JSONArray) ?: JSONArray()
        require(books.length()<=LedgerBook.MAX_CUSTOM_BOOKS) { "自定义账本最多创建 ${LedgerBook.MAX_CUSTOM_BOOKS} 个" }
        val entries=buildList {
            for ((kind, array) in listOf(CloudPlans.GOAL to JSONArray(documents.getValue(WISHES)),
                CloudPlans.MOVEMENT to JSONArray(documents.getValue(RECORDS)),
                CloudPlans.PAYMENT to payments.getJSONArray("plans"), CloudPlans.PAID to payments.getJSONArray("occurrences"),
                CloudPlans.ACCOUNT_SNAPSHOT to snapshots,
                CloudPlans.LEDGER_BOOK to books,
                CloudPlans.MERCHANT_RULE to merchantRules,
                CloudPlans.MONTHLY_BUDGET to monthlyBudgets,
                CloudPlans.INSTALLMENT_PLAN to installmentPlans,
                CloudPlans.INSTALLMENT_LINK to installmentLinks,
                CloudPlans.CREDIT_CARD_CYCLE to creditCycles,
                CloudPlans.USER_MILESTONE to userMilestones,
                CloudPlans.SUBCATEGORY to subcategories)) {
                for(i in 0 until array.length()) {
                    val row=array.getJSONObject(i);val key=row.getString("key")
                    val data=row.getJSONObject("data")
                    when(kind) {
                        CloudPlans.PAID -> {
                            uid(key.substringBefore(':'))
                            val periodPart = key.substringAfter(':')
                            if (periodPart.length == 7) java.time.YearMonth.parse(periodPart)
                            else java.time.LocalDate.parse(periodPart)
                        }
                        CloudPlans.MERCHANT_RULE -> CloudPlans.decodeMerchantRule(key, data)
                        CloudPlans.MONTHLY_BUDGET -> CloudPlans.decodeMonthlyBudget(key, data)
                        CloudPlans.INSTALLMENT_PLAN -> { uid(key); CloudPlans.decodeInstallmentPlan(key, data) }
                        CloudPlans.INSTALLMENT_LINK -> { uid(key); CloudPlans.decodeInstallmentLink(key, data) }
                        CloudPlans.CREDIT_CARD_CYCLE -> { uid(key); CloudPlans.decodeCreditCardCycle(key, data) }
                        CloudPlans.USER_MILESTONE -> CloudPlans.decodeUserMilestone(key, data)
                        CloudPlans.SUBCATEGORY -> CloudPlans.decodeSubcategory(key, data)
                        CloudPlans.ACCOUNT_SNAPSHOT -> { uid(key); CloudPlans.decodeAccountSnapshot(key, data) }
                        CloudPlans.LEDGER_BOOK -> { uid(key); CloudPlans.decodeLedgerBook(key, data) }
                        else -> uid(key)
                    }
                    add(CloudItem(kind,key,data))
                }
            }
        }
        require(entries.distinctBy { it.id }.size==entries.size) { "备份计划重复" }
        val ids=entries.map { it.id }.toSet()
        require(entries.all { CloudPlans.owner(it)?.let(ids::contains) != false }) { "备份流水缺少所属计划" }
        val grouped=entries.filter { it.kind==CloudPlans.MOVEMENT }.groupBy { it.data!!.getString("goalUid") }
        for (wish in entries.filter { it.kind==CloudPlans.GOAL }) {
            val data=requireNotNull(wish.data)
            val balances=mutableMapOf<String?,Long>()
            for (row in grouped[wish.key].orEmpty()) {
                val d=requireNotNull(row.data)
                val amount=d.get("amount")
                require(amount is Int || amount is Long) { "存取金额必须是整数分" }
                val cents=(amount as Number).toLong()
                require(cents in -LedgerWishes.MAX_SAVED..LedgerWishes.MAX_SAVED) { "存取金额超出范围" }
                val account=if(d.isNull("accountUid")) null else uid(d.getString("accountUid"))
                if (d.isNull("deletedAt")) balances[account]=Math.addExact(balances[account] ?: 0L,cents)
            }
            require(balances.values.all { it>=0 } && balances.values.fold(0L,Math::addExact)==data.getLong("savedCents")) {
                "备份心愿与存取明细金额不一致"
            }
        }
        return entries
    }

    fun photoKeys(entries:Collection<CloudItem>):Set<String> = entries.filter { it.kind==CloudPlans.GOAL }.mapNotNull {
        requireNotNull(it.data).let { data ->
            if (data.isNull("memorialPhotoKey")) null else data.getString("memorialPhotoKey").also { key ->
                require(WishPhotos.keyPattern.matches(key)) { "留念照标识无效" }
            }
        }
    }.toSet()

    fun merge(db:SQLiteDatabase, entries:List<CloudItem>) {
        val existing=items(db).keys
        val selected=entries.filter { (it.id !in existing || it.kind==CloudPlans.USER_MILESTONE) && CloudPlans.owner(it) !in existing }
        for(item in selected.sortedBy {
            when {
                it.kind==CloudPlans.LEDGER_BOOK -> 0
                CloudPlans.owner(it)==null -> 1
                else -> 2
            }
        }) CloudPlans.apply(db,item)
        for(item in selected.filter { it.kind==CloudPlans.GOAL }) {
            val args=arrayOf(item.key)
            val id=db.rawQuery("SELECT id FROM wishes WHERE uid=?",args).use { it.moveToFirst();it.getLong(0) }
            require(LedgerWishes.checkTotals(db,id)==item.data!!.getLong("savedCents")) { "备份心愿与存取明细金额不一致" }
        }
    }
}
