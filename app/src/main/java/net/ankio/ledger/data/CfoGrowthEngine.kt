package net.ankio.ledger.data

import java.time.DayOfWeek
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.temporal.TemporalAdjusters
import kotlin.math.round
import kotlin.math.roundToLong

enum class CheckupFrequency { OFF, BIWEEKLY, MONTHLY }

data class CheckupReminderConfig(
    val frequency: CheckupFrequency = CheckupFrequency.OFF,
    val dayOfMonth: Int = 15,
    val hour: Int = 20,
    val minute: Int = 0,
    val nextTriggerAt: Long = 0L,
    val updatedAt: Long = 0L,
) {
    fun validate() {
        require(dayOfMonth in 1..28) { "每月提醒日期需在 1 至 28 日之间" }
        require(hour in 0..23 && minute in 0..59) { "提醒时间无效" }
        require(nextTriggerAt >= 0L && updatedAt >= 0L) { "提醒触发时间戳无效" }
    }
}

data class CheckupReminderEvaluation(
    val shouldNotify: Boolean,
    val skippedByQuietGuard: Boolean = false,
    val updatedNextTriggerAt: Long,
    val scheduledAlarmAt: Long?,
)

data class AssetRunway(
    val safetyCents: Long,
    val liquidCents: Long,
    val steadyCents: Long,
    val monthlyBurnCents: Long,
    val months: Double?,
    val basis: String,
    val sampledMonths: Int,
) {
    companion object {
        const val BASIS_PAST_3M = "PAST_3M"
        const val BASIS_BUDGET_OR_CURRENT = "BUDGET_OR_CURRENT"
        const val BASIS_CURRENT_ESTIMATE = "CURRENT_ESTIMATE"
        const val BASIS_NONE = "NONE"
    }
}

data class MerchantRankItem(
    val merchantName: String,
    val category: String,
    val amountCents: Long,
    val count: Int,
    val avgCents: Long,
    val sharePct: Double,
    val isLatteFactor: Boolean,
)

data class MonthlyCategoryShare(
    val name: String,
    val amountCents: Long,
    val sharePct: Double,
    val count: Int,
)

data class MonthlyFinancialReview(
    val month: String,
    val incomeCents: Long,
    val expenseCents: Long,
    val incomeCount: Int,
    val expenseCount: Int,
    val prevMonthExpenseCents: Long,
    val budgetCents: Long?,
    val surplusCents: Long,
    val savingsRatePct: Double?,
    val topCategories: List<MonthlyCategoryShare>,
    val startNetWorthCents: Long,
    val endNetWorthCents: Long,
    val netWorthDeltaCents: Long,
    val netWorthDeltaPct: Double?,
    val hasAssetSnapshots: Boolean,
    val runway: AssetRunway,
    val zeroSpendDays: Int = 0,
    val elapsedDays: Int = 0,
    val topMerchant: MerchantRankItem? = null,
)

data class AnnualMonthPoint(
    val month: Int,
    val expenseCents: Long,
    val incomeCents: Long,
)

data class AnnualFinancialReview(
    val year: Int,
    val incomeCents: Long,
    val expenseCents: Long,
    val incomeCount: Int,
    val expenseCount: Int,
    val prevYearExpenseCents: Long,
    val surplusCents: Long,
    val savingsRatePct: Double?,
    val activeMonthsCount: Int,
    val peakMonth: Int?,
    val months: List<AnnualMonthPoint>,
    val topCategories: List<MonthlyCategoryShare>,
    val startNetWorthCents: Long,
    val endNetWorthCents: Long,
    val netWorthDeltaCents: Long,
    val netWorthDeltaPct: Double?,
    val hasAssetSnapshots: Boolean,
    val runway: AssetRunway,
)

object CheckupReminderScheduler {
    const val QUIET_GUARD_MS = 5L * 86_400_000L

    fun nextTriggerAt(
        config: CheckupReminderConfig,
        now: ZonedDateTime,
        anchorMs: Long = 0L,
    ): Long {
        config.validate()
        return when (config.frequency) {
            CheckupFrequency.OFF -> 0L
            CheckupFrequency.MONTHLY -> {
                val base = now
                    .withDayOfMonth(config.dayOfMonth)
                    .withHour(config.hour)
                    .withMinute(config.minute)
                    .withSecond(0)
                    .withNano(0)
                val next = if (base.isAfter(now)) base else base.plusMonths(1)
                next.toInstant().toEpochMilli()
            }
            CheckupFrequency.BIWEEKLY -> {
                if (anchorMs > 0L) {
                    var cursor = Instant.ofEpochMilli(anchorMs)
                        .atZone(now.zone)
                        .with(TemporalAdjusters.nextOrSame(DayOfWeek.FRIDAY))
                        .withHour(config.hour)
                        .withMinute(config.minute)
                        .withSecond(0)
                        .withNano(0)
                    while (!cursor.isAfter(now)) {
                        cursor = cursor.plusWeeks(2)
                    }
                    cursor.toInstant().toEpochMilli()
                } else {
                    var cursor = now
                        .with(TemporalAdjusters.nextOrSame(DayOfWeek.FRIDAY))
                        .withHour(config.hour)
                        .withMinute(config.minute)
                        .withSecond(0)
                        .withNano(0)
                    if (!cursor.isAfter(now)) {
                        cursor = cursor.plusWeeks(2)
                    }
                    cursor.toInstant().toEpochMilli()
                }
            }
        }
    }

    fun isWithinQuietWindow(pulse: AssetPulse, nowMs: Long): Boolean {
        val latest = listOfNotNull(pulse.lastUpdatedAt, pulse.lastCheckupAt).maxOrNull() ?: return false
        return (nowMs - latest) < QUIET_GUARD_MS
    }

    fun evaluate(
        config: CheckupReminderConfig,
        pulse: AssetPulse,
        now: ZonedDateTime,
        allowDeliverNow: Boolean,
    ): CheckupReminderEvaluation {
        config.validate()
        if (config.frequency == CheckupFrequency.OFF) {
            return CheckupReminderEvaluation(
                shouldNotify = false,
                updatedNextTriggerAt = 0L,
                scheduledAlarmAt = null,
            )
        }
        val nowMs = now.toInstant().toEpochMilli()
        if (config.nextTriggerAt <= 0L) {
            val initialized = nextTriggerAt(config, now, anchorMs = 0L)
            return CheckupReminderEvaluation(
                shouldNotify = false,
                updatedNextTriggerAt = initialized,
                scheduledAlarmAt = initialized,
            )
        }
        if (config.nextTriggerAt > nowMs) {
            return CheckupReminderEvaluation(
                shouldNotify = false,
                updatedNextTriggerAt = config.nextTriggerAt,
                scheduledAlarmAt = config.nextTriggerAt,
            )
        }
        if (isWithinQuietWindow(pulse, nowMs)) {
            val advanced = nextTriggerAt(config, now, anchorMs = config.nextTriggerAt)
            return CheckupReminderEvaluation(
                shouldNotify = false,
                skippedByQuietGuard = true,
                updatedNextTriggerAt = advanced,
                scheduledAlarmAt = advanced,
            )
        }
        if (allowDeliverNow) {
            val advanced = nextTriggerAt(config, now, anchorMs = config.nextTriggerAt)
            return CheckupReminderEvaluation(
                shouldNotify = true,
                skippedByQuietGuard = false,
                updatedNextTriggerAt = advanced,
                scheduledAlarmAt = advanced,
            )
        }
        return CheckupReminderEvaluation(
            shouldNotify = false,
            skippedByQuietGuard = false,
            updatedNextTriggerAt = config.nextTriggerAt,
            scheduledAlarmAt = config.nextTriggerAt,
        )
    }
}

object CfoGrowthCalculator {
    fun computeRunway(
        accounts: List<LedgerAccount>,
        earmarks: Map<String, Long>,
        past3MonthlyExpensesCents: List<Long>,
        currentMonthExpenseCents: Long,
        currentMonthBudgetCents: Long?,
        dayOfMonth: Int,
    ): AssetRunway {
        var rawLiquid = 0L
        var rawSteady = 0L
        for (acct in accounts) {
            if (acct.type != AccountType.ASSET) continue
            val earmarked = maxOf(0L, earmarks[acct.uid] ?: 0L)
            val disp = acct.amountCents - earmarked
            when (acct.bucket) {
                AccountBucket.LIQUID -> rawLiquid = Math.addExact(rawLiquid, disp)
                AccountBucket.STEADY -> rawSteady = Math.addExact(rawSteady, disp)
                else -> Unit
            }
        }
        val liquidCents = maxOf(0L, rawLiquid)
        val steadyCents = maxOf(0L, rawSteady)
        val safetyCents = Math.addExact(liquidCents, steadyCents)

        val activePastMonths = past3MonthlyExpensesCents.filter { it > 0L }
        val currentExp = maxOf(0L, currentMonthExpenseCents)
        val budget = currentMonthBudgetCents?.takeIf { it > 0L }

        val monthlyBurnCents: Long
        val basis: String
        val sampledMonths: Int
        when {
            activePastMonths.isNotEmpty() -> {
                sampledMonths = activePastMonths.size
                monthlyBurnCents = (activePastMonths.sum().toDouble() / sampledMonths.toDouble())
                    .roundToLong()
                    .coerceAtLeast(1L)
                basis = AssetRunway.BASIS_PAST_3M
            }
            budget != null -> {
                sampledMonths = 0
                monthlyBurnCents = maxOf(currentExp, budget)
                basis = AssetRunway.BASIS_BUDGET_OR_CURRENT
            }
            currentExp > 0L -> {
                sampledMonths = 0
                val effectiveDays = maxOf(dayOfMonth.coerceIn(1, 31), 7)
                val projected = ((currentExp.toDouble() * 30.0) / effectiveDays.toDouble()).roundToLong()
                monthlyBurnCents = maxOf(currentExp, projected)
                basis = AssetRunway.BASIS_CURRENT_ESTIMATE
            }
            else -> {
                sampledMonths = 0
                monthlyBurnCents = 0L
                basis = AssetRunway.BASIS_NONE
            }
        }

        val months = if (monthlyBurnCents > 0L) {
            round((safetyCents.toDouble() / monthlyBurnCents.toDouble()) * 10.0) / 10.0
        } else {
            null
        }
        return AssetRunway(
            safetyCents = safetyCents,
            liquidCents = liquidCents,
            steadyCents = steadyCents,
            monthlyBurnCents = monthlyBurnCents,
            months = months,
            basis = basis,
            sampledMonths = sampledMonths,
        )
    }

    fun computeMonthlyReview(
        month: String,
        incomeCents: Long,
        expenseCents: Long,
        incomeCount: Int,
        expenseCount: Int,
        prevMonthExpenseCents: Long,
        budgetCents: Long?,
        rawCategories: List<Triple<String, Long, Int>>,
        snapshots: List<AccountSnapshot>,
        runway: AssetRunway,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
        zeroSpendDays: Int = 0,
        elapsedDays: Int = 0,
        topMerchant: MerchantRankItem? = null,
    ): MonthlyFinancialReview {
        val ym = YearMonth.parse(month)
        val monthStartMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val monthEndExclusiveMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()

        val surplusCents = Math.subtractExact(incomeCents, expenseCents)
        val savingsRatePct = if (incomeCents > 0L) {
            round((surplusCents.toDouble() * 1000.0) / incomeCents.toDouble()) / 10.0
        } else {
            null
        }

        val topCategories = rawCategories
            .filter { it.second > 0L }
            .sortedWith(compareByDescending<Triple<String, Long, Int>> { it.second }.thenByDescending { it.third }.thenBy { it.first })
            .take(3)
            .map { (name, amt, cnt) ->
                val share = if (expenseCents > 0L) {
                    round((amt.toDouble() * 1000.0) / expenseCents.toDouble()) / 10.0
                } else {
                    0.0
                }
                MonthlyCategoryShare(name = name, amountCents = amt, sharePct = share, count = cnt)
            }

        val netRange = evaluateNetWorthRange(snapshots, monthStartMs, monthEndExclusiveMs, nowMs)

        return MonthlyFinancialReview(
            month = month,
            incomeCents = incomeCents,
            expenseCents = expenseCents,
            incomeCount = incomeCount,
            expenseCount = expenseCount,
            prevMonthExpenseCents = prevMonthExpenseCents,
            budgetCents = budgetCents,
            surplusCents = surplusCents,
            savingsRatePct = savingsRatePct,
            topCategories = topCategories,
            startNetWorthCents = netRange.startNetWorthCents,
            endNetWorthCents = netRange.endNetWorthCents,
            netWorthDeltaCents = netRange.netWorthDeltaCents,
            netWorthDeltaPct = netRange.netWorthDeltaPct,
            hasAssetSnapshots = netRange.hasAssetSnapshots,
            runway = runway,
            zeroSpendDays = zeroSpendDays,
            elapsedDays = elapsedDays,
            topMerchant = topMerchant,
        )
    }

    private fun evaluateOpeningBaseline(upToEnd: List<AccountSnapshot>): Long {
        val first = upToEnd.first()
        val baselineEndIndex = when {
            first.eventType == AccountSnapshot.EVENT_CREATED -> {
                var idx = 0
                while (idx < upToEnd.size && upToEnd[idx].eventType == AccountSnapshot.EVENT_CREATED) {
                    idx++
                }
                idx
            }
            first.batchUid != null -> {
                var idx = 0
                while (idx < upToEnd.size && upToEnd[idx].batchUid == first.batchUid) {
                    idx++
                }
                idx
            }
            else -> 1
        }
        val slice = upToEnd.subList(0, baselineEndIndex)
        return AssetHistoryCalculator.evaluateAt(slice, slice.last().recordedAt).netCents
    }

    private fun evaluateNetWorthRange(
        snapshots: List<AccountSnapshot>,
        startMs: Long,
        endExclusiveMs: Long,
        nowMs: Long,
    ): NetWorthRange {
        val sorted = AssetHistoryCalculator.sortChronologically(snapshots)
        val endAtMs = if (endExclusiveMs - 1L <= nowMs) {
            endExclusiveMs - 1L
        } else {
            minOf(endExclusiveMs - 1L, maxOf(nowMs, sorted.lastOrNull()?.recordedAt ?: nowMs))
        }
        val upToEnd = sorted.filter { it.recordedAt <= endAtMs }
        if (upToEnd.isEmpty()) {
            return NetWorthRange(false, 0L, 0L, 0L, null)
        }
        val endNet = AssetHistoryCalculator.evaluateAt(upToEnd, endAtMs).netCents
        val startNet = if (upToEnd.first().recordedAt < startMs) {
            AssetHistoryCalculator.evaluateAt(upToEnd, startMs - 1L).netCents
        } else {
            evaluateOpeningBaseline(upToEnd)
        }
        val delta = Math.subtractExact(endNet, startNet)
        val deltaPct = if (startNet > 0L) {
            round((delta.toDouble() * 1000.0) / startNet.toDouble()) / 10.0
        } else {
            null
        }
        return NetWorthRange(true, startNet, endNet, delta, deltaPct)
    }

    private data class NetWorthRange(
        val hasAssetSnapshots: Boolean,
        val startNetWorthCents: Long,
        val endNetWorthCents: Long,
        val netWorthDeltaCents: Long,
        val netWorthDeltaPct: Double?,
    )

    fun computeAnnualReview(
        year: Int,
        monthlyPoints: List<AnnualMonthPoint>,
        incomeCents: Long,
        expenseCents: Long,
        incomeCount: Int,
        expenseCount: Int,
        prevYearExpenseCents: Long,
        rawCategories: List<Triple<String, Long, Int>>,
        snapshots: List<AccountSnapshot>,
        runway: AssetRunway,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): AnnualFinancialReview {
        require(year in 2000..2100) { "请选择有效年份" }
        val yearStartMs = YearMonth.of(year, 1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val yearEndExclusiveMs = YearMonth.of(year + 1, 1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()

        val surplusCents = Math.subtractExact(incomeCents, expenseCents)
        val savingsRatePct = if (incomeCents > 0L) {
            round((surplusCents.toDouble() * 1000.0) / incomeCents.toDouble()) / 10.0
        } else {
            null
        }

        val normalizedMonths = (1..12).map { m ->
            monthlyPoints.firstOrNull { it.month == m } ?: AnnualMonthPoint(m, 0L, 0L)
        }
        val activeMonthsCount = normalizedMonths.count { it.expenseCents > 0L || it.incomeCents > 0L }
        val peakMonth = normalizedMonths
            .filter { it.expenseCents > 0L }
            .maxWithOrNull(compareBy<AnnualMonthPoint> { it.expenseCents }.thenBy { -it.month })
            ?.month

        val topCategories = rawCategories
            .filter { it.second > 0L }
            .sortedWith(compareByDescending<Triple<String, Long, Int>> { it.second }.thenByDescending { it.third }.thenBy { it.first })
            .take(5)
            .map { (name, amt, cnt) ->
                val share = if (expenseCents > 0L) {
                    round((amt.toDouble() * 1000.0) / expenseCents.toDouble()) / 10.0
                } else {
                    0.0
                }
                MonthlyCategoryShare(name = name, amountCents = amt, sharePct = share, count = cnt)
            }

        val netRange = evaluateNetWorthRange(snapshots, yearStartMs, yearEndExclusiveMs, nowMs)
        return AnnualFinancialReview(
            year = year,
            incomeCents = incomeCents,
            expenseCents = expenseCents,
            incomeCount = incomeCount,
            expenseCount = expenseCount,
            prevYearExpenseCents = prevYearExpenseCents,
            surplusCents = surplusCents,
            savingsRatePct = savingsRatePct,
            activeMonthsCount = activeMonthsCount,
            peakMonth = peakMonth,
            months = normalizedMonths,
            topCategories = topCategories,
            startNetWorthCents = netRange.startNetWorthCents,
            endNetWorthCents = netRange.endNetWorthCents,
            netWorthDeltaCents = netRange.netWorthDeltaCents,
            netWorthDeltaPct = netRange.netWorthDeltaPct,
            hasAssetSnapshots = netRange.hasAssetSnapshots,
            runway = runway,
        )
    }
}
