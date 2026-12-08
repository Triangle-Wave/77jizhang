package net.ankio.ledger.core

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

enum class OverdueState { SETTLED, PAID_OFF, DUE_SOON, OVERDUE, NONE }

data class InstallmentOverdueResult(
    val state: OverdueState,
    val overdueDays: Int = 0,
    val dueDate: LocalDate? = null,
    val missedPeriods: Int = 0,
)

/**
 * Derives overdue state from the repayment schedule. Without a linked credit cycle there is no
 * repayment-day evidence, so the result never reports [OverdueState.OVERDUE].
 */
object InstallmentOverdue {
    const val DUE_SOON_DAYS = 3

    fun derive(
        plan: InstallmentPlan,
        cycle: CreditCardCycle?,
        paidPeriods: Int,
        today: LocalDate,
    ): InstallmentOverdueResult {
        val paid = paidPeriods.coerceIn(0, plan.periods)
        if (plan.settled) return InstallmentOverdueResult(OverdueState.SETTLED)
        if (paid >= plan.periods) return InstallmentOverdueResult(OverdueState.PAID_OFF)
        val month = YearMonth.from(today)
        val monthKey = month.toString()
        val startMonth = YearMonth.parse(plan.startMonth)
        val endMonth = startMonth.plusMonths(plan.periods - 1L)
        val currentPeriod = plan.periodIndexIn(monthKey)
        if (cycle == null) {
            if (currentPeriod == null) return InstallmentOverdueResult(OverdueState.NONE)
            if (paid >= currentPeriod) return InstallmentOverdueResult(OverdueState.NONE)
            val monthEnd = month.atEndOfMonth()
            val daysLeft = ChronoUnit.DAYS.between(today, monthEnd).toInt()
            return if (daysLeft <= DUE_SOON_DAYS) {
                InstallmentOverdueResult(OverdueState.DUE_SOON, dueDate = monthEnd)
            } else {
                InstallmentOverdueResult(OverdueState.NONE, dueDate = monthEnd)
            }
        }
        val dueDate = CreditCardSchedule.nextDueDate(cycle, today)
        val overdueDays = ChronoUnit.DAYS.between(dueDate, today).coerceAtLeast(0L).toInt()
        val missed = when {
            currentPeriod != null -> (currentPeriod - 1 - paid).coerceAtLeast(0)
            month.isAfter(endMonth) -> (plan.periods - paid).coerceAtLeast(0)
            else -> 0
        }
        val daysUntilDue = ChronoUnit.DAYS.between(today, dueDate).toInt()
        return when {
            overdueDays > 0 || missed > 0 ->
                InstallmentOverdueResult(OverdueState.OVERDUE, overdueDays, dueDate, missed)
            daysUntilDue <= DUE_SOON_DAYS ->
                InstallmentOverdueResult(OverdueState.DUE_SOON, 0, dueDate, 0)
            else -> InstallmentOverdueResult(OverdueState.NONE, 0, dueDate, 0)
        }
    }
}
