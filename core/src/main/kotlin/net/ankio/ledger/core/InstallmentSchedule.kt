package net.ankio.ledger.core

import java.time.LocalDate
import java.time.temporal.ChronoUnit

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
) {
    init {
        require(recordUid.isNotBlank()) { "账单标识无效" }
        require(totalCents in 1..Money.MAX_CENTS) { "分期总金额无效" }
        require(periods in 2..60) { "分期期数须为 2 至 60 期" }
        require(feePerPeriodCents in 0..10_000_000L) { "每期手续费金额无效" }
        require(MONTH_REGEX.matches(startMonth)) { "起始月份格式须为 yyyy-MM" }
    }

    val basePrincipalCents: Long
        get() = totalCents / periods

    val firstRemainderCents: Long
        get() = totalCents % periods

    fun principalForPeriod(periodIndex: Int): Long {
        require(periodIndex in 1..periods) { "期数索引越界：$periodIndex" }
        return if (periodIndex == 1) basePrincipalCents + firstRemainderCents else basePrincipalCents
    }

    fun paymentForPeriod(periodIndex: Int): Long = principalForPeriod(periodIndex) + feePerPeriodCents

    fun periodIndexIn(targetMonth: String): Int? {
        val diff = monthDifference(startMonth, targetMonth)
        return if (diff in 0 until periods) diff + 1 else null
    }

    fun completedPeriods(asOfMonth: String): Int {
        val diff = monthDifference(startMonth, asOfMonth)
        return if (diff < 0) 0 else (diff + 1).coerceAtMost(periods)
    }

    fun remainingPrincipalCents(asOfMonth: String): Long {
        val done = completedPeriods(asOfMonth)
        if (done <= 0) return totalCents
        val paidPrincipal = basePrincipalCents * done + firstRemainderCents
        return (totalCents - paidPrincipal).coerceAtLeast(0L)
    }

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
