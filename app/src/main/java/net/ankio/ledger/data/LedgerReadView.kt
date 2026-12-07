package net.ankio.ledger.data

import net.ankio.ledger.core.Direction
import org.json.JSONArray
import org.json.JSONObject
import java.time.YearMonth
import java.time.ZoneId
import java.util.Calendar

/** Small read models: no OCR bodies or image blobs cross the bridge in a list request. */
class LedgerReadView(private val store:LedgerStore, private val bookUid:String?=store.activeBookUid()) {
    private val bookKey = store.normalizeBookUid(bookUid).orEmpty()
    data class Window(val start:Long,val end:Long,val previous:Long)
    internal data class CategoryTotal(val direction: String?, val name: String, val amount: Long, val count: Int)
    class PostedExpenses private constructor(val predicate:String,val categories:List<String>) {
        companion object {
            fun parse(json:String):PostedExpenses? {
                if(json.isEmpty())return null
                val input=JSONObject(json)
                val single=input.has("category")
                val names=if(single)listOf(input.getString("category")) else input.getJSONArray("except").let { a->
                    require(a.length()<=2)
                    List(a.length()){a.getString(it)}
                }
                val condition=when {
                    single -> " AND r.category=?"
                    names.isEmpty() -> ""
                    else -> " AND r.category NOT IN ("+names.joinToString(","){"?"}+")"
                }
                return PostedExpenses("r.state='POSTED' AND r.direction='EXPENSE'"+condition,names)
            }
        }
    }
    fun window(month:String):Window {
        require(Regex("(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])").matches(month)) { "请选择有效月份" }
        val c=Calendar.getInstance().apply { clear();set(month.take(4).toInt(),month.takeLast(2).toInt()-1,1) }
        val start=c.timeInMillis;c.add(Calendar.MONTH,1);val end=c.timeInMillis
        c.add(Calendar.MONTH,-2);return Window(start,end,c.timeInMillis)
    }

    internal fun expenseCategoryPage(
        month: String, category: String, group: String, ascending: Boolean, cursorAt: Long, cursorId: Long
    ): JSONObject {
        val period = window(month)
        val where = """r.category=? AND r.occurred_at>=? AND r.occurred_at<? AND r.state='POSTED' AND r.direction='EXPENSE'
            AND COALESCE(r.book_uid,'')=?
            AND ${AaModels.NOT_SETTLEMENT_SQL}
            AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)"""
        val coffee = "(r.category='餐饮' AND r.merchant='咖啡')"
        val args = listOf(category, period.start.toString(), period.end.toString(), bookKey)
        val db = store.readableDatabase
        val result = JSONObject()
        val selectedGroup = if (cursorId == 0L) {
            var total = 0L
            var coffeeTotal = 0L
            var coffeeCount = 0
            var totalCount = 0
            val daily = linkedMapOf<Int, LongArray>()
            val steps = JSONArray()
            db.rawQuery("""SELECT r.amount,strftime('%d',r.occurred_at/1000,'unixepoch','localtime'),$coffee
                FROM records r WHERE $where AND r.amount>0 ORDER BY r.occurred_at,r.id""", args.toTypedArray()).use { rows ->
                val stride = ((rows.count.toLong() + 63) / 64).coerceAtLeast(1)
                totalCount = rows.count
                while (rows.moveToNext()) {
                    val amount = rows.getLong(0)
                    val day = daily.getOrPut(rows.getInt(1)) { LongArray(4) }
                    total += amount
                    day[0] += amount
                    day[2] += 1L
                    if (rows.getInt(2) == 1) {
                        coffeeCount++
                        coffeeTotal += amount
                        day[1] += amount
                        day[3] += 1L
                    }
                    if ((rows.position + 1) % stride == 0L || rows.isLast) steps.put(total)
                }
            }
            val days = JSONArray()
            daily.forEach { (day, amounts) ->
                days.put(
                    JSONObject()
                        .put("day", day)
                        .put("total", amounts[0])
                        .put("coffee", amounts[1])
                        .put("count", amounts[2].toInt())
                        .put("coffeeCount", amounts[3].toInt()),
                )
            }
            result.put("summary", JSONObject().put("total", total).put("count", totalCount)
                .put("coffeeTotal", coffeeTotal).put("coffeeCount", coffeeCount).put("days", days).put("steps", steps))
            when {
                group == "coffee" && coffeeCount == 0 -> "all"
                group == "meal" && coffeeCount == totalCount -> "all"
                else -> group
            }
        } else group

        val filter = when (selectedGroup) {
            "coffee" -> " AND $coffee"
            "meal" -> " AND NOT $coffee"
            else -> ""
        }
        val order = if (ascending) "ASC" else "DESC"
        val compare = if (ascending) ">" else "<"
        val cursor = if (cursorId == 0L) "" else " AND (r.occurred_at$compare? OR (r.occurred_at=? AND r.id$compare?))"
        val pageArgs = if (cursorId == 0L) args else args + listOf(cursorAt.toString(), cursorAt.toString(), cursorId.toString())
        val limit = 40
        val records = JSONArray()
        db.rawQuery("""SELECT r.id,r.merchant,r.amount,r.occurred_at,r.source,r.origin,$coffee,r.uid,COALESCE(r.sub_category,'') FROM records r
            WHERE $where AND r.amount>0$filter$cursor ORDER BY r.occurred_at $order,r.id $order LIMIT ${limit + 1}""", pageArgs.toTypedArray()).use { rows ->
            while (records.length() < limit && rows.moveToNext()) {
                records.put(JSONObject().put("id", rows.getLong(0)).put("merchant", rows.getString(1))
                    .put("amountCents", rows.getLong(2)).put("occurredAt", rows.getLong(3))
                    .put("source", rows.getString(4)).put("origin", rows.getString(5)).put("coffee", rows.getInt(6) == 1)
                    .put("uid", rows.getString(7))
                    .put("subCategory", SubcategoryCatalog.sanitizeOptional(rows.getString(8))))
            }
            result.put("nextCursor", if (records.length() == limit && rows.moveToNext()) {
                val last = records.getJSONObject(limit - 1)
                JSONObject().put("occurredAt", last.getLong("occurredAt")).put("id", last.getLong("id"))
            } else JSONObject.NULL)
        }
        return result.put("group", selectedGroup).put("records", records)
    }

    fun records(month:String,search:String="",offset:Int=0,limit:Int=200,direction:String="",category:String="",beforeAt:Long?=null,beforeId:Long?=null,reviewOnly:Boolean=false,expenses:PostedExpenses?=null,postedDay:Int?=null,onlyExcludedFromBudget:Boolean=false):JSONObject {
        val w=window(month);require(search.length<=200 && offset in 0..1_000_000 && limit in 1..200)
        require((beforeAt==null)==(beforeId==null))
        if(beforeAt!=null)require(beforeAt>0 && beforeId!!>0 && offset==0)
        require(direction.isEmpty()||direction in Direction.entries.map { it.name })
        val where=StringBuilder("NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id) AND COALESCE(r.book_uid,'')=? AND ${AaModels.NOT_SETTLEMENT_SQL}")
        val args=mutableListOf<String>(bookKey)
        if(postedDay!=null) {
            require(search.isEmpty() && direction.isNotEmpty() && !reviewOnly)
            val period=YearMonth.parse(month)
            require(postedDay in 1..period.lengthOfMonth()) { "请选择有效日期" }
            val date=period.atDay(postedDay)
            val zone=ZoneId.systemDefault()
            where.append(" AND r.occurred_at>=? AND r.occurred_at<?")
            args+=date.atStartOfDay(zone).toInstant().toEpochMilli().toString()
            args+=date.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli().toString()
        } else if(search.isBlank()) { where.append(" AND r.occurred_at>=? AND r.occurred_at<?");args+=w.start.toString();args+=w.end.toString() }
        else { where.append(" AND (r.merchant LIKE ? ESCAPE '\\' OR r.category LIKE ? ESCAPE '\\' OR COALESCE(r.sub_category,'') LIKE ? ESCAPE '\\' OR r.note LIKE ? ESCAPE '\\' OR r.transaction_id LIKE ? ESCAPE '\\' OR CASE r.source WHEN 'OCR' THEN '摇一摇' WHEN 'IMAGE' THEN '图片导入' WHEN 'MANUAL' THEN '手动' WHEN 'SMS' THEN '自动 · 短信' WHEN 'NOTIFICATION' THEN '自动 · 通知' END LIKE ? ESCAPE '\\')")
            val term="%"+search.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%";repeat(6){args+=term} }
        if(expenses!=null) {
            require(search.isEmpty() && direction=="EXPENSE")
            where.append(" AND ").append(expenses.predicate);args+=expenses.categories
        } else if(postedDay!=null) { where.append(" AND r.state='POSTED' AND r.direction=?");args+=direction }
        else if(direction.isNotBlank()) { where.append(if(direction=="EXPENSE")" AND (r.direction=? OR r.direction IS NULL)" else " AND r.direction=?");args+=direction }
        if(category.isNotBlank()) { where.append(" AND r.category=?");args+=category }
        if(category.isNotBlank())where.append(" AND r.state='POSTED'")
        if(reviewOnly)where.append(" AND r.state='REVIEW'")
        if(onlyExcludedFromBudget)where.append(" AND r.state='POSTED' AND r.direction='EXPENSE' AND COALESCE(r.exclude_from_budget,0)=1")
        if(beforeAt!=null) {
            where.append(" AND (r.occurred_at<? OR (r.occurred_at=? AND r.id<?))")
            args+=beforeAt.toString();args+=beforeAt.toString();args+=beforeId.toString()
        }
        val rows=JSONArray()
        store.readableDatabase.rawQuery("""SELECT r.id,r.uid,r.merchant,r.category,r.note,r.amount,r.direction,r.occurred_at,r.state,r.source,
            r.reason,r.duplicate_id,r.refund_provider,r.refund_original,r.refund_amount,r.refund_mode,r.refund_id,
            i.merchant_key,length(a.image), (SELECT MAX(sequence) FROM capture_history h WHERE h.record_id=r.id),r.transaction_id,
            CASE WHEN lower(r.origin) LIKE '%com.tencent.mm%' OR r.origin IN ('微信','微信支付') THEN 'wechat'
                WHEN lower(r.origin) LIKE '%com.eg.android.alipaygphone%' OR r.origin='支付宝' THEN 'alipay'
                WHEN r.source IN ('IMAGE','OCR') AND instr(r.raw_text,'微信')>0 AND instr(r.raw_text,'支付宝')=0 THEN 'wechat'
                WHEN r.source IN ('IMAGE','OCR') AND instr(r.raw_text,'支付宝')>0 AND instr(r.raw_text,'微信')=0 THEN 'alipay' END,
            r.book_uid, COALESCE(r.reimburse_status,'NONE'), COALESCE(r.exclude_from_budget,0), r.reimbursed_at, r.reimbursed_note, r.author_name,
            COALESCE(r.split_members,''), r.reimburse_submitted_at, r.reimburse_submit_note, r.reimburse_offset_batch_uid, r.reimburse_invoice_key, r.reimburse_invoice_name,
            COALESCE(r.sub_category,'')
            FROM records r LEFT JOIN merchant_icons i ON i.record_id=r.id LEFT JOIN merchant_icon_assets a ON a.merchant_key=i.merchant_key
            WHERE $where ORDER BY r.occurred_at DESC,r.id DESC LIMIT ${limit+1} OFFSET $offset""",args.toTypedArray()).use { c ->
            while(c.moveToNext())rows.put(JSONObject().apply {
                put("id",c.getLong(0));put("uid",c.getString(1));put("merchant",c.getString(2));put("category",c.getString(3));put("note",c.getString(4))
                put("subCategory", SubcategoryCatalog.sanitizeOptional(c.getString(34)))
                put("amountCents",if(c.isNull(5))JSONObject.NULL else c.getLong(5));put("direction",if(c.isNull(6))JSONObject.NULL else c.getString(6))
                put("occurredAt",c.getLong(7));put("state",c.getString(8));put("source",c.getString(9));put("reason",c.getString(10))
                put("duplicateId",if(c.isNull(11))JSONObject.NULL else c.getLong(11))
                put("refund",if(c.isNull(12))JSONObject.NULL else JSONObject().put("provider",c.getString(12)).put("originalAmountCents",c.getLong(13))
                    .put("refundedCents",c.getLong(14)).put("mode",c.getString(15)).put("refundId",if(c.isNull(16))JSONObject.NULL else c.getString(16)))
                put("hasMerchantIcon",!c.isNull(18));put("merchantIconKey",if(c.isNull(18))JSONObject.NULL else c.getString(17));put("merchantIconRevision",c.getInt(18))
                put("historyRevision",c.getInt(19).toString());put("hasScreenshot",false);put("captureMode","");put("iconStatus",if(!c.isNull(18))"cached" else "")
                put("transactionId",if(c.isNull(20))JSONObject.NULL else c.getString(20))
                put("paymentProvider",if(c.isNull(21))JSONObject.NULL else c.getString(21))
                put("bookUid",if(c.isNull(22))JSONObject.NULL else c.getString(22))
                put("reimburseStatus",c.getString(23))
                put("excludeFromBudget",c.getInt(24)==1)
                put("reimbursedAt",if(c.isNull(25))JSONObject.NULL else c.getLong(25))
                put("reimbursedNote",if(c.isNull(26))JSONObject.NULL else c.getString(26))
                put("authorName",if(c.isNull(27))JSONObject.NULL else c.getString(27))
                val splitList = LedgerStore.normalizeSplitMembers(c.getString(28).split(','))
                put("splitMembers", JSONArray(splitList))
                put("reimburseSubmittedAt",if(c.isNull(29))JSONObject.NULL else c.getLong(29))
                put("reimburseSubmitNote",if(c.isNull(30))JSONObject.NULL else c.getString(30))
                put("reimburseOffsetBatchUid",if(c.isNull(31))JSONObject.NULL else c.getString(31))
                put("reimburseInvoiceKey",if(c.isNull(32))JSONObject.NULL else c.getString(32))
                put("reimburseInvoiceName",if(c.isNull(33))JSONObject.NULL else c.getString(33))
            })
        }
        val more=rows.length()>limit;if(more)rows.remove(rows.length()-1)
        val last=rows.optJSONObject(rows.length()-1)
        return JSONObject().put("records",rows).put("hasMore",more).put("offset",offset).put("limit",limit)
            .put("nextCursor",if(more && last!=null)JSONObject().put("occurredAt",last.getLong("occurredAt")).put("id",last.getLong("id")) else JSONObject.NULL)
    }
    internal fun postedCategoryTotals(window: Window): List<CategoryTotal> =
        store.readableDatabase.rawQuery("""SELECT direction,category,SUM(amount),COUNT(*) FROM records r
            WHERE state='POSTED' AND occurred_at>=? AND occurred_at<? AND COALESCE(r.book_uid,'')=?
            AND NOT (direction='INCOME' AND COALESCE(r.reimburse_offset_batch_uid,'')<>'')
            AND ${AaModels.NOT_SETTLEMENT_SQL}
            AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)
            GROUP BY direction,category ORDER BY SUM(amount) DESC""",
            arrayOf(window.start.toString(), window.end.toString(), bookKey)).use { rows ->
            buildList {
                while (rows.moveToNext()) add(CategoryTotal(rows.getString(0), rows.getString(1), rows.getLong(2), rows.getInt(3)))
            }
        }

    internal fun budgetCategoryTotals(window: Window): List<CategoryTotal> =
        store.readableDatabase.rawQuery("""SELECT direction,category,SUM(amount),COUNT(*) FROM records r
            WHERE state='POSTED' AND COALESCE(r.exclude_from_budget,0)=0
            AND occurred_at>=? AND occurred_at<? AND COALESCE(r.book_uid,'')=?
            AND ${AaModels.NOT_SETTLEMENT_SQL}
            AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)
            GROUP BY direction,category ORDER BY SUM(amount) DESC""",
            arrayOf(window.start.toString(), window.end.toString(), bookKey)).use { rows ->
            buildList {
                while (rows.moveToNext()) add(CategoryTotal(rows.getString(0), rows.getString(1), rows.getLong(2), rows.getInt(3)))
            }
        }

    fun summary(month:String,expenses:PostedExpenses?=null):JSONObject {
        val w=window(month);val result=JSONObject().put("month",month)
        fun totals(start:Long,end:Long):JSONObject {
            val total=JSONObject().put("expense",0).put("income",0).put("expenseCount",0).put("incomeCount",0)
            store.readableDatabase.rawQuery("SELECT direction,COALESCE(SUM(amount),0),COUNT(*) FROM records r WHERE state='POSTED' AND occurred_at>=? AND occurred_at<? AND COALESCE(r.book_uid,'')=? AND NOT (direction='INCOME' AND COALESCE(r.reimburse_offset_batch_uid,'')<>'') AND ${AaModels.NOT_SETTLEMENT_SQL} AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id) GROUP BY direction",arrayOf(start.toString(),end.toString(),bookKey)).use { c ->
                while(c.moveToNext()){val key=if(c.getString(0)=="INCOME")"income" else "expense";total.put(key,c.getLong(1));total.put(key+"Count",c.getInt(2))}
            };return total
        }
        result.put("totals",totals(w.start,w.end));result.put("previous",totals(w.previous,w.start))
        val categories=JSONArray()
        for (row in postedCategoryTotals(w)) {
            categories.put(JSONObject().put("direction",row.direction).put("name",row.name).put("amount",row.amount).put("count",row.count))
        }
        result.put("categories",categories)
        val days=JSONArray();store.readableDatabase.rawQuery("SELECT strftime('%d',occurred_at/1000,'unixepoch','localtime'),direction,SUM(amount),COUNT(*) FROM records r WHERE state='POSTED' AND occurred_at>=? AND occurred_at<? AND COALESCE(r.book_uid,'')=? AND NOT (direction='INCOME' AND COALESCE(r.reimburse_offset_batch_uid,'')<>'') AND ${AaModels.NOT_SETTLEMENT_SQL} AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id) GROUP BY 1,2 ORDER BY 1",arrayOf(w.start.toString(),w.end.toString(),bookKey)).use { c ->
            while(c.moveToNext())days.put(JSONObject().put("day",c.getString(0).toInt()).put("direction",c.getString(1)).put("amount",c.getLong(2)).put("count",c.getInt(3)))
        };result.put("days",days)
        if(expenses!=null) {
            // Use the same selection as the paginated list, including days spanning multiple pages.
            val detailDays=JSONArray()
            store.readableDatabase.rawQuery("""SELECT strftime('%d',occurred_at/1000,'unixepoch','localtime'),SUM(amount),COUNT(*)
                FROM records r WHERE occurred_at>=? AND occurred_at<? AND COALESCE(r.book_uid,'')=? AND ${expenses.predicate}
                AND ${AaModels.NOT_SETTLEMENT_SQL}
                AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id) GROUP BY 1 ORDER BY 1""",
                (listOf(w.start.toString(),w.end.toString(),bookKey)+expenses.categories).toTypedArray()).use { c ->
                while(c.moveToNext())detailDays.put(JSONObject().put("day",c.getString(0).toInt())
                    .put("direction","EXPENSE").put("amount",c.getLong(1)).put("count",c.getInt(2)))
            }
            result.put("detailDays",detailDays)
        }
        val (zeroSpendDays, elapsedDays) = store.zeroSpendStats(month, bookUid)
        result.put("zeroSpendDays", zeroSpendDays)
        result.put("elapsedDays", elapsedDays)
        result.put("postedCount",store.readableDatabase.rawQuery("SELECT COUNT(*) FROM records r WHERE state='POSTED' AND COALESCE(r.book_uid,'')=? AND ${AaModels.NOT_SETTLEMENT_SQL} AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)",arrayOf(bookKey)).use { it.moveToFirst();it.getInt(0) })
        result.put("plans", LedgerPlans(store, bookUid).overview(month, w))
        result.put("activeBookUid", store.normalizeBookUid(bookUid) ?: JSONObject.NULL)
        return result
    }
}
