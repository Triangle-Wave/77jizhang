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
                updated_at INTEGER NOT NULL
            )""",
        )
    }

    fun previewParse(
        store: LedgerStore,
        rawText: String,
        customRates: Map<String, Double> = emptyMap(),
    ): JSONObject {
        val parsed = SmartQuickEntryParser.parse(rawText, FxRateTable(FxRateTable.DEFAULT_RATES + customRates))
        val db = store.readableDatabase
        val aliasedMerchant = PayeeAliasAndTrialReport.lookupDisplayName(db, parsed.merchant) ?: parsed.merchant
        val resolvedCategory = lookupPreferredCategory(store, aliasedMerchant, parsed.direction, parsed.categoryHint)
        return JSONObject()
            .put("ok", true)
            .put("merchant", aliasedMerchant)
            .put("amountCents", parsed.amountCents)
            .put("direction", parsed.direction.name)
            .put("category", resolvedCategory)
            .put("originalCurrency", parsed.originalCurrency ?: JSONObject.NULL)
            .put("originalAmountText", parsed.originalAmountText ?: JSONObject.NULL)
            .put("appliedRate", parsed.appliedRate ?: JSONObject.NULL)
            .put("tags", JSONArray(parsed.tags))
            .put("reimbursePending", parsed.reimbursePending)
            .put("composedNote", parsed.composedNote)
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
    ): LedgerRecord {
        val cleanMerchant = merchant.trim().take(80)
        require(cleanMerchant.isNotEmpty()) { "请输入商户或摘要" }
        require(amountCents in 1L..Money.MAX_CENTS) { "金额须大于 0 且在允许范围内" }
        val cleanCategory = category.trim().take(40).ifEmpty { if (direction == Direction.INCOME) "其他收入" else "其他" }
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
                """SELECT id, title, merchant, amount_cents, direction, category, note, reimburse_pending, sort_order, use_count, updated_at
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
                            .put("updatedAt", cursor.getLong(10)),
                    )
                }
            }
        }

        val suggestions = JSONArray()
        if (saved.length() == 0) {
            val presets = listOf(
                Triple("地铁通勤", "地铁", 400L to "交通"),
                Triple("工作简餐", "食堂午餐", 1800L to "餐饮"),
                Triple("日常咖啡", "咖啡", 990L to "餐饮"),
            )
            for ((title, merchant, catPair) in presets) {
                if (title.lowercase(Locale.ROOT) in existingTitles) continue
                suggestions.put(
                    JSONObject()
                        .put("title", title)
                        .put("merchant", merchant)
                        .put("amountCents", catPair.first)
                        .put("direction", Direction.EXPENSE.name)
                        .put("category", catPair.second)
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
    ): Long {
        val cleanTitle = title.trim().take(20)
        val cleanMerchant = merchant.trim().take(60)
        require(cleanTitle.isNotEmpty()) { "胶囊名称不能为空" }
        require(cleanMerchant.isNotEmpty()) { "商户或摘要不能为空" }
        require(amountCents in 1L..Money.MAX_CENTS) { "胶囊金额须大于 0" }
        val cleanCategory = category.trim().take(40).ifEmpty { if (direction == Direction.INCOME) "其他收入" else "其他" }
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

    private fun lookupPreferredCategory(
        store: LedgerStore,
        merchant: String,
        direction: Direction,
        fallbackHint: String,
    ): String {
        val db = store.readableDatabase
        val exactRule = if (direction == Direction.EXPENSE) {
            MerchantNames.key(merchant)?.let { key ->
                db.rawQuery(
                    "SELECT category FROM wechat_merchant_categories WHERE merchant_key = ? LIMIT 1",
                    arrayOf(key),
                ).use { if (it.moveToFirst()) it.getString(0) else null }
            }
        } else {
            null
        }
        if (!exactRule.isNullOrBlank()) return exactRule

        val recent = db.rawQuery(
            """SELECT r.category FROM records r
               WHERE r.state = 'POSTED' AND r.direction = ? AND LOWER(TRIM(r.merchant)) = LOWER(TRIM(?))
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               ORDER BY r.occurred_at DESC, r.id DESC
               LIMIT 1""",
            arrayOf(direction.name, merchant),
        ).use { if (it.moveToFirst()) it.getString(0) else null }
        if (!recent.isNullOrBlank()) return recent

        return fallbackHint
    }
}
