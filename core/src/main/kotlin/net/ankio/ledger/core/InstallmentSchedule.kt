package net.ankio.ledger.core

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlin.math.roundToInt

/**
 * Pure integer-cents installment amortization and credit-card billing schedule calculators.
 */
data class InstallmentPlan(
    val recordUid: String,
    val bookUid: String? = null,
    val totalCents: Long,
    val periods: Int,
    val feePerPeriodCents: Long = 0L,
    val startMonth: String,
    val budgetAmortized: Boolean = true,
    val updatedAt: Long = 0L,
    val paidPeriods: Int = -1,
    val interestMode: String = NONE,
    val annualRateBps: Int = 0,
    val settled: Boolean = false,
    val settlementFeeCents: Long = 0L,
    val settledAt: Long = 0L,
) {
    init {
        require(recordUid.isNotBlank()) { "账单标识无效" }
        require(totalCents in 1..Money.MAX_CENTS) { "分期总金额无效" }
        require(periods in 2..60) { "分期期数须为 2 至 60 期" }
        require(feePerPeriodCents in 0..10_000_000L) { "每期手续费金额无效" }
        require(MONTH_REGEX.matches(startMonth)) { "起始月份格式须为 yyyy-MM" }
        require(paidPeriods in -1..60) { "已还期数无效" }
        require(paidPeriods < 0 || paidPeriods <= periods) { "已还期数不能超过分期期数" }
        require(interestMode in ANNUAL_MODES) { "利息模式无效" }
        require(annualRateBps in 0..10_000) { "年化利率无效" }
        require(settlementFeeCents in 0L..Money.MAX_CENTS) { "结清手续费无效" }
        require(if (settled) settledAt > 0L else settledAt == 0L) { "结清时间无效" }
    }

    val basePrincipalCents: Long
        get() = totalCents / periods

    val firstRemainderCents: Long
        get() = totalCents % periods

    fun principalForPeriod(periodIndex: Int): Long {
        require(periodIndex in 1..periods) { "期数索引越界：$periodIndex" }
        return if (periodIndex == 1) basePrincipalCents + firstRemainderCents else basePrincipalCents
    }

    fun paymentForPeriod(periodIndex: Int): Long =
        principalForPeriod(periodIndex) + feePerPeriodCents + interestForPeriod(periodIndex)

    /**
     * Year-rate interest for one period, computed on the principal still outstanding at that period's month
     * and rounded half-up to cents. Fee and no-interest modes return 0; legacy per-period fees stay in
     * [paymentForPeriod] regardless of [interestMode].
     */
    fun interestForPeriod(periodIndex: Int): Long {
        require(periodIndex in 1..periods) { "期数索引越界：$periodIndex" }
        if (interestMode != ANNUAL_RATE || annualRateBps <= 0 || settled) return 0L
        // Interest for a period accrues on the principal outstanding at its start, i.e. after the
        // preceding periods; manual progress moves the remaining balance, not this per-period amount.
        val principal = (totalCents - principalPaidFor(periodIndex - 1)).coerceAtLeast(0L)
        if (principal <= 0L) return 0L
        return BigDecimal.valueOf(principal)
            .multiply(BigDecimal.valueOf(annualRateBps.toLong()))
            .divide(BigDecimal.valueOf(10_000L * 12L), 0, RoundingMode.HALF_UP)
            .toLong()
    }

    fun periodIndexIn(targetMonth: String): Int? {
        val diff = monthDifference(startMonth, targetMonth)
        return if (diff in 0 until periods) diff + 1 else null
    }

    fun completedPeriods(asOfMonth: String): Int {
        val diff = monthDifference(startMonth, asOfMonth)
        return if (diff < 0) 0 else (diff + 1).coerceAtMost(periods)
    }

    /** Manual progress when recorded, otherwise the schedule-derived count capped at [periods]. */
    fun effectivePaidPeriods(asOfMonth: String): Int =
        if (paidPeriods >= 0) paidPeriods.coerceAtMost(periods) else completedPeriods(asOfMonth)

    fun remainingPrincipalCents(asOfMonth: String): Long {
        if (settled) return 0L
        return (totalCents - principalPaidFor(effectivePaidPeriods(asOfMonth))).coerceAtLeast(0L)
    }

    private fun principalPaidFor(periodsPaid: Int): Long =
        if (periodsPaid <= 0) 0L
        else (basePrincipalCents * periodsPaid + firstRemainderCents).coerceAtMost(totalCents)

    /** Amount to pay when settling early: outstanding principal plus the settlement fee. */
    fun settlementAmountCents(asOfMonth: String): Long =
        (remainingPrincipalCents(asOfMonth) + settlementFeeCents).coerceAtMost(Money.MAX_CENTS)

    fun budgetDeltaForMonth(
        targetMonth: String,
        recordOccurredMonth: String,
        netRecordExpenseCents: Long,
    ): Long {
        if (!budgetAmortized) return 0L
        val occurredContribution = if (targetMonth == recordOccurredMonth) netRecordExpenseCents.coerceAtLeast(0L) else 0L
        val amortizedContribution = periodIndexIn(targetMonth)?.let(::paymentForPeriod) ?: 0L
        return amortizedContribution - occurredContribution
    }

    companion object {
        const val NONE = "NONE"
        const val PERIOD_FEE = "PERIOD_FEE"
        const val ANNUAL_RATE = "ANNUAL_RATE"
        val ANNUAL_MODES = setOf(NONE, PERIOD_FEE, ANNUAL_RATE)
        private val MONTH_REGEX = Regex("(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])")

        fun isValidMonth(month: String): Boolean = MONTH_REGEX.matches(month)

        private fun monthDifference(startMonth: String, targetMonth: String): Int {
            require(MONTH_REGEX.matches(startMonth) && MONTH_REGEX.matches(targetMonth)) { "月份格式无效" }
            val startYear = startMonth.substring(0, 4).toInt()
            val startM = startMonth.substring(5, 7).toInt()
            val targetYear = targetMonth.substring(0, 4).toInt()
            val targetM = targetMonth.substring(5, 7).toInt()
            return (targetYear - startYear) * 12 + (targetM - startM)
        }
    }
}

data class CreditCardCycle(
    val accountUid: String,
    val statementDay: Int,
    val dueMode: String = MODE_FIXED_DAY,
    val dueDay: Int,
    val remindDaysBefore: Int = 3,
    val lastRemindedDue: String = "",
    val updatedAt: Long = 0L,
) {
    init {
        require(accountUid.isNotBlank()) { "账户标识无效" }
        require(statementDay in 1..28) { "账单日须为每月 1 至 28 日" }
        require(dueMode in setOf(MODE_FIXED_DAY, MODE_DAYS_AFTER)) { "还款日规则无效" }
        if (dueMode == MODE_FIXED_DAY) {
            require(dueDay in 1..28) { "固定还款日须为每月 1 至 28 日" }
        } else {
            require(dueDay in 1..30) { "账单日后天数须为 1 至 30 天" }
        }
        require(remindDaysBefore in setOf(0, 1, 3, 5)) { "提前提醒天数无效" }
    }

    companion object {
        const val MODE_FIXED_DAY = "FIXED_DAY"
        const val MODE_DAYS_AFTER = "DAYS_AFTER"
    }
}

object CreditCardSchedule {
    fun nextDueDate(cycle: CreditCardCycle, today: LocalDate): LocalDate = when (cycle.dueMode) {
        CreditCardCycle.MODE_FIXED_DAY -> {
            if (cycle.dueDay >= today.dayOfMonth) today.withDayOfMonth(cycle.dueDay)
            else today.plusMonths(1).withDayOfMonth(cycle.dueDay)
        }
        CreditCardCycle.MODE_DAYS_AFTER -> {
            val latestStatement = if (cycle.statementDay <= today.dayOfMonth) {
                today.withDayOfMonth(cycle.statementDay)
            } else {
                today.minusMonths(1).withDayOfMonth(cycle.statementDay)
            }
            val candidate = latestStatement.plusDays(cycle.dueDay.toLong())
            if (!candidate.isBefore(today)) candidate
            else latestStatement.plusMonths(1).plusDays(cycle.dueDay.toLong())
        }
        else -> throw IllegalArgumentException("还款日规则无效")
    }

    fun daysUntilDue(cycle: CreditCardCycle, today: LocalDate): Int =
        ChronoUnit.DAYS.between(today, nextDueDate(cycle, today)).toInt()

    fun statusLabel(cycle: CreditCardCycle, today: LocalDate): String {
        val days = daysUntilDue(cycle, today)
        return when {
            days == 0 -> "今日最后还款日"
            days == 1 -> "明日最后还款日"
            days <= 7 -> "距还款日 $days 天"
            cycle.dueMode == CreditCardCycle.MODE_FIXED_DAY -> "每月 ${cycle.dueDay} 日还款"
            else -> "账单日后 ${cycle.dueDay} 天还款"
        }
    }
}

data class CreditCardProfile(
    val accountUid: String,
    val creditLimitCents: Long = 0L,
    val statementDueCents: Long? = null,
    val statementPeriodKey: String = "",
    val annualFeeMode: String = ANNUAL_NONE,
    val annualFeeTarget: Int = 0,
    val annualFeeProgress: Int = 0,
    val annualFeeMonth: Int = 0,
    val annualFeeNote: String = "",
    val annualFeeCycleKey: String = "",
    val lastAnnualRemindedYear: Int = 0,
    val updatedAt: Long = 0L,
) {
    init {
        require(accountUid.isNotBlank()) { "账户标识无效" }
        require(creditLimitCents in 0L..Money.MAX_CENTS) { "授信额度超出有效范围" }
        require(statementDueCents == null || statementDueCents in 0L..Money.MAX_CENTS) { "本期已出账应还金额无效" }
        require(statementPeriodKey.isEmpty() || PERIOD_KEY_REGEX.matches(statementPeriodKey)) { "账期标识格式无效" }
        require(annualFeeMode in ANNUAL_MODES) { "免年费规则类型无效" }
        require(annualFeeTarget in 0..200) { "免年费达标次数须为 0 至 200" }
        require(annualFeeProgress in 0..999) { "已刷次数须为 0 至 999" }
        require(annualFeeMonth in 0..12) { "年费考核月份须为 0 至 12" }
        require(annualFeeNote.length <= 40) { "免年费备注最多 40 个字符" }
        require(annualFeeCycleKey.isEmpty() || PERIOD_KEY_REGEX.matches(annualFeeCycleKey)) { "年费周期标识格式无效" }
    }

    /**
     * Resolves statement-closing rollover and annual-fee assessment cycle rollover against [today]:
     * - Once [today] crosses into a newer statement period than [statementPeriodKey], previously unbilled
     *   balance automatically becomes billed due for the new cycle (clearing stale [statementDueCents]).
     * - Once [today] crosses past the annual-fee assessment month into the next cycle, [annualFeeProgress]
     *   automatically resets to 0 for the new assessment year.
     */
    fun resolveForDate(today: LocalDate, statementDay: Int?): CreditCardProfile {
        val activeStmtKey = currentStatementPeriodKey(statementDay, today)
        val stmtRolledOver = statementDueCents != null &&
            statementPeriodKey.isNotEmpty() &&
            statementPeriodKey < activeStmtKey

        val activeAnnualKey = currentAnnualFeeCycleKey(annualFeeMonth, today)
        val annualRolledOver = annualFeeMode == ANNUAL_SWIPE_COUNT &&
            annualFeeCycleKey.isNotEmpty() &&
            annualFeeCycleKey < activeAnnualKey

        if (!stmtRolledOver && !annualRolledOver) return this
        return copy(
            statementDueCents = if (stmtRolledOver) null else statementDueCents,
            statementPeriodKey = if (stmtRolledOver) "" else statementPeriodKey,
            annualFeeProgress = if (annualRolledOver) 0 else annualFeeProgress,
            annualFeeCycleKey = if (annualRolledOver) activeAnnualKey else annualFeeCycleKey,
        )
    }

    fun effectiveStatementDueCents(totalLiabilityCents: Long): Long {
        val cleanDebt = totalLiabilityCents.coerceAtLeast(0L)
        return statementDueCents?.coerceIn(0L, cleanDebt) ?: cleanDebt
    }

    fun unbilledCents(totalLiabilityCents: Long): Long {
        val cleanDebt = totalLiabilityCents.coerceAtLeast(0L)
        return (cleanDebt - effectiveStatementDueCents(cleanDebt)).coerceAtLeast(0L)
    }

    fun availableLimitCents(totalLiabilityCents: Long): Long? {
        if (creditLimitCents <= 0L) return null
        val cleanDebt = totalLiabilityCents.coerceAtLeast(0L)
        return (creditLimitCents - cleanDebt).coerceAtLeast(0L)
    }

    fun utilizationPercent(totalLiabilityCents: Long): Int? {
        if (creditLimitCents <= 0L) return null
        val cleanDebt = totalLiabilityCents.coerceAtLeast(0L)
        return ((cleanDebt * 100.0) / creditLimitCents).roundToInt().coerceIn(0, 999)
    }

    fun isAnnualFeeMet(): Boolean =
        annualFeeMode == ANNUAL_SWIPE_COUNT && annualFeeTarget > 0 && annualFeeProgress >= annualFeeTarget

    companion object {
        const val ANNUAL_NONE = "NONE"
        const val ANNUAL_SWIPE_COUNT = "SWIPE_COUNT"
        const val ANNUAL_POINTS_OR_DATE = "POINTS_OR_DATE"
        val ANNUAL_MODES = setOf(ANNUAL_NONE, ANNUAL_SWIPE_COUNT, ANNUAL_POINTS_OR_DATE)
        private val PERIOD_KEY_REGEX = Regex("(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])")

        fun currentStatementPeriodKey(statementDay: Int?, today: LocalDate): String {
            val ym = YearMonth.from(today)
            if (statementDay == null || statementDay !in 1..28) return ym.toString()
            return if (today.dayOfMonth >= statementDay) ym.toString() else ym.minusMonths(1).toString()
        }

        fun currentAnnualFeeCycleKey(annualFeeMonth: Int, today: LocalDate): String {
            val cleanMonth = if (annualFeeMonth in 1..12) annualFeeMonth else 12
            val targetYear = if (today.monthValue <= cleanMonth) today.year else today.year + 1
            return "%04d-%02d".format(targetYear, cleanMonth)
        }
    }
}
