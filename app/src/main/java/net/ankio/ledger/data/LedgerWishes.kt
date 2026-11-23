package net.ankio.ledger.data

import android.content.ContentValues
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

internal class WishConflict(message: String) : IllegalStateException(message)

internal class LedgerWishes(private val store: LedgerStore) {
    companion object {
        const val MAX_SAVED = 9_007_199_254_740_991L
        val filters = setOf("ALL", "FULFILLED", "TERMINATED")

        fun create(db: SQLiteDatabase) {
            db.execSQL("""CREATE TABLE wishes (
                id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, name TEXT NOT NULL, target INTEGER NOT NULL CHECK(target>0),
                icon TEXT NOT NULL, mode TEXT NOT NULL, installment_day INTEGER, installment_amount INTEGER, target_date TEXT,
                remind INTEGER NOT NULL CHECK(remind IN (0,1)), notified_date TEXT,
                status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','FULFILLED','TERMINATED')),
                is_pinned INTEGER NOT NULL DEFAULT 0 CHECK(is_pinned IN (0,1)), sort_order INTEGER NOT NULL DEFAULT 0,
                saved_cents INTEGER NOT NULL DEFAULT 0 CHECK(saved_cents BETWEEN 0 AND $MAX_SAVED),
                created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
                fulfilled_at INTEGER, actual_spend_cents INTEGER CHECK(actual_spend_cents>0), memorial_photo_key TEXT,
                fulfillment_bill_uid TEXT, terminated_at INTEGER, terminated_saved_cents INTEGER CHECK(terminated_saved_cents>=0),
                transfer_to_wish_id TEXT, CHECK((status='FULFILLED')=(fulfilled_at IS NOT NULL)),
                CHECK((status='TERMINATED')=(terminated_at IS NOT NULL AND terminated_saved_cents IS NOT NULL)))""")
            db.execSQL("CREATE INDEX wishes_active_order ON wishes(status,is_pinned DESC,sort_order,created_at DESC,uid)")
            db.execSQL("""CREATE TABLE wish_records (
                id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, wish_id INTEGER NOT NULL REFERENCES wishes(id),
                record_type TEXT NOT NULL CHECK(record_type IN ('DEPOSIT','WITHDRAW','TRANSFER_OUT','TRANSFER_IN')),
                amount_cents INTEGER NOT NULL, deposit_account_id TEXT, account_name TEXT, related_wish_id TEXT,
                created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, note TEXT NOT NULL DEFAULT '',
                CHECK((record_type IN ('DEPOSIT','TRANSFER_IN') AND amount_cents>0) OR
                    (record_type IN ('WITHDRAW','TRANSFER_OUT') AND amount_cents<0)),
                CHECK((record_type IN ('TRANSFER_OUT','TRANSFER_IN'))=(related_wish_id IS NOT NULL)))""")
            db.execSQL("CREATE INDEX wish_records_timeline ON wish_records(wish_id,deleted_at,created_at DESC,id DESC)")
            db.execSQL("CREATE TABLE wish_action_requests (request_id TEXT PRIMARY KEY, intent TEXT NOT NULL)")
            db.execSQL("ALTER TABLE payment_plans ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0")
            db.execSQL("ALTER TABLE payment_plans ADD COLUMN deleted_at INTEGER")
        }

        fun addBillProvenance(db: SQLiteDatabase) {
            db.execSQL("ALTER TABLE records ADD COLUMN source_type TEXT")
            db.execSQL("ALTER TABLE records ADD COLUMN source_ref_id TEXT")
            db.execSQL("ALTER TABLE records ADD COLUMN idempotency_key TEXT")
            db.execSQL("CREATE UNIQUE INDEX records_idempotency ON records(idempotency_key) WHERE idempotency_key IS NOT NULL")
        }

        fun migrate(db: SQLiteDatabase) {
            create(db)
            db.execSQL("""WITH movements AS (
                SELECT goal_id,amount,recorded_at FROM savings_deposits UNION ALL
                SELECT goal_id,-amount,recorded_at FROM savings_withdrawals
            ), totals AS (SELECT goal_id,sum(amount) AS saved,min(recorded_at) AS created FROM movements GROUP BY goal_id)
            INSERT INTO wishes(id,uid,name,target,icon,mode,installment_day,installment_amount,target_date,remind,notified_date,
                saved_cents,created_at,updated_at)
            SELECT g.id,g.uid,g.name,g.target,g.icon,g.mode,g.installment_day,g.installment_amount,g.target_date,g.remind,g.notified_date,
                coalesce(t.saved,0),coalesce(t.created,0),coalesce(t.created,0)
            FROM savings_goals g LEFT JOIN totals t ON t.goal_id=g.id""")
            db.execSQL("""INSERT INTO wish_records(uid,wish_id,record_type,amount_cents,account_name,created_at,updated_at,note)
                SELECT uid,goal_id,'DEPOSIT',amount,account_name,recorded_at,recorded_at,note FROM savings_deposits UNION ALL
                SELECT uid,goal_id,'WITHDRAW',-amount,account_name,recorded_at,recorded_at,note FROM savings_withdrawals""")
            db.execSQL("DROP TABLE savings_deposits")
            db.execSQL("DROP TABLE savings_withdrawals")
            db.execSQL("DROP TABLE savings_goals")
        }

        fun checkTotals(db: SQLiteDatabase, id: Long): Long {
            val args = arrayOf(id.toString())
            val negative = db.rawQuery("""SELECT 1 FROM wish_records WHERE wish_id=? AND deleted_at IS NULL
                GROUP BY deposit_account_id HAVING sum(amount_cents)<0 LIMIT 1""", args).use { it.moveToFirst() }
            require(!negative) { "不能使对应账户的专款小于零" }
            val saved = db.rawQuery("SELECT coalesce(sum(amount_cents),0) FROM wish_records WHERE wish_id=? AND deleted_at IS NULL", args)
                .use { it.moveToFirst(); it.getLong(0) }
            require(saved in 0..MAX_SAVED) { "累计储蓄金额过大" }
            return saved
        }
    }

    private data class Wish(val id: Long, val uid: String, val name: String, val target: Long, val saved: Long)
    private data class Bucket(val uid: String?, val name: String?, val saved: Long)
    private fun active(db: SQLiteDatabase, id: Long): Wish = db.rawQuery(
        "SELECT uid,name,target,saved_cents,status FROM wishes WHERE id=?", arrayOf(id.toString())
    ).use {
        require(it.moveToFirst()) { "心愿不存在" }
        if (it.getString(4) != "ACTIVE") throw WishConflict("心愿已归档")
        Wish(id, it.getString(0), it.getString(1), it.getLong(2), it.getLong(3))
    }

    private fun buckets(db: SQLiteDatabase, id: Long): List<Bucket> = db.rawQuery("""SELECT deposit_account_id,max(account_name),sum(amount_cents)
        FROM wish_records WHERE wish_id=? AND deleted_at IS NULL GROUP BY deposit_account_id HAVING sum(amount_cents)>0
        ORDER BY deposit_account_id""", arrayOf(id.toString())).use { c ->
        buildList { while (c.moveToNext()) add(Bucket(c.getString(0), c.getString(1), c.getLong(2))) }
    }

    fun overview(db: SQLiteDatabase): JSONObject {
        val goals = JSONArray()
        var total = 0L
        db.rawQuery("""SELECT g.id,g.name,g.target,g.saved_cents,g.created_at,g.icon,g.mode,g.installment_day,
            g.installment_amount,g.target_date,g.remind,g.is_pinned,g.updated_at FROM wishes g WHERE g.status='ACTIVE'
            ORDER BY g.is_pinned DESC,g.sort_order,g.created_at DESC,g.uid""", null).use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val saved = c.getLong(3)
                total += saved
                val groups = JSONArray()
                for (bucket in buckets(db, id)) groups.put(JSONObject().put("accountUid", bucket.uid ?: JSONObject.NULL)
                    .put("accountName", if (bucket.uid == null) JSONObject.NULL else bucket.name).put("saved", bucket.saved))
                goals.put(JSONObject().put("id", id).put("name", c.getString(1)).put("target", c.getLong(2)).put("saved", saved)
                    .put("activeDays", days(c.getLong(4))).put("icon", c.getString(5)).put("mode", c.getString(6))
                    .put("installmentDay", c.number(7)).put("installmentAmount", c.number(8)).put("targetDate", c.text(9))
                    .put("remind", c.getInt(10) == 1).put("isPinned", c.getInt(11) == 1).put("buckets", groups)
                    .put("updatedAt",c.getLong(12)))
            }
        }
        val archived = db.rawQuery("SELECT count(*) FROM wishes WHERE status<>'ACTIVE'", null).use { it.moveToFirst(); it.getLong(0) }
        return JSONObject().put("goals", goals).put("totalActiveSavedCents", total).put("archivedCount", archived)
    }

    fun movements(id: Long, offset: Int): JSONObject {
        val rows = JSONArray()
        val more = store.readableDatabase.rawQuery("""SELECT r.id,r.amount_cents,r.created_at,r.note,r.account_name,r.record_type,
            coalesce(a.id,0),w.status FROM wish_records r JOIN wishes w ON w.id=r.wish_id
            LEFT JOIN accounts a ON a.uid=r.deposit_account_id WHERE r.wish_id=? AND r.deleted_at IS NULL
            ORDER BY r.created_at DESC,r.id DESC LIMIT 31 OFFSET ?""", arrayOf(id.toString(), offset.toString())).use { c ->
            while (rows.length() < 30 && c.moveToNext()) {
                val amount = c.getLong(1)
                val type = c.getString(5)
                rows.put(JSONObject().put("id", c.getLong(0)).put("amount", kotlin.math.abs(amount)).put("at", c.getLong(2))
                    .put("note", c.getString(3)).put("accountName", c.text(4)).put("recordType", type).put("accountId", c.getLong(6))
                    .put("withdrawal", amount < 0).put("editable", c.getString(7) == "ACTIVE" && type in setOf("DEPOSIT","WITHDRAW")))
            }
            rows.length() == 30 && c.moveToNext()
        }
        return JSONObject().put("rows", rows).put("hasMore", more)
    }

    fun earmarks(db: SQLiteDatabase = store.readableDatabase): Map<String, Long> = db.rawQuery("""SELECT r.deposit_account_id,sum(r.amount_cents)
        FROM wish_records r JOIN wishes w ON w.id=r.wish_id WHERE w.status='ACTIVE' AND r.deleted_at IS NULL
        AND r.deposit_account_id IS NOT NULL GROUP BY r.deposit_account_id""", null).use { c ->
        buildMap { while (c.moveToNext()) put(c.getString(0), c.getLong(1)) }
    }

    fun archive(filter: String, cursorAt: Long?, cursorId: Long?): JSONObject {
        require(filter in filters) { "历史心愿筛选无效" }
        val db = store.readableDatabase
        var fulfilled = 0L; var terminated = 0L; var sum = 0L; var duration = 0L
        db.rawQuery("SELECT status,coalesce(actual_spend_cents,saved_cents),created_at,fulfilled_at FROM wishes WHERE status<>'ACTIVE'", null).use { c ->
            while (c.moveToNext()) if (c.getString(0) == "FULFILLED") {
                fulfilled++; sum += c.getLong(1); duration += days(c.getLong(2), localDate(c.getLong(3)))
            } else terminated++
        }
        val args = mutableListOf<String>()
        val status = if (filter == "ALL") "w.status<>'ACTIVE'" else "w.status=?".also { args += filter }
        val cursor = if (cursorAt == null) "" else "AND (coalesce(w.fulfilled_at,w.terminated_at),w.id)<(?,?)".also {
            args += cursorAt.toString(); args += requireNotNull(cursorId).toString()
        }
        val rows = JSONArray()
        val more = db.rawQuery("""SELECT w.id,w.name,w.icon,w.status,w.target,w.saved_cents,w.created_at,w.fulfilled_at,
            w.actual_spend_cents,w.memorial_photo_key,w.fulfillment_bill_uid,w.terminated_at,w.terminated_saved_cents,t.name,
            (SELECT count(*) FROM wish_records r WHERE r.wish_id=w.id AND r.deleted_at IS NULL AND r.record_type='DEPOSIT')
            FROM wishes w LEFT JOIN wishes t ON t.uid=w.transfer_to_wish_id WHERE $status $cursor
            ORDER BY coalesce(w.fulfilled_at,w.terminated_at) DESC,w.id DESC LIMIT 21""", args.toTypedArray()).use { c ->
            while (rows.length() < 20 && c.moveToNext()) {
                val done = c.getString(3) == "FULFILLED"
                val at = c.getLong(if (done) 7 else 11)
                rows.put(JSONObject().put("id", c.getLong(0)).put("name", c.getString(1)).put("icon", c.getString(2))
                    .put("status", c.getString(3)).put("target", c.getLong(4)).put("saved", c.getLong(5)).put("at", at)
                    .put("durationDays", days(c.getLong(6), localDate(at))).put("actualSpendCents", if (done && c.isNull(8)) c.getLong(5) else c.number(8))
                    .put("memorialPhotoKey", c.text(9)).put("recorded", !c.isNull(10)).put("terminatedSavedCents", c.number(12))
                    .put("transferTargetWishName", c.text(13)).put("checkinCount", c.getLong(14)))
            }
            rows.length() == 20 && c.moveToNext()
        }
        return JSONObject().put("book", store.databaseName).put("rows", rows).put("hasMore", more).put("fulfilledCount", fulfilled)
            .put("terminatedCount", terminated).put("totalSpendCents", sum).put("averageDays", if (fulfilled == 0L) 0 else duration.toDouble() / fulfilled)
    }

    private fun insertRecord(db: SQLiteDatabase, wish: Wish, type: String, amount: Long, bucket: Bucket, now: Long,
                             note: String = "", related: String? = null, uid: String = UUID.randomUUID().toString()) {
        db.insertOrThrow("wish_records", null, ContentValues().apply {
            put("uid", uid); put("wish_id", wish.id); put("record_type", type); put("amount_cents", amount)
            put("deposit_account_id", bucket.uid); put("account_name", bucket.name); put("related_wish_id", related)
            put("created_at", now); put("updated_at", now); put("note", note)
        })
    }

    private fun update(db: SQLiteDatabase, wish: Wish, now: Long, values: ContentValues.() -> Unit = {}) {
        db.update("wishes", ContentValues().apply {
            put("saved_cents", checkTotals(db, wish.id)); put("updated_at", now); values()
        }, "id=?", arrayOf(wish.id.toString()))
    }

    fun commit(request: String, id: Long, intent: JSONObject) {
        val db = store.writableDatabase
        db.beginTransaction()
        try {
            val retained = db.rawQuery("SELECT intent FROM wish_action_requests WHERE request_id=?", arrayOf(request)).use {
                if (it.moveToFirst()) it.getString(0) else null
            }
            if (retained != null) {
                if (retained != intent.toString()) throw WishConflict("此表单已提交，请重新打开")
                db.setTransactionSuccessful(); return
            }
            val wish = active(db, id)
            val now = System.currentTimeMillis()
            val action = intent.getString("action")
            fun account(): Bucket {
                val aid = intent.getLong("accountId")
                if (aid == 0L) return Bucket(null, null, 0)
                val a = requireNotNull(store.getAccount(aid)?.takeIf { it.type == AccountType.ASSET }) { "所选资产已不存在" }
                return Bucket(a.uid, a.name, 0)
            }
            when (action) {
                "deposit", "withdraw" -> {
                    val amount = intent.getLong("amount")
                    require(amount in 1..Money.MAX_CENTS) { "金额无效" }
                    if (action == "deposit" && intent.getBoolean("fill") && amount != wish.target - wish.saved)
                        throw WishConflict("补齐金额已变化，请重新选择")
                    val out = action == "withdraw"
                    insertRecord(db, wish, if (out) "WITHDRAW" else "DEPOSIT", if (out) -amount else amount, account(), now,
                        intent.getString("note"), uid = request)
                    update(db, wish, now)
                }
                "edit_record", "delete_record" -> {
                    val args = arrayOf(intent.getLong("recordId").toString(), id.toString())
                    val type = db.rawQuery("SELECT record_type FROM wish_records WHERE id=? AND wish_id=? AND deleted_at IS NULL", args).use {
                        require(it.moveToFirst()) { "流水不存在" }; it.getString(0)
                    }
                    if (type !in setOf("DEPOSIT","WITHDRAW")) throw WishConflict("结转流水不可修改或删除")
                    db.update("wish_records", ContentValues().apply {
                        put("updated_at", now)
                        if (action == "delete_record") put("deleted_at", now) else {
                            val amount = intent.getLong("amount")
                            require(amount in 1..Money.MAX_CENTS) { "金额无效" }
                            put("amount_cents", if (type == "WITHDRAW") -amount else amount)
                            if (intent.has("accountId")) {
                                val bucket = account()
                                put("deposit_account_id", bucket.uid); put("account_name", bucket.name)
                            }
                        }
                    }, "id=? AND wish_id=?", args)
                    update(db, wish, now)
                }
                "pin" -> update(db, wish, now) { put("is_pinned", intent.getBoolean("isPinned")) }
                "fulfill" -> {
                    val amount = intent.getLong("actualSpendCents")
                    require(amount in 1..Money.MAX_CENTS) { "实付金额必须大于零" }
                    val key = intent.getString("photoKey").ifEmpty { null }
                    val bill = if (intent.getBoolean("syncToLedger")) {
                        val date = LocalDate.parse(intent.getString("billDate"))
                        store.saveEdited(LedgerRecord(capture = Capture(Source.MANUAL,"wish-fulfill","",now),
                            bill = ParsedBill(amount,Direction.EXPENSE,wish.name,intent.getString("category"),
                                date.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli(),null,true,"",true),
                            state = RecordState.POSTED, note = intent.getString("remark"),
                            sourceType = "WISH_FULFILL", sourceRefId = wish.uid, idempotencyKey = request))
                    } else null
                    update(db, wish, now) {
                        put("status", "FULFILLED"); put("fulfilled_at", now); put("actual_spend_cents", amount)
                        put("memorial_photo_key", key); put("fulfillment_bill_uid", bill?.uid)
                    }
                }
                "terminate" -> {
                    val target = if (intent.getString("disposeMode") == "TRANSFER_TO_WISH") {
                        require(wish.saved > 0) { "没有可结转的金额" }
                        active(db, intent.getLong("targetId")).also { require(it.id != id) { "不能结转至原心愿" } }
                    } else null
                    if (target != null) {
                        for (b in buckets(db, wish.id)) {
                            insertRecord(db, wish, "TRANSFER_OUT", -b.saved, b, now, related = target.uid)
                            insertRecord(db, target, "TRANSFER_IN", b.saved, b, now, related = wish.uid)
                        }
                        update(db, target, now)
                    }
                    update(db, wish, now) {
                        put("status", "TERMINATED"); put("terminated_at", now); put("terminated_saved_cents", wish.saved)
                        put("transfer_to_wish_id", target?.uid)
                    }
                }
                else -> error("未知心愿操作")
            }
            db.insertOrThrow("wish_action_requests", null, ContentValues().apply { put("request_id", request); put("intent", intent.toString()) })
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    private fun Cursor.text(column: Int): Any = getString(column) ?: JSONObject.NULL
    private fun Cursor.number(column: Int): Any = if (isNull(column)) JSONObject.NULL else getLong(column)
    private fun localDate(ms: Long) = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).toLocalDate()
    private fun days(ms: Long, date: LocalDate = LocalDate.now()) = if (ms == 0L) 1L else maxOf(1L, ChronoUnit.DAYS.between(localDate(ms), date))
}
