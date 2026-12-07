package net.ankio.ledger.data

import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.RecordState
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlin.math.abs
import kotlin.math.roundToInt

data class AccountSnapshot(
    val id: Long = 0,
    val uid: String = UUID.randomUUID().toString(),
    val accountUid: String,
    val accountName: String,
    val accountKind: String,
    val accountType: AccountType,
    val previousCents: Long?,
    val amountCents: Long,
    val description: String = "",
    val eventType: String,
    val batchUid: String? = null,
    val recordedAt: Long,
) {
    fun validate() {
        require(id >= 0) { "快照编号无效" }
        require(isValidUuid(uid)) { "快照标识无效" }
        require(isValidUuid(accountUid)) { "账户标识无效" }
        require(batchUid == null || isValidUuid(batchUid)) { "盘点批次标识无效" }
        require(accountName.isNotBlank() && accountName.length <= 40 && accountName == accountName.trim()) {
            "账户名称需为 1 至 40 个字符"
        }
        require(description.length <= 80) { "账户说明最多 80 个字符" }
        require(accountKind in LedgerAccount.KINDS) { "账户类型无效" }
        require(eventType in EVENT_TYPES) { "快照事件类型无效" }
        when (eventType) {
            EVENT_CREATED -> require(previousCents == null) { "新建快照原余额须为空" }
            EVENT_IMPORTED -> require(previousCents == null || previousCents in 0..Money.MAX_CENTS) { "导入快照原余额无效" }
            else -> require(previousCents != null && previousCents in 0..Money.MAX_CENTS) { "快照原余额无效" }
        }
        if (eventType == EVENT_DELETED) {
            require(amountCents == 0L) { "删除快照余额须为零" }
        } else {
            require(amountCents in 0..Money.MAX_CENTS) { "快照余额无效" }
        }
        require(recordedAt in 1L..MAX_RECORDED_AT) { "快照时间无效" }
    }

    companion object {
        const val EVENT_CREATED = "CREATED"
        const val EVENT_UPDATED = "UPDATED"
        const val EVENT_CHECKUP = "CHECKUP"
        const val EVENT_IMPORTED = "IMPORTED"
        const val EVENT_DELETED = "DELETED"
        const val MAX_RECORDED_AT = 4_102_444_800_000L

        val EVENT_TYPES = setOf(EVENT_CREATED, EVENT_UPDATED, EVENT_CHECKUP, EVENT_IMPORTED, EVENT_DELETED)

        internal fun isValidUuid(value: String): Boolean =
            value.length == 36 && runCatching { UUID.fromString(value).toString() == value }.getOrDefault(false)

        fun created(
            account: LedgerAccount,
            recordedAt: Long,
            uid: String = UUID.randomUUID().toString(),
        ): AccountSnapshot {
            account.validate()
            return AccountSnapshot(
                uid = uid,
                accountUid = account.uid,
                accountName = account.name,
                accountKind = account.kind,
                accountType = account.type,
                previousCents = null,
                amountCents = account.amountCents,
                description = account.description,
                eventType = EVENT_CREATED,
                batchUid = null,
                recordedAt = recordedAt,
            ).also { it.validate() }
        }

        fun imported(
            account: LedgerAccount,
            batchUid: String,
            recordedAt: Long,
            uid: String = UUID.randomUUID().toString(),
        ): AccountSnapshot {
            account.validate()
            return AccountSnapshot(
                uid = uid,
                accountUid = account.uid,
                accountName = account.name,
                accountKind = account.kind,
                accountType = account.type,
                previousCents = null,
                amountCents = account.amountCents,
                description = account.description,
                eventType = EVENT_IMPORTED,
                batchUid = batchUid,
                recordedAt = recordedAt,
            ).also { it.validate() }
        }

        fun updated(
            previous: LedgerAccount,
            current: LedgerAccount,
            recordedAt: Long,
            uid: String = UUID.randomUUID().toString(),
            batchUid: String? = null,
            noteOverride: String? = null,
        ): AccountSnapshot {
            previous.validate()
            current.validate()
            require(previous.uid == current.uid) { "账户标识不一致" }
            val desc = (noteOverride?.trim()?.takeIf { it.isNotEmpty() } ?: current.description).take(80)
            return AccountSnapshot(
                uid = uid,
                accountUid = current.uid,
                accountName = current.name,
                accountKind = current.kind,
                accountType = current.type,
                previousCents = previous.amountCents,
                amountCents = current.amountCents,
                description = desc,
                eventType = EVENT_UPDATED,
                batchUid = batchUid,
                recordedAt = recordedAt,
            ).also { it.validate() }
        }

        fun checkup(
            previous: LedgerAccount,
            current: LedgerAccount,
            batchUid: String,
            recordedAt: Long,
            uid: String = UUID.randomUUID().toString(),
        ): AccountSnapshot {
            previous.validate()
            current.validate()
            require(previous.uid == current.uid) { "账户标识不一致" }
            return AccountSnapshot(
                uid = uid,
                accountUid = current.uid,
                accountName = current.name,
                accountKind = current.kind,
                accountType = current.type,
                previousCents = previous.amountCents,
                amountCents = current.amountCents,
                description = current.description,
                eventType = EVENT_CHECKUP,
                batchUid = batchUid,
                recordedAt = recordedAt,
            ).also { it.validate() }
        }

        fun deleted(
            previous: LedgerAccount,
            recordedAt: Long,
            uid: String = UUID.randomUUID().toString(),
        ): AccountSnapshot {
            previous.validate()
            return AccountSnapshot(
                uid = uid,
                accountUid = previous.uid,
                accountName = previous.name,
                accountKind = previous.kind,
                accountType = previous.type,
                previousCents = previous.amountCents,
                amountCents = 0L,
                description = previous.description,
                eventType = EVENT_DELETED,
                batchUid = null,
                recordedAt = recordedAt,
            ).also { it.validate() }
        }
    }
}

data class AccountCheckupItem(
    val id: Long,
    val uid: String,
    val expectedCents: Long,
    val amountCents: Long,
    val description: String? = null,
)

data class AccountCheckupDelta(
    val id: Long,
    val uid: String,
    val name: String,
    val kind: String,
    val type: AccountType,
    val beforeCents: Long,
    val afterCents: Long,
    val deltaCents: Long,
    val netImpactCents: Long,
    val description: String,
)

data class AccountCheckupSummary(
    val batchUid: String,
    val recordedAt: Long,
    val checkedCount: Int,
    val changedCount: Int,
    val beforeAssetsCents: Long,
    val afterAssetsCents: Long,
    val beforeDebtCents: Long,
    val afterDebtCents: Long,
    val beforeNetCents: Long,
    val afterNetCents: Long,
    val deltas: List<AccountCheckupDelta>,
)

data class CheckupReconciliation(
    val prevAtMs: Long,
    val currentAtMs: Long,
    val daysSpan: Int,
    val incomeCents: Long,
    val expenseCents: Long,
    val ledgerSurplusCents: Long,
    val actualNetDeltaCents: Long,
    val unexplainedGapCents: Long,
)

class AccountBalanceConflictException(
    val accountId: Long,
    val accountName: String,
    val currentCents: Long,
    message: String,
) : IllegalStateException(message)

data class AssetPulse(
    val lastUpdatedAt: Long?,
    val lastCheckupAt: Long?,
    val previousNetWorthCents: Long?,
    val snapshotCount: Int,
)

data class AssetHistoryPoint(
    val at: Long,
    val assetsCents: Long,
    val debtCents: Long,
    val netCents: Long,
)

data class AssetLastCheckupDigest(
    val batchUid: String?,
    val at: Long,
    val checkedCount: Int,
    val changedCount: Int,
    val beforeNetCents: Long,
    val afterNetCents: Long,
)

data class AssetHistorySeries(
    val range: String,
    val points: List<AssetHistoryPoint>,
    val lastCheckup: AssetLastCheckupDigest?,
)

data class AccountCheckupPlan(
    val updatedAccounts: List<LedgerAccount>,
    val baselineSnapshots: List<AccountSnapshot>,
    val checkupSnapshots: List<AccountSnapshot>,
    val summary: AccountCheckupSummary,
)

object AssetHistoryCalculator {
    const val MAX_CHART_POINTS = 120
    val VALID_RANGES = setOf("3m", "6m", "1y", "all")

    private val chronological = compareBy<AccountSnapshot>({ it.recordedAt }, { it.id })

    fun sortChronologically(snapshots: List<AccountSnapshot>): List<AccountSnapshot> =
        snapshots.sortedWith(chronological)

    fun shouldRecordAccountEdit(previous: LedgerAccount, updated: LedgerAccount): Boolean =
        previous.amountCents != updated.amountCents ||
            previous.type != updated.type ||
            previous.description != updated.description

    fun ensureBaselineSnapshots(
        accounts: List<LedgerAccount>,
        existingSnapshotAccountUids: Set<String>,
        recordedAt: Long,
    ): List<AccountSnapshot> = accounts
        .filter { it.uid !in existingSnapshotAccountUids }
        .map { AccountSnapshot.created(it, recordedAt) }

    fun prepareCheckup(
        currentAccounts: List<LedgerAccount>,
        existingSnapshotAccountUids: Set<String>,
        items: List<AccountCheckupItem>,
        batchUid: String = UUID.randomUUID().toString(),
        recordedAt: Long = System.currentTimeMillis(),
    ): AccountCheckupPlan {
        require(items.isNotEmpty()) { "请至少核对一个账户" }
        require(AccountSnapshot.isValidUuid(batchUid)) { "盘点批次标识无效" }
        require(recordedAt in 1L..AccountSnapshot.MAX_RECORDED_AT) { "盘点时间无效" }
        require(items.distinctBy { it.id }.size == items.size && items.distinctBy { it.uid }.size == items.size) {
            "盘点账户重复"
        }
        val byId = currentAccounts.associateBy { it.id }
        val baselines = mutableListOf<AccountSnapshot>()
        val snapshots = mutableListOf<AccountSnapshot>()
        val updatedAccounts = mutableListOf<LedgerAccount>()
        val deltas = mutableListOf<AccountCheckupDelta>()
        val afterMap = currentAccounts.associateByTo(linkedMapOf()) { it.id }

        val baselineAt = maxOf(1L, recordedAt - 1L)
        for (item in items) {
            require(AccountSnapshot.isValidUuid(item.uid)) { "账户标识无效" }
            require(item.expectedCents in 0..Money.MAX_CENTS && item.amountCents in 0..Money.MAX_CENTS) { "账户余额无效" }
            val old = byId[item.id]?.takeIf { it.uid == item.uid }
                ?: throw IllegalArgumentException("账户已不存在，请重新盘点")
            if (old.amountCents != item.expectedCents) {
                throw AccountBalanceConflictException(
                    accountId = old.id,
                    accountName = old.name,
                    currentCents = old.amountCents,
                    message = "账户「${old.name}」余额已变化，请重新盘点",
                )
            }
            if (old.uid !in existingSnapshotAccountUids) {
                baselines.add(AccountSnapshot.created(old, baselineAt))
            }
            val nextDescription = (item.description ?: old.description).trim()
            require(nextDescription.length <= 80) { "账户说明最多 80 个字符" }
            val next = old.copy(amountCents = item.amountCents, description = nextDescription)
            next.validate()
            if (next.amountCents != old.amountCents || next.description != old.description) {
                updatedAccounts.add(next)
                afterMap[old.id] = next
            }
            snapshots.add(AccountSnapshot.checkup(old, next, batchUid, recordedAt))
            val delta = next.amountCents - old.amountCents
            val netImpact = if (old.type == AccountType.ASSET) delta else -delta
            deltas.add(
                AccountCheckupDelta(
                    id = old.id,
                    uid = old.uid,
                    name = old.name,
                    kind = old.kind,
                    type = old.type,
                    beforeCents = old.amountCents,
                    afterCents = next.amountCents,
                    deltaCents = delta,
                    netImpactCents = netImpact,
                    description = next.description,
                )
            )
        }

        val beforeAssets = currentAccounts.filter { it.type == AccountType.ASSET }.sumOf { it.amountCents }
        val beforeDebt = currentAccounts.filter { it.type == AccountType.LIABILITY }.sumOf { it.amountCents }
        val afterAll = afterMap.values
        val afterAssets = afterAll.filter { it.type == AccountType.ASSET }.sumOf { it.amountCents }
        val afterDebt = afterAll.filter { it.type == AccountType.LIABILITY }.sumOf { it.amountCents }
        val sortedDeltas = deltas.sortedWith(
            compareByDescending<AccountCheckupDelta> { abs(it.netImpactCents) }.thenBy { it.id }
        )

        return AccountCheckupPlan(
            updatedAccounts = updatedAccounts,
            baselineSnapshots = baselines,
            checkupSnapshots = snapshots,
            summary = AccountCheckupSummary(
                batchUid = batchUid,
                recordedAt = recordedAt,
                checkedCount = items.size,
                changedCount = deltas.count { it.deltaCents != 0L },
                beforeAssetsCents = beforeAssets,
                afterAssetsCents = afterAssets,
                beforeDebtCents = beforeDebt,
                afterDebtCents = afterDebt,
                beforeNetCents = beforeAssets - beforeDebt,
                afterNetCents = afterAssets - afterDebt,
                deltas = sortedDeltas,
            ),
        )
    }

    /** Exact point-in-time reconstruction: deleting an account later never alters past dates. */
    fun evaluateAt(snapshots: List<AccountSnapshot>, atMs: Long): AssetHistoryPoint {
        val sorted = sortChronologically(snapshots)
        return evaluateSortedAt(sorted, atMs)
    }

    private fun evaluateSortedAt(sorted: List<AccountSnapshot>, atMs: Long): AssetHistoryPoint {
        val latest = LinkedHashMap<String, AccountSnapshot>()
        for (snapshot in sorted) {
            if (snapshot.recordedAt <= atMs) {
                latest[snapshot.accountUid] = snapshot
            } else {
                break
            }
        }
        return aggregateLatest(latest.values, atMs)
    }

    private fun evaluatePrefix(sorted: List<AccountSnapshot>, endExclusive: Int, atMs: Long): AssetHistoryPoint {
        val latest = LinkedHashMap<String, AccountSnapshot>()
        for (index in 0 until endExclusive) {
            val snapshot = sorted[index]
            latest[snapshot.accountUid] = snapshot
        }
        return aggregateLatest(latest.values, atMs)
    }

    private fun aggregateLatest(states: Collection<AccountSnapshot>, atMs: Long): AssetHistoryPoint {
        var assets = 0L
        var debt = 0L
        for (snapshot in states) {
            if (snapshot.eventType == AccountSnapshot.EVENT_DELETED) continue
            if (snapshot.accountType == AccountType.ASSET) {
                assets = Math.addExact(assets, snapshot.amountCents)
            } else {
                debt = Math.addExact(debt, snapshot.amountCents)
            }
        }
        return AssetHistoryPoint(
            at = atMs,
            assetsCents = assets,
            debtCents = debt,
            netCents = Math.subtractExact(assets, debt),
        )
    }

    fun computePulse(snapshots: List<AccountSnapshot>): AssetPulse {
        if (snapshots.isEmpty()) return AssetPulse(null, null, null, 0)
        val sorted = sortChronologically(snapshots)
        val last = sorted.last()
        val lastCheckupAt = sorted.lastOrNull { it.eventType == AccountSnapshot.EVENT_CHECKUP }?.recordedAt
        val onlyInitialCreations = sorted.all { it.eventType == AccountSnapshot.EVENT_CREATED }
        val previousNet = if (onlyInitialCreations) {
            null
        } else {
            val cutoff = if (last.batchUid != null) {
                sorted.indexOfFirst { it.batchUid == last.batchUid }
            } else {
                sorted.lastIndex
            }
            if (cutoff <= 0) null else evaluatePrefix(sorted, cutoff, sorted[cutoff - 1].recordedAt).netCents
        }
        return AssetPulse(
            lastUpdatedAt = last.recordedAt,
            lastCheckupAt = lastCheckupAt,
            previousNetWorthCents = previousNet,
            snapshotCount = sorted.size,
        )
    }

    fun buildSeries(
        snapshots: List<AccountSnapshot>,
        range: String,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
        maxPoints: Int = MAX_CHART_POINTS,
    ): AssetHistorySeries {
        require(range in VALID_RANGES) { "时间范围无效" }
        require(maxPoints >= 2) { "采样点数无效" }
        if (snapshots.isEmpty()) return AssetHistorySeries(range, emptyList(), null)

        val sorted = sortChronologically(snapshots)
        val lastCheckup = buildLastCheckupDigest(sorted)
        val effectiveNow = maxOf(nowMs, sorted.last().recordedAt)
        val today = Instant.ofEpochMilli(effectiveNow).atZone(zone).toLocalDate()
        val firstDate = Instant.ofEpochMilli(sorted.first().recordedAt).atZone(zone).toLocalDate()
        val requestedStart = when (range) {
            "3m" -> today.minusMonths(3)
            "6m" -> today.minusMonths(6)
            "1y" -> today.minusYears(1)
            "all" -> firstDate
            else -> error("时间范围无效")
        }
        val startDate = maxOf(firstDate, requestedStart)

        val points = if (startDate == today) {
            buildSingleDayPoints(sorted, maxPoints)
        } else {
            val dates = selectDates(sorted, startDate, today, zone, maxPoints)
            dates.map { date ->
                val at = if (date == today) {
                    effectiveNow
                } else {
                    date.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli() - 1L
                }
                evaluateSortedAt(sorted, at)
            }
        }
        return AssetHistorySeries(range = range, points = points, lastCheckup = lastCheckup)
    }

    private fun buildSingleDayPoints(sorted: List<AccountSnapshot>, maxPoints: Int): List<AssetHistoryPoint> {
        val milestoneEnds = mutableListOf<Int>()
        var index = 0
        // Collapse consecutive initial CREATED snapshots into one starting baseline point.
        if (sorted.first().eventType == AccountSnapshot.EVENT_CREATED) {
            while (index < sorted.size && sorted[index].eventType == AccountSnapshot.EVENT_CREATED) {
                index++
            }
            milestoneEnds.add(index)
        }
        while (index < sorted.size) {
            val batch = sorted[index].batchUid
            if (batch != null) {
                while (index < sorted.size && sorted[index].batchUid == batch) {
                    index++
                }
                milestoneEnds.add(index)
            } else {
                index++
                milestoneEnds.add(index)
            }
        }
        val raw = milestoneEnds.map { endExclusive ->
            evaluatePrefix(sorted, endExclusive, sorted[endExclusive - 1].recordedAt)
        }
        return downsampleList(raw, maxPoints)
    }

    private fun selectDates(
        sorted: List<AccountSnapshot>,
        startDate: LocalDate,
        today: LocalDate,
        zone: ZoneId,
        maxPoints: Int,
    ): List<LocalDate> {
        val totalDays = ChronoUnit.DAYS.between(startDate, today) + 1L
        if (totalDays <= maxPoints) {
            return (0L until totalDays).map(startDate::plusDays)
        }
        val eventDates = sorted.asSequence()
            .map { Instant.ofEpochMilli(it.recordedAt).atZone(zone).toLocalDate() }
            .filter { !it.isBefore(startDate) && !it.isAfter(today) }
            .toSortedSet()
        eventDates.add(startDate)
        eventDates.add(today)
        if (eventDates.size >= maxPoints) {
            return downsampleList(eventDates.toList(), maxPoints)
        }
        val chosen = eventDates.toSortedSet()
        val slots = maxPoints - 1
        var step = 1
        while (chosen.size < maxPoints && step < slots) {
            val dayOffset = ((totalDays - 1L) * step.toDouble() / slots.toDouble()).roundToInt().toLong()
            chosen.add(startDate.plusDays(dayOffset))
            step++
        }
        return downsampleList(chosen.toList(), maxPoints)
    }

    private fun <T> downsampleList(items: List<T>, maxPoints: Int): List<T> {
        if (items.size <= maxPoints) return items
        return List(maxPoints) { slot ->
            val index = ((items.lastIndex.toDouble() * slot) / (maxPoints - 1)).roundToInt()
            items[index.coerceIn(0, items.lastIndex)]
        }.distinct()
    }

    private fun buildLastCheckupDigest(sorted: List<AccountSnapshot>): AssetLastCheckupDigest? {
        val lastIdx = sorted.indexOfLast { it.eventType == AccountSnapshot.EVENT_CHECKUP }
        if (lastIdx < 0) return null
        val target = sorted[lastIdx]
        val batch = target.batchUid
        val firstIdx: Int
        val afterIdxExclusive: Int
        val rows: List<AccountSnapshot>
        if (batch != null) {
            firstIdx = sorted.indexOfFirst { it.batchUid == batch }
            afterIdxExclusive = sorted.indexOfLast { it.batchUid == batch } + 1
            rows = sorted.filter { it.batchUid == batch }
        } else {
            firstIdx = lastIdx
            afterIdxExclusive = lastIdx + 1
            rows = listOf(target)
        }
        val beforeNet = if (firstIdx <= 0) 0L else evaluatePrefix(sorted, firstIdx, sorted[firstIdx - 1].recordedAt).netCents
        val afterNet = evaluatePrefix(sorted, afterIdxExclusive, rows.last().recordedAt).netCents
        val changedCount = rows.count { it.previousCents != null && it.previousCents != it.amountCents }
        return AssetLastCheckupDigest(
            batchUid = batch,
            at = rows.maxOf { it.recordedAt },
            checkedCount = rows.size,
            changedCount = changedCount,
            beforeNetCents = beforeNet,
            afterNetCents = afterNet,
        )
    }

    fun computeReconciliation(
        prevAtMs: Long,
        currentAtMs: Long,
        beforeNetCents: Long,
        afterNetCents: Long,
        incomeCents: Long,
        expenseCents: Long,
    ): CheckupReconciliation {
        val ledgerSurplusCents = incomeCents - expenseCents
        val actualNetDeltaCents = afterNetCents - beforeNetCents
        val unexplainedGapCents = actualNetDeltaCents - ledgerSurplusCents
        val daysSpan = maxOf(1, ((currentAtMs - prevAtMs) / 86_400_000L).toInt())
        return CheckupReconciliation(
            prevAtMs = prevAtMs,
            currentAtMs = currentAtMs,
            daysSpan = daysSpan,
            incomeCents = incomeCents,
            expenseCents = expenseCents,
            ledgerSurplusCents = ledgerSurplusCents,
            actualNetDeltaCents = actualNetDeltaCents,
            unexplainedGapCents = unexplainedGapCents,
        )
    }

    fun reconcileRecords(
        prevAtMs: Long,
        currentAtMs: Long,
        beforeNetCents: Long,
        afterNetCents: Long,
        records: List<LedgerRecord>,
    ): CheckupReconciliation? {
        if (currentAtMs <= prevAtMs) return null
        var incomeCents = 0L
        var expenseCents = 0L
        for (record in records) {
            if (record.state != RecordState.POSTED) continue
            val amount = record.bill.amountCents ?: continue
            if (amount <= 0L) continue
            val at = record.bill.occurredAt
            if (at <= prevAtMs || at > currentAtMs) continue
            when (record.bill.direction) {
                Direction.INCOME -> {
                    if (record.reimburseOffsetBatchUid.isNullOrBlank()) {
                        incomeCents += amount
                    }
                }
                Direction.EXPENSE -> {
                    if (record.reimburseStatus != "REIMBURSED") {
                        expenseCents += amount
                    }
                }
                null -> Unit
            }
        }
        return computeReconciliation(
            prevAtMs = prevAtMs,
            currentAtMs = currentAtMs,
            beforeNetCents = beforeNetCents,
            afterNetCents = afterNetCents,
            incomeCents = incomeCents,
            expenseCents = expenseCents,
        )
    }
}
