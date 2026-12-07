package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.*
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.Locale
import java.util.UUID

/**
 * Local persistence & business coordinators for:
 * 1. Split Bill & Merge Restore (合并付款一键拆单与无损合并还原)
 * 2. Monthly Cashflow Calendar & Heatmap (月度收支日历热力图与未来扣款同屏透视)
 * 3. Durable Gear & Cost-Per-Use Studio (大件装备库与按天/按次使用回本追踪)
 * 4. IOU & Gift Social Ledger (亲友借垫款核销池与人情份子钱往来簿)
 * 5. Dynamic Safe-to-Spend Daily Allowance (动态今日安全可花额度)
 */
internal object PersonalFinanceStore {
    private val GIFT_EVENTS = setOf("结婚", "满月周岁", "乔迁", "升学", "压岁红包", "祝寿探望", "其他礼金")
    internal val GIFT_RELATION_GROUPS = setOf("", "亲戚", "朋友", "同事", "同学")
    private val IOU_SCENES = setOf("帮人垫付", "现金外借", "押金待退", "亲友周转")
    private val GEAR_ICONS = setOf("laptop", "mobile", "camera", "gamepad", "dumbbell", "home", "car", "bag", "sparkles")

    internal fun normalizeGiftRelationGroup(raw: String?): String {
        val clean = (raw ?: "").trim().take(12)
        return if (clean in GIFT_RELATION_GROUPS) clean else ""
    }

    fun ensureTables(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS bill_split_groups (
                group_uid TEXT PRIMARY KEY NOT NULL,
                primary_record_uid TEXT NOT NULL,
                book_uid TEXT,
                original_amount_cents INTEGER NOT NULL CHECK(original_amount_cents > 0),
                original_direction TEXT NOT NULL,
                original_merchant TEXT NOT NULL,
                original_category TEXT NOT NULL,
                original_note TEXT NOT NULL DEFAULT '',
                original_reimburse_status TEXT NOT NULL DEFAULT 'NONE',
                original_exclude_budget INTEGER NOT NULL DEFAULT 0,
                original_occurred_at INTEGER NOT NULL,
                created_at INTEGER NOT NULL
            )""",
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS bill_split_items (
                record_uid TEXT PRIMARY KEY NOT NULL,
                group_uid TEXT NOT NULL,
                line_index INTEGER NOT NULL,
                amount_cents INTEGER NOT NULL,
                category TEXT NOT NULL
            )""",
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS bill_split_items_group ON bill_split_items(group_uid, line_index)")

        db.execSQL(
            """CREATE TABLE IF NOT EXISTS gear_items (
                uid TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT '数码装备',
                icon TEXT NOT NULL DEFAULT 'laptop',
                purchase_cents INTEGER NOT NULL CHECK(purchase_cents > 0),
                resale_cents INTEGER NOT NULL DEFAULT 0 CHECK(resale_cents >= 0),
                purchased_date TEXT NOT NULL,
                mode TEXT NOT NULL DEFAULT 'DAILY' CHECK(mode IN ('DAILY','PER_USE')),
                use_count INTEGER NOT NULL DEFAULT 0 CHECK(use_count >= 0),
                target_unit_cents INTEGER,
                status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','RETIRED')),
                retired_date TEXT,
                source_record_uid TEXT,
                book_uid TEXT,
                note TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            )""",
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS gear_items_status ON gear_items(status, purchased_date DESC)")

        db.execSQL(
            """CREATE TABLE IF NOT EXISTS social_iou_items (
                uid TEXT PRIMARY KEY NOT NULL,
                counterparty TEXT NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('LENT','BORROWED')),
                scene TEXT NOT NULL DEFAULT '帮人垫付',
                principal_cents INTEGER NOT NULL CHECK(principal_cents > 0),
                repaid_cents INTEGER NOT NULL DEFAULT 0 CHECK(repaid_cents >= 0),
                occurred_at INTEGER NOT NULL,
                settled_at INTEGER,
                source_record_uid TEXT,
                note TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            )""",
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS social_iou_open ON social_iou_items(settled_at, occurred_at DESC)")

        db.execSQL(
            """CREATE TABLE IF NOT EXISTS social_gift_records (
                uid TEXT PRIMARY KEY NOT NULL,
                contact_name TEXT NOT NULL,
                direction TEXT NOT NULL CHECK(direction IN ('SENT','RECEIVED')),
                event_type TEXT NOT NULL DEFAULT '结婚',
                amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
                occurred_date TEXT NOT NULL,
                source_record_uid TEXT,
                note TEXT NOT NULL DEFAULT '',
                relation_group TEXT NOT NULL DEFAULT '',
                ceremony_tag TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            )""",
        )
        ensureGiftColumns(db)
        db.execSQL("CREATE INDEX IF NOT EXISTS social_gift_contact ON social_gift_records(contact_name, occurred_date DESC)")
        DirectionFiveStore.ensureTables(db)
    }

    private fun ensureGiftColumns(db: SQLiteDatabase) {
        val cols = hashSetOf<String>()
        db.rawQuery("PRAGMA table_info(social_gift_records)", null).use { c ->
            val nameIdx = c.getColumnIndex("name")
            while (c.moveToNext()) {
                if (nameIdx >= 0) cols.add(c.getString(nameIdx))
            }
        }
        if ("relation_group" !in cols) {
            db.execSQL("ALTER TABLE social_gift_records ADD COLUMN relation_group TEXT NOT NULL DEFAULT ''")
        }
        if ("ceremony_tag" !in cols) {
            db.execSQL("ALTER TABLE social_gift_records ADD COLUMN ceremony_tag TEXT NOT NULL DEFAULT ''")
        }
    }

    private fun hasTable(db: SQLiteDatabase, table: String): Boolean =
        db.rawQuery("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1", arrayOf(table))
            .use { it.moveToFirst() }

    // =========================================================================
    // 1. Split Bill & Lossless Merge Restore (合并付款一键拆单与合并还原)
    // =========================================================================

    fun originalSplitAmountForPrimaryUid(db: SQLiteDatabase, recordUid: String, direction: Direction?): Long? {
        if (direction == null || !hasTable(db, "bill_split_groups")) return null
        return db.rawQuery(
            "SELECT original_amount_cents FROM bill_split_groups WHERE primary_record_uid = ? AND original_direction = ? LIMIT 1",
            arrayOf(recordUid, direction.name),
        ).use { c -> if (c.moveToFirst()) c.getLong(0) else null }
    }

    fun onRecordDeleted(db: SQLiteDatabase, recordUid: String?) {
        if (recordUid.isNullOrBlank() || !hasTable(db, "bill_split_items")) return
        val groupUid = db.rawQuery(
            "SELECT group_uid FROM bill_split_items WHERE record_uid = ? LIMIT 1",
            arrayOf(recordUid),
        ).use { if (it.moveToFirst()) it.getString(0) else null } ?: return
        db.delete("bill_split_items", "record_uid = ?", arrayOf(recordUid))
        val remaining = db.rawQuery(
            "SELECT COUNT(*) FROM bill_split_items WHERE group_uid = ?",
            arrayOf(groupUid),
        ).use { if (it.moveToFirst()) it.getInt(0) else 0 }
        if (remaining <= 1) {
            db.delete("bill_split_items", "group_uid = ?", arrayOf(groupUid))
            db.delete("bill_split_groups", "group_uid = ?", arrayOf(groupUid))
        }
    }

    fun splitGroupInfo(store: LedgerStore, recordId: Long): JSONObject = synchronized(store) {
        val db = store.readableDatabase
        if (!hasTable(db, "bill_split_items")) {
            return JSONObject().put("ok", true).put("isSplit", false)
        }
        val target = store.get(recordId) ?: return JSONObject().put("ok", false).put("error", "账单不存在")
        val groupUid = db.rawQuery(
            "SELECT group_uid FROM bill_split_items WHERE record_uid = ? LIMIT 1",
            arrayOf(target.uid),
        ).use { if (it.moveToFirst()) it.getString(0) else null }

        val canSplit = groupUid == null &&
            target.state == RecordState.POSTED &&
            target.bill.refund == null &&
            (target.bill.amountCents ?: 0L) >= 2L

        if (groupUid == null) {
            val hasScreenshot = store.screenshot(target.id) != null ||
                store.captureHistory(target.id).any { it.hasScreenshot }
            return JSONObject()
                .put("ok", true)
                .put("isSplit", false)
                .put("canSplit", canSplit)
                .put("hasScreenshot", hasScreenshot)
                .put("recordId", target.id)
                .put("recordUid", target.uid)
                .put("amountCents", target.bill.amountCents ?: 0L)
                .put("direction", target.bill.direction?.name ?: "EXPENSE")
                .put("merchant", target.bill.merchant)
                .put("category", target.bill.category)
                .put("note", target.note)
        }

        val groupMeta = db.rawQuery(
            """SELECT primary_record_uid, original_amount_cents, original_merchant, original_category, original_note
               FROM bill_split_groups WHERE group_uid = ? LIMIT 1""",
            arrayOf(groupUid),
        ).use { c ->
            if (!c.moveToFirst()) null
            else JSONObject()
                .put("groupUid", groupUid)
                .put("primaryRecordUid", c.getString(0))
                .put("originalAmountCents", c.getLong(1))
                .put("originalMerchant", c.getString(2))
                .put("originalCategory", c.getString(3))
                .put("originalNote", c.getString(4))
        } ?: return JSONObject().put("ok", true).put("isSplit", false).put("canSplit", canSplit)

        val siblings = JSONArray()
        val allRecordsByUid = store.all().associateBy { it.uid }
        db.rawQuery(
            "SELECT record_uid, line_index, amount_cents, category FROM bill_split_items WHERE group_uid = ? ORDER BY line_index ASC",
            arrayOf(groupUid),
        ).use { c ->
            while (c.moveToNext()) {
                val rUid = c.getString(0)
                val live = allRecordsByUid[rUid]
                siblings.put(
                    JSONObject()
                        .put("recordUid", rUid)
                        .put("recordId", live?.id ?: 0L)
                        .put("lineIndex", c.getInt(1))
                        .put("amountCents", live?.bill?.amountCents ?: c.getLong(2))
                        .put("category", live?.bill?.category ?: c.getString(3))
                        .put("merchant", live?.bill?.merchant ?: groupMeta.optString("originalMerchant"))
                        .put("note", live?.note ?: "")
                        .put("isCurrent", rUid == target.uid),
                )
            }
        }

        JSONObject()
            .put("ok", true)
            .put("isSplit", true)
            .put("canSplit", false)
            .put("group", groupMeta)
            .put("siblings", siblings)
    }

    private val BUILTIN_EXPENSE_CATS = listOf("餐饮", "交通", "购物", "娱乐", "居住", "医疗", "教育", "服饰", "日用", "通讯", "人情", "其他")
    private val BUILTIN_INCOME_CATS = listOf("工资", "奖金", "礼物", "退款", "其他收入")

    fun availableSplitCategories(store: LedgerStore, direction: Direction): List<String> {
        val base = if (direction == Direction.INCOME) BUILTIN_INCOME_CATS else BUILTIN_EXPENSE_CATS
        val custom = runCatching {
            store.customCategories().filter { it.direction == direction }.map { it.name }
        }.getOrDefault(emptyList())
        return (base + custom).map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    }

    fun validateSplittableRecord(store: LedgerStore, recordId: Long): LedgerRecord = synchronized(store) {
        val db = store.writableDatabase
        ensureTables(db)
        val parent = store.get(recordId) ?: throw IllegalArgumentException("原账单不存在或已删除")
        require(parent.state == RecordState.POSTED) { "请先确认入账后再拆分账单" }
        require(parent.bill.refund == null) { "含退款记录的账单暂不支持拆单" }
        val parentAmount = parent.bill.amountCents ?: 0L
        require(parentAmount >= 2L) { "账单金额过小，无法拆分" }

        val alreadySplit = db.rawQuery(
            "SELECT 1 FROM bill_split_items WHERE record_uid = ? LIMIT 1",
            arrayOf(parent.uid),
        ).use { it.moveToFirst() }
        require(!alreadySplit) { "该账单已是拆单子项，如需重拆请先合并还原" }
        parent
    }

    fun buildReceiptOcrJson(
        record: LedgerRecord,
        pages: List<ReceiptPageLines>,
        availableCategories: List<String>,
    ): JSONObject {
        val parentAmountCents = record.bill.amountCents ?: 0L
        val direction = record.bill.direction ?: Direction.EXPENSE
        val fallbackCategory = record.bill.category.trim().ifBlank {
            availableCategories.firstOrNull() ?: if (direction == Direction.INCOME) "其他收入" else "日用"
        }
        val doc = ReceiptLineItemParser.parsePages(
            pages = pages,
            parentAmountCents = parentAmountCents,
            availableCategories = availableCategories,
            fallbackCategory = fallbackCategory,
            direction = direction,
        )
        val itemsArr = JSONArray()
        for (item in doc.items) {
            val altArr = JSONArray()
            for (alt in item.altAmountsCents) altArr.put(alt)
            itemsArr.put(
                JSONObject()
                    .put("id", item.id)
                    .put("name", item.name)
                    .put("amountCents", item.amountCents)
                    .put("quantity", item.quantity)
                    .put("altAmountsCents", altArr)
                    .put("category", item.suggestedCategory),
            )
        }
        val suggestedMode = if (
            doc.items.isNotEmpty() &&
            doc.discountCents == 0L &&
            parentAmountCents > 0L &&
            doc.rawItemsTotalCents * 100L < parentAmountCents * 70L
        ) {
            SplitApportionMode.RESIDUAL_TO_PRIMARY.name
        } else {
            SplitApportionMode.PROPORTIONAL.name
        }
        return JSONObject()
            .put("ok", true)
            .put("items", itemsArr)
            .put("extraFeeCents", doc.extraFeeCents)
            .put("discountCents", doc.discountCents)
            .put("feeLabels", JSONArray(doc.feeLabels))
            .put("discountLabels", JSONArray(doc.discountLabels))
            .put("rawItemsTotalCents", doc.rawItemsTotalCents)
            .put("parentAmountCents", parentAmountCents)
            .put("primaryCategory", fallbackCategory)
            .put("suggestedMode", suggestedMode)
            .put("pageCount", pages.size)
    }

    fun previewReceiptApportion(store: LedgerStore, input: JSONObject): JSONObject = synchronized(store) {
        val recordId = input.optLong("recordId", 0L)
        val parent = validateSplittableRecord(store, recordId)
        val parentAmount = parent.bill.amountCents ?: 0L
        val modeName = input.optString("mode", SplitApportionMode.PROPORTIONAL.name)
        val mode = runCatching { SplitApportionMode.valueOf(modeName) }.getOrDefault(SplitApportionMode.PROPORTIONAL)
        val itemsJson = input.optJSONArray("items") ?: JSONArray()
        val selected = List(itemsJson.length()) { idx ->
            val obj = itemsJson.getJSONObject(idx)
            SelectedReceiptItem(
                name = obj.optString("name", "").trim(),
                amountCents = obj.optLong("amountCents", 0L),
                quantity = obj.optInt("quantity", 1).coerceIn(1, 99),
                category = obj.optString("category", "").trim(),
                standalone = obj.optBoolean("standalone", false),
                reimbursePending = obj.optBoolean("reimbursePending", parent.reimburseStatus == "PENDING"),
            )
        }
        val res = BillSplitApportioner.apportion(
            parentAmountCents = parentAmount,
            primaryCategory = parent.bill.category,
            items = selected,
            mode = mode,
        )
        val linesArr = JSONArray()
        for (line in res.lines) {
            linesArr.put(
                JSONObject()
                    .put("category", line.category)
                    .put("rawCents", line.rawCents)
                    .put("amountCents", line.amountCents)
                    .put("note", line.note)
                    .put("itemCount", line.itemCount)
                    .put("standalone", line.standalone)
                    .put("reimbursePending", line.reimbursePending),
            )
        }
        JSONObject()
            .put("ok", res.ok)
            .put("mode", res.mode.name)
            .put("rawSelectedTotalCents", res.rawSelectedTotalCents)
            .put("adjustmentCents", res.adjustmentCents)
            .put("lines", linesArr)
            .put("error", res.error ?: JSONObject.NULL)
    }

    fun splitRecord(store: LedgerStore, recordId: Long, linesArray: JSONArray, nowMs: Long = System.currentTimeMillis()): JSONObject =
        synchronized(store) {
            val db = store.writableDatabase
            val parent = validateSplittableRecord(store, recordId)
            val parentAmount = parent.bill.amountCents ?: 0L

            require(linesArray.length() in BillSplitPlanner.MIN_LINES..BillSplitPlanner.MAX_LINES) {
                "拆单明细须为 ${BillSplitPlanner.MIN_LINES} 至 ${BillSplitPlanner.MAX_LINES} 笔"
            }

            val draftLines = List(linesArray.length()) { idx ->
                val item = linesArray.getJSONObject(idx)
                BillSplitPlanner.SplitDraftLine(
                    category = item.optString("category", "").trim(),
                    amountCents = item.optLong("amountCents", 0L),
                    merchant = item.optString("merchant", "").trim(),
                    note = item.optString("note", "").trim(),
                    reimbursePending = item.optBoolean("reimbursePending", parent.reimburseStatus == "PENDING"),
                    excludeFromBudget = item.optBoolean("excludeFromBudget", parent.excludeFromBudget),
                )
            }

            val validated = BillSplitPlanner.validate(parentAmount, parent.bill.merchant, draftLines)
            val parentScreenshot = store.screenshot(parent.id)
            val parentIcon = store.merchantIcon(parent.id)
            val groupUid = UUID.randomUUID().toString()

            // Remove any installment bound to the unsplit parent before splitting
            LedgerInstallments.deleteInstallment(store, parent.uid)

            val createdIds = mutableListOf<Long>()
            db.beginTransaction()
            try {
                db.insertOrThrow(
                    "bill_split_groups",
                    null,
                    ContentValues().apply {
                        put("group_uid", groupUid)
                        put("primary_record_uid", parent.uid)
                        if (parent.bookUid == null) putNull("book_uid") else put("book_uid", parent.bookUid)
                        put("original_amount_cents", parentAmount)
                        put("original_direction", (parent.bill.direction ?: Direction.EXPENSE).name)
                        put("original_merchant", parent.bill.merchant)
                        put("original_category", parent.bill.category)
                        put("original_note", parent.note)
                        put("original_reimburse_status", parent.reimburseStatus)
                        put("original_exclude_budget", if (parent.excludeFromBudget) 1 else 0)
                        put("original_occurred_at", parent.bill.occurredAt)
                        put("created_at", nowMs)
                    },
                )

                // Line #1 updates the original record in place so primary screenshot, history, and orderId dedup anchor stay intact.
                val first = validated.first()
                val updatedFirst = store.saveEdited(
                    parent.copy(
                        bill = parent.bill.copy(
                            amountCents = first.amountCents,
                            merchant = first.merchant,
                            category = first.category,
                        ),
                        note = first.note,
                        reimburseStatus = if (parent.bill.direction == Direction.EXPENSE && first.reimbursePending) "PENDING" else "NONE",
                        excludeFromBudget = parent.bill.direction == Direction.EXPENSE && (first.excludeFromBudget || first.reimbursePending),
                    ),
                )
                createdIds.add(updatedFirst.id)
                db.insertOrThrow(
                    "bill_split_items",
                    null,
                    ContentValues().apply {
                        put("record_uid", updatedFirst.uid)
                        put("group_uid", groupUid)
                        put("line_index", 1)
                        put("amount_cents", first.amountCents)
                        put("category", first.category)
                    },
                )

                // Lines #2..N are inserted as sibling POSTED records sharing occurredAt, bookUid, screenshot, and icon.
                for (line in validated.drop(1)) {
                    val childUid = UUID.randomUUID().toString()
                    val childSaved = store.saveEdited(
                        LedgerRecord(
                            uid = childUid,
                            capture = Capture(
                                source = parent.capture.source,
                                origin = parent.capture.origin,
                                text = parent.capture.text,
                                receivedAt = parent.capture.receivedAt,
                            ),
                            bill = ParsedBill(
                                amountCents = line.amountCents,
                                direction = parent.bill.direction ?: Direction.EXPENSE,
                                merchant = line.merchant,
                                category = line.category,
                                occurredAt = parent.bill.occurredAt,
                                transactionId = null, // Order identity stays anchored on primary child #1
                                reliable = true,
                                reason = "",
                                timeExplicit = parent.bill.timeExplicit,
                            ),
                            state = RecordState.POSTED,
                            note = line.note,
                            bookUid = parent.bookUid,
                            reimburseStatus = if (parent.bill.direction == Direction.EXPENSE && line.reimbursePending) "PENDING" else "NONE",
                            excludeFromBudget = parent.bill.direction == Direction.EXPENSE && (line.excludeFromBudget || line.reimbursePending),
                        ),
                    )
                    if (parentScreenshot != null) {
                        store.attachScreenshotWithHistory(childSaved.id, parentScreenshot, parent.capture.receivedAt, line.amountCents, parent.capture.text)
                    }
                    if (parentIcon != null) {
                        runCatching { store.restoreMerchantIcon(childSaved.id, parentIcon) }
                    }
                    createdIds.add(childSaved.id)
                    db.insertOrThrow(
                        "bill_split_items",
                        null,
                        ContentValues().apply {
                            put("record_uid", childSaved.uid)
                            put("group_uid", groupUid)
                            put("line_index", line.index)
                            put("amount_cents", line.amountCents)
                            put("category", line.category)
                        },
                    )
                }

                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }

            JSONObject()
                .put("ok", true)
                .put("groupUid", groupUid)
                .put("primaryRecordId", createdIds.first())
                .put("splitCount", createdIds.size)
        }

    fun unsplitRecord(store: LedgerStore, recordId: Long): JSONObject = synchronized(store) {
        val db = store.writableDatabase
        ensureTables(db)
        val current = store.get(recordId) ?: throw IllegalArgumentException("账单不存在或已删除")
        val groupUid = db.rawQuery(
            "SELECT group_uid FROM bill_split_items WHERE record_uid = ? LIMIT 1",
            arrayOf(current.uid),
        ).use { if (it.moveToFirst()) it.getString(0) else null }
            ?: throw IllegalArgumentException("该账单不属于拆单组合")

        data class GroupSnapshot(
            val primaryUid: String,
            val bookUid: String?,
            val amountCents: Long,
            val direction: Direction,
            val merchant: String,
            val category: String,
            val note: String,
            val reimburseStatus: String,
            val excludeBudget: Boolean,
            val occurredAt: Long,
        )

        val snap = db.rawQuery(
            """SELECT primary_record_uid, book_uid, original_amount_cents, original_direction,
                      original_merchant, original_category, original_note, original_reimburse_status,
                      original_exclude_budget, original_occurred_at
               FROM bill_split_groups WHERE group_uid = ? LIMIT 1""",
            arrayOf(groupUid),
        ).use { c ->
            require(c.moveToFirst()) { "拆单原始快照不存在" }
            GroupSnapshot(
                primaryUid = c.getString(0),
                bookUid = if (c.isNull(1)) null else c.getString(1),
                amountCents = c.getLong(2),
                direction = runCatching { Direction.valueOf(c.getString(3)) }.getOrDefault(Direction.EXPENSE),
                merchant = c.getString(4),
                category = c.getString(5),
                note = c.getString(6),
                reimburseStatus = c.getString(7),
                excludeBudget = c.getInt(8) == 1,
                occurredAt = c.getLong(9),
            )
        }

        val itemUids = db.rawQuery(
            "SELECT record_uid FROM bill_split_items WHERE group_uid = ? ORDER BY line_index ASC",
            arrayOf(groupUid),
        ).use { c -> buildList { while (c.moveToNext()) add(c.getString(0)) } }

        val byUid = store.all().associateBy { it.uid }
        val survivor = byUid[snap.primaryUid] ?: itemUids.firstNotNullOfOrNull { byUid[it] }
            ?: throw IllegalArgumentException("拆单子账单均已删除，无法合并还原")

        db.beginTransaction()
        try {
            db.delete("bill_split_items", "group_uid = ?", arrayOf(groupUid))
            db.delete("bill_split_groups", "group_uid = ?", arrayOf(groupUid))

            for (uid in itemUids) {
                if (uid == survivor.uid) continue
                byUid[uid]?.let { store.delete(it.id) }
            }

            store.saveEdited(
                survivor.copy(
                    bill = survivor.bill.copy(
                        amountCents = snap.amountCents,
                        direction = snap.direction,
                        merchant = snap.merchant,
                        category = snap.category,
                        occurredAt = snap.occurredAt,
                    ),
                    bookUid = snap.bookUid,
                    note = snap.note,
                    reimburseStatus = snap.reimburseStatus,
                    excludeFromBudget = snap.excludeBudget,
                ),
            )
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }

        JSONObject()
            .put("ok", true)
            .put("restoredRecordId", survivor.id)
            .put("restoredAmountCents", snap.amountCents)
    }

    // =========================================================================
    // 2. Monthly Cashflow Calendar & Heatmap (月度收支日历热力图)
    // =========================================================================

    fun calendarHeatmap(
        store: LedgerStore,
        month: String,
        bookUid: String? = store.activeBookUid(),
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val ym = YearMonth.parse(month.trim())
        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val cleanBook = store.normalizeBookUid(bookUid)
        val startMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val endMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()

        val dailyExpenses = HashMap<Int, Long>()
        val dailyIncomes = HashMap<Int, Long>()
        val dailyCounts = HashMap<Int, Int>()

        val db = store.readableDatabase
        db.rawQuery(
            """SELECT r.occurred_at, r.direction, COALESCE(r.amount, 0), COALESCE(r.reimburse_status, 'NONE'),
                      COALESCE(r.reimburse_offset_batch_uid, '')
               FROM records r
               WHERE r.state = 'POSTED'
                 AND r.occurred_at >= ? AND r.occurred_at < ?
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            arrayOf(startMs.toString(), endMs.toString(), cleanBook.orEmpty()),
        ).use { c ->
            while (c.moveToNext()) {
                val at = c.getLong(0)
                val dir = c.getString(1) ?: "EXPENSE"
                val amt = c.getLong(2)
                val reimb = c.getString(3)
                val offsetBatch = c.getString(4)
                if (amt <= 0L) continue
                val day = Instant.ofEpochMilli(at).atZone(zone).dayOfMonth
                dailyCounts[day] = (dailyCounts[day] ?: 0) + 1
                if (dir == "INCOME") {
                    if (offsetBatch.isEmpty()) {
                        dailyIncomes[day] = Math.addExact(dailyIncomes[day] ?: 0L, amt)
                    }
                } else if (reimb != "REIMBURSED") {
                    dailyExpenses[day] = Math.addExact(dailyExpenses[day] ?: 0L, amt)
                }
            }
        }

        // Gather unpaid recurring payment plans, credit card due dates, and active installments in this month
        val scheduled = mutableListOf<ScheduledCashflowEvent>()
        runCatching {
            val planArr = LedgerPayments(store).month(ym)
            for (i in 0 until planArr.length()) {
                val row = planArr.getJSONObject(i)
                if (row.optBoolean("paid", false)) continue
                val dueStr = row.optString("due", "")
                if (dueStr.length >= 10 && dueStr.startsWith(ym.toString())) {
                    val d = dueStr.substring(8, 10).toIntOrNull() ?: continue
                    val planDir = if (row.optString("planDirection") == "INCOME") Direction.INCOME else Direction.EXPENSE
                    scheduled.add(
                        ScheduledCashflowEvent(
                            dayOfMonth = d,
                            title = row.optString("name", "计划账单"),
                            amountCents = row.optLong("amount", 0L),
                            direction = planDir,
                            kind = "PLAN",
                        ),
                    )
                }
            }
        }

        runCatching {
            val accountsByUid = store.accounts().associateBy { it.uid }
            val profilesByUid = LedgerInstallments.creditProfilesByAccount(store)
            for ((accUid, cycle) in LedgerInstallments.creditCyclesByAccount(store)) {
                val acc = accountsByUid[accUid] ?: continue
                val dueDate = when (cycle.dueMode) {
                    CreditCardCycle.MODE_FIXED_DAY -> ym.atDay(minOf(cycle.dueDay, ym.lengthOfMonth()))
                    else -> {
                        val stmtInPrev = ym.minusMonths(1).atDay(minOf(cycle.statementDay, ym.minusMonths(1).lengthOfMonth()))
                        val candidate1 = stmtInPrev.plusDays(cycle.dueDay.toLong())
                        val stmtInCurr = ym.atDay(minOf(cycle.statementDay, ym.lengthOfMonth()))
                        val candidate2 = stmtInCurr.plusDays(cycle.dueDay.toLong())
                        when {
                            YearMonth.from(candidate1) == ym -> candidate1
                            YearMonth.from(candidate2) == ym -> candidate2
                            else -> null
                        }
                    }
                } ?: continue
                val totalLiab = kotlin.math.abs(acc.amountCents)
                val liabCents = profilesByUid[accUid]?.effectiveStatementDueCents(totalLiab) ?: totalLiab
                if (liabCents <= 0L) continue
                scheduled.add(
                    ScheduledCashflowEvent(
                        dayOfMonth = dueDate.dayOfMonth,
                        title = "${acc.name} 还款日",
                        amountCents = liabCents,
                        direction = Direction.EXPENSE,
                        kind = "CREDIT_DUE",
                    ),
                )
            }
        }

        runCatching {
            if (hasTable(db, "installment_plans")) {
                val allRecordsByUid = store.all().associateBy { it.uid }
                db.rawQuery(
                    "SELECT record_uid, book_uid, total_cents, periods, fee_per_period_cents, start_month, budget_amortized FROM installment_plans WHERE COALESCE(book_uid, '') = ?",
                    arrayOf(cleanBook.orEmpty()),
                ).use { c ->
                    while (c.moveToNext()) {
                        val rUid = c.getString(0)
                        val plan = InstallmentPlan(
                            recordUid = rUid,
                            bookUid = if (c.isNull(1)) null else c.getString(1),
                            totalCents = c.getLong(2),
                            periods = c.getInt(3),
                            feePerPeriodCents = c.getLong(4),
                            startMonth = c.getString(5),
                            budgetAmortized = c.getInt(6) == 1,
                        )
                        val pIdx = plan.periodIndexIn(ym.toString()) ?: continue
                        val rec = allRecordsByUid[rUid]
                        val billDay = rec?.let { Instant.ofEpochMilli(it.bill.occurredAt).atZone(zone).dayOfMonth } ?: 15
                        val safeDay = minOf(billDay, ym.lengthOfMonth())
                        val dueAmt = plan.paymentForPeriod(pIdx)
                        val label = (rec?.bill?.merchant?.takeIf { it.isNotBlank() } ?: "分期账单") + " (${pIdx}/${plan.periods}期)"
                        scheduled.add(
                            ScheduledCashflowEvent(
                                dayOfMonth = safeDay,
                                title = label,
                                amountCents = dueAmt,
                                direction = Direction.EXPENSE,
                                kind = "INSTALLMENT",
                            ),
                        )
                    }
                }
            }
        }

        val cal = MonthlyCashflowCalendar.build(
            yearMonth = ym,
            today = today,
            dailyExpenses = dailyExpenses,
            dailyIncomes = dailyIncomes,
            dailyCounts = dailyCounts,
            scheduledEvents = scheduled,
        )

        val cellsArr = JSONArray()
        for (cell in cal.cells) {
            val evArr = JSONArray()
            for (ev in cell.scheduledEvents) {
                evArr.put(
                    JSONObject()
                        .put("title", ev.title)
                        .put("amountCents", ev.amountCents)
                        .put("direction", ev.direction.name)
                        .put("kind", ev.kind),
                )
            }
            cellsArr.put(
                JSONObject()
                    .put("day", cell.day)
                    .put("date", cell.date)
                    .put("dayOfWeek", cell.dayOfWeek)
                    .put("expenseCents", cell.expenseCents)
                    .put("incomeCents", cell.incomeCents)
                    .put("netCents", cell.netCents)
                    .put("recordCount", cell.recordCount)
                    .put("heatLevel", cell.heatLevel)
                    .put("isZeroSpendDay", cell.isZeroSpendDay)
                    .put("isToday", cell.isToday)
                    .put("isFuture", cell.isFuture)
                    .put("scheduledExpenseCents", cell.scheduledExpenseCents)
                    .put("scheduledIncomeCents", cell.scheduledIncomeCents)
                    .put("scheduledEvents", evArr),
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("month", cal.month)
            .put("mondayFirstOffset", cal.mondayFirstOffset)
            .put("daysInMonth", cal.daysInMonth)
            .put("totalExpenseCents", cal.totalExpenseCents)
            .put("totalIncomeCents", cal.totalIncomeCents)
            .put("zeroSpendDays", cal.zeroSpendDays)
            .put("elapsedDays", cal.elapsedDays)
            .put("peakDay", cal.peakDay ?: JSONObject.NULL)
            .put("peakExpenseCents", cal.peakExpenseCents)
            .put("upcomingScheduledExpenseCents", cal.upcomingScheduledExpenseCents)
            .put("upcomingScheduledIncomeCents", cal.upcomingScheduledIncomeCents)
            .put("upcomingEventCount", cal.upcomingEventCount)
            .put("cells", cellsArr)
    }

    // =========================================================================
    // 3. Durable Gear & Cost-Per-Use Tracker (大件装备库 & 回本追踪)
    // =========================================================================

    fun gearOverview(
        store: LedgerStore,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject = synchronized(store) {
        val db = store.writableDatabase
        ensureTables(db)
        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()

        val activeItems = JSONArray()
        val retiredItems = JSONArray()
        var activeDailyBurnSum = 0L
        var activeNetValueSum = 0L
        var paidOffCount = 0

        db.rawQuery(
            """SELECT uid, name, category, icon, purchase_cents, resale_cents, purchased_date,
                      mode, use_count, target_unit_cents, status, retired_date, source_record_uid, book_uid, note
               FROM gear_items
               ORDER BY CASE WHEN status='ACTIVE' THEN 0 ELSE 1 END, purchased_date DESC, created_at DESC""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val uid = c.getString(0)
                val name = c.getString(1)
                val cat = c.getString(2)
                val icon = c.getString(3)
                val purchaseCents = c.getLong(4)
                val resaleCents = c.getLong(5)
                val purchasedStr = c.getString(6)
                val mode = if (c.getString(7) == "PER_USE") GearMode.PER_USE else GearMode.DAILY
                val useCount = c.getInt(8)
                val targetUnit = if (c.isNull(9)) null else c.getLong(9)
                val status = if (c.getString(10) == "RETIRED") GearStatus.RETIRED else GearStatus.ACTIVE
                val retiredStr = if (c.isNull(11)) null else c.getString(11)
                val sourceRecUid = if (c.isNull(12)) null else c.getString(12)
                val bookUid = if (c.isNull(13)) null else c.getString(13)
                val note = c.getString(14)

                val pDate = runCatching { LocalDate.parse(purchasedStr) }.getOrDefault(today)
                val rDate = retiredStr?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
                val valuation = GearCostCalculator.evaluate(
                    purchaseCents = purchaseCents,
                    resaleCents = resaleCents,
                    purchasedDate = pDate,
                    today = today,
                    mode = mode,
                    useCount = useCount,
                    targetUnitCents = targetUnit,
                    status = status,
                    retiredDate = rDate,
                )

                if (status == GearStatus.ACTIVE) {
                    activeDailyBurnSum = Math.addExact(activeDailyBurnSum, valuation.dailyCostCents)
                    activeNetValueSum = Math.addExact(activeNetValueSum, valuation.netCostCents)
                }
                if (valuation.isPaidOffTarget) paidOffCount += 1

                val obj = JSONObject()
                    .put("uid", uid)
                    .put("name", name)
                    .put("category", cat)
                    .put("icon", icon)
                    .put("purchaseCents", purchaseCents)
                    .put("resaleCents", resaleCents)
                    .put("netCostCents", valuation.netCostCents)
                    .put("recoupSurplusCents", valuation.recoupSurplusCents)
                    .put("purchasedDate", purchasedStr)
                    .put("mode", mode.name)
                    .put("useCount", useCount)
                    .put("holdingDays", valuation.holdingDays)
                    .put("dailyCostCents", valuation.dailyCostCents)
                    .put("perUseCostCents", valuation.perUseCostCents ?: JSONObject.NULL)
                    .put("primaryUnitCostCents", valuation.primaryUnitCostCents)
                    .put("unitSuffix", valuation.unitSuffix)
                    .put("targetUnitCents", targetUnit ?: JSONObject.NULL)
                    .put("targetProgressPct", valuation.targetProgressPct ?: JSONObject.NULL)
                    .put("isPaidOffTarget", valuation.isPaidOffTarget)
                    .put("status", status.name)
                    .put("retiredDate", retiredStr ?: JSONObject.NULL)
                    .put("sourceRecordUid", sourceRecUid ?: JSONObject.NULL)
                    .put("bookUid", bookUid ?: JSONObject.NULL)
                    .put("note", note)

                if (status == GearStatus.ACTIVE) activeItems.put(obj) else retiredItems.put(obj)
            }
        }

        JSONObject()
            .put("ok", true)
            .put("activeCount", activeItems.length())
            .put("retiredCount", retiredItems.length())
            .put("activeDailyCostCents", activeDailyBurnSum)
            .put("activeNetCostCents", activeNetValueSum)
            .put("paidOffCount", paidOffCount)
            .put("activeItems", activeItems)
            .put("retiredItems", retiredItems)
    }

    fun saveGearItem(store: LedgerStore, input: JSONObject, nowMs: Long = System.currentTimeMillis()): JSONObject =
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val existingUid = input.optString("uid", "").trim().takeIf { it.isNotEmpty() }
            val uid = existingUid ?: UUID.randomUUID().toString()
            val name = input.optString("name", "").trim().take(48)
            require(name.isNotBlank()) { "请填写装备或物品名称" }
            val category = input.optString("category", "数码装备").trim().take(24).ifBlank { "数码装备" }
            val rawIcon = input.optString("icon", "laptop").trim().lowercase(Locale.ROOT)
            val icon = if (rawIcon in GEAR_ICONS) rawIcon else "laptop"
            val purchaseCents = input.optLong("purchaseCents", 0L)
            require(purchaseCents in 1L..Money.MAX_CENTS) { "购入价格须大于 0" }
            val purchasedDateStr = input.optString("purchasedDate", "").trim()
            val pDate = runCatching { LocalDate.parse(purchasedDateStr) }.getOrNull()
                ?: throw IllegalArgumentException("请选择有效的购入日期")
            val mode = if (input.optString("mode", "DAILY").uppercase(Locale.ROOT) == "PER_USE") GearMode.PER_USE else GearMode.DAILY
            val useCount = input.optInt("useCount", 0).coerceIn(0, 1_000_000)
            val targetUnitCents = if (input.has("targetUnitCents") && !input.isNull("targetUnitCents")) {
                input.optLong("targetUnitCents", 0L).takeIf { it in 1L..Money.MAX_CENTS }
            } else null
            val sourceRecordUid = input.optString("sourceRecordUid", "").trim().takeIf { it.isNotEmpty() }
            val note = input.optString("note", "").trim().take(200)

            val values = ContentValues().apply {
                put("uid", uid)
                put("name", name)
                put("category", category)
                put("icon", icon)
                put("purchase_cents", purchaseCents)
                put("purchased_date", pDate.toString())
                put("mode", mode.name)
                put("use_count", useCount)
                if (targetUnitCents == null) putNull("target_unit_cents") else put("target_unit_cents", targetUnitCents)
                if (sourceRecordUid == null) putNull("source_record_uid") else put("source_record_uid", sourceRecordUid)
                if (store.activeBookUid() == null) putNull("book_uid") else put("book_uid", store.activeBookUid())
                put("note", note)
                put("updated_at", nowMs)
            }

            if (existingUid == null) {
                values.put("resale_cents", 0L)
                values.put("status", GearStatus.ACTIVE.name)
                values.put("created_at", nowMs)
                db.insertOrThrow("gear_items", null, values)
            } else {
                val updated = db.update("gear_items", values, "uid = ?", arrayOf(existingUid))
                if (updated == 0) {
                    values.put("resale_cents", 0L)
                    values.put("status", GearStatus.ACTIVE.name)
                    values.put("created_at", nowMs)
                    db.insertOrThrow("gear_items", null, values)
                }
            }

            JSONObject().put("ok", true).put("uid", uid)
        }

    fun incrementGearUse(store: LedgerStore, uid: String, delta: Int = 1, nowMs: Long = System.currentTimeMillis()): JSONObject =
        synchronized(store) {
            val cleanUid = uid.trim()
            require(cleanUid.isNotEmpty()) { "装备标识无效" }
            require(delta in -100..100 && delta != 0) { "次数调整无效" }
            val db = store.writableDatabase
            ensureTables(db)
            val current = db.rawQuery("SELECT use_count FROM gear_items WHERE uid = ? LIMIT 1", arrayOf(cleanUid))
                .use { if (it.moveToFirst()) it.getInt(0) else null }
                ?: throw IllegalArgumentException("装备不存在")
            val next = (current + delta).coerceIn(0, 1_000_000)
            db.execSQL(
                "UPDATE gear_items SET use_count = ?, updated_at = ? WHERE uid = ?",
                arrayOf(next.toString(), nowMs.toString(), cleanUid),
            )
            JSONObject().put("ok", true).put("uid", cleanUid).put("useCount", next)
        }

    fun retireGearItem(store: LedgerStore, input: JSONObject, nowMs: Long = System.currentTimeMillis()): JSONObject =
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val uid = input.optString("uid", "").trim()
            require(uid.isNotEmpty()) { "装备标识无效" }
            val action = input.optString("action", "RETIRE").uppercase(Locale.ROOT)
            if (action == "REACTIVATE") {
                db.execSQL(
                    "UPDATE gear_items SET status = 'ACTIVE', retired_date = NULL, resale_cents = 0, updated_at = ? WHERE uid = ?",
                    arrayOf(nowMs.toString(), uid),
                )
                return JSONObject().put("ok", true).put("uid", uid).put("status", "ACTIVE")
            }

            val rowName = db.rawQuery("SELECT name FROM gear_items WHERE uid = ? LIMIT 1", arrayOf(uid))
                .use { if (it.moveToFirst()) it.getString(0) else null }
                ?: throw IllegalArgumentException("装备不存在")

            val resaleCents = input.optLong("resaleCents", 0L).coerceIn(0L, Money.MAX_CENTS)
            val retiredDateStr = input.optString("retiredDate", "").trim().ifBlank {
                Instant.ofEpochMilli(nowMs).atZone(ZoneId.systemDefault()).toLocalDate().toString()
            }
            val rDate = runCatching { LocalDate.parse(retiredDateStr) }.getOrNull()
                ?: throw IllegalArgumentException("退役日期格式无效")
            val createIncomeRecord = input.optBoolean("recordIncome", false) && resaleCents > 0L

            db.execSQL(
                "UPDATE gear_items SET status = 'RETIRED', retired_date = ?, resale_cents = ?, updated_at = ? WHERE uid = ?",
                arrayOf(rDate.toString(), resaleCents.toString(), nowMs.toString(), uid),
            )

            var createdRecordId: Long? = null
            if (createIncomeRecord) {
                val rec = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "gear-resale", "二手回血 · $rowName", nowMs),
                        bill = ParsedBill(
                            amountCents = resaleCents,
                            direction = Direction.INCOME,
                            merchant = "二手闲置回血 · $rowName",
                            category = "其他收入",
                            occurredAt = nowMs,
                            transactionId = null,
                            reliable = true,
                            reason = "",
                            timeExplicit = true,
                        ),
                        state = RecordState.POSTED,
                        note = "#二手回血",
                        bookUid = store.activeBookUid(),
                    ),
                )
                createdRecordId = rec.id
            }

            JSONObject()
                .put("ok", true)
                .put("uid", uid)
                .put("status", "RETIRED")
                .put("incomeRecordId", createdRecordId ?: JSONObject.NULL)
        }

    fun deleteGearItem(store: LedgerStore, uid: String): Boolean = synchronized(store) {
        val cleanUid = uid.trim()
        if (cleanUid.isEmpty()) return false
        val db = store.writableDatabase
        ensureTables(db)
        db.delete("gear_items", "uid = ?", arrayOf(cleanUid)) > 0
    }

    // =========================================================================
    // 4. IOU & Gift Social Ledger (亲友借垫款 & 人情份子钱往来簿)
    // =========================================================================

    private data class ExistingIouMeta(
        val repaidCents: Long,
        val settledAt: Long?,
        val createdAt: Long,
        val sourceRecordUid: String?,
    )

    private data class ExistingGiftMeta(
        val createdAt: Long,
        val sourceRecordUid: String?,
        val relationGroup: String,
        val ceremonyTag: String,
    )

    internal data class GiftCsvRow(
        val occurredDate: String,
        val contactName: String,
        val relationGroup: String,
        val direction: GiftDirection,
        val eventType: String,
        val ceremonyTag: String,
        val amountCents: Long,
        val note: String,
    )

    internal fun safeGiftCsvCell(value: String): String =
        if (value.startsWith("'") || value.trimStart().firstOrNull() in listOf('=', '+', '-', '@') ||
            value.startsWith('\t') || value.startsWith('\r') || value.startsWith('\n')
        ) "'$value" else value

    private fun quoteGiftCsvCell(value: String): String {
        val safe = safeGiftCsvCell(value)
        return if (safe.any { it == ',' || it == '"' || it == '\n' || it == '\r' }) {
            "\"${safe.replace("\"", "\"\"")}\""
        } else safe
    }

    internal fun renderGiftCsv(rows: List<GiftCsvRow>): ByteArray {
        val sb = StringBuilder()
        sb.append("日期,亲友姓名,关系分组,往来方向,礼金事由,专场标签,金额(元),备注\r\n")
        for (row in rows) {
            val dirLabel = if (row.direction == GiftDirection.RECEIVED) "收礼" else "随礼"
            val cols = listOf(
                row.occurredDate,
                row.contactName,
                row.relationGroup.ifBlank { "未分组" },
                dirLabel,
                row.eventType,
                row.ceremonyTag,
                Money.format(row.amountCents),
                row.note,
            )
            sb.append(cols.joinToString(",") { quoteGiftCsvCell(it) }).append("\r\n")
        }
        val bom = byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte())
        val body = sb.toString().toByteArray(Charsets.UTF_8)
        return bom + body
    }

    fun socialOverview(store: LedgerStore): JSONObject = synchronized(store) {
        val db = store.writableDatabase
        ensureTables(db)
        val recordIdByUid = store.activeRecordIdsByUid()

        val openIous = JSONArray()
        val settledIous = JSONArray()
        var receivableCents = 0L // 别人欠我
        var payableCents = 0L    // 我欠别人

        db.rawQuery(
            """SELECT uid, counterparty, kind, scene, principal_cents, repaid_cents,
                      occurred_at, settled_at, source_record_uid, note
               FROM social_iou_items
               ORDER BY CASE WHEN settled_at IS NULL THEN 0 ELSE 1 END, occurred_at DESC, created_at DESC""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val uid = c.getString(0)
                val cp = c.getString(1)
                val kind = c.getString(2)
                val scene = c.getString(3)
                val principal = c.getLong(4)
                val repaid = c.getLong(5).coerceIn(0L, principal)
                val rem = SocialLedgerCalculator.remainingIouCents(principal, repaid)
                val occAt = c.getLong(6)
                val settledAt = if (c.isNull(7)) null else c.getLong(7)
                val srcUid = if (c.isNull(8)) null else c.getString(8)
                val srcRecId = srcUid?.let { recordIdByUid[it] }
                val note = c.getString(9)
                val isSettled = settledAt != null || rem == 0L

                if (!isSettled) {
                    if (kind == "LENT") receivableCents = Math.addExact(receivableCents, rem)
                    else payableCents = Math.addExact(payableCents, rem)
                }

                val obj = JSONObject()
                    .put("uid", uid)
                    .put("counterparty", cp)
                    .put("kind", kind)
                    .put("scene", scene)
                    .put("principalCents", principal)
                    .put("repaidCents", repaid)
                    .put("remainingCents", rem)
                    .put("occurredAt", occAt)
                    .put("settledAt", settledAt ?: JSONObject.NULL)
                    .put("isSettled", isSettled)
                    .put("sourceRecordUid", srcUid ?: JSONObject.NULL)
                    .put("sourceRecordId", srcRecId ?: JSONObject.NULL)
                    .put("note", note)

                if (isSettled) settledIous.put(obj) else openIous.put(obj)
            }
        }

        val giftRecords = JSONArray()
        val giftCalcRows = mutableListOf<SocialLedgerCalculator.GiftEntryRow>()
        val relationByContact = HashMap<String, String>()
        val latestByContact = HashMap<String, Triple<String, String, Long>>()
        var sentTotal = 0L
        var receivedTotal = 0L

        db.rawQuery(
            """SELECT uid, contact_name, direction, event_type, amount_cents, occurred_date,
                      source_record_uid, note, relation_group, ceremony_tag
               FROM social_gift_records
               ORDER BY occurred_date DESC, created_at DESC""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val uid = c.getString(0)
                val contact = c.getString(1)
                val dir = if (c.getString(2) == "RECEIVED") GiftDirection.RECEIVED else GiftDirection.SENT
                val evType = c.getString(3)
                val amt = c.getLong(4)
                val dateStr = c.getString(5)
                val srcUid = if (c.isNull(6)) null else c.getString(6)
                val srcRecId = srcUid?.let { recordIdByUid[it] }
                val note = c.getString(7)
                val relationGroup = normalizeGiftRelationGroup(c.getString(8))
                val ceremonyTag = c.getString(9).orEmpty().trim()
                val contactKey = contact.trim()

                if (relationGroup.isNotEmpty() && !relationByContact.containsKey(contactKey)) {
                    relationByContact[contactKey] = relationGroup
                }
                if (!latestByContact.containsKey(contactKey)) {
                    latestByContact[contactKey] = Triple(evType, dir.name, amt)
                }

                if (dir == GiftDirection.SENT) sentTotal = Math.addExact(sentTotal, amt)
                else receivedTotal = Math.addExact(receivedTotal, amt)

                giftCalcRows.add(SocialLedgerCalculator.GiftEntryRow(contact, dir, amt, dateStr))
                giftRecords.put(
                    JSONObject()
                        .put("uid", uid)
                        .put("contactName", contact)
                        .put("direction", dir.name)
                        .put("eventType", evType)
                        .put("amountCents", amt)
                        .put("occurredDate", dateStr)
                        .put("sourceRecordUid", srcUid ?: JSONObject.NULL)
                        .put("sourceRecordId", srcRecId ?: JSONObject.NULL)
                        .put("note", note)
                        .put("relationGroup", relationGroup)
                        .put("ceremonyTag", ceremonyTag),
                )
            }
        }

        val contactsArr = JSONArray()
        for (cs in SocialLedgerCalculator.summarizeGiftsByContact(giftCalcRows)) {
            val latest = latestByContact[cs.contactName]
            contactsArr.put(
                JSONObject()
                    .put("contactName", cs.contactName)
                    .put("sentTotalCents", cs.sentTotalCents)
                    .put("receivedTotalCents", cs.receivedTotalCents)
                    .put("netBalanceCents", cs.netBalanceCents)
                    .put("eventCount", cs.eventCount)
                    .put("lastDate", cs.lastDate)
                    .put("relationGroup", relationByContact[cs.contactName] ?: "")
                    .put("lastEventType", latest?.first ?: "")
                    .put("lastDirection", latest?.second ?: GiftDirection.SENT.name)
                    .put("lastAmountCents", latest?.third ?: 0L),
            )
        }

        JSONObject()
            .put("ok", true)
            .put("iou", JSONObject()
                .put("receivableCents", receivableCents)
                .put("payableCents", payableCents)
                .put("openCount", openIous.length())
                .put("openItems", openIous)
                .put("settledItems", settledIous))
            .put("gifts", JSONObject()
                .put("sentTotalCents", sentTotal)
                .put("receivedTotalCents", receivedTotal)
                .put("netBalanceCents", sentTotal - receivedTotal)
                .put("contactCount", contactsArr.length())
                .put("contacts", contactsArr)
                .put("records", giftRecords))
    }

    fun saveIouItem(store: LedgerStore, input: JSONObject, nowMs: Long = System.currentTimeMillis()): JSONObject =
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val requestedUid = input.optString("uid", "").trim()
            val uid = requestedUid.ifBlank { UUID.randomUUID().toString() }
            val existing = if (requestedUid.isNotEmpty()) {
                db.rawQuery(
                    "SELECT repaid_cents, settled_at, created_at, source_record_uid FROM social_iou_items WHERE uid = ? LIMIT 1",
                    arrayOf(requestedUid),
                ).use { c ->
                    if (!c.moveToFirst()) null
                    else ExistingIouMeta(
                        repaidCents = c.getLong(0),
                        settledAt = if (c.isNull(1)) null else c.getLong(1),
                        createdAt = c.getLong(2),
                        sourceRecordUid = if (c.isNull(3)) null else c.getString(3),
                    )
                }
            } else null

            val counterparty = input.optString("counterparty", "").trim().take(36)
            require(counterparty.isNotBlank()) { "请填写往来对象姓名或称呼" }
            val kind = if (input.optString("kind", "LENT").uppercase(Locale.ROOT) == "BORROWED") IouKind.BORROWED else IouKind.LENT
            val rawScene = input.optString("scene", "帮人垫付").trim()
            val scene = if (rawScene in IOU_SCENES) rawScene else "帮人垫付"
            val principalCents = input.optLong("principalCents", 0L)
            require(principalCents in 1L..Money.MAX_CENTS) { "借垫金额须大于 0" }
            val occurredAt = input.optLong("occurredAt", nowMs).takeIf { it > 0L } ?: nowMs
            val clearSource = input.optBoolean("clearSourceRecord", false)
            val inputSourceUid = input.optString("sourceRecordUid", "").trim().takeIf { it.isNotEmpty() }
            val finalSourceUid = when {
                clearSource -> null
                inputSourceUid != null -> inputSourceUid
                else -> existing?.sourceRecordUid
            }
            val excludeSourceFromBudget = input.optBoolean("excludeSourceFromBudget", true)
            val note = input.optString("note", "").trim().take(200)

            val keptRepaid = (existing?.repaidCents ?: 0L).coerceIn(0L, principalCents)
            val keptSettledAt = if (existing != null && keptRepaid >= principalCents) {
                existing.settledAt ?: nowMs
            } else {
                null
            }
            val createdAt = existing?.createdAt ?: nowMs

            db.insertWithOnConflict(
                "social_iou_items",
                null,
                ContentValues().apply {
                    put("uid", uid)
                    put("counterparty", counterparty)
                    put("kind", kind.name)
                    put("scene", scene)
                    put("principal_cents", principalCents)
                    put("repaid_cents", keptRepaid)
                    put("occurred_at", occurredAt)
                    if (keptSettledAt == null) putNull("settled_at") else put("settled_at", keptSettledAt)
                    if (finalSourceUid == null) putNull("source_record_uid") else put("source_record_uid", finalSourceUid)
                    put("note", note)
                    put("created_at", createdAt)
                    put("updated_at", nowMs)
                },
                SQLiteDatabase.CONFLICT_REPLACE,
            )

            // If linked to an expense bill (e.g. paid coffee/meal on someone's behalf), optionally exclude from personal budget
            if (finalSourceUid != null && kind == IouKind.LENT && excludeSourceFromBudget) {
                store.all().firstOrNull { it.uid == finalSourceUid }?.let { rec ->
                    if (rec.bill.direction == Direction.EXPENSE && !rec.excludeFromBudget) {
                        store.saveEdited(rec.copy(excludeFromBudget = true))
                    }
                }
            }

            JSONObject()
                .put("ok", true)
                .put("uid", uid)
                .put("isEdit", existing != null)
        }

    fun repayIouItem(store: LedgerStore, input: JSONObject, nowMs: Long = System.currentTimeMillis()): JSONObject =
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val uid = input.optString("uid", "").trim()
            require(uid.isNotEmpty()) { "往来记录标识无效" }

            val row = db.rawQuery(
                "SELECT counterparty, kind, principal_cents, repaid_cents FROM social_iou_items WHERE uid = ? LIMIT 1",
                arrayOf(uid),
            ).use { c ->
                if (!c.moveToFirst()) null
                else Triple(c.getString(0) to c.getString(1), c.getLong(2), c.getLong(3))
            } ?: throw IllegalArgumentException("往来记录不存在")

            val principal = row.second
            val prevRepaid = row.third.coerceIn(0L, principal)
            val remaining = principal - prevRepaid
            require(remaining > 0L) { "该笔往来已全部结清" }

            val settleAll = input.optBoolean("settleAll", false)
            val addRepay = if (settleAll) remaining else input.optLong("amountCents", remaining)
            require(addRepay in 1L..remaining) { "本次核销金额须在 ¥0.01 至待结余额 ¥${Money.format(remaining)} 之间" }

            val nextRepaid = prevRepaid + addRepay
            val settled = nextRepaid >= principal
            val values = ContentValues().apply {
                put("repaid_cents", nextRepaid)
                if (settled) put("settled_at", nowMs) else putNull("settled_at")
                put("updated_at", nowMs)
            }
            db.update("social_iou_items", values, "uid = ?", arrayOf(uid))

            JSONObject()
                .put("ok", true)
                .put("uid", uid)
                .put("repaidCents", nextRepaid)
                .put("remainingCents", principal - nextRepaid)
                .put("isSettled", settled)
        }

    fun deleteIouItem(store: LedgerStore, uid: String): Boolean = synchronized(store) {
        val clean = uid.trim()
        if (clean.isEmpty()) return false
        val db = store.writableDatabase
        ensureTables(db)
        db.delete("social_iou_items", "uid = ?", arrayOf(clean)) > 0
    }

    fun saveGiftRecord(store: LedgerStore, input: JSONObject, nowMs: Long = System.currentTimeMillis()): JSONObject =
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val requestedUid = input.optString("uid", "").trim()
            val uid = requestedUid.ifBlank { UUID.randomUUID().toString() }
            val existing = if (requestedUid.isNotEmpty()) {
                db.rawQuery(
                    "SELECT created_at, source_record_uid, relation_group, ceremony_tag FROM social_gift_records WHERE uid = ? LIMIT 1",
                    arrayOf(requestedUid),
                ).use { c ->
                    if (!c.moveToFirst()) null
                    else ExistingGiftMeta(
                        createdAt = c.getLong(0),
                        sourceRecordUid = if (c.isNull(1)) null else c.getString(1),
                        relationGroup = normalizeGiftRelationGroup(c.getString(2)),
                        ceremonyTag = c.getString(3).orEmpty().trim(),
                    )
                }
            } else null

            val contactName = input.optString("contactName", "").trim().take(36)
            require(contactName.isNotBlank()) { "请填写亲友姓名" }
            val direction = if (input.optString("direction", "SENT").uppercase(Locale.ROOT) == "RECEIVED") GiftDirection.RECEIVED else GiftDirection.SENT
            val rawEvent = input.optString("eventType", "结婚").trim()
            val eventType = if (rawEvent in GIFT_EVENTS) rawEvent else "其他礼金"
            val amountCents = input.optLong("amountCents", 0L)
            require(amountCents in 1L..Money.MAX_CENTS) { "礼金金额须大于 0" }
            val todayDate = Instant.ofEpochMilli(nowMs).atZone(ZoneId.systemDefault()).toLocalDate()
            val dateStr = input.optString("occurredDate", "").trim().ifBlank { todayDate.toString() }
            val parsedDate = runCatching { LocalDate.parse(dateStr) }.getOrNull()
                ?: throw IllegalArgumentException("请选择有效的礼金日期")

            val relationSpecified = input.has("relationGroup")
            val relationGroup = if (relationSpecified) {
                normalizeGiftRelationGroup(input.optString("relationGroup", ""))
            } else {
                existing?.relationGroup?.takeIf { it.isNotEmpty() } ?: db.rawQuery(
                    "SELECT relation_group FROM social_gift_records WHERE contact_name = ? AND relation_group != '' ORDER BY updated_at DESC LIMIT 1",
                    arrayOf(contactName),
                ).use { c -> if (c.moveToFirst()) normalizeGiftRelationGroup(c.getString(0)) else "" }
            }

            val ceremonyTag = if (input.has("ceremonyTag")) {
                input.optString("ceremonyTag", "").trim().take(24)
            } else {
                existing?.ceremonyTag ?: ""
            }
            val clearSource = input.optBoolean("clearSourceRecord", false)
            val inputSourceUid = input.optString("sourceRecordUid", "").trim().takeIf { it.isNotEmpty() }
            var finalSourceUid = when {
                clearSource -> null
                inputSourceUid != null -> inputSourceUid
                else -> existing?.sourceRecordUid
            }
            val note = input.optString("note", "").trim().take(200)

            var createdLedgerRecordId: Long? = null
            val shouldRecordToLedger = existing == null && finalSourceUid == null && input.optBoolean("recordToLedger", false)
            if (shouldRecordToLedger) {
                val occurredAtMs = if (parsedDate == todayDate) {
                    nowMs
                } else {
                    parsedDate.atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                }
                val dirVerb = if (direction == GiftDirection.RECEIVED) "收礼" else "随礼"
                val merchantLabel = buildString {
                    append(dirVerb).append(" · ").append(contactName)
                    if (eventType.isNotBlank()) append(" (").append(eventType).append(")")
                }.take(48)
                val noteParts = mutableListOf("#人情礼金")
                if (ceremonyTag.isNotEmpty()) noteParts.add("#$ceremonyTag")
                if (note.isNotEmpty()) noteParts.add(note)
                val savedRec = store.saveEdited(
                    LedgerRecord(
                        capture = Capture(Source.MANUAL, "social-gift", merchantLabel, occurredAtMs),
                        bill = ParsedBill(
                            amountCents = amountCents,
                            direction = if (direction == GiftDirection.RECEIVED) Direction.INCOME else Direction.EXPENSE,
                            merchant = merchantLabel,
                            category = if (direction == GiftDirection.RECEIVED) "礼物" else "人情",
                            occurredAt = occurredAtMs,
                            transactionId = null,
                            reliable = true,
                            reason = "",
                            timeExplicit = true,
                        ),
                        state = RecordState.POSTED,
                        note = noteParts.joinToString(" ").take(200),
                        bookUid = store.activeBookUid(),
                    ),
                )
                createdLedgerRecordId = savedRec.id
                finalSourceUid = savedRec.uid
            }

            db.insertWithOnConflict(
                "social_gift_records",
                null,
                ContentValues().apply {
                    put("uid", uid)
                    put("contact_name", contactName)
                    put("direction", direction.name)
                    put("event_type", eventType)
                    put("amount_cents", amountCents)
                    put("occurred_date", parsedDate.toString())
                    if (finalSourceUid == null) putNull("source_record_uid") else put("source_record_uid", finalSourceUid)
                    put("note", note)
                    put("relation_group", relationGroup)
                    put("ceremony_tag", ceremonyTag)
                    put("created_at", existing?.createdAt ?: nowMs)
                    put("updated_at", nowMs)
                },
                SQLiteDatabase.CONFLICT_REPLACE,
            )

            if (relationSpecified) {
                db.execSQL(
                    "UPDATE social_gift_records SET relation_group = ? WHERE contact_name = ?",
                    arrayOf(relationGroup, contactName),
                )
            }

            JSONObject()
                .put("ok", true)
                .put("uid", uid)
                .put("isEdit", existing != null)
                .put("ledgerRecordId", createdLedgerRecordId ?: JSONObject.NULL)
        }

    fun updateGiftContact(store: LedgerStore, input: JSONObject, nowMs: Long = System.currentTimeMillis()): JSONObject =
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            val oldName = input.optString("oldName", "").trim().take(36)
            require(oldName.isNotBlank()) { "原亲友姓名不能为空" }
            val rawNew = input.optString("newName", oldName).trim().take(36)
            val newName = rawNew.ifBlank { oldName }
            val hasRelation = input.has("relationGroup")
            val relationGroup = if (hasRelation) normalizeGiftRelationGroup(input.optString("relationGroup", "")) else null

            val existingCount = db.rawQuery(
                "SELECT COUNT(*) FROM social_gift_records WHERE contact_name = ?",
                arrayOf(oldName),
            ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
            require(existingCount > 0) { "未找到该亲友的礼金往来" }

            val targetExistsCount = if (newName != oldName) {
                db.rawQuery(
                    "SELECT COUNT(*) FROM social_gift_records WHERE contact_name = ?",
                    arrayOf(newName),
                ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
            } else 0

            val values = ContentValues().apply {
                put("contact_name", newName)
                if (relationGroup != null) put("relation_group", relationGroup)
                put("updated_at", nowMs)
            }
            val updated = db.update("social_gift_records", values, "contact_name = ?", arrayOf(oldName))
            if (relationGroup != null && targetExistsCount > 0 && newName != oldName) {
                db.update(
                    "social_gift_records",
                    ContentValues().apply { put("relation_group", relationGroup) },
                    "contact_name = ?",
                    arrayOf(newName),
                )
            }

            JSONObject()
                .put("ok", true)
                .put("contactName", newName)
                .put("merged", newName != oldName && targetExistsCount > 0)
                .put("updatedCount", updated)
                .put("relationGroup", relationGroup ?: "")
        }

    fun exportGiftCsvBytes(store: LedgerStore, filter: JSONObject): Pair<Int, ByteArray> = synchronized(store) {
        val db = store.writableDatabase
        ensureTables(db)
        val year = filter.optString("year", "").trim().take(4)
        val ceremonyTag = filter.optString("ceremonyTag", "").trim().take(24)
        val contactName = filter.optString("contactName", "").trim().take(36)
        val relationGroup = normalizeGiftRelationGroup(filter.optString("relationGroup", ""))

        val whereParts = mutableListOf<String>()
        val args = mutableListOf<String>()
        if (year.matches(Regex("\\d{4}"))) {
            whereParts.add("occurred_date LIKE ?")
            args.add("$year-%")
        }
        if (ceremonyTag.isNotEmpty()) {
            whereParts.add("ceremony_tag = ?")
            args.add(ceremonyTag)
        }
        if (contactName.isNotEmpty()) {
            whereParts.add("contact_name = ?")
            args.add(contactName)
        }
        if (relationGroup.isNotEmpty()) {
            whereParts.add("relation_group = ?")
            args.add(relationGroup)
        }

        val whereSql = if (whereParts.isEmpty()) "" else " WHERE ${whereParts.joinToString(" AND ")}"
        val rows = mutableListOf<GiftCsvRow>()
        db.rawQuery(
            """SELECT occurred_date, contact_name, relation_group, direction, event_type, ceremony_tag, amount_cents, note
               FROM social_gift_records$whereSql
               ORDER BY occurred_date DESC, created_at DESC""",
            args.toTypedArray(),
        ).use { c ->
            while (c.moveToNext()) {
                rows.add(
                    GiftCsvRow(
                        occurredDate = c.getString(0),
                        contactName = c.getString(1),
                        relationGroup = normalizeGiftRelationGroup(c.getString(2)),
                        direction = if (c.getString(3) == "RECEIVED") GiftDirection.RECEIVED else GiftDirection.SENT,
                        eventType = c.getString(4),
                        ceremonyTag = c.getString(5).orEmpty().trim(),
                        amountCents = c.getLong(6),
                        note = c.getString(7).orEmpty(),
                    ),
                )
            }
        }
        rows.size to renderGiftCsv(rows)
    }

    fun deleteGiftRecord(store: LedgerStore, uid: String): Boolean = synchronized(store) {
        val clean = uid.trim()
        if (clean.isEmpty()) return false
        val db = store.writableDatabase
        ensureTables(db)
        db.delete("social_gift_records", "uid = ?", arrayOf(clean)) > 0
    }

    // =========================================================================
    // 5. Dynamic Safe-to-Spend Daily Allowance (动态今日安全可花额度)
    // =========================================================================

    fun safeToSpendOverview(
        store: LedgerStore,
        month: String? = null,
        bookUid: String? = store.activeBookUid(),
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val currentYm = YearMonth.from(today)
        val targetYm = month?.trim()?.takeIf { it.isNotEmpty() }?.let { runCatching { YearMonth.parse(it) }.getOrNull() } ?: currentYm
        val cleanBook = store.normalizeBookUid(bookUid)
        val db = store.readableDatabase

        val budgetCents = LedgerPlans(store, cleanBook).budgetAmountForMonth(targetYm.toString(), db)
        val monthStartMs = targetYm.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val monthEndMs = targetYm.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val todayStartMs = today.atStartOfDay(zone).toInstant().toEpochMilli()
        val tomorrowStartMs = today.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()

        var spentBeforeToday = 0L
        var spentToday = 0L
        db.rawQuery(
            """SELECT r.occurred_at, COALESCE(r.amount, 0)
               FROM records r
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE'
                 AND COALESCE(r.exclude_from_budget, 0) = 0
                 AND COALESCE(r.reimburse_status, 'NONE') <> 'REIMBURSED'
                 AND r.occurred_at >= ? AND r.occurred_at < ?
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            arrayOf(monthStartMs.toString(), monthEndMs.toString(), cleanBook.orEmpty()),
        ).use { c ->
            while (c.moveToNext()) {
                val at = c.getLong(0)
                val amt = c.getLong(1)
                if (amt <= 0L) continue
                if (targetYm == currentYm && at in todayStartMs until tomorrowStartMs) {
                    spentToday = Math.addExact(spentToday, amt)
                } else {
                    spentBeforeToday = Math.addExact(spentBeforeToday, amt)
                }
            }
        }

        val installmentSummary = LedgerInstallments.monthlyAmortizationSummary(store, cleanBook, targetYm.toString())
        val adjustedBeforeToday = (spentBeforeToday + installmentSummary.budgetDeltaCents).coerceAtLeast(0L)

        // Unpaid recurring/scheduled expense plans remaining in this month
        var unpaidFixedPlans = 0L
        runCatching {
            val plans = LedgerPayments(store).month(targetYm)
            for (i in 0 until plans.length()) {
                val row = plans.getJSONObject(i)
                if (!row.optBoolean("paid", false) && row.optString("planDirection", "EXPENSE") != "INCOME") {
                    unpaidFixedPlans = Math.addExact(unpaidFixedPlans, row.optLong("amount", 0L).coerceAtLeast(0L))
                }
            }
        }

        val effectiveDay = when {
            targetYm.isBefore(currentYm) -> targetYm.lengthOfMonth()
            targetYm.isAfter(currentYm) -> 1
            else -> today.dayOfMonth
        }

        val snap = SafeToSpendCalculator.evaluate(
            monthBudgetCents = budgetCents,
            spentBeforeTodayCents = adjustedBeforeToday,
            todaySpentCents = spentToday,
            unpaidFixedExpenseCents = unpaidFixedPlans,
            todayDayOfMonth = effectiveDay,
            daysInMonth = targetYm.lengthOfMonth(),
        )

        return JSONObject()
            .put("ok", true)
            .put("month", targetYm.toString())
            .put("isCurrentMonth", targetYm == currentYm)
            .put("configured", snap.configured)
            .put("state", snap.state.name)
            .put("monthBudgetCents", snap.monthBudgetCents)
            .put("spentBeforeTodayCents", snap.spentBeforeTodayCents)
            .put("todaySpentCents", snap.todaySpentCents)
            .put("unpaidFixedExpenseCents", snap.unpaidFixedExpenseCents)
            .put("remainingPoolAfterFixedCents", snap.remainingPoolAfterFixedCents)
            .put("remainingDaysIncludingToday", snap.remainingDaysIncludingToday)
            .put("todayAllowanceCents", snap.todayAllowanceCents)
            .put("todayRemainingCents", snap.todayRemainingCents)
            .put("tomorrowProjectedAllowanceCents", snap.tomorrowProjectedAllowanceCents)
    }

    // =========================================================================
    // 6. Portable ZIP Backup Export & Idempotent Restore
    // =========================================================================

    fun exportBackupJson(db: SQLiteDatabase): JSONObject {
        val gearArr = JSONArray()
        if (hasTable(db, "gear_items")) {
            db.rawQuery(
                """SELECT uid, name, category, icon, purchase_cents, resale_cents, purchased_date,
                          mode, use_count, target_unit_cents, status, retired_date, source_record_uid,
                          book_uid, note, created_at, updated_at
                   FROM gear_items ORDER BY created_at ASC""",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    gearArr.put(
                        JSONObject()
                            .put("uid", c.getString(0))
                            .put("name", c.getString(1))
                            .put("category", c.getString(2))
                            .put("icon", c.getString(3))
                            .put("purchaseCents", c.getLong(4))
                            .put("resaleCents", c.getLong(5))
                            .put("purchasedDate", c.getString(6))
                            .put("mode", c.getString(7))
                            .put("useCount", c.getInt(8))
                            .put("targetUnitCents", if (c.isNull(9)) JSONObject.NULL else c.getLong(9))
                            .put("status", c.getString(10))
                            .put("retiredDate", if (c.isNull(11)) JSONObject.NULL else c.getString(11))
                            .put("sourceRecordUid", if (c.isNull(12)) JSONObject.NULL else c.getString(12))
                            .put("bookUid", if (c.isNull(13)) JSONObject.NULL else c.getString(13))
                            .put("note", c.getString(14))
                            .put("createdAt", c.getLong(15))
                            .put("updatedAt", c.getLong(16)),
                    )
                }
            }
        }

        val iouArr = JSONArray()
        if (hasTable(db, "social_iou_items")) {
            db.rawQuery(
                """SELECT uid, counterparty, kind, scene, principal_cents, repaid_cents,
                          occurred_at, settled_at, source_record_uid, note, created_at, updated_at
                   FROM social_iou_items ORDER BY created_at ASC""",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    iouArr.put(
                        JSONObject()
                            .put("uid", c.getString(0))
                            .put("counterparty", c.getString(1))
                            .put("kind", c.getString(2))
                            .put("scene", c.getString(3))
                            .put("principalCents", c.getLong(4))
                            .put("repaidCents", c.getLong(5))
                            .put("occurredAt", c.getLong(6))
                            .put("settledAt", if (c.isNull(7)) JSONObject.NULL else c.getLong(7))
                            .put("sourceRecordUid", if (c.isNull(8)) JSONObject.NULL else c.getString(8))
                            .put("note", c.getString(9))
                            .put("createdAt", c.getLong(10))
                            .put("updatedAt", c.getLong(11)),
                    )
                }
            }
        }

        val giftArr = JSONArray()
        if (hasTable(db, "social_gift_records")) {
            db.rawQuery(
                """SELECT uid, contact_name, direction, event_type, amount_cents, occurred_date,
                          source_record_uid, note, relation_group, ceremony_tag, created_at, updated_at
                   FROM social_gift_records ORDER BY created_at ASC""",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    giftArr.put(
                        JSONObject()
                            .put("uid", c.getString(0))
                            .put("contactName", c.getString(1))
                            .put("direction", c.getString(2))
                            .put("eventType", c.getString(3))
                            .put("amountCents", c.getLong(4))
                            .put("occurredDate", c.getString(5))
                            .put("sourceRecordUid", if (c.isNull(6)) JSONObject.NULL else c.getString(6))
                            .put("note", c.getString(7))
                            .put("relationGroup", normalizeGiftRelationGroup(c.getString(8)))
                            .put("ceremonyTag", c.getString(9).orEmpty())
                            .put("createdAt", c.getLong(10))
                            .put("updatedAt", c.getLong(11)),
                    )
                }
            }
        }

        val creditProfilesArr = JSONArray()
        if (hasTable(db, "credit_card_profiles")) {
            db.rawQuery(
                "SELECT * FROM credit_card_profiles ORDER BY account_uid ASC",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val stmtIdx = c.getColumnIndex("statement_due_cents")
                    val stmtPeriodIdx = c.getColumnIndex("statement_period_key")
                    val annualCycleIdx = c.getColumnIndex("annual_fee_cycle_key")
                    creditProfilesArr.put(
                        JSONObject()
                            .put("accountUid", c.getString(c.getColumnIndexOrThrow("account_uid")))
                            .put("creditLimitCents", c.getLong(c.getColumnIndexOrThrow("credit_limit_cents")))
                            .put("statementDueCents", if (stmtIdx < 0 || c.isNull(stmtIdx)) JSONObject.NULL else c.getLong(stmtIdx))
                            .put("statementPeriodKey", if (stmtPeriodIdx >= 0 && !c.isNull(stmtPeriodIdx)) c.getString(stmtPeriodIdx) else "")
                            .put("annualFeeMode", c.getString(c.getColumnIndexOrThrow("annual_fee_mode")))
                            .put("annualFeeTarget", c.getInt(c.getColumnIndexOrThrow("annual_fee_target")))
                            .put("annualFeeProgress", c.getInt(c.getColumnIndexOrThrow("annual_fee_progress")))
                            .put("annualFeeMonth", c.getInt(c.getColumnIndexOrThrow("annual_fee_month")))
                            .put("annualFeeNote", c.getString(c.getColumnIndexOrThrow("annual_fee_note")))
                            .put("annualFeeCycleKey", if (annualCycleIdx >= 0 && !c.isNull(annualCycleIdx)) c.getString(annualCycleIdx) else "")
                            .put("lastAnnualRemindedYear", c.getInt(c.getColumnIndexOrThrow("last_annual_reminded_year")))
                            .put("updatedAt", c.getLong(c.getColumnIndexOrThrow("updated_at"))),
                    )
                }
            }
        }

        val installmentLinksArr = JSONArray()
        if (hasTable(db, "installment_card_links")) {
            db.rawQuery(
                "SELECT record_uid, account_uid, updated_at FROM installment_card_links ORDER BY record_uid ASC",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    installmentLinksArr.put(
                        JSONObject()
                            .put("recordUid", c.getString(0))
                            .put("accountUid", c.getString(1))
                            .put("updatedAt", c.getLong(2)),
                    )
                }
            }
        }

        val coolingArr = JSONArray()
        if (hasTable(db, "impulse_cooling_items")) {
            val cols = HashSet<String>()
            db.rawQuery("PRAGMA table_info(impulse_cooling_items)", null).use { c ->
                while (c.moveToNext()) cols.add(c.getString(1))
            }
            val selPhoto = if ("photo_key" in cols) "COALESCE(photo_key, '')" else "''"
            val selExt = if ("extended_count" in cols) "COALESCE(extended_count, 0)" else "0"
            val selRegret = if ("regret_feedback" in cols) "COALESCE(regret_feedback, '')" else "''"
            val selOrigAmt = if ("original_amount_cents" in cols) "COALESCE(original_amount_cents, amount_cents)" else "amount_cents"
            val selSourceUrl = if ("source_url" in cols) "COALESCE(source_url, '')" else "''"
            val selLinkedUid = if ("linked_record_uid" in cols) "COALESCE(linked_record_uid, '')" else "''"
            val selDismissedUid = if ("dismissed_match_uid" in cols) "COALESCE(dismissed_match_uid, '')" else "''"
            db.rawQuery(
                """SELECT uid, book_uid, name, amount_cents, category, reason, cooling_hours,
                          status, created_at, matures_at, resolved_at, reminded,
                          $selPhoto, $selExt, $selRegret, $selOrigAmt, $selSourceUrl, $selLinkedUid, $selDismissedUid
                   FROM impulse_cooling_items ORDER BY created_at ASC, id ASC""",
                null,
            ).use { c ->
                while (c.moveToNext() && coolingArr.length() < 2000) {
                    val amt = c.getLong(3)
                    val orig = c.getLong(15).let { if (it > 0L) it else amt }
                    coolingArr.put(
                        JSONObject()
                            .put("uid", c.getString(0))
                            .put("bookUid", if (c.isNull(1)) JSONObject.NULL else c.getString(1))
                            .put("name", c.getString(2))
                            .put("amountCents", amt)
                            .put("originalAmountCents", orig)
                            .put("category", c.getString(4))
                            .put("reason", c.getString(5))
                            .put("coolingHours", c.getInt(6))
                            .put("status", c.getString(7))
                            .put("createdAt", c.getLong(8))
                            .put("maturesAt", c.getLong(9))
                            .put("resolvedAt", if (c.isNull(10)) JSONObject.NULL else c.getLong(10))
                            .put("reminded", c.getInt(11))
                            .put("photoKey", c.getString(12))
                            .put("extendedCount", c.getInt(13))
                            .put("regretFeedback", c.getString(14))
                            .put("sourceUrl", c.getString(16))
                            .put("linkedRecordUid", c.getString(17))
                            .put("dismissedMatchUid", c.getString(18)),
                    )
                }
            }
        }

        return JSONObject()
            .put("version", 1)
            .put("gearItems", gearArr)
            .put("iouItems", iouArr)
            .put("giftRecords", giftArr)
            .put("creditCardProfiles", creditProfilesArr)
            .put("installmentCardLinks", installmentLinksArr)
            .put("coolingItems", coolingArr)
            .also { DirectionFiveStore.exportBackupSection(db, it) }
    }

    fun mergeBackupJson(db: SQLiteDatabase, root: JSONObject) {
        ensureTables(db)
        val gearArr = root.optJSONArray("gearItems") ?: JSONArray()
        for (i in 0 until minOf(gearArr.length(), 2000)) {
            val row = gearArr.optJSONObject(i) ?: continue
            val uid = row.optString("uid", "").trim().takeIf { it.isNotEmpty() } ?: continue
            val purchase = row.optLong("purchaseCents", 0L).takeIf { it in 1L..Money.MAX_CENTS } ?: continue
            db.insertWithOnConflict(
                "gear_items",
                null,
                ContentValues().apply {
                    put("uid", uid)
                    put("name", row.optString("name", "装备").take(48))
                    put("category", row.optString("category", "数码装备").take(24))
                    put("icon", row.optString("icon", "laptop").take(24))
                    put("purchase_cents", purchase)
                    put("resale_cents", row.optLong("resaleCents", 0L).coerceAtLeast(0L))
                    put("purchased_date", row.optString("purchasedDate", "2026-01-01").take(10))
                    put("mode", if (row.optString("mode") == "PER_USE") "PER_USE" else "DAILY")
                    put("use_count", row.optInt("useCount", 0).coerceAtLeast(0))
                    if (row.isNull("targetUnitCents")) putNull("target_unit_cents") else put("target_unit_cents", row.optLong("targetUnitCents"))
                    put("status", if (row.optString("status") == "RETIRED") "RETIRED" else "ACTIVE")
                    if (row.isNull("retiredDate")) putNull("retired_date") else put("retired_date", row.optString("retiredDate").take(10))
                    if (row.isNull("sourceRecordUid")) putNull("source_record_uid") else put("source_record_uid", row.optString("sourceRecordUid"))
                    if (row.isNull("bookUid")) putNull("book_uid") else put("book_uid", row.optString("bookUid"))
                    put("note", row.optString("note", "").take(200))
                    put("created_at", row.optLong("createdAt", System.currentTimeMillis()))
                    put("updated_at", row.optLong("updatedAt", System.currentTimeMillis()))
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }

        val iouArr = root.optJSONArray("iouItems") ?: JSONArray()
        for (i in 0 until minOf(iouArr.length(), 5000)) {
            val row = iouArr.optJSONObject(i) ?: continue
            val uid = row.optString("uid", "").trim().takeIf { it.isNotEmpty() } ?: continue
            val principal = row.optLong("principalCents", 0L).takeIf { it in 1L..Money.MAX_CENTS } ?: continue
            db.insertWithOnConflict(
                "social_iou_items",
                null,
                ContentValues().apply {
                    put("uid", uid)
                    put("counterparty", row.optString("counterparty", "亲友").take(36))
                    put("kind", if (row.optString("kind") == "BORROWED") "BORROWED" else "LENT")
                    put("scene", row.optString("scene", "帮人垫付").take(24))
                    put("principal_cents", principal)
                    put("repaid_cents", row.optLong("repaidCents", 0L).coerceIn(0L, principal))
                    put("occurred_at", row.optLong("occurredAt", System.currentTimeMillis()))
                    if (row.isNull("settledAt")) putNull("settled_at") else put("settled_at", row.optLong("settledAt"))
                    if (row.isNull("sourceRecordUid")) putNull("source_record_uid") else put("source_record_uid", row.optString("sourceRecordUid"))
                    put("note", row.optString("note", "").take(200))
                    put("created_at", row.optLong("createdAt", System.currentTimeMillis()))
                    put("updated_at", row.optLong("updatedAt", System.currentTimeMillis()))
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }

        val giftArr = root.optJSONArray("giftRecords") ?: JSONArray()
        for (i in 0 until minOf(giftArr.length(), 5000)) {
            val row = giftArr.optJSONObject(i) ?: continue
            val uid = row.optString("uid", "").trim().takeIf { it.isNotEmpty() } ?: continue
            val amt = row.optLong("amountCents", 0L).takeIf { it in 1L..Money.MAX_CENTS } ?: continue
            db.insertWithOnConflict(
                "social_gift_records",
                null,
                ContentValues().apply {
                    put("uid", uid)
                    put("contact_name", row.optString("contactName", "亲友").take(36))
                    put("direction", if (row.optString("direction") == "RECEIVED") "RECEIVED" else "SENT")
                    put("event_type", row.optString("eventType", "结婚").take(24))
                    put("amount_cents", amt)
                    put("occurred_date", row.optString("occurredDate", "2026-01-01").take(10))
                    if (row.isNull("sourceRecordUid")) putNull("source_record_uid") else put("source_record_uid", row.optString("sourceRecordUid"))
                    put("note", row.optString("note", "").take(200))
                    put("relation_group", normalizeGiftRelationGroup(row.optString("relationGroup", "")))
                    put("ceremony_tag", row.optString("ceremonyTag", "").trim().take(24))
                    put("created_at", row.optLong("createdAt", System.currentTimeMillis()))
                    put("updated_at", row.optLong("updatedAt", System.currentTimeMillis()))
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }

        LedgerInstallments.ensureTables(db)
        val profilesArr = root.optJSONArray("creditCardProfiles") ?: JSONArray()
        for (i in 0 until minOf(profilesArr.length(), 1000)) {
            val row = profilesArr.optJSONObject(i) ?: continue
            val accUid = row.optString("accountUid", "").trim().takeIf { it.isNotEmpty() } ?: continue
            val limit = row.optLong("creditLimitCents", 0L).coerceIn(0L, Money.MAX_CENTS)
            val stmtDue = if (row.isNull("statementDueCents")) null else row.optLong("statementDueCents", 0L).coerceIn(0L, Money.MAX_CENTS)
            val mode = row.optString("annualFeeMode", CreditCardProfile.ANNUAL_NONE).takeIf { it in CreditCardProfile.ANNUAL_MODES }
                ?: CreditCardProfile.ANNUAL_NONE
            db.insertWithOnConflict(
                "credit_card_profiles",
                null,
                ContentValues().apply {
                    put("account_uid", accUid)
                    put("credit_limit_cents", limit)
                    if (stmtDue == null) putNull("statement_due_cents") else put("statement_due_cents", stmtDue)
                    put("statement_period_key", row.optString("statementPeriodKey", "").take(7))
                    put("annual_fee_mode", mode)
                    put("annual_fee_target", row.optInt("annualFeeTarget", 0).coerceIn(0, 200))
                    put("annual_fee_progress", row.optInt("annualFeeProgress", 0).coerceIn(0, 999))
                    put("annual_fee_month", row.optInt("annualFeeMonth", 0).coerceIn(0, 12))
                    put("annual_fee_note", row.optString("annualFeeNote", "").take(40))
                    put("annual_fee_cycle_key", row.optString("annualFeeCycleKey", "").take(7))
                    put("last_annual_reminded_year", row.optInt("lastAnnualRemindedYear", 0).coerceAtLeast(0))
                    put("updated_at", row.optLong("updatedAt", System.currentTimeMillis()))
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }

        val linksArr = root.optJSONArray("installmentCardLinks") ?: JSONArray()
        for (i in 0 until minOf(linksArr.length(), 5000)) {
            val row = linksArr.optJSONObject(i) ?: continue
            val recUid = row.optString("recordUid", "").trim().takeIf { it.isNotEmpty() } ?: continue
            val accUid = row.optString("accountUid", "").trim().takeIf { it.isNotEmpty() } ?: continue
            db.insertWithOnConflict(
                "installment_card_links",
                null,
                ContentValues().apply {
                    put("record_uid", recUid)
                    put("account_uid", accUid)
                    put("updated_at", row.optLong("updatedAt", System.currentTimeMillis()))
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }

        SubscriptionAndCoolingSentinel.ensureTables(db)
        val coolingArr = root.optJSONArray("coolingItems") ?: JSONArray()
        for (i in 0 until minOf(coolingArr.length(), 2000)) {
            val row = coolingArr.optJSONObject(i) ?: continue
            val uid = row.optString("uid", "").trim().takeIf { it.isNotEmpty() } ?: continue
            val amt = row.optLong("amountCents", 0L).takeIf { it in 1L..Money.MAX_CENTS } ?: continue
            val hours = row.optInt("coolingHours", 72).let { if (it in setOf(24, 72, 168, 336)) it else 72 }
            val status = row.optString("status", "COOLING").let {
                if (it in setOf("COOLING", "ABANDONED", "PURCHASED")) it else "COOLING"
            }
            val createdAt = row.optLong("createdAt", System.currentTimeMillis())
            val maturesAt = row.optLong("maturesAt", createdAt + hours.toLong() * 3_600_000L)
            val rawPhoto = row.optString("photoKey", "").trim()
            val safePhoto = if (CoolingPhotos.keyPattern.matches(rawPhoto)) rawPhoto else ""
            val rawFeedback = row.optString("regretFeedback", "").trim().uppercase(Locale.ROOT)
            val safeFeedback = if (rawFeedback in setOf("WORTH_IT", "REGRET")) rawFeedback else ""
            val origAmt = row.optLong("originalAmountCents", amt).let { if (it in 1L..Money.MAX_CENTS) it else amt }
            val safeSourceUrl = CoolingPhotos.sanitizeCoolingSourceUrl(row.optString("sourceUrl", ""))
            db.insertWithOnConflict(
                "impulse_cooling_items",
                null,
                ContentValues().apply {
                    put("uid", uid)
                    if (row.isNull("bookUid")) putNull("book_uid") else put("book_uid", row.optString("bookUid").take(64))
                    put("name", row.optString("name", "心动好物").take(60).ifBlank { "心动好物" })
                    put("amount_cents", amt)
                    put("original_amount_cents", origAmt)
                    put("category", row.optString("category", "购物").take(40).ifBlank { "购物" })
                    put("reason", row.optString("reason", "").take(120))
                    put("cooling_hours", hours)
                    put("status", status)
                    put("created_at", createdAt)
                    put("matures_at", maturesAt)
                    if (row.isNull("resolvedAt")) putNull("resolved_at") else put("resolved_at", row.optLong("resolvedAt"))
                    put("reminded", if (row.optInt("reminded", 0) == 1) 1 else 0)
                    put("photo_key", safePhoto)
                    put("extended_count", row.optInt("extendedCount", 0).coerceIn(0, 999))
                    put("regret_feedback", safeFeedback)
                    put("source_url", safeSourceUrl)
                    put("linked_record_uid", row.optString("linkedRecordUid", "").trim().take(64))
                    put("dismissed_match_uid", row.optString("dismissedMatchUid", "").trim().take(64))
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }
        DirectionFiveStore.mergeBackupSection(db, root)
    }
}
