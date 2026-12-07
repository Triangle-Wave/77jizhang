package net.ankio.ledger.data

import net.ankio.ledger.core.AskBillRecord
import net.ankio.ledger.core.AskDateRange
import net.ankio.ledger.core.AskDayPattern
import net.ankio.ledger.core.AskFilterSpec
import net.ankio.ledger.core.AskIntent
import net.ankio.ledger.core.AskLedgerContext
import net.ankio.ledger.core.AskLedgerEngine
import net.ankio.ledger.core.AskRigidExclusionMode
import net.ankio.ledger.core.AskSortOrder
import net.ankio.ledger.core.AskTimeWindow
import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.BrandOverrideMode
import net.ankio.ledger.core.BrandOverrideRule
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.HabitFingerprintCard
import net.ankio.ledger.core.HabitFingerprintEngine
import net.ankio.ledger.core.MerchantBrandNormalizer
import net.ankio.ledger.core.Money
import org.json.JSONArray
import org.json.JSONObject
import java.time.YearMonth
import java.time.ZoneId
import java.util.Locale
import kotlin.math.roundToLong

internal object AskLedgerStore {
    private val VALID_MONTH = Regex("""(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])""")

    fun executeAsk(
        store: LedgerStore,
        request: JSONObject,
        categoryIcons: CategoryIcons? = null,
        themeTwo: Boolean = false,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val startNs = System.nanoTime()
        val rawQuery = request.optString("query", "").trim()
        require(rawQuery.length <= AskLedgerEngine.MAX_QUERY_LENGTH) { "搜索词过长" }

        val allBooks = request.optBoolean("allBooks", false)
        val forceStats = request.optBoolean("forceStats", false)
        val offset = request.optInt("offset", 0).coerceIn(0, 1_000_000)
        val limit = request.optInt("limit", 150).coerceIn(1, 200)
        val sortOverride = request.optString("sortOrder", "").trim().uppercase(Locale.ROOT)
        val lensCategory = request.optString("lensCategory", "").trim()
        val lensMinAmountCents = if (request.has("lensMinAmountCents") && !request.isNull("lensMinAmountCents")) {
            request.optLong("lensMinAmountCents", -1L).takeIf { it in 0L..Money.MAX_CENTS }
        } else {
            null
        }
        val lensMaxAmountCents = if (request.has("lensMaxAmountCents") && !request.isNull("lensMaxAmountCents")) {
            request.optLong("lensMaxAmountCents", -1L).takeIf { it in 0L..Money.MAX_CENTS }
        } else {
            null
        }
        val lensOnlyWithScreenshot = request.optBoolean("lensOnlyWithScreenshot", false)
        val lensOnlyReimbursePending = request.optBoolean("lensOnlyReimbursePending", false)
        val lensOnlyRefunded = request.optBoolean("lensOnlyRefunded", false)
        val lensTag = request.optString("lensTag", "").trim().removePrefix("#")
        val includePopularTags = request.optBoolean("includePopularTags", false)
        val removedChips = buildSet {
            val arr = request.optJSONArray("removedChips")
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val v = arr.optString(i, "").trim()
                    if (v.isNotEmpty()) add(v)
                }
            }
        }

        val db = store.readableDatabase
        val customCats = store.customCategories().map { it.name }
        val existingTables = HashSet<String>()
        db.rawQuery(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('merchant_brand_overrides','payee_aliases','installment_plans')",
            null,
        ).use { c ->
            while (c.moveToNext()) existingTables.add(c.getString(0))
        }
        val brandOverrides = LinkedHashMap<String, BrandOverrideRule>()
        if ("merchant_brand_overrides" in existingTables) {
            db.rawQuery(
                "SELECT source_key, mode, target_brand, updated_at FROM merchant_brand_overrides",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val rawKey = c.getString(0).trim()
                    if (rawKey.isEmpty()) continue
                    val key = MerchantBrandNormalizer.normalizeRawKey(rawKey).lowercase(Locale.ROOT)
                    val mode = if (c.getString(1) == "SPLIT") BrandOverrideMode.SPLIT else BrandOverrideMode.ALIAS
                    val target = c.getString(2).trim().take(80)
                    brandOverrides[key] = BrandOverrideRule(key, mode, target, c.getLong(3))
                }
            }
        }
        val payeeAliases = LinkedHashMap<String, String>()
        if ("payee_aliases" in existingTables) {
            db.rawQuery("SELECT raw_payee, display_name FROM payee_aliases", null).use { c ->
                while (c.moveToNext()) {
                    val rawPayee = c.getString(0).trim()
                    val disp = c.getString(1).trim().take(80)
                    if (rawPayee.isNotEmpty() && disp.isNotEmpty()) {
                        payeeAliases[MerchantBrandNormalizer.normalizeRawKey(rawPayee).lowercase(Locale.ROOT)] = disp
                    }
                }
            }
        }
        val booksList = store.books(includeDeleted = false)
        val activeBookUid = store.activeBookUid()
        val afterMetaNs = System.nanoTime()

        val baseContext = AskLedgerContext(
            nowMs = nowMs,
            zoneId = zone,
            customCategories = customCats,
            payeeAliases = payeeAliases,
            brandOverrides = brandOverrides,
            knownTags = emptySet(),
        )

        val preset = request.optJSONObject("presetFilter")
        var context = baseContext
        var spec = if (preset != null) {
            buildPresetSpec(rawQuery, preset, removedChips, zone)
        } else {
            AskLedgerEngine.parse(
                rawQuery = rawQuery,
                context = baseContext,
                removedChips = removedChips,
                forceStats = forceStats,
            )
        }
        if (preset == null && spec.freeKeywords.isNotEmpty() && !rawQuery.contains('#')) {
            val knownTags = HashSet<String>()
            db.rawQuery(
                "SELECT note FROM records WHERE state = 'POSTED' AND instr(note, '#') > 0 LIMIT 200",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    BillTags.extract(c.getString(0)).forEach(knownTags::add)
                }
            }
            if (knownTags.isNotEmpty()) {
                context = baseContext.copy(knownTags = knownTags)
                spec = AskLedgerEngine.parse(
                    rawQuery = rawQuery,
                    context = context,
                    removedChips = removedChips,
                    forceStats = forceStats,
                )
            }
        }
        val afterParseNs = System.nanoTime()

        val effectiveMinAmountCents = listOfNotNull(spec.minAmountCents, lensMinAmountCents).maxOrNull()
        val effectiveMaxAmountCents = listOfNotNull(spec.maxAmountCents, lensMaxAmountCents).minOrNull()
        val candidates = AdvancedBillSearch.queryAskCandidates(
            store = store,
            query = AdvancedBillSearch.AskCandidateQuery(
                allBooks = allBooks,
                startTimeMs = spec.dateRange?.startMs,
                endTimeMs = spec.dateRange?.endMs,
                minAmountCents = effectiveMinAmountCents,
                maxAmountCents = effectiveMaxAmountCents,
                direction = spec.direction?.name ?: "ALL",
                onlyRefunded = spec.onlyRefunded || lensOnlyRefunded,
                onlyReimbursePending = spec.onlyReimbursePending || lensOnlyReimbursePending,
                excludePaymentPlan = spec.excludePaymentPlan,
                excludeReimbursed = spec.excludeReimbursed,
            ),
            preloadedBooks = booksList,
            preloadedActiveBookUid = activeBookUid,
            preloadedHasInstallments = "installment_plans" in existingTables,
        )
        val afterSqlNs = System.nanoTime()

        val baseEval = AskLedgerEngine.evaluate(candidates, spec, context)
        var prefilteredBills = baseEval.matchedBills
        if (lensCategory.isNotEmpty()) {
            prefilteredBills = prefilteredBills.filter { bill ->
                bill.category.contains(lensCategory, ignoreCase = true) ||
                    bill.subCategory.contains(lensCategory, ignoreCase = true)
            }
        }
        if (lensTag.isNotEmpty()) {
            prefilteredBills = prefilteredBills.filter { bill ->
                BillTags.extract(bill.note).any { it.equals(lensTag, ignoreCase = true) || it.contains(lensTag, ignoreCase = true) }
            }
        }
        val precomputedShotIds: Set<Long>? = if (lensOnlyWithScreenshot) {
            val ids = resolveScreenshotIds(db, store, prefilteredBills.mapTo(mutableSetOf()) { it.id })
            prefilteredBills = prefilteredBills.filter { it.id in ids }
            ids
        } else {
            null
        }
        if (sortOverride == "AMOUNT_DESC") {
            prefilteredBills = prefilteredBills.sortedWith(
                compareByDescending<AskBillRecord> { it.netAmountCents }
                    .thenByDescending { it.occurredAt }
                    .thenByDescending { it.id },
            )
        } else if (sortOverride == "TIME_DESC" && spec.sortOrder != AskSortOrder.TIME_DESC) {
            prefilteredBills = prefilteredBills.sortedWith(
                compareByDescending<AskBillRecord> { it.occurredAt }
                    .thenByDescending { it.id },
            )
        }

        val hasPostLens = lensCategory.isNotEmpty() || lensTag.isNotEmpty() || lensOnlyWithScreenshot
        val finalMatchedCount: Int
        val finalExpenseCount: Int
        val finalIncomeCount: Int
        val finalTotalExpenseCents: Long
        val finalTotalIncomeCents: Long
        val finalTotalRefundedCents: Long
        val finalPrimaryTotalCents: Long
        val finalAvgAmountCents: Long
        if (hasPostLens) {
            var expCnt = 0
            var incCnt = 0
            var expSum = 0L
            var incSum = 0L
            var refSum = 0L
            for (bill in prefilteredBills) {
                if (bill.direction == Direction.INCOME) {
                    incCnt++
                    incSum += bill.netAmountCents
                } else {
                    expCnt++
                    expSum += bill.netAmountCents
                    refSum += bill.effectiveRefundedCents
                }
            }
            val prim = when (spec.direction) {
                Direction.INCOME -> incSum
                Direction.EXPENSE -> expSum
                null -> expSum - incSum
            }
            val relCnt = when (spec.direction) {
                Direction.INCOME -> incCnt
                Direction.EXPENSE -> expCnt
                null -> prefilteredBills.size
            }
            finalMatchedCount = prefilteredBills.size
            finalExpenseCount = expCnt
            finalIncomeCount = incCnt
            finalTotalExpenseCents = expSum
            finalTotalIncomeCents = incSum
            finalTotalRefundedCents = refSum
            finalPrimaryTotalCents = prim
            finalAvgAmountCents = if (relCnt > 0) kotlin.math.round(prim.toDouble() / relCnt.toDouble()).toLong() else 0L
        } else {
            finalMatchedCount = baseEval.matchedCount
            finalExpenseCount = baseEval.expenseCount
            finalIncomeCount = baseEval.incomeCount
            finalTotalExpenseCents = baseEval.totalExpenseCents
            finalTotalIncomeCents = baseEval.totalIncomeCents
            finalTotalRefundedCents = baseEval.totalRefundedCents
            finalPrimaryTotalCents = baseEval.primaryTotalCents
            finalAvgAmountCents = baseEval.avgAmountCents
        }

        val afterEvalNs = System.nanoTime()
        val pageSlice = prefilteredBills.drop(offset).take(limit)
        val sliceIds = pageSlice.mapTo(mutableSetOf()) { it.id }
        val screenshotIds = precomputedShotIds ?: resolveScreenshotIds(db, store, sliceIds)

        val dbName = store.databaseName
        val activeBookName = booksList
            .firstOrNull { it.uid.equals(activeBookUid, ignoreCase = true) }
            ?.name
            ?: LedgerBook.DEFAULT_NAME

        val itemsArr = JSONArray()
        for (bill in pageSlice) {
            itemsArr.put(billToJson(bill, screenshotIds, categoryIcons, themeTwo, dbName))
        }

        val chipsArr = JSONArray()
        for (chip in baseEval.spec.chips) {
            chipsArr.put(
                JSONObject()
                    .put("key", chip.key)
                    .put("label", chip.label)
                    .put("tone", chip.tone)
                    .put("removable", chip.removable),
            )
        }

        val distBuckets = JSONArray()
        for (bucket in baseEval.distribution.buckets) {
            distBuckets.put(
                JSONObject()
                    .put("key", bucket.key)
                    .put("label", bucket.label)
                    .put("amountCents", bucket.amountCents)
                    .put("count", bucket.count)
                    .put("sharePct", bucket.sharePct)
                    .put("tone", bucket.tone),
            )
        }

        val maxSingleJson = baseEval.maxSingle?.let { m ->
            JSONObject()
                .put("id", m.id)
                .put("merchant", m.merchant)
                .put("category", m.category)
                .put("amountCents", m.amountCents)
                .put("occurredAt", m.occurredAt)
        } ?: JSONObject.NULL

        val popularTagsArr = if (includePopularTags) queryPopularTags(db, store, allBooks, activeBookUid) else null

        val endNs = System.nanoTime()
        val toMs = { delta: Long -> ((delta / 1_000_000.0) * 10.0).roundToLong() / 10.0 }
        val elapsedMs = toMs(endNs - startNs)
        val phaseMs = JSONObject()
            .put("meta", toMs(afterMetaNs - startNs))
            .put("parse", toMs(afterParseNs - afterMetaNs))
            .put("sql", toMs(afterSqlNs - afterParseNs))
            .put("eval", toMs(afterEvalNs - afterSqlNs))
            .put("json", toMs(endNs - afterEvalNs))

        return JSONObject()
            .put("ok", true)
            .put("query", rawQuery)
            .put("intent", baseEval.spec.intent.name)
            .put("isAskStats", baseEval.spec.isAskStats)
            .put("allBooks", allBooks)
            .put("activeBookName", activeBookName)
            .put("direction", baseEval.spec.direction?.name ?: "ALL")
            .put("hasTopicExpansion", baseEval.spec.topicCluster != null)
            .put("elapsedMs", elapsedMs)
            .put("phaseMs", phaseMs)
            .put("chips", chipsArr)
            .put(
                "summary",
                JSONObject()
                    .put("matchedCount", finalMatchedCount)
                    .put("expenseCount", finalExpenseCount)
                    .put("incomeCount", finalIncomeCount)
                    .put("totalExpenseCents", finalTotalExpenseCents)
                    .put("totalIncomeCents", finalTotalIncomeCents)
                    .put("totalRefundedCents", finalTotalRefundedCents)
                    .put("primaryTotalCents", finalPrimaryTotalCents)
                    .put("avgAmountCents", finalAvgAmountCents)
                    .put("maxSingle", maxSingleJson),
            )
            .put(
                "distribution",
                JSONObject()
                    .put("mode", baseEval.distribution.mode)
                    .put("buckets", distBuckets),
            )
            .put("offset", offset)
            .put("nextOffset", offset + pageSlice.size)
            .put("hasMore", offset + pageSlice.size < prefilteredBills.size)
            .put("items", itemsArr)
            .apply {
                if (popularTagsArr != null) put("popularTags", popularTagsArr)
            }
    }

    fun computeMonthHabitFingerprints(
        store: LedgerStore,
        month: String,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONArray {
        val cleanMonth = month.trim()
        if (!VALID_MONTH.matches(cleanMonth)) return JSONArray()
        val ym = YearMonth.parse(cleanMonth)
        val startMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val endMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli() - 1L

        val bills = AdvancedBillSearch.queryAskCandidates(
            store = store,
            query = AdvancedBillSearch.AskCandidateQuery(
                allBooks = false,
                startTimeMs = startMs,
                endTimeMs = endMs,
                direction = Direction.EXPENSE.name,
                excludeReimbursed = true,
            ),
        )

        val (brandOverrides, payeeAliases) = DirectionFiveStore.loadBrandContext(store.readableDatabase)
        val cards = HabitFingerprintEngine.analyze(
            monthBills = bills,
            month = cleanMonth,
            nowMs = nowMs,
            zoneId = zone,
            brandOverrides = brandOverrides,
            payeeAliases = payeeAliases,
        )
        return serializeFingerprints(cards)
    }

    private fun serializeFingerprints(cards: List<HabitFingerprintCard>): JSONArray {
        val arr = JSONArray()
        for (card in cards) {
            val idsArr = JSONArray()
            card.recordIds.take(40).forEach { idsArr.put(it) }
            val presetJson = JSONObject()
                .put("month", card.presetFilter.month)
                .put("direction", card.presetFilter.direction)
                .put("excludePaymentPlan", card.presetFilter.excludePaymentPlan)
                .put("excludeReimbursed", card.presetFilter.excludeReimbursed)
                .put("excludeRigidMode", card.presetFilter.excludeRigidMode)
            card.presetFilter.dayPattern?.let { presetJson.put("dayPattern", it) }
            card.presetFilter.timeWindow?.let { presetJson.put("timeWindow", it) }
            card.presetFilter.maxAmountCents?.let { presetJson.put("maxAmountCents", it) }

            arr.put(
                JSONObject()
                    .put("id", card.id)
                    .put("kind", card.kind)
                    .put("tone", card.tone)
                    .put("badge", card.badge)
                    .put("title", card.title)
                    .put("summary", card.summary)
                    .put("metricLabel", card.metricLabel)
                    .put("count", card.count)
                    .put("totalCents", card.totalCents)
                    .put("askQuery", card.askQuery)
                    .put("presetFilter", presetJson)
                    .put("recordIds", idsArr),
            )
        }
        return arr
    }

    private fun buildPresetSpec(
        rawQuery: String,
        preset: JSONObject,
        removedChips: Set<String>,
        zone: ZoneId,
    ): AskFilterSpec {
        val monthStr = preset.optString("month", "").trim()
        val dateRange = if (AskLedgerEngine.CHIP_DATE !in removedChips && VALID_MONTH.matches(monthStr)) {
            val ym = YearMonth.parse(monthStr)
            AskDateRange(
                startMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli(),
                endMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli() - 1L,
                label = "${ym.year}年${ym.monthValue}月",
                spanMonths = 1,
            )
        } else {
            null
        }

        val dayPattern = if (AskLedgerEngine.CHIP_DAY_PATTERN !in removedChips) {
            when (preset.optString("dayPattern", "").trim().uppercase()) {
                "WEEKEND" -> AskDayPattern.WEEKEND
                "WORKDAY" -> AskDayPattern.WORKDAY
                else -> null
            }
        } else {
            null
        }

        val timeWindow = if (AskLedgerEngine.CHIP_TIME_WINDOW !in removedChips) {
            when (preset.optString("timeWindow", "").trim().uppercase()) {
                "LATE_NIGHT" -> AskTimeWindow.LATE_NIGHT
                "MORNING" -> AskTimeWindow.MORNING
                else -> null
            }
        } else {
            null
        }

        val maxAmountCents = if (AskLedgerEngine.CHIP_AMOUNT !in removedChips && preset.has("maxAmountCents") && !preset.isNull("maxAmountCents")) {
            preset.optLong("maxAmountCents", 0L).takeIf { it in 1L..Money.MAX_CENTS }
        } else {
            null
        }
        val amountLabel = maxAmountCents?.let { "¥${AskLedgerEngine.formatYuanCompact(it)} 以内" }

        val excludeRigidMode = if (AskLedgerEngine.CHIP_RIGID !in removedChips) {
            when (preset.optString("excludeRigidMode", "NONE").trim().uppercase()) {
                "LATTE_NON_COMMUTE" -> AskRigidExclusionMode.LATTE_NON_COMMUTE
                "FIXED_HOUSING_INSTALLMENT" -> AskRigidExclusionMode.FIXED_HOUSING_INSTALLMENT
                else -> AskRigidExclusionMode.NONE
            }
        } else {
            AskRigidExclusionMode.NONE
        }

        val direction = if (AskLedgerEngine.CHIP_DIRECTION !in removedChips) {
            when (preset.optString("direction", "EXPENSE").trim().uppercase()) {
                "INCOME" -> Direction.INCOME
                "EXPENSE" -> Direction.EXPENSE
                else -> null
            }
        } else {
            null
        }

        val excludePaymentPlan = preset.optBoolean("excludePaymentPlan", false) &&
            AskLedgerEngine.CHIP_TIME_WINDOW !in removedChips
        val excludeReimbursed = preset.optBoolean("excludeReimbursed", false)

        val base = AskFilterSpec(
            rawQuery = rawQuery,
            normalizedQuery = rawQuery,
            intent = AskIntent.ASK_STATS,
            dateRange = dateRange,
            dayPattern = dayPattern,
            timeWindow = timeWindow,
            maxAmountCents = maxAmountCents,
            amountLabel = amountLabel,
            direction = direction,
            directionExplicit = direction != null,
            sortOrder = AskSortOrder.TIME_DESC,
            excludePaymentPlan = excludePaymentPlan,
            excludeReimbursed = excludeReimbursed,
            excludeRigidMode = excludeRigidMode,
            removedChips = removedChips,
        )
        return base.copy(chips = AskLedgerEngine.buildChips(base))
    }

    private fun resolveScreenshotIds(
        db: android.database.sqlite.SQLiteDatabase,
        store: LedgerStore,
        targetIds: Set<Long>,
    ): Set<Long> {
        if (targetIds.isEmpty()) return emptySet()
        val candidateImgIds = HashSet<Long>()
        for (chunk in targetIds.chunked(500)) {
            val idCsv = chunk.joinToString(",")
            db.rawQuery("SELECT record_id FROM capture_images WHERE record_id IN ($idCsv)", null).use { c ->
                while (c.moveToNext()) candidateImgIds.add(c.getLong(0))
            }
        }
        if (candidateImgIds.isEmpty()) return emptySet()
        return store.screenshotIds(
            availableOwners = store.availableScreenshotOwners(candidateImgIds),
            recordIds = candidateImgIds,
        )
    }

    private fun queryPopularTags(
        db: android.database.sqlite.SQLiteDatabase,
        store: LedgerStore,
        allBooks: Boolean,
        activeBookUid: String?,
    ): JSONArray {
        val counts = LinkedHashMap<String, Int>()
        val activeBook = store.normalizeBookUid(activeBookUid).orEmpty()
        val sql = if (allBooks) {
            "SELECT note FROM records r WHERE r.state = 'POSTED' AND instr(r.note, '#') > 0 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id) ORDER BY r.occurred_at DESC LIMIT 400"
        } else {
            "SELECT note FROM records r WHERE r.state = 'POSTED' AND COALESCE(r.book_uid, '') = ? AND instr(r.note, '#') > 0 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id) ORDER BY r.occurred_at DESC LIMIT 400"
        }
        val args = if (allBooks) null else arrayOf(activeBook)
        db.rawQuery(sql, args).use { c ->
            while (c.moveToNext()) {
                for (tag in BillTags.extract(c.getString(0))) {
                    val full = "#$tag"
                    counts[full] = (counts[full] ?: 0) + 1
                }
            }
        }
        val arr = JSONArray()
        counts.entries
            .sortedByDescending { it.value }
            .take(4)
            .forEach { arr.put(it.key) }
        return arr
    }

    private fun billToJson(
        bill: AskBillRecord,
        screenshotIds: Set<Long>,
        categoryIcons: CategoryIcons?,
        themeTwo: Boolean,
        dbName: String,
    ): JSONObject {
        val refundJson = if (bill.refundProvider != null && bill.refundOriginalCents != null && bill.refundAmountCents != null) {
            JSONObject()
                .put("provider", bill.refundProvider)
                .put("originalAmountCents", bill.refundOriginalCents)
                .put("refundedCents", bill.refundAmountCents)
                .put("mode", bill.refundMode ?: "cumulative")
                .put("refundId", bill.refundId ?: JSONObject.NULL)
        } else {
            JSONObject.NULL
        }
        val billIcon = if (themeTwo && categoryIcons != null && bill.uid.isNotBlank()) {
            categoryIcons.billIcon(dbName, bill.uid)
        } else {
            null
        }
        val originStr = bill.origin
        val captureMode = if (
            originStr.startsWith("page_auto") ||
            originStr.startsWith("wechat_auto") ||
            originStr.startsWith("payment_auto")
        ) {
            "page"
        } else {
            ""
        }
        return JSONObject()
            .put("id", bill.id)
            .put("uid", bill.uid)
            .put("merchant", bill.merchant)
            .put("category", bill.category)
            .put("subCategory", bill.subCategory)
            .put("note", bill.note)
            .put("amountCents", bill.amountCents)
            .put("direction", bill.direction.name)
            .put("occurredAt", bill.occurredAt)
            .put("timeExplicit", bill.timeExplicit)
            .put("state", bill.state)
            .put("source", bill.source)
            .put("origin", originStr)
            .put("captureMode", captureMode)
            .put("transactionId", bill.transactionId ?: JSONObject.NULL)
            .put("bookUid", bill.bookUid ?: JSONObject.NULL)
            .put("bookName", bill.bookName)
            .put("reimburseStatus", bill.reimburseStatus)
            .put("excludeFromBudget", bill.excludeFromBudget)
            .put("reimburseOffsetBatchUid", bill.reimburseOffsetBatchUid.ifEmpty { JSONObject.NULL })
            .put("authorName", bill.authorName ?: JSONObject.NULL)
            .put("splitMembers", JSONArray(bill.splitMembers))
            .put("hasMerchantIcon", bill.hasMerchantIcon)
            .put("merchantIconKey", bill.merchantIconKey ?: JSONObject.NULL)
            .put("merchantIconRevision", bill.merchantIconRevision)
            .put("paymentProvider", bill.paymentProvider ?: JSONObject.NULL)
            .put("hasScreenshot", bill.id in screenshotIds)
            .put("billIconId", billIcon ?: JSONObject.NULL)
            .put("tags", JSONArray(BillTags.extract(bill.note)))
            .put("refund", refundJson)
    }
}
