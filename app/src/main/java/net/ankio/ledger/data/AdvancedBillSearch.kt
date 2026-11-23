package net.ankio.ledger.data

import net.ankio.ledger.core.Direction
import org.json.JSONArray
import org.json.JSONObject

/**
 * Cross-month global multi-criteria bill search & aggregate calculator.
 * Computes exact totals across all matched rows before returning paginated rows.
 */
internal object AdvancedBillSearch {
    data class SearchFilter(
        val query: String = "",
        val allBooks: Boolean = true,
        val startTimeMs: Long? = null,
        val endTimeMs: Long? = null,
        val minAmountCents: Long? = null,
        val maxAmountCents: Long? = null,
        val direction: String = "ALL", // ALL, EXPENSE, INCOME
        val onlyWithScreenshot: Boolean = false,
        val onlyRefunded: Boolean = false,
        val onlyReimbursePending: Boolean = false,
        val limit: Int = 80,
        val offset: Int = 0,
    )

    private data class CandidateRow(
        val id: Long,
        val uid: String,
        val merchant: String,
        val category: String,
        val note: String,
        val amountCents: Long,
        val direction: String,
        val occurredAt: Long,
        val state: String,
        val source: String,
        val transactionId: String?,
        val bookUid: String?,
        val reimburseStatus: String,
        val authorName: String?,
        val refundProvider: String?,
        val refundOriginal: Long?,
        val refundAmount: Long?,
        val refundMode: String?,
        val refundId: String?,
        val hasImageFlag: Boolean,
    )

    fun search(store: LedgerStore, filter: SearchFilter): JSONObject {
        val cleanQuery = filter.query.trim()
        require(cleanQuery.length <= 200) { "搜索词过长" }
        require(filter.direction in setOf("ALL", "EXPENSE", "INCOME")) { "收支方向无效" }
        require(filter.offset in 0..1_000_000 && filter.limit in 1..200) { "分页参数无效" }
        if (filter.startTimeMs != null && filter.endTimeMs != null) {
            require(filter.startTimeMs <= filter.endTimeMs) { "起止时间范围无效" }
        }
        if (filter.minAmountCents != null && filter.maxAmountCents != null) {
            require(filter.minAmountCents <= filter.maxAmountCents) { "金额区间无效" }
        }

        val db = store.readableDatabase
        val booksMap = store.books(includeDeleted = false).associate { it.uid.lowercase() to it.name }
        val activeBook = store.normalizeBookUid(store.activeBookUid()).orEmpty()

        val where = StringBuilder(
            """NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               AND r.state = 'POSTED' AND r.amount IS NOT NULL""",
        )
        val args = ArrayList<String>()

        if (!filter.allBooks) {
            where.append(" AND COALESCE(r.book_uid, '') = ?")
            args.add(activeBook)
        }
        if (cleanQuery.isNotEmpty()) {
            val escaped = "%" + cleanQuery
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_") + "%"
            where.append(
                """ AND (r.merchant LIKE ? ESCAPE '\'
                     OR r.category LIKE ? ESCAPE '\'
                     OR r.note LIKE ? ESCAPE '\'
                     OR COALESCE(r.transaction_id, '') LIKE ? ESCAPE '\'
                     OR COALESCE(r.author_name, '') LIKE ? ESCAPE '\')""",
            )
            repeat(5) { args.add(escaped) }
        }
        if (filter.startTimeMs != null) {
            where.append(" AND r.occurred_at >= ?")
            args.add(filter.startTimeMs.toString())
        }
        if (filter.endTimeMs != null) {
            where.append(" AND r.occurred_at <= ?")
            args.add(filter.endTimeMs.toString())
        }
        if (filter.minAmountCents != null) {
            where.append(" AND r.amount >= ?")
            args.add(filter.minAmountCents.toString())
        }
        if (filter.maxAmountCents != null) {
            where.append(" AND r.amount <= ?")
            args.add(filter.maxAmountCents.toString())
        }
        if (filter.direction != "ALL") {
            where.append(" AND r.direction = ?")
            args.add(filter.direction)
        }
        if (filter.onlyRefunded) {
            where.append(" AND COALESCE(r.refund_amount, 0) > 0")
        }
        if (filter.onlyReimbursePending) {
            where.append(" AND COALESCE(r.reimburse_status, 'NONE') = 'PENDING'")
        }

        val candidates = ArrayList<CandidateRow>()
        db.rawQuery(
            """SELECT r.id, r.uid, r.merchant, r.category, r.note, r.amount, r.direction,
                      r.occurred_at, r.state, r.source, r.transaction_id, r.book_uid,
                      COALESCE(r.reimburse_status, 'NONE'), r.author_name,
                      r.refund_provider, r.refund_original, r.refund_amount, r.refund_mode, r.refund_id,
                      EXISTS(SELECT 1 FROM capture_images ci WHERE ci.record_id = r.id)
               FROM records r
               WHERE $where
               ORDER BY r.occurred_at DESC, r.id DESC""",
            args.toTypedArray(),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                candidates.add(
                    CandidateRow(
                        id = cursor.getLong(0),
                        uid = cursor.getString(1),
                        merchant = cursor.getString(2),
                        category = cursor.getString(3),
                        note = cursor.getString(4),
                        amountCents = cursor.getLong(5),
                        direction = cursor.getString(6) ?: Direction.EXPENSE.name,
                        occurredAt = cursor.getLong(7),
                        state = cursor.getString(8),
                        source = cursor.getString(9),
                        transactionId = if (cursor.isNull(10)) null else cursor.getString(10),
                        bookUid = if (cursor.isNull(11)) null else store.normalizeBookUid(cursor.getString(11)),
                        reimburseStatus = cursor.getString(12),
                        authorName = if (cursor.isNull(13)) null else cursor.getString(13),
                        refundProvider = if (cursor.isNull(14)) null else cursor.getString(14),
                        refundOriginal = if (cursor.isNull(15)) null else cursor.getLong(15),
                        refundAmount = if (cursor.isNull(16)) null else cursor.getLong(16),
                        refundMode = if (cursor.isNull(17)) null else cursor.getString(17),
                        refundId = if (cursor.isNull(18)) null else cursor.getString(18),
                        hasImageFlag = cursor.getInt(19) == 1,
                    ),
                )
            }
        }

        val screenshotIds = if (candidates.isNotEmpty()) {
            store.screenshotIds(
                availableOwners = store.availableScreenshotOwners(candidates.mapTo(mutableSetOf()) { it.id }),
                recordIds = candidates.mapTo(mutableSetOf()) { it.id },
            )
        } else {
            emptySet()
        }

        val matched = if (filter.onlyWithScreenshot) {
            candidates.filter { it.id in screenshotIds }
        } else {
            candidates
        }

        var expenseCount = 0
        var totalExpenseCents = 0L
        var totalOriginalExpenseCents = 0L
        var totalRefundedCents = 0L
        var incomeCount = 0
        var totalIncomeCents = 0L

        for (row in matched) {
            if (row.direction == Direction.INCOME.name) {
                incomeCount++
                totalIncomeCents += row.amountCents
            } else {
                expenseCount++
                totalExpenseCents += row.amountCents
                val refunded = row.refundAmount ?: 0L
                val original = row.refundOriginal ?: (row.amountCents + refunded)
                totalRefundedCents += refunded
                totalOriginalExpenseCents += original
            }
        }

        val pageSlice = if (filter.offset >= matched.size) {
            emptyList()
        } else {
            matched.subList(filter.offset, minOf(matched.size, filter.offset + filter.limit))
        }
        val itemsJson = JSONArray()
        for (row in pageSlice) {
            val bookName = row.bookUid?.let { booksMap[it] } ?: LedgerBook.DEFAULT_NAME
            val refundJson = if (row.refundProvider != null && row.refundOriginal != null && row.refundAmount != null) {
                JSONObject()
                    .put("provider", row.refundProvider)
                    .put("originalAmountCents", row.refundOriginal)
                    .put("refundedCents", row.refundAmount)
                    .put("mode", row.refundMode ?: "cumulative")
                    .put("refundId", row.refundId ?: JSONObject.NULL)
            } else {
                JSONObject.NULL
            }
            itemsJson.put(
                JSONObject()
                    .put("id", row.id)
                    .put("uid", row.uid)
                    .put("merchant", row.merchant)
                    .put("category", row.category)
                    .put("note", row.note)
                    .put("amountCents", row.amountCents)
                    .put("direction", row.direction)
                    .put("occurredAt", row.occurredAt)
                    .put("state", row.state)
                    .put("source", row.source)
                    .put("transactionId", row.transactionId ?: JSONObject.NULL)
                    .put("bookUid", row.bookUid ?: JSONObject.NULL)
                    .put("bookName", bookName)
                    .put("reimburseStatus", row.reimburseStatus)
                    .put("authorName", row.authorName ?: JSONObject.NULL)
                    .put("refund", refundJson)
                    .put("hasScreenshot", row.id in screenshotIds),
            )
        }

        val netOutflowCents = totalExpenseCents - totalIncomeCents
        return JSONObject()
            .put("ok", true)
            .put(
                "summary",
                JSONObject()
                    .put("matchedCount", matched.size)
                    .put("expenseCount", expenseCount)
                    .put("totalExpenseCents", totalExpenseCents)
                    .put("totalOriginalExpenseCents", totalOriginalExpenseCents)
                    .put("totalRefundedCents", totalRefundedCents)
                    .put("incomeCount", incomeCount)
                    .put("totalIncomeCents", totalIncomeCents)
                    .put("netOutflowCents", netOutflowCents),
            )
            .put("hasMore", filter.offset + pageSlice.size < matched.size)
            .put("items", itemsJson)
    }
}
