package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * Local payee display-name alias memory ("上海某某餐饮有限公司" -> "霸王茶姬")
 * and personal 7-day VIP / value scorecard report.
 */
internal object PayeeAliasAndTrialReport {
    fun ensureTables(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS payee_aliases (
                raw_payee TEXT PRIMARY KEY NOT NULL,
                display_name TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                hit_count INTEGER NOT NULL DEFAULT 0
            )""",
        )
    }

    fun normalizePayee(raw: String): String =
        raw.trim().replace(Regex("\\s+"), " ").take(80)

    fun lookupDisplayName(db: SQLiteDatabase, rawMerchant: String): String? {
        val clean = normalizePayee(rawMerchant)
        if (clean.isEmpty()) return null
        val tableExists = db.rawQuery(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='payee_aliases'",
            null,
        ).use { it.moveToFirst() }
        if (!tableExists) return null

        db.rawQuery(
            "SELECT display_name FROM payee_aliases WHERE raw_payee = ? LIMIT 1",
            arrayOf(clean),
        ).use { c ->
            if (c.moveToFirst()) return c.getString(0)
        }
        val lowerClean = clean.lowercase(Locale.ROOT)
        return db.rawQuery(
            "SELECT raw_payee, display_name FROM payee_aliases",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                if (c.getString(0).lowercase(Locale.ROOT) == lowerClean) {
                    return@use c.getString(1)
                }
            }
            null
        }
    }

    fun resolveBillMerchant(db: SQLiteDatabase, rawMerchant: String): String {
        ensureTables(db)
        val clean = normalizePayee(rawMerchant)
        if (clean.isEmpty()) return rawMerchant
        val matched = db.rawQuery(
            "SELECT raw_payee, display_name FROM payee_aliases",
            null,
        ).use { c ->
            var exactKey: String? = null
            var display: String? = null
            val lower = clean.lowercase(Locale.ROOT)
            while (c.moveToNext()) {
                val rawKey = c.getString(0)
                if (rawKey == clean || rawKey.lowercase(Locale.ROOT) == lower) {
                    exactKey = rawKey
                    display = c.getString(1)
                    break
                }
            }
            exactKey?.let { it to display!! }
        } ?: return rawMerchant

        runCatching {
            db.execSQL(
                "UPDATE payee_aliases SET hit_count = hit_count + 1 WHERE raw_payee = ?",
                arrayOf(matched.first),
            )
        }
        return matched.second
    }

    fun saveAlias(
        store: LedgerStore,
        rawPayee: String,
        displayName: String,
        applyHistory: Boolean = false,
        nowMs: Long = System.currentTimeMillis(),
    ): JSONObject {
        val cleanRaw = normalizePayee(rawPayee)
        val cleanDisplay = normalizePayee(displayName)
        require(cleanRaw.isNotEmpty() && cleanDisplay.isNotEmpty()) { "原始收款方与展示店名均不能为空" }
        require(cleanRaw != cleanDisplay) { "展示店名与原始名称相同，无需记忆" }

        var updatedRecords = 0
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.beginTransaction()
            try {
                db.insertWithOnConflict(
                    "payee_aliases",
                    null,
                    ContentValues().apply {
                        put("raw_payee", cleanRaw)
                        put("display_name", cleanDisplay)
                        put("updated_at", nowMs)
                        put("hit_count", 0)
                    },
                    SQLiteDatabase.CONFLICT_REPLACE,
                )
                if (applyHistory) {
                    // Preserve original merchant on refund bills & never mutate any amount columns.
                    updatedRecords = db.update(
                        "records",
                        ContentValues().apply { put("merchant", cleanDisplay) },
                        """TRIM(merchant) = ? AND refund_provider IS NULL
                           AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = records.id)""",
                        arrayOf(cleanRaw),
                    )
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        }
        return JSONObject()
            .put("ok", true)
            .put("rawPayee", cleanRaw)
            .put("displayName", cleanDisplay)
            .put("updatedRecordsCount", updatedRecords)
    }

    fun listAliases(store: LedgerStore): JSONObject {
        val items = JSONArray()
        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.rawQuery(
                "SELECT raw_payee, display_name, updated_at, hit_count FROM payee_aliases ORDER BY hit_count DESC, updated_at DESC",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    items.put(
                        JSONObject()
                            .put("rawPayee", c.getString(0))
                            .put("displayName", c.getString(1))
                            .put("updatedAt", c.getLong(2))
                            .put("hitCount", c.getInt(3)),
                    )
                }
            }
        }
        return JSONObject().put("ok", true).put("items", items)
    }

    fun deleteAlias(store: LedgerStore, rawPayee: String): Boolean {
        val clean = normalizePayee(rawPayee)
        if (clean.isEmpty()) return false
        return synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            db.delete("payee_aliases", "raw_payee = ?", arrayOf(clean)) > 0
        }
    }

    fun computeVipValueReport(store: LedgerStore, nowMs: Long = System.currentTimeMillis()): JSONObject {
        val cutoff7d = nowMs - 7L * 86_400_000L
        var totalBillsCount = 0
        var recent7dBillsCount = 0
        var autoAndImportCount = 0
        var evidenceCount = 0
        var customBooksCount = 0
        var activeBudgetsCount = 0
        var aliasRulesCount = 0

        synchronized(store) {
            val db = store.writableDatabase
            ensureTables(db)
            SubscriptionAndCoolingSentinel.ensureTables(db)

            db.rawQuery(
                """SELECT
                     COUNT(*),
                     COALESCE(SUM(CASE WHEN r.occurred_at >= ? THEN 1 ELSE 0 END), 0),
                     COALESCE(SUM(CASE WHEN r.source <> 'MANUAL' THEN 1 ELSE 0 END), 0)
                   FROM records r
                   WHERE r.state = 'POSTED'
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
                arrayOf(cutoff7d.toString()),
            ).use { c ->
                if (c.moveToFirst()) {
                    totalBillsCount = c.getInt(0)
                    recent7dBillsCount = c.getInt(1)
                    autoAndImportCount = c.getInt(2)
                }
            }

            evidenceCount = db.rawQuery(
                """SELECT COUNT(DISTINCT r.id)
                   FROM records r
                   WHERE r.state = 'POSTED'
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
                     AND (EXISTS(SELECT 1 FROM capture_images ci WHERE ci.record_id = r.id)
                       OR EXISTS(SELECT 1 FROM capture_history ch WHERE ch.record_id = r.id))""",
                null,
            ).use { if (it.moveToFirst()) it.getInt(0) else 0 }

            customBooksCount = db.rawQuery(
                "SELECT COUNT(*) FROM ledger_books WHERE deleted_at IS NULL",
                null,
            ).use { if (it.moveToFirst()) it.getInt(0) else 0 }

            val defaultBudgets = db.rawQuery("SELECT COUNT(*) FROM monthly_budgets", null)
                .use { if (it.moveToFirst()) it.getInt(0) else 0 }
            val bookBudgets = db.rawQuery("SELECT COUNT(*) FROM book_monthly_budgets", null)
                .use { if (it.moveToFirst()) it.getInt(0) else 0 }
            activeBudgetsCount = defaultBudgets + bookBudgets

            val catRules = db.rawQuery("SELECT COUNT(*) FROM wechat_merchant_categories", null)
                .use { if (it.moveToFirst()) it.getInt(0) else 0 }
            val aliasCount = db.rawQuery("SELECT COUNT(*) FROM payee_aliases", null)
                .use { if (it.moveToFirst()) it.getInt(0) else 0 }
            aliasRulesCount = catRules + aliasCount
        }

        val cooling = SubscriptionAndCoolingSentinel.coolingOverview(store, nowMs)
        val savedMinutesEstimate = kotlin.math.ceil(autoAndImportCount * 0.6).toInt()

        return JSONObject()
            .put("ok", true)
            .put("totalBillsCount", totalBillsCount)
            .put("recent7dBillsCount", recent7dBillsCount)
            .put("autoAndImportCount", autoAndImportCount)
            .put("savedMinutesEstimate", savedMinutesEstimate)
            .put("customBooksCount", customBooksCount)
            .put("activeBudgetsCount", activeBudgetsCount)
            .put("evidenceCount", evidenceCount)
            .put("coolingSavedCents", cooling.optLong("totalSavedCents", 0L))
            .put("coolingAbandonedCount", cooling.optInt("abandonedCount", 0))
            .put("aliasRulesCount", aliasRulesCount)
    }
}
