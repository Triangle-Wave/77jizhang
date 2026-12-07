package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.FxRateTable
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.SmartQuickEntryParser
import net.ankio.ledger.core.Source
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

internal data class QuickEntrySubmission(
    val merchant: String,
    val amountCents: Long,
    val direction: Direction,
    val category: String,
    val note: String,
    val reimbursePending: Boolean,
    val occurredAt: Long,
    val templateId: Long? = null,
    val subCategory: String = "",
)

/**
 * Local storage for one-sentence smart quick entry (with FX conversion) & pinned quick capsules.
 */
internal object QuickSmartEntryStore {
    const val MAX_TEMPLATES = 24

    fun ensureTables(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS quick_entry_templates (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                merchant TEXT NOT NULL,
                amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
                direction TEXT NOT NULL DEFAULT 'EXPENSE' CHECK(direction IN ('EXPENSE','INCOME')),
                category TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                reimburse_pending INTEGER NOT NULL DEFAULT 0 CHECK(reimburse_pending IN (0,1)),
                sort_order INTEGER NOT NULL DEFAULT 0,
                use_count INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL,
                sub_category TEXT NOT NULL DEFAULT ''
            )""",
        )
        val cols = db.rawQuery("PRAGMA table_info(quick_entry_templates)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        if ("sub_category" !in cols) {
            db.execSQL("ALTER TABLE quick_entry_templates ADD COLUMN sub_category TEXT NOT NULL DEFAULT ''")
        }
    }

    fun previewParse(
        store: LedgerStore,
        rawText: String,
        customRates: Map<String, Double> = emptyMap(),
        nowMs: Long = System.currentTimeMillis(),
    ): JSONObject {
        val parsedList = SmartQuickEntryParser.parseBatch(
            rawText,
            FxRateTable(FxRateTable.DEFAULT_RATES + customRates),
            nowMs = nowMs,
        )
        val db = store.readableDatabase
        val entriesArray = JSONArray()
        for (parsed in parsedList) {
            val aliasedMerchant = PayeeAliasAndTrialReport.lookupDisplayName(db, parsed.merchant) ?: parsed.merchant
            val (resolvedCategory, resolvedSub) = lookupPreferredCategoryAndSub(store, aliasedMerchant, parsed.direction, parsed.categoryHint)
            entriesArray.put(
                JSONObject()
                    .put("merchant", aliasedMerchant)
                    .put("amountCents", parsed.amountCents)
                    .put("direction", parsed.direction.name)
                    .put("category", resolvedCategory)
                    .put("subCategory", resolvedSub)
                    .put("originalCurrency", parsed.originalCurrency ?: JSONObject.NULL)
                    .put("originalAmountText", parsed.originalAmountText ?: JSONObject.NULL)
                    .put("appliedRate", parsed.appliedRate ?: JSONObject.NULL)
                    .put("tags", JSONArray(parsed.tags))
                    .put("reimbursePending", parsed.reimbursePending)
                    .put("composedNote", parsed.composedNote)
                    .put("occurredAt", parsed.occurredAt ?: JSONObject.NULL)
                    .put("timeLabel", parsed.timeLabel ?: JSONObject.NULL),
            )
        }
        val first = entriesArray.getJSONObject(0)
        return JSONObject()
            .put("ok", true)
            .put("merchant", first.getString("merchant"))
            .put("amountCents", first.getLong("amountCents"))
            .put("direction", first.getString("direction"))
            .put("category", first.getString("category"))
            .put("subCategory", first.optString("subCategory", ""))
            .put("originalCurrency", first.get("originalCurrency"))
            .put("originalAmountText", first.get("originalAmountText"))
            .put("appliedRate", first.get("appliedRate"))
            .put("tags", first.getJSONArray("tags"))
            .put("reimbursePending", first.getBoolean("reimbursePending"))
            .put("composedNote", first.getString("composedNote"))
            .put("occurredAt", first.get("occurredAt"))
            .put("timeLabel", first.get("timeLabel"))
            .put("isBatch", entriesArray.length() > 1)
            .put("entryCount", entriesArray.length())
            .put("entries", entriesArray)
    }

    fun executeQuickEntryBatch(
        store: LedgerStore,
        items: List<QuickEntrySubmission>,
    ): List<LedgerRecord> {
        require(items.size in 1..SmartQuickEntryParser.MAX_BATCH_ENTRIES) {
            "批量入账仅支持 1 至 ${SmartQuickEntryParser.MAX_BATCH_ENTRIES} 笔"
        }
        items.forEach { item ->
            require(item.merchant.trim().take(80).isNotEmpty()) { "请输入商户或摘要" }
            require(item.amountCents in 1L..Money.MAX_CENTS) { "金额须大于 0 且在允许范围内" }
            require(item.occurredAt > 0L) { "记账时间无效" }
        }
        return synchronized(store) {
            val db = store.writableDatabase
            db.beginTransaction()
            try {
                val saved = items.map { item ->
                    executeQuickEntry(
                        store = store,
                        merchant = item.merchant,
                        amountCents = item.amountCents,
                        direction = item.direction,
                        category = item.category,
                        note = item.note,
                        reimbursePending = item.reimbursePending,
                        occurredAt = item.occurredAt,
                        templateId = item.templateId,
                        subCategory = item.subCategory,
                    )
                }
                db.setTransactionSuccessful()
                saved
            } finally {
                db.endTransaction()
            }
        }
    }

    fun executeQuickEntry(
        store: LedgerStore,
        merchant: String,
        amountCents: Long,
        direction: Direction,
        category: String,
        note: String,
        reimbursePending: Boolean,
        occurredAt: Long = System.currentTimeMillis(),
        templateId: Long? = null,
        subCategory: String = "",
    ): LedgerRecord {
        val cleanMerchant = merchant.trim().take(80)
        require(cleanMerchant.isNotEmpty()) { "请输入商户或摘要" }
        require(amountCents in 1L..Money.MAX_CENTS) { "金额须大于 0 且在允许范围内" }
        val cleanCategory = category.trim().take(40).ifEmpty { if (direction == Direction.INCOME) "其他收入" else "其他" }
        val cleanSub = SubcategoryCatalog.sanitizeOptional(subCategory)
        val cleanNote = note.trim().take(500)
        val isReimburse = direction == Direction.EXPENSE && reimbursePending
        val saved = store.saveEdited(
            LedgerRecord(
                capture = Capture(Source.MANUAL, "quick-smart", cleanMerchant, occurredAt),
                bill = ParsedBill(
                    amountCents = amountCents,
                    direction = direction,
                    merchant = cleanMerchant,
                    category = cleanCategory,
                    occurredAt = occurredAt,
                    transactionId = null,
                    reliable = true,
                    reason = "",
                    timeExplicit = true,
                ),
                state = RecordState.POSTED,
                note = cleanNote,
                bookUid = store.activeBookUid(),
                reimburseStatus = if (isReimburse) "PENDING" else "NONE",
                excludeFromBudget = isReimburse,
                subCategory = cleanSub,
            ),
        )
        if (templateId != null && templateId > 0L) {
            recordTemplateUsed(store, templateId)
        }
        return saved
    }

    fun listTemplates(store: LedgerStore): JSONObject {
        val saved = JSONArray()
        val existingTitles = HashSet<String>()
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                """SELECT id, title, merchant, amount_cents, direction, category, note, reimburse_pending, sort_order, use_count, updated_at, COALESCE(sub_category,'')
                   FROM quick_entry_templates
                   ORDER BY use_count DESC, sort_order ASC, id DESC""",
                null,
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    val title = cursor.getString(1)
                    existingTitles.add(title.lowercase(Locale.ROOT))
                    saved.put(
                        JSONObject()
                            .put("id", cursor.getLong(0))
                            .put("title", title)
                            .put("merchant", cursor.getString(2))
                            .put("amountCents", cursor.getLong(3))
                            .put("direction", cursor.getString(4))
                            .put("category", cursor.getString(5))
                            .put("note", cursor.getString(6))
                            .put("reimbursePending", cursor.getInt(7) == 1)
                            .put("sortOrder", cursor.getInt(8))
                            .put("useCount", cursor.getInt(9))
                            .put("updatedAt", cursor.getLong(10))
                            .put("subCategory", SubcategoryCatalog.sanitizeOptional(cursor.getString(11))),
                    )
                }
            }
        }

        val suggestions = JSONArray()
        if (saved.length() == 0) {
            val presets = listOf(
                Triple("地铁通勤", "地铁", Triple(400L, "交通", "公共交通")),
                Triple("工作简餐", "食堂午餐", Triple(1800L, "餐饮", "三餐")),
                Triple("日常咖啡", "咖啡", Triple(990L, "餐饮", "咖啡茶饮")),
            )
            for ((title, merchant, catInfo) in presets) {
                if (title.lowercase(Locale.ROOT) in existingTitles) continue
                suggestions.put(
                    JSONObject()
                        .put("title", title)
                        .put("merchant", merchant)
                        .put("amountCents", catInfo.first)
                        .put("direction", Direction.EXPENSE.name)
                        .put("category", catInfo.second)
                        .put("subCategory", catInfo.third)
                        .put("note", "")
                        .put("reimbursePending", false),
                )
            }
        }
        return JSONObject()
            .put("ok", true)
            .put("templates", saved)
            .put("suggestions", suggestions)
    }

    fun saveTemplate(
        store: LedgerStore,
        id: Long,
        title: String,
        merchant: String,
        amountCents: Long,
        direction: Direction,
        category: String,
        note: String,
        reimbursePending: Boolean,
        nowMs: Long = System.currentTimeMillis(),
        subCategory: String = "",
    ): Long {
        val cleanTitle = title.trim().take(20)
        val cleanMerchant = merchant.trim().take(60)
        require(cleanTitle.isNotEmpty()) { "胶囊名称不能为空" }
        require(cleanMerchant.isNotEmpty()) { "商户或摘要不能为空" }
        require(amountCents in 1L..Money.MAX_CENTS) { "胶囊金额须大于 0" }
        val cleanCategory = category.trim().take(40).ifEmpty { if (direction == Direction.INCOME) "其他收入" else "其他" }
        val cleanSub = SubcategoryCatalog.sanitizeOptional(subCategory)
        val cleanNote = BillTags.appendImportedTags(note.trim().take(200), emptyList())

        return synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            if (id == 0L) {
                val count = db.rawQuery("SELECT COUNT(*) FROM quick_entry_templates", null).use {
                    if (it.moveToFirst()) it.getInt(0) else 0
                }
                require(count < MAX_TEMPLATES) { "最多保存 $MAX_TEMPLATES 个秒记胶囊" }
            }
            val values = ContentValues().apply {
                put("title", cleanTitle)
                put("merchant", cleanMerchant)
                put("amount_cents", amountCents)
                put("direction", direction.name)
                put("category", cleanCategory)
                put("sub_category", cleanSub)
                put("note", cleanNote)
                put("reimburse_pending", if (direction == Direction.EXPENSE && reimbursePending) 1 else 0)
                put("updated_at", nowMs)
            }
            if (id <= 0L) {
                db.insertOrThrow("quick_entry_templates", null, values)
            } else {
                val updated = db.update("quick_entry_templates", values, "id = ?", arrayOf(id.toString()))
                require(updated == 1) { "秒记胶囊不存在" }
                id
            }
        }
    }

    fun deleteTemplate(store: LedgerStore, id: Long): Boolean {
        if (id <= 0L) return false
        return synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.delete("quick_entry_templates", "id = ?", arrayOf(id.toString())) > 0
        }
    }

    private fun recordTemplateUsed(store: LedgerStore, id: Long) {
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.execSQL(
                "UPDATE quick_entry_templates SET use_count = use_count + 1, updated_at = ? WHERE id = ?",
                arrayOf(System.currentTimeMillis().toString(), id.toString()),
            )
        }
    }

    private fun lookupPreferredCategoryAndSub(
        store: LedgerStore,
        merchant: String,
        direction: Direction,
        fallbackHint: String,
    ): Pair<String, String> {
        val db = store.readableDatabase
        val exactRule = if (direction == Direction.EXPENSE) {
            MerchantNames.key(merchant)?.let { key ->
                db.rawQuery(
                    "SELECT category, COALESCE(sub_category,'') FROM wechat_merchant_categories WHERE merchant_key = ? LIMIT 1",
                    arrayOf(key),
                ).use { if (it.moveToFirst()) it.getString(0) to SubcategoryCatalog.sanitizeOptional(it.getString(1)) else null }
            }
        } else {
            null
        }
        if (exactRule != null && exactRule.first.isNotBlank()) return exactRule

        val recent = db.rawQuery(
            """SELECT r.category, COALESCE(r.sub_category,'') FROM records r
               WHERE r.state = 'POSTED' AND r.direction = ? AND LOWER(TRIM(r.merchant)) = LOWER(TRIM(?))
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               ORDER BY r.occurred_at DESC, r.id DESC
               LIMIT 1""",
            arrayOf(direction.name, merchant),
        ).use { if (it.moveToFirst()) it.getString(0) to SubcategoryCatalog.sanitizeOptional(it.getString(1)) else null }
        if (recent != null && recent.first.isNotBlank()) return recent

        return fallbackHint to ""
    }
}
