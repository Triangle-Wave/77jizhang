package net.ankio.ledger.data

import net.ankio.ledger.core.*
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import kotlin.math.abs

/**
 * Month-end official WeChat/Alipay statement reconciliation engine.
 * Pure Kotlin core keeps 1-to-1 matching, refund adjustments, and rule routing unit-testable without SQLite.
 */
internal object StatementReconciler {
    private const val AUTO_ALIGN_MS = 10L * 60_000L
    private const val SMS_NOTIFY_ALIGN_MS = 3L * 60_000L
    private const val MANUAL_ALIGN_MS = 30L * 60_000L
    private const val SUSPECTED_WINDOW_MS = 18L * 3_600_000L
    private const val REFUND_DEDUP_WINDOW_MS = 48L * 3_600_000L

    val builtInIncomeCategories = listOf("工资", "奖金", "礼物", "退款", "其他收入")

    data class RulePreview(
        val resolvedMerchant: String,
        val category: String?,
        val targetBookUid: String?,
        val autoTag: String = "",
        val autoReimburse: Boolean = false,
        val subCategory: String = "",
    )

    data class AlignedItem(
        val uid: String,
        val direction: Direction,
        val merchant: String,
        val amountCents: Long,
        val occurredAt: Long,
        val officialTxId: String?,
        val localRecordId: Long,
        val localMerchant: String,
        val localCategory: String,
        val localBookName: String,
        val localOccurredAt: Long,
        val localSourceLabel: String,
        val matchReason: String,
    )

    data class SuspectedLocalMatch(
        val localRecordId: Long,
        val localMerchant: String,
        val localCategory: String,
        val localNote: String,
        val localAmountCents: Long,
        val localOccurredAt: Long,
        val localBookName: String,
        val localSourceLabel: String,
        val isReviewDraft: Boolean,
        val canBindTxId: Boolean,
        val deltaMinutes: Long,
    )

    data class MissingCandidate(
        val itemUid: String,
        val record: LedgerRecord,
        val originalCents: Long,
        val refundedCents: Long,
        val netCents: Long,
        val product: String,
        val txId: String?,
        val suggestedCategory: String,
        val ruleTargetBookUid: String?,
        val ruleTargetBookName: String?,
        val autoTag: String,
        val autoReimburse: Boolean,
        val suspectedLocal: SuspectedLocalMatch?,
        val defaultChecked: Boolean,
    )

    data class RefundCandidate(
        val localRecordId: Long,
        val provider: String,
        val merchant: String,
        val localCategory: String,
        val localNote: String,
        val localBookName: String,
        val localOccurredAt: Long,
        val hasScreenshot: Boolean,
        val originalCents: Long,
        val previousRefundedCents: Long,
        val newRefundedCents: Long,
        val newNetCents: Long,
        val isFullRefund: Boolean,
        val isCrossPeriod: Boolean,
        val refundOccurredAt: Long,
        val officialTxId: String?,
        val evidenceSummary: String,
        val defaultChecked: Boolean = true,
    )

    data class ReconciliationPlan(
        val provider: String,
        val format: String,
        val totalRows: Int,
        val skippedNeutral: Int,
        val skippedUnrecordedFullRefunds: Int,
        val errors: List<LedgerCsvImport.RowError>,
        val minOccurredAt: Long?,
        val maxOccurredAt: Long?,
        val aligned: List<AlignedItem>,
        val missing: List<MissingCandidate>,
        val refunds: List<RefundCandidate>,
        val defaultBookUid: String?,
    )

    data class CommitSummary(
        val insertedCount: Int,
        val skippedDuplicateCount: Int,
        val refundedCount: Int,
        val skippedRefundCount: Int,
        val routedBookCount: Int = 0,
        val ruleCategorizedCount: Int = 0,
        val totalRefundDeltaCents: Long = 0L,
    )

    private data class ScoredPair(
        val itemIndex: Int,
        val local: LedgerRecord,
        val deltaMs: Long,
        val tieRank: Int,
    )

    fun analyze(
        bundle: OfficialStatementImport.StatementBundle,
        existingRecords: List<LedgerRecord>,
        books: List<LedgerBook>,
        defaultBookUid: String?,
        screenshotRecordIds: Set<Long> = emptySet(),
        historyLookup: (Long) -> List<RecordCaptureHistory> = { emptyList() },
        ruleResolver: (merchant: String, amountCents: Long, occurredAt: Long) -> RulePreview = { m, _, _ ->
            RulePreview(m, null, null)
        },
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): ReconciliationPlan {
        val bookNames = buildMap {
            books.filter { it.deletedAt == null }.forEach {
                put(it.uid.trim().lowercase(Locale.ROOT), it.name)
            }
        }
        val cleanDefaultBook = defaultBookUid?.trim()?.lowercase(Locale.ROOT)?.takeIf { it in bookNames }
        fun bookLabel(uid: String?): String =
            uid?.trim()?.lowercase(Locale.ROOT)?.let(bookNames::get) ?: LedgerBook.DEFAULT_NAME

        val provider = bundle.provider
        val usableRecords = existingRecords.filter {
            it.bill.amountCents != null && it.bill.direction != null
        }
        val postedRecords = usableRecords.filter { it.state == RecordState.POSTED }
        val consumedLocalIds = HashSet<Long>()
        val aligned = mutableListOf<AlignedItem>()
        val refunds = mutableListOf<RefundCandidate>()
        val unmatchedActive = bundle.activeItems.toMutableList()
        var skippedUnrecordedFullRefunds = 0

        // Pass 1A: Exact UID, TransactionIdentity, or payment transaction ID matching for active items.
        val byUid = usableRecords.associateBy { it.uid }
        val byIdentity = mutableMapOf<TransactionIdentity, MutableList<LedgerRecord>>()
        val byTxId = mutableMapOf<String, MutableList<LedgerRecord>>()
        for (rec in postedRecords) {
            for (identity in allIdentities(rec)) {
                byIdentity.getOrPut(identity) { mutableListOf() }.add(rec)
            }
            val candidateScopes = if (provider in setOf("wechat", "alipay")) {
                listOf(provider)
            } else {
                listOf("import", "wechat", "alipay")
            }
            for (scope in candidateScopes) {
                for (id in recordIdsForProvider(rec, scope)) {
                    val bucket = byTxId.getOrPut(id) { mutableListOf() }
                    if (rec !in bucket) bucket.add(rec)
                }
            }
        }
        val activeIter = unmatchedActive.iterator()
        while (activeIter.hasNext()) {
            val item = activeIter.next()
            val itemProvider = resolveBindProvider(provider, item) ?: provider
            val itemIdentities = allIdentities(item.record)
            val uidLocal = byUid[item.record.uid]?.takeIf { it.id !in consumedLocalIds }
            val identityLocal = if (uidLocal == null && itemIdentities.isNotEmpty()) {
                itemIdentities.asSequence()
                    .flatMap { byIdentity[it].orEmpty().asSequence() }
                    .firstOrNull { candidate ->
                        candidate.id !in consumedLocalIds &&
                            candidate.bill.direction == item.record.bill.direction &&
                            !hasConflictingIdentities(candidate, itemIdentities)
                    }
            } else null
            val txLocal = if (uidLocal == null && identityLocal == null && item.txId != null) {
                val txId = item.txId
                byTxId[txId].orEmpty().firstOrNull { candidate ->
                    candidate.id !in consumedLocalIds &&
                        candidate.bill.direction == item.record.bill.direction &&
                        !hasConflictingId(candidate, txId, itemProvider) &&
                        (itemProvider in setOf("wechat", "alipay") || localNetCents(candidate) == item.netCents)
                }
            } else null

            val local = uidLocal ?: identityLocal ?: txLocal ?: continue
            val matchReason = if (uidLocal != null && item.txId.isNullOrBlank()) "账单标识一致" else "单号精确对齐"

            consumedLocalIds.add(local.id)
            activeIter.remove()

            val localOrig = localOriginalCents(local)
            val localPrevRefund = localRefundedCents(local)
            if (local.state == RecordState.POSTED &&
                item.record.bill.direction == Direction.EXPENSE &&
                item.refundedCents > localPrevRefund &&
                localOrig == item.originalCents
            ) {
                refunds.add(
                    RefundCandidate(
                        localRecordId = local.id,
                        provider = itemProvider.takeIf { it in setOf("wechat", "alipay") } ?: (recordProvider(local) ?: provider),
                        merchant = local.bill.merchant,
                        localCategory = local.bill.category,
                        localNote = local.note,
                        localBookName = bookLabel(local.bookUid),
                        localOccurredAt = local.bill.occurredAt,
                        hasScreenshot = local.id in screenshotRecordIds,
                        originalCents = localOrig,
                        previousRefundedCents = localPrevRefund,
                        newRefundedCents = item.refundedCents,
                        newNetCents = localOrig - item.refundedCents,
                        isFullRefund = false,
                        isCrossPeriod = false,
                        refundOccurredAt = item.record.bill.occurredAt,
                        officialTxId = item.txId,
                        evidenceSummary = "官方账单对账部分退款（累计退款 ¥${Money.format(item.refundedCents)}）",
                    ),
                )
            } else {
                aligned.add(
                    AlignedItem(
                        uid = item.record.uid,
                        direction = item.record.bill.direction!!,
                        merchant = item.record.bill.merchant,
                        amountCents = item.netCents,
                        occurredAt = item.record.bill.occurredAt,
                        officialTxId = item.txId,
                        localRecordId = local.id,
                        localMerchant = local.bill.merchant,
                        localCategory = local.bill.category,
                        localBookName = bookLabel(local.bookUid),
                        localOccurredAt = local.bill.occurredAt,
                        localSourceLabel = sourceLabel(local),
                        matchReason = matchReason,
                    ),
                )
            }
        }

        // Pass 1B: Official full refunds — settle local original expenses to 0, skip unrecorded ones.
        bundle.fullRefundItems.forEachIndexed { idx, full ->
            val exactLocal = full.txId?.let { txId ->
                byTxId[txId].orEmpty().firstOrNull { candidate ->
                    candidate.id !in consumedLocalIds &&
                        candidate.bill.direction == Direction.EXPENSE &&
                        !hasConflictingId(candidate, txId, provider)
                }
            }
            val matchedLocal = exactLocal ?: postedRecords
                .asSequence()
                .filter { candidate ->
                    candidate.id !in consumedLocalIds &&
                        candidate.bill.direction == Direction.EXPENSE &&
                        !hasConflictingId(candidate, full.txId, provider) &&
                        localOriginalCents(candidate) == full.originalCents &&
                        merchantsRoughlyMatch(candidate.bill.merchant, full.merchant) &&
                        isTimeCompatibleForFuzzyAlign(candidate, full.occurredAt, provider)
                }
                .minByOrNull { abs(it.bill.occurredAt - full.occurredAt) }

            if (matchedLocal == null) {
                skippedUnrecordedFullRefunds++
            } else {
                consumedLocalIds.add(matchedLocal.id)
                val localOrig = localOriginalCents(matchedLocal)
                val localNet = localNetCents(matchedLocal)
                if (localNet <= 0L) {
                    aligned.add(
                        AlignedItem(
                            uid = "full-$provider-${full.txId ?: idx}",
                            direction = Direction.EXPENSE,
                            merchant = full.merchant,
                            amountCents = 0L,
                            occurredAt = full.occurredAt,
                            officialTxId = full.txId,
                            localRecordId = matchedLocal.id,
                            localMerchant = matchedLocal.bill.merchant,
                            localCategory = matchedLocal.bill.category,
                            localBookName = bookLabel(matchedLocal.bookUid),
                            localOccurredAt = matchedLocal.bill.occurredAt,
                            localSourceLabel = sourceLabel(matchedLocal),
                            matchReason = "已全额退款且本地已冲销",
                        ),
                    )
                } else {
                    refunds.add(
                        RefundCandidate(
                            localRecordId = matchedLocal.id,
                            provider = provider,
                            merchant = matchedLocal.bill.merchant,
                            localCategory = matchedLocal.bill.category,
                            localNote = matchedLocal.note,
                            localBookName = bookLabel(matchedLocal.bookUid),
                            localOccurredAt = matchedLocal.bill.occurredAt,
                            hasScreenshot = matchedLocal.id in screenshotRecordIds,
                            originalCents = localOrig,
                            previousRefundedCents = localRefundedCents(matchedLocal),
                            newRefundedCents = localOrig,
                            newNetCents = 0L,
                            isFullRefund = true,
                            isCrossPeriod = false,
                            refundOccurredAt = full.occurredAt,
                            officialTxId = full.txId,
                            evidenceSummary = "官方账单全额退款冲销（原付 ¥${Money.format(localOrig)} → 实付 ¥0.00）",
                        ),
                    )
                }
            }
        }

        // Pass 1C: Cross-period standalone refund rows matching historical local records by order/tx ID.
        val orphanGroups = linkedMapOf<Long, MutableList<OfficialStatementImport.OfficialOrphanRefundItem>>()
        val orphanTargetRecords = hashMapOf<Long, LedgerRecord>()
        for (orphan in bundle.orphanRefundItems) {
            val target = postedRecords.firstOrNull { candidate ->
                candidate.id !in consumedLocalIds &&
                    candidate.bill.direction == Direction.EXPENSE &&
                    candidate.bill.occurredAt <= orphan.occurredAt + 60_000L &&
                    localOriginalCents(candidate) >= orphan.refundCents &&
                    (recordProvider(candidate) == null || recordProvider(candidate) == orphan.provider) &&
                    matchesOrphanRefundKeys(candidate, orphan)
            } ?: continue
            orphanTargetRecords[target.id] = target
            orphanGroups.getOrPut(target.id) { mutableListOf() }.add(orphan)
        }
        for ((localId, group) in orphanGroups) {
            val local = orphanTargetRecords.getValue(localId)
            consumedLocalIds.add(localId)
            val localOrig = localOriginalCents(local)
            val prevRefunded = localRefundedCents(local)
            if (localNetCents(local) <= 0L || prevRefunded >= localOrig) {
                val last = group.last()
                aligned.add(
                    AlignedItem(
                        uid = "orphan-${last.refundTxId ?: localId}",
                        direction = Direction.EXPENSE,
                        merchant = local.bill.merchant,
                        amountCents = localNetCents(local),
                        occurredAt = last.occurredAt,
                        officialTxId = local.bill.transactionId ?: last.refundTxId,
                        localRecordId = local.id,
                        localMerchant = local.bill.merchant,
                        localCategory = local.bill.category,
                        localBookName = bookLabel(local.bookUid),
                        localOccurredAt = local.bill.occurredAt,
                        localSourceLabel = sourceLabel(local),
                        matchReason = "跨期退款已同步",
                    ),
                )
                continue
            }
            val history = historyLookup(localId)
            val unrecorded = group.filter { orphan ->
                !historyAlreadyRecordedRefund(history, orphan)
            }
            val addedCents = unrecorded.sumOf { it.refundCents }
            val proposedRefunded = if (addedCents > 0L) {
                (prevRefunded + addedCents).coerceAtMost(localOrig)
            } else {
                prevRefunded
            }
            if (proposedRefunded > prevRefunded &&
                !(local.bill.refund != null && prevRefunded >= addedCents && unrecorded.all {
                    abs(local.capture.receivedAt - it.occurredAt) <= REFUND_DEDUP_WINDOW_MS
                })
            ) {
                val latestAt = unrecorded.maxOf { it.occurredAt }
                val primaryKey = local.bill.transactionId ?: group.firstNotNullOfOrNull { it.matchKeys.firstOrNull() }
                refunds.add(
                    RefundCandidate(
                        localRecordId = local.id,
                        provider = provider,
                        merchant = local.bill.merchant,
                        localCategory = local.bill.category,
                        localNote = local.note,
                        localBookName = bookLabel(local.bookUid),
                        localOccurredAt = local.bill.occurredAt,
                        hasScreenshot = local.id in screenshotRecordIds,
                        originalCents = localOrig,
                        previousRefundedCents = prevRefunded,
                        newRefundedCents = proposedRefunded,
                        newNetCents = localOrig - proposedRefunded,
                        isFullRefund = proposedRefunded == localOrig,
                        isCrossPeriod = true,
                        refundOccurredAt = latestAt,
                        officialTxId = primaryKey,
                        evidenceSummary = "跨期官方退款回溯（退款 ¥${Money.format(proposedRefunded - prevRefunded)}，累计已退 ¥${Money.format(proposedRefunded)}）",
                    ),
                )
            } else {
                val last = group.last()
                aligned.add(
                    AlignedItem(
                        uid = "orphan-${last.refundTxId ?: localId}",
                        direction = Direction.EXPENSE,
                        merchant = local.bill.merchant,
                        amountCents = localNetCents(local),
                        occurredAt = last.occurredAt,
                        officialTxId = local.bill.transactionId ?: last.refundTxId,
                        localRecordId = local.id,
                        localMerchant = local.bill.merchant,
                        localCategory = local.bill.category,
                        localBookName = bookLabel(local.bookUid),
                        localOccurredAt = local.bill.occurredAt,
                        localSourceLabel = sourceLabel(local),
                        matchReason = "跨期退款已同步",
                    ),
                )
            }
        }

        // Pass 2: High-confidence 1-to-1 closest-time fuzzy alignment (auto <= 10m, manual <= 30m).
        val pass2Pairs = mutableListOf<ScoredPair>()
        unmatchedActive.forEachIndexed { idx, item ->
            for (local in postedRecords) {
                if (local.id in consumedLocalIds) continue
                if (local.bill.direction != item.record.bill.direction) continue
                if (hasConflictingId(local, item.txId, provider)) continue
                val matchesNet = localNetCents(local) == item.netCents
                val matchesPreRefund = item.record.bill.direction == Direction.EXPENSE &&
                    item.refundedCents > 0L &&
                    local.bill.refund == null &&
                    localNetCents(local) == item.originalCents
                if (!matchesNet && !matchesPreRefund) continue
                if (!isTimeCompatibleForFuzzyAlign(local, item.record.bill.occurredAt, provider, item.record.bill.merchant)) continue
                val delta = abs(local.bill.occurredAt - item.record.bill.occurredAt)
                val rank = when {
                    recordProvider(local) == provider && merchantsRoughlyMatch(local.bill.merchant, item.record.bill.merchant) -> 0
                    recordProvider(local) == provider -> 1
                    merchantsRoughlyMatch(local.bill.merchant, item.record.bill.merchant) -> 2
                    else -> 3
                }
                pass2Pairs.add(ScoredPair(idx, local, delta, rank))
            }
        }
        pass2Pairs.sortWith(compareBy<ScoredPair>({ it.deltaMs }, { it.tieRank }, { it.local.id }))
        val matchedPass2Items = HashSet<Int>()
        for (pair in pass2Pairs) {
            if (pair.itemIndex in matchedPass2Items || pair.local.id in consumedLocalIds) continue
            matchedPass2Items.add(pair.itemIndex)
            consumedLocalIds.add(pair.local.id)
            val item = unmatchedActive[pair.itemIndex]
            val local = pair.local
            val matchesPreRefund = item.record.bill.direction == Direction.EXPENSE &&
                item.refundedCents > 0L &&
                local.bill.refund == null &&
                localNetCents(local) == item.originalCents
            if (matchesPreRefund) {
                refunds.add(
                    RefundCandidate(
                        localRecordId = local.id,
                        provider = provider,
                        merchant = local.bill.merchant,
                        localCategory = local.bill.category,
                        localNote = local.note,
                        localBookName = bookLabel(local.bookUid),
                        localOccurredAt = local.bill.occurredAt,
                        hasScreenshot = local.id in screenshotRecordIds,
                        originalCents = item.originalCents,
                        previousRefundedCents = 0L,
                        newRefundedCents = item.refundedCents,
                        newNetCents = item.netCents,
                        isFullRefund = false,
                        isCrossPeriod = false,
                        refundOccurredAt = item.record.bill.occurredAt,
                        officialTxId = item.txId,
                        evidenceSummary = "官方账单对账部分退款（累计退款 ¥${Money.format(item.refundedCents)}）",
                    ),
                )
            } else {
                aligned.add(
                    AlignedItem(
                        uid = item.record.uid,
                        direction = item.record.bill.direction!!,
                        merchant = item.record.bill.merchant,
                        amountCents = item.netCents,
                        occurredAt = item.record.bill.occurredAt,
                        officialTxId = item.txId,
                        localRecordId = local.id,
                        localMerchant = local.bill.merchant,
                        localCategory = local.bill.category,
                        localBookName = bookLabel(local.bookUid),
                        localOccurredAt = local.bill.occurredAt,
                        localSourceLabel = sourceLabel(local),
                        matchReason = "时间金额对齐",
                    ),
                )
            }
        }

        // Pass 3: Same-day / ±18h suspected manual or REVIEW matches (1-to-1) + pure missing entries.
        val remainingIndices = unmatchedActive.indices.filterNot { it in matchedPass2Items }
        val pass3Pairs = mutableListOf<ScoredPair>()
        for (idx in remainingIndices) {
            val item = unmatchedActive[idx]
            for (local in usableRecords) {
                if (local.id in consumedLocalIds) continue
                if (local.bill.direction != item.record.bill.direction) continue
                if (hasConflictingId(local, item.txId, provider)) continue
                val noProviderId = recordIdsForProvider(local, provider).isEmpty()
                if (local.state == RecordState.POSTED && !noProviderId) continue
                val amountMatches = localNetCents(local) == item.netCents ||
                    (item.record.bill.direction == Direction.EXPENSE &&
                        item.refundedCents > 0L &&
                        local.bill.refund == null &&
                        localNetCents(local) == item.originalCents)
                if (!amountMatches) continue
                val delta = abs(local.bill.occurredAt - item.record.bill.occurredAt)
                if (!sameCalendarDay(local.bill.occurredAt, item.record.bill.occurredAt, zoneId) &&
                    delta > SUSPECTED_WINDOW_MS
                ) {
                    continue
                }
                val rank = when {
                    local.state == RecordState.POSTED && local.capture.source == Source.MANUAL -> 0
                    local.state == RecordState.REVIEW -> 1
                    else -> 2
                }
                pass3Pairs.add(ScoredPair(idx, local, delta, rank))
            }
        }
        pass3Pairs.sortWith(compareBy<ScoredPair>({ it.deltaMs }, { it.tieRank }, { it.local.id }))
        val suspectedByItemIdx = hashMapOf<Int, LedgerRecord>()
        for (pair in pass3Pairs) {
            if (pair.itemIndex in suspectedByItemIdx || pair.local.id in consumedLocalIds) continue
            suspectedByItemIdx[pair.itemIndex] = pair.local
            consumedLocalIds.add(pair.local.id)
        }

        val missing = mutableListOf<MissingCandidate>()
        for (idx in remainingIndices) {
            val item = unmatchedActive[idx]
            val rule = ruleResolver(item.record.bill.merchant, item.netCents, item.record.bill.occurredAt)
            val suggestedCat = if (item.record.bill.direction == Direction.EXPENSE) {
                rule.category ?: item.record.bill.category
            } else {
                item.record.bill.category
            }
            val suggestedSub = if (item.record.bill.direction == Direction.EXPENSE && rule.category == suggestedCat) {
                SubcategoryCatalog.sanitizeOptional(rule.subCategory)
            } else {
                ""
            }
            val resolvedRuleBook = rule.targetBookUid?.trim()?.lowercase(Locale.ROOT)?.takeIf { it in bookNames }
            val resolvedRecord = item.record.copy(
                bill = item.record.bill.copy(
                    merchant = rule.resolvedMerchant.ifBlank { item.record.bill.merchant },
                    category = suggestedCat,
                ),
                subCategory = suggestedSub,
            )
            val bindProvider = resolveBindProvider(provider, item)
            val suspected = suspectedByItemIdx[idx]?.let { local ->
                SuspectedLocalMatch(
                    localRecordId = local.id,
                    localMerchant = local.bill.merchant,
                    localCategory = local.bill.category,
                    localNote = local.note,
                    localAmountCents = localNetCents(local),
                    localOccurredAt = local.bill.occurredAt,
                    localBookName = bookLabel(local.bookUid),
                    localSourceLabel = sourceLabel(local),
                    isReviewDraft = local.state == RecordState.REVIEW,
                    canBindTxId = local.state == RecordState.POSTED &&
                        bindProvider != null &&
                        !item.txId.isNullOrBlank() &&
                        TransactionIdentities.valid(TransactionIdentity(bindProvider, item.txId.trim())),
                    deltaMinutes = abs(local.bill.occurredAt - item.record.bill.occurredAt) / 60_000L,
                )
            }
            missing.add(
                MissingCandidate(
                    itemUid = item.record.uid,
                    record = resolvedRecord,
                    originalCents = item.originalCents,
                    refundedCents = item.refundedCents,
                    netCents = item.netCents,
                    product = item.product,
                    txId = item.txId,
                    suggestedCategory = suggestedCat,
                    ruleTargetBookUid = resolvedRuleBook,
                    ruleTargetBookName = resolvedRuleBook?.let(bookNames::get),
                    autoTag = rule.autoTag,
                    autoReimburse = item.record.bill.direction == Direction.EXPENSE && rule.autoReimburse,
                    suspectedLocal = suspected,
                    defaultChecked = suspected == null,
                ),
            )
        }

        return ReconciliationPlan(
            provider = provider,
            format = bundle.format,
            totalRows = bundle.totalRows,
            skippedNeutral = bundle.skippedNeutral,
            skippedUnrecordedFullRefunds = skippedUnrecordedFullRefunds,
            errors = bundle.errors,
            minOccurredAt = bundle.minOccurredAt,
            maxOccurredAt = bundle.maxOccurredAt,
            aligned = aligned,
            missing = missing,
            refunds = refunds,
            defaultBookUid = cleanDefaultBook,
        )
    }

    fun buildInsertedRecords(
        plan: ReconciliationPlan,
        selectedUids: Set<String>,
        categoryOverrides: Map<String, String>,
        selectedDefaultBookUid: String?,
        allowedExpenseCategories: Set<String>,
        allowedIncomeCategories: Set<String>,
        subCategoryOverrides: Map<String, String> = emptyMap(),
        validSubcategoriesByDirection: Map<Direction, Map<String, List<String>>> = emptyMap(),
    ): List<LedgerRecord> {
        val cleanDefaultBook = selectedDefaultBookUid?.trim()?.takeIf { it.isNotEmpty() }?.lowercase(Locale.ROOT)
        return plan.missing.mapNotNull { candidate ->
            if (candidate.itemUid !in selectedUids) return@mapNotNull null
            val direction = candidate.record.bill.direction ?: Direction.EXPENSE
            val allowed = if (direction == Direction.INCOME) allowedIncomeCategories else allowedExpenseCategories
            val overrideCategory = categoryOverrides[candidate.itemUid]?.trim()?.takeIf { it in allowed }
            val finalCategory = overrideCategory ?: candidate.suggestedCategory
            val overrideSub = subCategoryOverrides[candidate.itemUid]?.let(SubcategoryCatalog::sanitizeOptional)
            val rawSubCategory = when {
                overrideSub != null -> overrideSub
                overrideCategory != null && overrideCategory != candidate.suggestedCategory -> ""
                else -> candidate.record.subCategory
            }
            val dirSubMap = validSubcategoriesByDirection[direction]
            val finalSubCategory = if (rawSubCategory.isNotEmpty() && dirSubMap != null) {
                val allowedSubs = dirSubMap[finalCategory].orEmpty()
                val belongsToAnotherCategory = rawSubCategory !in allowedSubs &&
                    dirSubMap.any { (parent, subs) -> parent != finalCategory && rawSubCategory in subs }
                val staleAfterCategoryChange = overrideCategory != null &&
                    overrideCategory != candidate.suggestedCategory &&
                    rawSubCategory !in allowedSubs
                if (belongsToAnotherCategory || staleAfterCategoryChange) "" else rawSubCategory
            } else {
                rawSubCategory
            }
            val finalBook = candidate.ruleTargetBookUid ?: cleanDefaultBook
            val finalNote = if (candidate.autoTag.isNotBlank()) {
                BillTags.appendImportedTags(candidate.record.note, listOf(candidate.autoTag), maxLength = 500)
            } else {
                candidate.record.note
            }
            val reimburseStatus = if (direction == Direction.EXPENSE && candidate.autoReimburse) "PENDING" else "NONE"
            val excludeFromBudget = reimburseStatus == "PENDING"
            candidate.record.copy(
                bill = candidate.record.bill.copy(category = finalCategory),
                note = finalNote,
                bookUid = finalBook,
                reimburseStatus = reimburseStatus,
                excludeFromBudget = excludeFromBudget,
                subCategory = finalSubCategory,
            )
        }
    }

    fun buildRefundUpdatedRecord(
        original: LedgerRecord,
        candidate: RefundCandidate,
        nextSequence: Int,
    ): Pair<LedgerRecord, RecordCaptureHistory>? {
        if (original.state != RecordState.POSTED || original.bill.direction != Direction.EXPENSE) return null
        val currentNet = original.bill.amountCents ?: return null
        val origAmount = original.bill.refund?.originalAmountCents ?: currentNet
        if (origAmount <= 0L || origAmount > Money.MAX_CENTS) return null
        val currentRefunded = original.bill.refund?.refundedCents ?: 0L
        val targetRefunded = maxOf(currentRefunded, candidate.newRefundedCents).coerceAtMost(origAmount)
        if (targetRefunded <= currentRefunded) return null
        val incomingTxId = candidate.officialTxId?.takeIf { it.isNotBlank() }
        if (incomingTxId != null && original.identities.any { it.scope == candidate.provider && it.value != incomingTxId }) {
            return null
        }

        val netCents = origAmount - targetRefunded
        val summary = RefundInfo(
            provider = candidate.provider,
            originalAmountCents = origAmount,
            refundedCents = targetRefunded,
            mode = "cumulative",
            refundId = null,
        )
        val mergedIdentities = buildList {
            addAll(original.identities)
            if (incomingTxId != null) {
                val id = TransactionIdentity(candidate.provider, incomingTxId)
                if (TransactionIdentities.valid(id) && none { it.scope == id.scope }) {
                    add(id)
                }
            }
        }.distinct()
        val updated = original.copy(
            bill = original.bill.copy(
                amountCents = netCents,
                refund = summary,
                transactionId = original.bill.transactionId?.takeIf { it.isNotBlank() } ?: incomingTxId,
            ),
            identities = mergedIdentities,
        )
        val kind = if (targetRefunded == origAmount) "full_refund" else "partial_refund"
        val historyEntry = RecordCaptureHistory(
            sequence = nextSequence,
            at = candidate.refundOccurredAt,
            kind = kind,
            amountCents = netCents,
            refundedCents = targetRefunded,
            rawText = candidate.evidenceSummary,
            hasScreenshot = false,
            refundMode = "cumulative",
            refundId = null,
            refundAmountCents = targetRefunded - currentRefunded,
        )
        return updated to historyEntry
    }

    fun buildBoundIdentityRecord(
        original: LedgerRecord,
        provider: String,
        txId: String,
    ): LedgerRecord {
        require(original.state == RecordState.POSTED) { "请先确认待核对账单后再绑定单号" }
        require(provider in setOf("wechat", "alipay")) { "支付渠道不支持" }
        val identity = TransactionIdentity(provider, txId.trim())
        require(TransactionIdentities.valid(identity)) { "官方交易单号格式无效" }
        val existingIds = (original.identities + TransactionIdentities.from(original.capture, original.bill)).distinct()
        require(existingIds.none { it.scope == provider && it.value != identity.value }) {
            "该账单已关联其他交易单号"
        }
        val mergedIds = (existingIds + identity).distinct()
        return original.copy(
            bill = original.bill.copy(
                transactionId = original.bill.transactionId?.takeIf { it.isNotBlank() } ?: identity.value,
            ),
            identities = mergedIds,
        )
    }

    internal fun resolveBindProvider(provider: String, txId: String?, record: LedgerRecord? = null): String? {
        if (provider in setOf("wechat", "alipay")) return provider
        if (record != null) {
            val scoped = allIdentities(record).firstOrNull { it.scope in setOf("wechat", "alipay") }?.scope
            if (scoped != null) return scoped
        }
        val clean = txId?.trim().orEmpty()
        return when {
            clean.matches(Regex("4200\\d{16,32}")) -> "wechat"
            clean.matches(Regex("20\\d{18,32}")) -> "alipay"
            else -> null
        }
    }

    private fun resolveBindProvider(provider: String, item: OfficialStatementImport.OfficialActiveItem): String? =
        resolveBindProvider(provider, item.txId, item.record)

    private fun allIdentities(record: LedgerRecord): List<TransactionIdentity> =
        (record.identities + TransactionIdentities.from(record.capture, record.bill)).distinct()

    private fun hasConflictingIdentities(local: LedgerRecord, incoming: List<TransactionIdentity>): Boolean {
        if (incoming.isEmpty()) return false
        val localIds = allIdentities(local)
        return incoming.any { inc -> localIds.any { it.scope == inc.scope && it.value != inc.value } }
    }

    private fun localOriginalCents(record: LedgerRecord): Long =
        record.bill.refund?.originalAmountCents ?: record.bill.amountCents ?: 0L

    private fun localRefundedCents(record: LedgerRecord): Long =
        record.bill.refund?.refundedCents ?: 0L

    private fun localNetCents(record: LedgerRecord): Long =
        record.bill.amountCents ?: 0L

    private fun recordProvider(record: LedgerRecord): String? =
        paymentProvider(record.capture)
            ?: record.identities.firstOrNull { it.scope in setOf("wechat", "alipay") }?.scope

    private fun recordIdsForProvider(record: LedgerRecord, provider: String): Set<String> = buildSet {
        record.identities.filter { it.scope == provider }.forEach { add(it.value) }
        val inferred = recordProvider(record)
        val rawTx = record.bill.transactionId?.trim()?.takeIf { it.isNotEmpty() }
        if (rawTx != null && (inferred == provider || inferred == null)) {
            add(rawTx)
        }
    }

    private fun hasConflictingId(local: LedgerRecord, officialTxId: String?, provider: String): Boolean {
        if (officialTxId.isNullOrBlank()) return false
        val localIds = recordIdsForProvider(local, provider)
        return localIds.any { it != officialTxId }
    }

    private fun isTimeCompatibleForFuzzyAlign(
        local: LedgerRecord,
        officialAt: Long,
        provider: String,
        officialMerchant: String = "",
    ): Boolean {
        val delta = abs(local.bill.occurredAt - officialAt)
        val localIds = recordIdsForProvider(local, provider)
        if (local.capture.source == Source.MANUAL) {
            return localIds.isEmpty() && delta <= MANUAL_ALIGN_MS
        }
        if (delta > AUTO_ALIGN_MS) return false
        if (recordProvider(local) == provider) return true
        if (officialMerchant.isNotBlank() && merchantsRoughlyMatch(local.bill.merchant, officialMerchant)) return true
        return local.capture.source in setOf(Source.SMS, Source.NOTIFICATION) && delta <= SMS_NOTIFY_ALIGN_MS
    }

    private fun matchesOrphanRefundKeys(
        local: LedgerRecord,
        orphan: OfficialStatementImport.OfficialOrphanRefundItem,
    ): Boolean {
        val localIds = recordIdsForProvider(local, orphan.provider) + local.identities.map { it.value }
        if (orphan.matchKeys.any { it in localIds }) return true
        if (recordProvider(local) != orphan.provider) return false
        return orphan.matchKeys.any { key ->
            when {
                key.length >= 8 -> local.capture.text.contains(key)
                key.length >= 5 && key.any(Char::isLetter) ->
                    Regex("(?<![A-Za-z0-9])${Regex.escape(key)}(?![A-Za-z0-9])").containsMatchIn(local.capture.text)
                else -> false
            }
        }
    }

    private fun historyAlreadyRecordedRefund(
        history: List<RecordCaptureHistory>,
        orphan: OfficialStatementImport.OfficialOrphanRefundItem,
    ): Boolean {
        for (h in history) {
            if (h.kind == "payment" || h.kind == "refund_supplement") continue
            if (orphan.refundTxId != null && h.refundId == orphan.refundTxId) return true
            if (abs(h.at - orphan.occurredAt) <= REFUND_DEDUP_WINDOW_MS) {
                if (h.refundAmountCents == orphan.refundCents ||
                    (h.refundAmountCents == null && h.refundedCents == orphan.refundCents)
                ) {
                    return true
                }
            }
        }
        return false
    }

    private fun sameCalendarDay(t1: Long, t2: Long, zoneId: ZoneId): Boolean =
        Instant.ofEpochMilli(t1).atZone(zoneId).toLocalDate() ==
            Instant.ofEpochMilli(t2).atZone(zoneId).toLocalDate()

    private fun merchantsRoughlyMatch(a: String, b: String): Boolean {
        val ka = MerchantNames.key(a) ?: return false
        val kb = MerchantNames.key(b) ?: return false
        if (ka == kb) return true
        val minLen = minOf(ka.length, kb.length)
        return minLen >= 2 && (ka.contains(kb) || kb.contains(ka))
    }

    private fun sourceLabel(record: LedgerRecord): String = when {
        record.state == RecordState.REVIEW -> "待确认"
        record.capture.origin.startsWith("page_auto") ||
            record.capture.origin.startsWith("wechat_auto") ||
            record.capture.origin.startsWith("payment_auto") -> "自动记账"
        record.capture.source == Source.OCR -> "摇一摇"
        record.capture.source == Source.IMAGE -> "截图导入"
        record.capture.source == Source.SMS -> "短信识别"
        record.capture.source == Source.NOTIFICATION -> "通知识别"
        else -> "手动记账"
    }
}
