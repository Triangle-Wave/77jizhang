package net.ankio.ledger.core

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.roundToLong

/**
 * Pure integer-cents personal finance calculators for:
 * 1. Bill splitting (合并付款一键拆单)
 * 2. Monthly cashflow calendar & heatmap (月度收支日历与未来扣款热力图)
 * 3. Durable gear cost-per-use tracking (大件装备库与日均/单次使用回本追踪)
 * 4. IOU & gift social ledger (亲友借垫款与人情份子钱往来簿)
 * 5. Dynamic Safe-to-Spend daily allowance (今日安全可花额度)
 */
object BillSplitPlanner {
    const val MIN_LINES = 2
    const val MAX_LINES = 12

    data class SplitDraftLine(
        val category: String,
        val amountCents: Long,
        val merchant: String = "",
        val note: String = "",
        val reimbursePending: Boolean = false,
        val excludeFromBudget: Boolean = false,
    )

    data class ValidatedSplitLine(
        val index: Int,
        val category: String,
        val amountCents: Long,
        val merchant: String,
        val note: String,
        val reimbursePending: Boolean,
        val excludeFromBudget: Boolean,
    )

    fun evenSplit(totalCents: Long, parts: Int): List<Long> {
        require(totalCents in MIN_LINES.toLong()..Money.MAX_CENTS) { "该账单金额过小，无法拆分" }
        require(parts in MIN_LINES..MAX_LINES) { "拆单笔数须在 $MIN_LINES 至 $MAX_LINES 笔之间" }
        require(totalCents >= parts) { "原账单金额不足以拆分为 $parts 笔" }
        val base = totalCents / parts
        val rem = (totalCents % parts).toInt()
        return List(parts) { idx -> if (idx < rem) base + 1L else base }
    }

    fun validate(
        parentAmountCents: Long,
        parentMerchant: String,
        lines: List<SplitDraftLine>,
    ): List<ValidatedSplitLine> {
        require(parentAmountCents in MIN_LINES.toLong()..Money.MAX_CENTS) { "原账单金额不支持拆分" }
        require(lines.size in MIN_LINES..MAX_LINES) { "拆单明细须为 $MIN_LINES 至 $MAX_LINES 笔" }

        val cleanParentMerchant = parentMerchant.trim().take(80)
        var sum = 0L
        val out = lines.mapIndexed { idx, raw ->
            val cat = raw.category.trim().take(24)
            require(cat.isNotBlank()) { "第 ${idx + 1} 笔拆单请选择分类" }
            require(raw.amountCents in 1L..Money.MAX_CENTS) { "第 ${idx + 1} 笔拆单金额须大于 0" }
            sum = Math.addExact(sum, raw.amountCents)
            val merch = raw.merchant.trim().take(80).ifBlank { cleanParentMerchant }
            require(merch.isNotBlank()) { "第 ${idx + 1} 笔拆单商户不能为空" }
            val cleanNote = raw.note.trim().take(500)
            ValidatedSplitLine(
                index = idx + 1,
                category = cat,
                amountCents = raw.amountCents,
                merchant = merch,
                note = cleanNote,
                reimbursePending = raw.reimbursePending,
                excludeFromBudget = raw.excludeFromBudget,
            )
        }

        if (sum != parentAmountCents) {
            val diff = sum - parentAmountCents
            val diffSign = if (diff > 0) "超出 ¥${Money.format(diff)}" else "还差 ¥${Money.format(abs(diff))}"
            throw IllegalArgumentException(
                "拆分明细合计 ¥${Money.format(sum)} 与原账单实付 ¥${Money.format(parentAmountCents)} 不一致（$diffSign）",
            )
        }
        return out
    }
}

data class ScheduledCashflowEvent(
    val dayOfMonth: Int,
    val title: String,
    val amountCents: Long,
    val direction: Direction = Direction.EXPENSE,
    val kind: String = "PLAN", // PLAN | CREDIT_DUE | INSTALLMENT
)

data class CalendarDayCell(
    val day: Int,
    val date: String,
    val dayOfWeek: Int, // 1 = Mon .. 7 = Sun
    val expenseCents: Long,
    val incomeCents: Long,
    val netCents: Long,
    val recordCount: Int,
    val heatLevel: Int, // 0..4
    val isZeroSpendDay: Boolean,
    val isToday: Boolean,
    val isFuture: Boolean,
    val scheduledExpenseCents: Long,
    val scheduledIncomeCents: Long,
    val scheduledEvents: List<ScheduledCashflowEvent>,
)

data class CalendarMonthSummary(
    val month: String,
    val mondayFirstOffset: Int, // 0..6 empty leading cells
    val daysInMonth: Int,
    val totalExpenseCents: Long,
    val totalIncomeCents: Long,
    val zeroSpendDays: Int,
    val elapsedDays: Int,
    val peakDay: Int?,
    val peakExpenseCents: Long,
    val upcomingScheduledExpenseCents: Long,
    val upcomingScheduledIncomeCents: Long,
    val upcomingEventCount: Int,
    val cells: List<CalendarDayCell>,
)

object MonthlyCashflowCalendar {
    fun build(
        yearMonth: YearMonth,
        today: LocalDate,
        dailyExpenses: Map<Int, Long>,
        dailyIncomes: Map<Int, Long>,
        dailyCounts: Map<Int, Int>,
        scheduledEvents: List<ScheduledCashflowEvent> = emptyList(),
    ): CalendarMonthSummary {
        val daysInMonth = yearMonth.lengthOfMonth()
        val firstDay = yearMonth.atDay(1)
        val mondayFirstOffset = firstDay.dayOfWeek.value - 1 // MONDAY(1)->0 .. SUNDAY(7)->6
        val currentYm = YearMonth.from(today)

        val nonZeroSpends = (1..daysInMonth)
            .mapNotNull { d -> dailyExpenses[d]?.takeIf { it > 0L } }
            .sorted()

        // Use P85 anchor so a single outlier (e.g. rent) doesn't wash out everyday heatmap contrast.
        val anchorSpend = if (nonZeroSpends.isEmpty()) {
            0L
        } else {
            val idx = ((nonZeroSpends.size - 1) * 0.85).toInt().coerceIn(0, nonZeroSpends.lastIndex)
            nonZeroSpends[idx].coerceAtLeast(100L)
        }

        val eventsByDay = scheduledEvents
            .filter { it.dayOfMonth in 1..daysInMonth && it.amountCents >= 0L }
            .groupBy { it.dayOfMonth }

        var totalExpense = 0L
        var totalIncome = 0L
        var zeroSpendDays = 0
        var elapsedDays = 0
        var peakDay: Int? = null
        var peakExpense = 0L
        var upcomingExpense = 0L
        var upcomingIncome = 0L
        var upcomingCount = 0

        val cells = (1..daysInMonth).map { day ->
            val dateObj = yearMonth.atDay(day)
            val isToday = dateObj == today
            val isFuture = dateObj.isAfter(today)
            val isElapsed = !isFuture && !yearMonth.isAfter(currentYm)

            val exp = (dailyExpenses[day] ?: 0L).coerceAtLeast(0L)
            val inc = (dailyIncomes[day] ?: 0L).coerceAtLeast(0L)
            val cnt = (dailyCounts[day] ?: 0).coerceAtLeast(0)
            totalExpense = Math.addExact(totalExpense, exp)
            totalIncome = Math.addExact(totalIncome, inc)

            if (exp > peakExpense) {
                peakExpense = exp
                peakDay = day
            }
            val zeroSpend = isElapsed && exp == 0L
            if (isElapsed) {
                elapsedDays += 1
                if (zeroSpend) zeroSpendDays += 1
            }

            val dayEvents = eventsByDay[day].orEmpty()
            val schedExp = dayEvents.filter { it.direction == Direction.EXPENSE }.fold(0L) { acc, e -> Math.addExact(acc, e.amountCents) }
            val schedInc = dayEvents.filter { it.direction == Direction.INCOME }.fold(0L) { acc, e -> Math.addExact(acc, e.amountCents) }
            if (!dateObj.isBefore(today)) {
                upcomingExpense = Math.addExact(upcomingExpense, schedExp)
                upcomingIncome = Math.addExact(upcomingIncome, schedInc)
                upcomingCount += dayEvents.size
            }

            val heatLevel = when {
                exp <= 0L || anchorSpend <= 0L -> 0
                exp * 4L <= anchorSpend -> 1
                exp * 2L <= anchorSpend -> 2
                exp < anchorSpend -> 3
                else -> 4
            }

            CalendarDayCell(
                day = day,
                date = dateObj.toString(),
                dayOfWeek = dateObj.dayOfWeek.value,
                expenseCents = exp,
                incomeCents = inc,
                netCents = inc - exp,
                recordCount = cnt,
                heatLevel = heatLevel,
                isZeroSpendDay = zeroSpend,
                isToday = isToday,
                isFuture = isFuture,
                scheduledExpenseCents = schedExp,
                scheduledIncomeCents = schedInc,
                scheduledEvents = dayEvents,
            )
        }

        return CalendarMonthSummary(
            month = yearMonth.toString(),
            mondayFirstOffset = mondayFirstOffset,
            daysInMonth = daysInMonth,
            totalExpenseCents = totalExpense,
            totalIncomeCents = totalIncome,
            zeroSpendDays = zeroSpendDays,
            elapsedDays = elapsedDays,
            peakDay = peakDay,
            peakExpenseCents = peakExpense,
            upcomingScheduledExpenseCents = upcomingExpense,
            upcomingScheduledIncomeCents = upcomingIncome,
            upcomingEventCount = upcomingCount,
            cells = cells,
        )
    }
}

enum class GearMode { DAILY, PER_USE }
enum class GearStatus { ACTIVE, RETIRED }

data class GearValuation(
    val netCostCents: Long,
    val recoupSurplusCents: Long,
    val holdingDays: Long,
    val useCount: Int,
    val dailyCostCents: Long,
    val perUseCostCents: Long?,
    val primaryUnitCostCents: Long,
    val unitSuffix: String,
    val targetProgressPct: Int?,
    val isPaidOffTarget: Boolean,
)

object GearCostCalculator {
    fun evaluate(
        purchaseCents: Long,
        resaleCents: Long = 0L,
        purchasedDate: LocalDate,
        today: LocalDate,
        mode: GearMode = GearMode.DAILY,
        useCount: Int = 0,
        targetUnitCents: Long? = null,
        status: GearStatus = GearStatus.ACTIVE,
        retiredDate: LocalDate? = null,
    ): GearValuation {
        require(purchaseCents in 1L..Money.MAX_CENTS) { "购入金额须大于 0" }
        require(resaleCents in 0L..Money.MAX_CENTS) { "二手回血金额无效" }
        require(useCount in 0..1_000_000) { "使用次数超出有效范围" }

        val effectiveEnd = when {
            status == GearStatus.RETIRED && retiredDate != null && !retiredDate.isBefore(purchasedDate) -> retiredDate
            today.isBefore(purchasedDate) -> purchasedDate
            else -> today
        }
        val holdingDays = (ChronoUnit.DAYS.between(purchasedDate, effectiveEnd) + 1L).coerceAtLeast(1L)
        val netCost = (purchaseCents - resaleCents).coerceAtLeast(0L)
        val surplus = (resaleCents - purchaseCents).coerceAtLeast(0L)

        val dailyCents = ((netCost.toDouble()) / holdingDays.toDouble()).roundToLong()
        val perUseCents = if (useCount > 0) {
            ((netCost.toDouble()) / useCount.toDouble()).roundToLong()
        } else {
            null
        }

        val primaryUnit = if (mode == GearMode.PER_USE) {
            perUseCents ?: netCost
        } else {
            dailyCents
        }
        val suffix = if (mode == GearMode.PER_USE) "/次" else "/天"

        val cleanTarget = targetUnitCents?.takeIf { it > 0L }
        val isPaidOff = cleanTarget != null && (netCost == 0L || (mode == GearMode.DAILY && primaryUnit <= cleanTarget) || (mode == GearMode.PER_USE && useCount > 0 && primaryUnit <= cleanTarget))
        val progressPct = when {
            cleanTarget == null -> null
            netCost == 0L -> 100
            mode == GearMode.PER_USE && useCount == 0 -> 0
            primaryUnit <= cleanTarget -> 100
            else -> ((cleanTarget.toDouble() / primaryUnit.toDouble()) * 100.0).roundToLong().toInt().coerceIn(1, 99)
        }

        return GearValuation(
            netCostCents = netCost,
            recoupSurplusCents = surplus,
            holdingDays = holdingDays,
            useCount = useCount,
            dailyCostCents = dailyCents,
            perUseCostCents = perUseCents,
            primaryUnitCostCents = primaryUnit,
            unitSuffix = suffix,
            targetProgressPct = progressPct,
            isPaidOffTarget = isPaidOff,
        )
    }
}

enum class IouKind { LENT, BORROWED }
enum class GiftDirection { SENT, RECEIVED }

data class GiftContactSummary(
    val contactName: String,
    val sentTotalCents: Long,
    val receivedTotalCents: Long,
    val netBalanceCents: Long, // sent - received (>0 means net given out, <0 means net received)
    val eventCount: Int,
    val lastDate: String,
)

object SocialLedgerCalculator {
    data class GiftEntryRow(
        val contactName: String,
        val direction: GiftDirection,
        val amountCents: Long,
        val occurredDate: String,
    )

    fun remainingIouCents(principalCents: Long, repaidCents: Long): Long {
        require(principalCents in 1L..Money.MAX_CENTS) { "往来本金须大于 0" }
        require(repaidCents in 0L..principalCents) { "已结清金额不能超过本金" }
        return principalCents - repaidCents
    }

    fun summarizeGiftsByContact(entries: List<GiftEntryRow>): List<GiftContactSummary> {
        if (entries.isEmpty()) return emptyList()
        return entries
            .groupBy { it.contactName.trim() }
            .filterKeys { it.isNotEmpty() }
            .map { (name, rows) ->
                var sent = 0L
                var received = 0L
                var lastDate = ""
                for (r in rows) {
                    if (r.direction == GiftDirection.SENT) {
                        sent = Math.addExact(sent, r.amountCents)
                    } else {
                        received = Math.addExact(received, r.amountCents)
                    }
                    if (r.occurredDate > lastDate) lastDate = r.occurredDate
                }
                GiftContactSummary(
                    contactName = name,
                    sentTotalCents = sent,
                    receivedTotalCents = received,
                    netBalanceCents = sent - received,
                    eventCount = rows.size,
                    lastDate = lastDate,
                )
            }
            .sortedWith(
                compareByDescending<GiftContactSummary> { it.lastDate }
                    .thenByDescending { abs(it.netBalanceCents) }
                    .thenBy { it.contactName },
            )
    }
}

enum class SafeSpendState {
    NO_BUDGET,
    COMFORTABLE,
    TIGHT,
    TODAY_OVER,
    MONTH_EXHAUSTED,
}

data class SafeToSpendSnapshot(
    val configured: Boolean,
    val state: SafeSpendState,
    val monthBudgetCents: Long,
    val spentBeforeTodayCents: Long,
    val todaySpentCents: Long,
    val unpaidFixedExpenseCents: Long,
    val remainingPoolAfterFixedCents: Long,
    val remainingDaysIncludingToday: Int,
    val todayAllowanceCents: Long,
    val todayRemainingCents: Long,
    val tomorrowProjectedAllowanceCents: Long,
)

object SafeToSpendCalculator {
    fun evaluate(
        monthBudgetCents: Long?,
        spentBeforeTodayCents: Long,
        todaySpentCents: Long,
        unpaidFixedExpenseCents: Long,
        todayDayOfMonth: Int,
        daysInMonth: Int,
    ): SafeToSpendSnapshot {
        val cleanBefore = spentBeforeTodayCents.coerceAtLeast(0L)
        val cleanToday = todaySpentCents.coerceAtLeast(0L)
        val cleanFixed = unpaidFixedExpenseCents.coerceAtLeast(0L)
        val safeDaysInMonth = daysInMonth.coerceIn(28, 31)
        val safeToday = todayDayOfMonth.coerceIn(1, safeDaysInMonth)
        val remDays = (safeDaysInMonth - safeToday + 1).coerceAtLeast(1)

        if (monthBudgetCents == null || monthBudgetCents <= 0L) {
            return SafeToSpendSnapshot(
                configured = false,
                state = SafeSpendState.NO_BUDGET,
                monthBudgetCents = 0L,
                spentBeforeTodayCents = cleanBefore,
                todaySpentCents = cleanToday,
                unpaidFixedExpenseCents = cleanFixed,
                remainingPoolAfterFixedCents = 0L,
                remainingDaysIncludingToday = remDays,
                todayAllowanceCents = 0L,
                todayRemainingCents = 0L,
                tomorrowProjectedAllowanceCents = 0L,
            )
        }

        val poolBeforeToday = monthBudgetCents - cleanBefore - cleanFixed
        val poolAfterToday = poolBeforeToday - cleanToday
        val todayAllowance = if (poolBeforeToday > 0L) poolBeforeToday / remDays else 0L
        val todayRemaining = todayAllowance - cleanToday
        val nextDays = (remDays - 1).coerceAtLeast(1)
        val tomorrowAllowance = if (poolAfterToday > 0L) poolAfterToday / nextDays else 0L

        val state = when {
            poolAfterToday <= 0L && poolBeforeToday <= 0L -> SafeSpendState.MONTH_EXHAUSTED
            poolAfterToday <= 0L -> SafeSpendState.MONTH_EXHAUSTED
            todayRemaining < 0L -> SafeSpendState.TODAY_OVER
            todayAllowance > 0L && todayRemaining * 100L < todayAllowance * 30L -> SafeSpendState.TIGHT
            else -> SafeSpendState.COMFORTABLE
        }

        return SafeToSpendSnapshot(
            configured = true,
            state = state,
            monthBudgetCents = monthBudgetCents,
            spentBeforeTodayCents = cleanBefore,
            todaySpentCents = cleanToday,
            unpaidFixedExpenseCents = cleanFixed,
            remainingPoolAfterFixedCents = poolAfterToday,
            remainingDaysIncludingToday = remDays,
            todayAllowanceCents = todayAllowance,
            todayRemainingCents = todayRemaining,
            tomorrowProjectedAllowanceCents = tomorrowAllowance,
        )
    }
}
