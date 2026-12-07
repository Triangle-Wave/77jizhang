package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.BrandAggregateItem
import net.ankio.ledger.core.CategoryRankItem
import net.ankio.ledger.core.DenoiseFilterMode
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.InsightBillRow
import net.ankio.ledger.core.MerchantBrandNormalizer
import net.ankio.ledger.core.MerchantIdentityResolver
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.SpendingInsightsEngine
import net.ankio.ledger.core.TagRankItem
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.util.Locale

/**
 * Read/aggregation store for:
 * - Merchant Profile Sheet (current book or all books, net-paid semantics)
 * - Bulk merchant historical recategorization (preserving merchant names & amounts)
 * - Stats 3D rankings, large/occasional denoise filter & drill-down records
 */
internal object SpendingInsightsStore {
    private fun loadInsightRows(
        db: SQLiteDatabase,
        store: LedgerStore,
        startMs: Long? = null,
        endMs: Long? = null,
        scopeBookUid: String? = null,
        filterByBook: Boolean = false,
    ): List<InsightBillRow> {
        val where = StringBuilder(
            """r.state = 'POSTED' AND r.amount IS NOT NULL AND r.amount > 0
               AND ${AaModels.NOT_SETTLEMENT_SQL}
               AND NOT (r.direction = 'EXPENSE' AND COALESCE(r.reimburse_status, 'NONE') = 'REIMBURSED')
               AND NOT (r.direction = 'INCOME' AND COALESCE(r.reimburse_offset_batch_uid, '') <> '')
               AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
        )
        val args = ArrayList<String>()
        if (filterByBook) {
            where.append(" AND COALESCE(r.book_uid, '') = ?")
            args.add(store.normalizeBookUid(scopeBookUid).orEmpty())
        }
        if (startMs != null) {
            where.append(" AND r.occurred_at >= ?")
            args.add(startMs.toString())
        }
        if (endMs != null) {
            where.append(" AND r.occurred_at < ?")
            args.add(endMs.toString())
        }

        val rows = ArrayList<InsightBillRow>()
        db.rawQuery(
            """SELECT r.id, r.uid, r.book_uid, r.merchant, r.category, r.note,
                      r.amount, r.direction, r.occurred_at,
                      COALESCE(r.reimburse_status, 'NONE'),
                      r.reimburse_offset_batch_uid,
                      COALESCE(r.exclude_from_budget, 0),
                      r.refund_original,
                      r.refund_amount,
                      COALESCE(r.sub_category, '')
               FROM records r
               WHERE $where
               ORDER BY r.occurred_at DESC, r.id DESC""",
            args.toTypedArray(),
        ).use { c ->
            while (c.moveToNext()) {
                val dirName = if (c.isNull(7)) null else c.getString(7)
                val dir = dirName?.let { runCatching { Direction.valueOf(it) }.getOrNull() } ?: Direction.EXPENSE
                rows.add(
                    InsightBillRow(
                        id = c.getLong(0),
                        uid = c.getString(1),
                        bookUid = if (c.isNull(2)) null else store.normalizeBookUid(c.getString(2)),
                        merchant = if (c.isNull(3)) "" else c.getString(3),
                        category = if (c.isNull(4)) "" else c.getString(4),
                        note = if (c.isNull(5)) "" else c.getString(5),
                        amountCents = c.getLong(6),
                        direction = dir,
                        occurredAt = c.getLong(8),
                        state = RecordState.POSTED,
                        deleted = false,
                        isAaSettlement = false,
                        reimburseStatus = c.getString(9),
                        reimburseOffsetBatchUid = if (c.isNull(10)) null else c.getString(10),
                        excludeFromBudget = c.getInt(11) == 1,
                        refundOriginalCents = if (c.isNull(12)) null else c.getLong(12),
                        refundedCents = if (c.isNull(13)) null else c.getLong(13),
                        subCategory = SubcategoryCatalog.sanitizeOptional(c.getString(14)),
                    ),
                )
            }
        }
        return rows
    }

    private fun fetchRichRecordMap(db: SQLiteDatabase, store: LedgerStore, ids: List<Long>): Map<Long, JSONObject> {
        if (ids.isEmpty()) return emptyMap()
        val booksMap = store.books(includeDeleted = true).associate { it.uid.lowercase(Locale.ROOT) to it.name }
        val placeholders = ids.joinToString(",") { "?" }
        val args = ids.map { it.toString() }.toTypedArray()
        val out = LinkedHashMap<Long, JSONObject>(ids.size)
        db.rawQuery(
            """SELECT r.id, r.uid, r.merchant, r.category, r.note, r.amount, r.direction,
                      r.occurred_at, r.state, r.source, r.book_uid,
                      COALESCE(r.reimburse_status, 'NONE'), COALESCE(r.exclude_from_budget, 0),
                      r.refund_provider, r.refund_original, r.refund_amount, r.refund_mode, r.refund_id,
                      i.merchant_key, length(a.image),
                      CASE WHEN lower(r.origin) LIKE '%com.tencent.mm%' OR r.origin IN ('微信','微信支付') THEN 'wechat'
                           WHEN lower(r.origin) LIKE '%com.eg.android.alipaygphone%' OR r.origin='支付宝' THEN 'alipay'
                           WHEN r.source IN ('IMAGE','OCR') AND instr(r.raw_text,'微信')>0 AND instr(r.raw_text,'支付宝')=0 THEN 'wechat'
                           WHEN r.source IN ('IMAGE','OCR') AND instr(r.raw_text,'支付宝')>0 AND instr(r.raw_text,'微信')=0 THEN 'alipay' END,
                      COALESCE(r.sub_category, '')
               FROM records r
               LEFT JOIN merchant_icons i ON i.record_id = r.id
               LEFT JOIN merchant_icon_assets a ON a.merchant_key = i.merchant_key
               WHERE r.id IN ($placeholders)""",
            args,
        ).use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val bookUid = if (c.isNull(10)) null else store.normalizeBookUid(c.getString(10))
                val bookName = bookUid?.let { booksMap[it.lowercase(Locale.ROOT)] } ?: LedgerBook.DEFAULT_NAME
                val rawAmountCents = c.getLong(5)
                val refundOriginal = if (c.isNull(14)) null else c.getLong(14)
                val refundedCents = if (c.isNull(15)) null else c.getLong(15)
                val netAmountCents = if (refundOriginal != null && refundedCents != null) {
                    (refundOriginal - refundedCents).coerceAtLeast(0L)
                } else {
                    rawAmountCents
                }
                val refundJson = if (!c.isNull(13) && refundOriginal != null && refundedCents != null) {
                    JSONObject()
                        .put("provider", c.getString(13))
                        .put("originalAmountCents", refundOriginal)
                        .put("refundedCents", refundedCents)
                        .put("mode", if (c.isNull(16)) "cumulative" else c.getString(16))
                        .put("refundId", if (c.isNull(17)) JSONObject.NULL else c.getString(17))
                } else {
                    JSONObject.NULL
                }
                val note = if (c.isNull(4)) "" else c.getString(4)
                out[id] = JSONObject()
                    .put("id", id)
                    .put("uid", c.getString(1))
                    .put("merchant", c.getString(2))
                    .put("category", c.getString(3))
                    .put("subCategory", SubcategoryCatalog.sanitizeOptional(c.getString(21)))
                    .put("note", note)
                    .put("tags", JSONArray(BillTags.extract(note)))
                    .put("amountCents", netAmountCents)
                    .put("direction", if (c.isNull(6)) Direction.EXPENSE.name else c.getString(6))
                    .put("occurredAt", c.getLong(7))
                    .put("state", c.getString(8))
                    .put("source", c.getString(9))
                    .put("bookUid", bookUid ?: JSONObject.NULL)
                    .put("bookName", bookName)
                    .put("reimburseStatus", c.getString(11))
                    .put("excludeFromBudget", c.getInt(12) == 1)
                    .put("refund", refundJson)
                    .put("hasMerchantIcon", !c.isNull(19))
                    .put("merchantIconKey", if (c.isNull(19)) JSONObject.NULL else c.getString(18))
                    .put("merchantIconRevision", if (c.isNull(19)) 0 else c.getInt(19))
                    .put("paymentProvider", if (c.isNull(20)) JSONObject.NULL else c.getString(20))
            }
        }
        return out
    }

    fun merchantProfile(
        store: LedgerStore,
        merchant: String,
        brandKey: String? = null,
        scope: String = "current",
        direction: Direction = Direction.EXPENSE,
        offset: Int = 0,
        limit: Int = 30,
        asOfMonth: YearMonth = YearMonth.now(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val cleanMerchant = merchant.trim()
        require(cleanMerchant.isNotEmpty() || !brandKey.isNullOrBlank()) { "商户名称不能为空" }
        val cleanScope = if (scope.trim().lowercase(Locale.ROOT) == "all") "all" else "current"
        val allBooks = cleanScope == "all"
        val activeBookUid = store.activeBookUid()
        val activeBookName = activeBookUid?.let { store.getBook(it)?.name } ?: LedgerBook.DEFAULT_NAME
        val booksCount = store.books().size + 1

        val db = store.readableDatabase
        val (overrides, aliases) = DirectionFiveStore.loadBrandContext(db)
        val rows = loadInsightRows(
            db = db,
            store = store,
            scopeBookUid = activeBookUid,
            filterByBook = !allBooks,
        )

        val profile = SpendingInsightsEngine.computeMerchantProfile(
            rows = rows,
            queryMerchant = cleanMerchant.ifEmpty { brandKey.orEmpty() },
            queryBrandKey = brandKey,
            direction = direction,
            scopeBookUid = activeBookUid,
            allBooks = allBooks,
            asOfMonth = asOfMonth,
            zone = zone,
            brandOverrides = overrides,
            payeeAliases = aliases,
            offset = offset,
            limit = limit,
        )

        val sliceIds = profile.timelineRows.map { it.id }
        val richMap = fetchRichRecordMap(db, store, sliceIds)
        val recordsArray = JSONArray()
        for (row in profile.timelineRows) {
            richMap[row.id]?.let(recordsArray::put)
        }

        val monthlyArray = JSONArray()
        for (pt in profile.monthlyTrend) {
            monthlyArray.put(
                JSONObject()
                    .put("month", pt.month)
                    .put("label", pt.label)
                    .put("count", pt.count)
                    .put("amountCents", pt.amountCents),
            )
        }

        val variantsArray = JSONArray()
        for (v in profile.variants) {
            variantsArray.put(
                JSONObject()
                    .put("rawMerchant", v.rawMerchant)
                    .put("sourceKey", v.sourceKey)
                    .put("count", v.count)
                    .put("amountCents", v.amountCents)
                    .put("isOverridden", v.isOverridden)
                    .put("overrideMode", v.overrideMode ?: JSONObject.NULL),
            )
        }

        val availableCategories = store.categoriesForDirection(direction)
        val canRememberRule = direction == Direction.EXPENSE && store.isRememberableMerchant(profile.merchantName)

        return JSONObject()
            .put("ok", true)
            .put("merchantName", profile.merchantName)
            .put("merchantKey", MerchantNames.key(profile.merchantName) ?: JSONObject.NULL)
            .put("brandKey", profile.brandKey)
            .put("primaryCategory", profile.primaryCategory)
            .put("direction", direction.name)
            .put("scope", cleanScope)
            .put("activeBookUid", activeBookUid ?: JSONObject.NULL)
            .put("activeBookName", activeBookName)
            .put("booksCount", booksCount)
            .put("canSwitchScope", booksCount > 1 || store.hasCustomBookRecords())
            .put("canRememberRule", canRememberRule)
            .put("visitCount", profile.visitCount)
            .put("totalNetCents", profile.totalNetCents)
            .put("avgNetCents", profile.avgNetCents)
            .put("categorySharePct", profile.categorySharePct)
            .put("primaryCategoryMerchantCents", profile.primaryCategoryMerchantCents)
            .put("primaryCategoryTotalCents", profile.primaryCategoryTotalCents)
            .put("firstVisitAt", profile.firstVisitAt ?: JSONObject.NULL)
            .put("firstVisitDate", profile.firstVisitDate ?: JSONObject.NULL)
            .put("lastVisitAt", profile.lastVisitAt ?: JSONObject.NULL)
            .put("lastVisitDate", profile.lastVisitDate ?: JSONObject.NULL)
            .put("monthlyTrend", monthlyArray)
            .put("variants", variantsArray)
            .put("availableCategories", JSONArray(availableCategories))
            .put(
                "timeline",
                JSONObject()
                    .put("totalCount", profile.timelineTotalCount)
                    .put("offset", offset.coerceAtLeast(0))
                    .put("hasMore", profile.hasMore)
                    .put("records", recordsArray),
            )
    }

    fun recategorizeMerchantBills(
        store: LedgerStore,
        merchant: String,
        brandKey: String? = null,
        scope: String = "current",
        direction: Direction = Direction.EXPENSE,
        targetCategory: String,
        rememberRule: Boolean = false,
        nowMs: Long = System.currentTimeMillis(),
        targetSubCategory: String = "",
    ): JSONObject {
        val cleanCategory = targetCategory.trim()
        val allowed = store.categoriesForDirection(direction)
        require(cleanCategory in allowed) { "请选择现有的收支分类" }
        val cleanSub = SubcategoryCatalog.sanitizeOptional(targetSubCategory)

        val cleanScope = if (scope.trim().lowercase(Locale.ROOT) == "all") "all" else "current"
        val allBooks = cleanScope == "all"
        val activeBookUid = store.activeBookUid()
        val cleanMerchant = merchant.trim()
        require(cleanMerchant.isNotEmpty() || !brandKey.isNullOrBlank()) { "商户名称不能为空" }

        val affectedBooks = linkedSetOf<String?>()
        var matchedCount = 0
        var updatedCount = 0
        var resolvedDisplayName = cleanMerchant

        synchronized(store) {
            val db = store.writableDatabase
            val (overrides, aliases) = DirectionFiveStore.loadBrandContext(db)
            val rows = loadInsightRows(
                db = db,
                store = store,
                scopeBookUid = activeBookUid,
                filterByBook = !allBooks,
            )
            val matcher = MerchantIdentityResolver.buildTargetMatcher(
                queryMerchant = cleanMerchant.ifEmpty { brandKey.orEmpty() },
                queryBrandKey = brandKey,
                brandOverrides = overrides,
                payeeAliases = aliases,
            )
            resolvedDisplayName = matcher.displayName

            val targetIds = ArrayList<Long>()
            for (row in rows) {
                if (row.direction != direction) continue
                SpendingInsightsEngine.effectiveNetCents(row) ?: continue
                val rawM = row.merchant.trim().ifEmpty { "未命名商户" }
                if (!matcher.matches(rawM, overrides, aliases)) continue
                matchedCount++
                if (row.category != cleanCategory || row.subCategory != cleanSub) {
                    targetIds.add(row.id)
                    affectedBooks.add(row.bookUid)
                }
            }

            if (targetIds.isNotEmpty()) {
                db.beginTransaction()
                try {
                    val values = ContentValues().apply {
                        put("category", cleanCategory)
                        put("sub_category", cleanSub)
                    }
                    for (id in targetIds) {
                        updatedCount += db.update("records", values, "id = ?", arrayOf(id.toString()))
                    }
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
            }
        }

        if (rememberRule && direction == Direction.EXPENSE && store.isRememberableMerchant(resolvedDisplayName)) {
            runCatching {
                store.saveMerchantCategoryRule(
                    merchantName = resolvedDisplayName,
                    category = cleanCategory,
                    applyToHistory = false,
                    nowMs = nowMs,
                    subCategory = cleanSub,
                )
            }
        }

        if (updatedCount > 0) {
            store.widgetContext().let { ctx ->
                runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(ctx) }
                runCatching {
                    for (book in affectedBooks) {
                        BudgetAlertNotifier.reconcileBook(ctx, store, book)
                    }
                }
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("merchantName", resolvedDisplayName)
            .put("category", cleanCategory)
            .put("subCategory", cleanSub)
            .put("matchedCount", matchedCount)
            .put("updatedCount", updatedCount)
    }

    private fun queryWindowForPeriod(period: String, zone: ZoneId): Pair<Long, Long> {
        val clean = period.trim()
        return if (Regex("\\d{4}").matches(clean)) {
            val year = clean.toInt()
            val start = LocalDate.of(year - 1, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli()
            val end = LocalDate.of(year + 1, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli()
            start to end
        } else {
            val ym = YearMonth.parse(clean)
            val start = ym.minusMonths(5).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
            val end = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
            start to end
        }
    }

    fun statsInsights(
        store: LedgerStore,
        period: String,
        denoiseMode: DenoiseFilterMode = DenoiseFilterMode.OFF,
        bookUid: String? = store.activeBookUid(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val cleanPeriod = period.trim()
        val (startMs, endMs) = queryWindowForPeriod(cleanPeriod, zone)
        val cleanBook = store.normalizeBookUid(bookUid)
        val db = store.readableDatabase
        val (overrides, aliases) = DirectionFiveStore.loadBrandContext(db)
        val rows = loadInsightRows(
            db = db,
            store = store,
            startMs = startMs,
            endMs = endMs,
            scopeBookUid = cleanBook,
            filterByBook = true,
        )

        val insights = SpendingInsightsEngine.computeStatsInsights(
            rows = rows,
            period = cleanPeriod,
            denoiseMode = denoiseMode,
            scopeBookUid = cleanBook,
            brandOverrides = overrides,
            payeeAliases = aliases,
            zone = zone,
        )

        val monthsArr = JSONArray()
        for (m in insights.months) {
            monthsArr.put(
                JSONObject()
                    .put("month", m.month)
                    .put("expenseCents", m.expenseCents)
                    .put("incomeCents", m.incomeCents)
                    .put("expenseCount", m.expenseCount)
                    .put("incomeCount", m.incomeCount),
            )
        }

        fun categoryArray(list: List<CategoryRankItem>): JSONArray = JSONArray().apply {
            for (c in list) {
                val attrJson = c.attribution?.let { attr ->
                    JSONObject()
                        .put("deltaCents", attr.deltaCents)
                        .put("deltaPct", attr.deltaPct)
                        .put("topMerchants", JSONArray(attr.topMerchants))
                        .put("summaryText", attr.summaryText)
                } ?: JSONObject.NULL
                val subArr = JSONArray().apply {
                    for (sub in c.subcategories) {
                        put(
                            JSONObject()
                                .put("name", sub.name)
                                .put("rawName", sub.rawName)
                                .put("isDirectParent", sub.isDirectParent)
                                .put("amountCents", sub.amountCents)
                                .put("count", sub.count)
                                .put("sharePct", sub.sharePct),
                        )
                    }
                }
                put(
                    JSONObject()
                        .put("direction", c.direction.name)
                        .put("name", c.name)
                        .put("amountCents", c.amountCents)
                        .put("count", c.count)
                        .put("sharePct", c.sharePct)
                        .put("prevAmountCents", c.prevAmountCents)
                        .put("deltaCents", c.deltaCents)
                        .put("deltaPct", c.deltaPct ?: JSONObject.NULL)
                        .put("attribution", attrJson)
                        .put("subcategories", subArr),
                )
            }
        }

        fun tagArray(list: List<TagRankItem>): JSONArray = JSONArray().apply {
            for (t in list) {
                put(
                    JSONObject()
                        .put("tag", t.tag)
                        .put("amountCents", t.amountCents)
                        .put("count", t.count)
                        .put("categoryCount", t.categoryCount)
                        .put("sharePct", t.sharePct),
                )
            }
        }

        fun merchantArray(list: List<BrandAggregateItem>): JSONArray = JSONArray().apply {
            for (item in list.take(50)) {
                put(
                    JSONObject()
                        .put("brandKey", item.brandKey)
                        .put("merchantName", item.brandName)
                        .put("category", item.category)
                        .put("amountCents", item.amountCents)
                        .put("count", item.count)
                        .put("avgCents", item.avgCents)
                        .put("sharePct", item.sharePct)
                        .put("isLatteFactor", item.isLatteFactor)
                        .put("variantCount", item.variantCount),
                )
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("period", insights.period)
            .put("isAnnual", insights.isAnnual)
            .put("book", store.databaseName)
            .put("activeBookUid", cleanBook ?: JSONObject.NULL)
            .put(
                "denoise",
                JSONObject()
                    .put("mode", insights.denoise.mode.key)
                    .put("hiddenExpenseCount", insights.denoise.hiddenExpenseCount)
                    .put("hiddenExpenseCents", insights.denoise.hiddenExpenseCents),
            )
            .put("months", monthsArr)
            .put(
                "totals",
                JSONObject()
                    .put("expense", insights.totals.expenseCents)
                    .put("income", insights.totals.incomeCents)
                    .put("expenseCount", insights.totals.expenseCount)
                    .put("incomeCount", insights.totals.incomeCount),
            )
            .put(
                "previousTotals",
                JSONObject()
                    .put("expense", insights.previousTotals.expenseCents)
                    .put("income", insights.previousTotals.incomeCents)
                    .put("expenseCount", insights.previousTotals.expenseCount)
                    .put("incomeCount", insights.previousTotals.incomeCount),
            )
            .put(
                "categories",
                JSONObject()
                    .put("expense", categoryArray(insights.expenseCategories))
                    .put("income", categoryArray(insights.incomeCategories)),
            )
            .put(
                "tags",
                JSONObject()
                    .put("expense", tagArray(insights.expenseTags))
                    .put("income", tagArray(insights.incomeTags))
                    .put("all", tagArray(insights.allTags)),
            )
            .put(
                "merchants",
                JSONObject()
                    .put("expense", merchantArray(insights.expenseMerchants))
                    .put("income", merchantArray(insights.incomeMerchants)),
            )
    }

    fun statsDimensionRecords(
        store: LedgerStore,
        period: String,
        direction: Direction? = null,
        dimension: String,
        key: String,
        denoiseMode: DenoiseFilterMode = DenoiseFilterMode.OFF,
        offset: Int = 0,
        limit: Int = 40,
        bookUid: String? = store.activeBookUid(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val cleanPeriod = period.trim()
        val cleanDimension = dimension.trim().lowercase(Locale.ROOT)
        require(cleanDimension in setOf("category", "subcategory", "tag")) { "维度无效" }
        val cleanKey = key.trim()
        require(cleanKey.isNotEmpty()) { "查询键值不能为空" }

        val (startMs, endMs) = if (Regex("\\d{4}").matches(cleanPeriod)) {
            val year = cleanPeriod.toInt()
            LocalDate.of(year, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli() to
                LocalDate.of(year + 1, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli()
        } else {
            val ym = YearMonth.parse(cleanPeriod)
            ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli() to
                ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        }

        val cleanBook = store.normalizeBookUid(bookUid)
        val db = store.readableDatabase
        val rows = loadInsightRows(
            db = db,
            store = store,
            startMs = startMs,
            endMs = endMs,
            scopeBookUid = cleanBook,
            filterByBook = true,
        )

        val matched = ArrayList<Pair<InsightBillRow, Long>>()
        var totalAmountCents = 0L
        val categorySet = LinkedHashSet<String>()

        val subTarget = if (cleanDimension == "subcategory") {
            val sep = cleanKey.indexOf('/')
            require(sep > 0) { "二级分类查询键无效" }
            cleanKey.substring(0, sep).trim() to cleanKey.substring(sep + 1).trim()
        } else null
        for (row in rows) {
            val net = SpendingInsightsEngine.effectiveNetCents(row) ?: continue
            if (direction != null && row.direction != direction) continue
            if (SpendingInsightsEngine.isDenoiseExcluded(row, net, denoiseMode)) continue
            val hits = when (cleanDimension) {
                "category" -> row.category == cleanKey
                "subcategory" -> {
                    val (parentCat, subName) = subTarget!!
                    row.category == parentCat &&
                        if (subName.isEmpty()) row.subCategory.isBlank() else row.subCategory.trim() == subName
                }
                else -> BillTags.contains(row.note, cleanKey)
            }
            if (!hits) continue
            matched.add(row to net)
            totalAmountCents += net
            categorySet.add(row.category.trim().ifEmpty { "其他" })
        }

        val safeOffset = offset.coerceAtLeast(0)
        val safeLimit = limit.coerceIn(1, 100)
        val slice = if (safeOffset >= matched.size) {
            emptyList()
        } else {
            matched.subList(safeOffset, minOf(matched.size, safeOffset + safeLimit))
        }
        val richMap = fetchRichRecordMap(db, store, slice.map { it.first.id })
        val recordsArray = JSONArray()
        for ((row, _) in slice) {
            richMap[row.id]?.let(recordsArray::put)
        }

        return JSONObject()
            .put("ok", true)
            .put("period", cleanPeriod)
            .put("dimension", cleanDimension)
            .put("key", cleanKey)
            .put("totalCount", matched.size)
            .put("totalAmountCents", totalAmountCents)
            .put("categoryCount", categorySet.size)
            .put("hasMore", safeOffset + slice.size < matched.size)
            .put("records", recordsArray)
    }
}
