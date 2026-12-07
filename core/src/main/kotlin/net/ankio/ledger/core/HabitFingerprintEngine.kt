package net.ankio.ledger.core

import java.time.DayOfWeek
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

data class HabitFingerprintPresetFilter(
    val month: String,
    val direction: String = "EXPENSE",
    val dayPattern: String? = null,
    val timeWindow: String? = null,
    val maxAmountCents: Long? = null,
    val excludePaymentPlan: Boolean = false,
    val excludeReimbursed: Boolean = true,
    val excludeRigidMode: String = "NONE",
)

data class HabitFingerprintCard(
    val id: String,
    val kind: String, // LATE_NIGHT | LATTE_FACTOR | WEEKEND_RATIO
    val tone: String, // lavender | butter | sky
    val badge: String,
    val title: String,
    val summary: String,
    val metricLabel: String,
    val count: Int,
    val totalCents: Long,
    val askQuery: String,
    val presetFilter: HabitFingerprintPresetFilter,
    val score: Double,
    val recordIds: List<Long>,
)

/**
 * Computes gentle, objective, zero-guilt monthly habit fingerprints.
 * Shares exact predicate definitions with [AskLedgerEngine] so clicking any card
 * drills down into the exact matching bills without count/sum drift.
 */
object HabitFingerprintEngine {
    private val VALID_MONTH = Regex("""(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])""")
    private val TAKEOUT_HINTS = listOf("美团外卖", "饿了么", "淘宝闪购", "京东秒送", "外卖")
    private val SHOPPING_HINTS = listOf("淘宝", "天猫", "京东", "拼多多", "抖音", "小红书", "网购")

    fun analyze(
        monthBills: List<AskBillRecord>,
        month: String,
        nowMs: Long = System.currentTimeMillis(),
        zoneId: ZoneId = ZoneId.systemDefault(),
        brandOverrides: Map<String, BrandOverrideRule> = emptyMap(),
        payeeAliases: Map<String, String> = emptyMap(),
    ): List<HabitFingerprintCard> {
        val cleanMonth = month.trim()
        if (!VALID_MONTH.matches(cleanMonth)) return emptyList()

        val ym = YearMonth.parse(cleanMonth)
        val startMs = ym.atDay(1).atStartOfDay(zoneId).toInstant().toEpochMilli()
        val endMs = ym.plusMonths(1).atDay(1).atStartOfDay(zoneId).toInstant().toEpochMilli()

        val valid = monthBills.filter { bill ->
            bill.state == "POSTED" &&
                bill.direction == Direction.EXPENSE &&
                bill.netAmountCents > 0L &&
                bill.reimburseStatus != "REIMBURSED" &&
                bill.occurredAt in startMs until endMs
        }
        if (valid.isEmpty()) return emptyList()

        val candidates = mutableListOf<HabitFingerprintCard>()
        evaluateLateNight(valid, ym, zoneId)?.let(candidates::add)
        evaluateLatteFactor(valid, ym, brandOverrides, payeeAliases)?.let(candidates::add)
        evaluateWeekendRatio(valid, ym, nowMs, zoneId)?.let(candidates::add)

        return candidates
            .sortedByDescending { it.score }
            .take(3)
    }

    private fun evaluateLateNight(
        bills: List<AskBillRecord>,
        ym: YearMonth,
        zoneId: ZoneId,
    ): HabitFingerprintCard? {
        val nightBills = bills.filter { bill ->
            bill.origin != "payment-plan" && AskLedgerEngine.matchesLateNight(bill, zoneId)
        }
        if (nightBills.size < 3) return null

        val totalCents = nightBills.sumOf { it.netAmountCents }
        val sceneCounts = LinkedHashMap<String, Pair<Int, Long>>()
        for (bill in nightBills) {
            val scene = classifyNightScene(bill)
            val prev = sceneCounts[scene] ?: (0 to 0L)
            sceneCounts[scene] = (prev.first + 1) to (prev.second + bill.netAmountCents)
        }
        val topScenes = sceneCounts.entries
            .sortedWith(compareByDescending<Map.Entry<String, Pair<Int, Long>>> { it.value.first }.thenByDescending { it.value.second })
            .take(2)
            .map { it.key }

        val sceneText = when (topScenes.size) {
            0 -> "日常消费"
            1 -> topScenes[0]
            else -> "${topScenes[0]}与${topScenes[1]}"
        }

        val monthStr = ym.toString()
        val ids = nightBills.sortedByDescending { it.occurredAt }.map { it.id }
        return HabitFingerprintCard(
            id = "fp_late_night",
            kind = "LATE_NIGHT",
            tone = "lavender",
            badge = "夜间足迹",
            title = "深夜时段共有 ${nightBills.size} 笔消费",
            summary = "本月 22:00 后共有 ${nightBills.size} 笔夜间消费（¥${fmtYuan(totalCents)}），主要为${sceneText}。",
            metricLabel = "¥${fmtYuan(totalCents)}",
            count = nightBills.size,
            totalCents = totalCents,
            askQuery = "${ym.year}年${ym.monthValue}月深夜消费",
            presetFilter = HabitFingerprintPresetFilter(
                month = monthStr,
                direction = "EXPENSE",
                timeWindow = "LATE_NIGHT",
                excludePaymentPlan = true,
            ),
            score = 80.0 + nightBills.size * 3.0 + (totalCents / 2_000.0).coerceAtMost(25.0),
            recordIds = ids,
        )
    }

    private fun evaluateLatteFactor(
        bills: List<AskBillRecord>,
        ym: YearMonth,
        brandOverrides: Map<String, BrandOverrideRule>,
        payeeAliases: Map<String, String>,
    ): HabitFingerprintCard? {
        val smallBills = bills.filter { bill ->
            AskLedgerEngine.isLatteEligible(bill) && bill.netAmountCents in 1L..3_500L
        }
        if (smallBills.size < 10) return null

        val totalCents = smallBills.sumOf { it.netAmountCents }
        val byBrand = LinkedHashMap<String, Pair<Int, Long>>()
        for (bill in smallBills) {
            val resolved = MerchantBrandNormalizer.resolveBrand(bill.merchant, brandOverrides, payeeAliases).brandName
                .ifBlank { bill.category.ifBlank { "日常小店" } }
            val prev = byBrand[resolved] ?: (0 to 0L)
            byBrand[resolved] = (prev.first + 1) to (prev.second + bill.netAmountCents)
        }
        val topBrands = byBrand.entries
            .filter { it.value.first >= 2 }
            .sortedWith(compareByDescending<Map.Entry<String, Pair<Int, Long>>> { it.value.first }.thenByDescending { it.value.second })
            .take(2)
            .map { it.key }
            .ifEmpty {
                byBrand.entries
                    .sortedWith(compareByDescending<Map.Entry<String, Pair<Int, Long>>> { it.value.second }.thenByDescending { it.value.first })
                    .take(2)
                    .map { it.key }
            }

        val brandSuffix = if (topBrands.isNotEmpty()) "，常去 ${topBrands.joinToString("、")}" else ""
        val monthStr = ym.toString()
        val ids = smallBills.sortedByDescending { it.occurredAt }.map { it.id }

        return HabitFingerprintCard(
            id = "fp_latte_factor",
            kind = "LATTE_FACTOR",
            tone = "butter",
            badge = "日常小确幸",
            title = "¥35 以内小确幸共 ${smallBills.size} 笔",
            summary = "单笔 ¥35 以内的小确幸共 ${smallBills.size} 笔，悄悄攒出了 ¥${fmtYuan(totalCents)}$brandSuffix。",
            metricLabel = "¥${fmtYuan(totalCents)}",
            count = smallBills.size,
            totalCents = totalCents,
            askQuery = "${ym.year}年${ym.monthValue}月35元以内小额消费",
            presetFilter = HabitFingerprintPresetFilter(
                month = monthStr,
                direction = "EXPENSE",
                maxAmountCents = 3_500L,
                excludeRigidMode = AskRigidExclusionMode.LATTE_NON_COMMUTE.name,
            ),
            score = 76.0 + smallBills.size * 2.0 + (totalCents / 2_000.0).coerceAtMost(25.0),
            recordIds = ids,
        )
    }

    private fun evaluateWeekendRatio(
        bills: List<AskBillRecord>,
        ym: YearMonth,
        nowMs: Long,
        zoneId: ZoneId,
    ): HabitFingerprintCard? {
        val dailyBills = bills.filter { AskLedgerEngine.isDailyNonFixed(it) }
        if (dailyBills.size < 2) return null

        val weekendBills = mutableListOf<AskBillRecord>()
        val weekdayBills = mutableListOf<AskBillRecord>()
        var maxBillDay = 1
        for (bill in dailyBills) {
            val zdt = Instant.ofEpochMilli(bill.occurredAt).atZone(zoneId)
            if (zdt.dayOfMonth > maxBillDay) maxBillDay = zdt.dayOfMonth
            val dow = zdt.dayOfWeek
            if (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) {
                weekendBills.add(bill)
            } else {
                weekdayBills.add(bill)
            }
        }
        if (weekendBills.isEmpty() || weekdayBills.isEmpty()) return null

        val today = Instant.ofEpochMilli(nowMs).atZone(zoneId).toLocalDate()
        val currentYm = YearMonth.from(today)
        val effectiveDays = when {
            ym.isBefore(currentYm) -> ym.lengthOfMonth()
            ym == currentYm -> maxOf(today.dayOfMonth, maxBillDay).coerceIn(1, ym.lengthOfMonth())
            else -> maxBillDay.coerceIn(1, ym.lengthOfMonth())
        }

        var weekendDayCount = 0
        var weekdayDayCount = 0
        for (day in 1..effectiveDays) {
            val dow = ym.atDay(day).dayOfWeek
            if (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) weekendDayCount++ else weekdayDayCount++
        }
        if (weekendDayCount < 1 || weekdayDayCount < 1) return null

        val weekendSum = weekendBills.sumOf { it.netAmountCents }
        val weekdaySum = weekdayBills.sumOf { it.netAmountCents }
        if (weekendSum < 5_000L || weekdaySum <= 0L) return null

        val weekendDailyAvgDouble = weekendSum.toDouble() / weekendDayCount.toDouble()
        val weekdayDailyAvgDouble = weekdaySum.toDouble() / weekdayDayCount.toDouble()
        if (weekdayDailyAvgDouble <= 0.0 || weekendDailyAvgDouble < weekdayDailyAvgDouble * 1.6) return null

        val weekendDailyAvg = weekendDailyAvgDouble.roundToLong()
        val weekdayDailyAvg = weekdayDailyAvgDouble.roundToLong()
        val ratio = weekendDailyAvgDouble / weekdayDailyAvgDouble
        val ratioText = String.format(Locale.US, "%.1f", ratio)
        val monthStr = ym.toString()
        val ids = weekendBills.sortedByDescending { it.occurredAt }.map { it.id }

        return HabitFingerprintCard(
            id = "fp_weekend_ratio",
            kind = "WEEKEND_RATIO",
            tone = "sky",
            badge = "周末节律",
            title = "周末日均开销约为工作日 ${ratioText} 倍",
            summary = "剔除房租分期等固定项后，本月周末日均 ¥${fmtYuan(weekendDailyAvg)}（共 ${weekendBills.size} 笔 · ¥${fmtYuan(weekendSum)}），工作日日均 ¥${fmtYuan(weekdayDailyAvg)}，周末生活更有烟火气。",
            metricLabel = "${ratioText}×",
            count = weekendBills.size,
            totalCents = weekendSum,
            askQuery = "${ym.year}年${ym.monthValue}月周末日常开销",
            presetFilter = HabitFingerprintPresetFilter(
                month = monthStr,
                direction = "EXPENSE",
                dayPattern = AskDayPattern.WEEKEND.name,
                excludeRigidMode = AskRigidExclusionMode.FIXED_HOUSING_INSTALLMENT.name,
            ),
            score = 72.0 + (ratio.coerceAtMost(5.0) * 6.0),
            recordIds = ids,
        )
    }

    private fun classifyNightScene(bill: AskBillRecord): String {
        val text = "${bill.merchant} ${bill.note}".lowercase(Locale.ROOT)
        if (TAKEOUT_HINTS.any { text.contains(it) } ||
            (bill.category == "餐饮" && (bill.merchant.startsWith("美团") || bill.merchant.startsWith("饿了么")))
        ) {
            return "外卖"
        }
        if (bill.category == "购物" || SHOPPING_HINTS.any { text.contains(it) }) {
            return "网购"
        }
        return bill.category.trim().ifEmpty { "日常消费" }
    }

    private fun fmtYuan(cents: Long): String {
        val formatted = Money.format(abs(cents))
        return if (formatted.endsWith(".00")) formatted.dropLast(3) else formatted
    }
}
