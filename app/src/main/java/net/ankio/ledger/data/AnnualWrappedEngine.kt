package net.ankio.ledger.data

import net.ankio.ledger.core.Direction
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.round

/**
 * Pure local multi-platform Annual Wrapped story computation engine.
 * Combines WeChat, Alipay, UnionPay/JD/Meituan/PDD and manual/imported records across books.
 */
internal object AnnualWrappedEngine {
    private val timeFmt = DateTimeFormatter.ofPattern("HH:mm", Locale.US)

    private data class MomentCandidate(
        val occurredAt: Long,
        val minuteOfDay: Int,
        val dateText: String,
        val timeText: String,
        val merchant: String,
        val category: String,
        val amountCents: Long,
    ) {
        fun toJson(): JSONObject = JSONObject()
            .put("occurredAt", occurredAt)
            .put("dateText", dateText)
            .put("timeText", timeText)
            .put("merchant", merchant)
            .put("category", category)
            .put("amountCents", amountCents)
    }

    private data class MerchantAgg(
        var displayName: String,
        var count: Int = 0,
        var amountCents: Long = 0L,
    )

    private data class CategoryAgg(
        var count: Int = 0,
        var amountCents: Long = 0L,
    )

    fun compute(
        store: LedgerStore,
        year: Int,
        allBooks: Boolean = true,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        require(year in 2000..2100) { "请选择有效年份" }
        val db = store.readableDatabase
        val currentYear = Instant.ofEpochMilli(nowMs).atZone(zone).year
        val cleanActiveBook = store.normalizeBookUid(store.activeBookUid())

        val availableYears = discoverAvailableYears(db, currentYear, year, zone)

        val yearStart = LocalDate.of(year, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli()
        val yearEnd = LocalDate.of(year + 1, 1, 1).atStartOfDay(zone).toInstant().toEpochMilli()

        val whereBook = if (allBooks) "" else " AND COALESCE(r.book_uid, '') = ?"
        val args = if (allBooks) {
            arrayOf(yearStart.toString(), yearEnd.toString())
        } else {
            arrayOf(yearStart.toString(), yearEnd.toString(), cleanActiveBook.orEmpty())
        }

        var expenseCents = 0L
        var incomeCents = 0L
        var expenseCount = 0
        var incomeCount = 0

        var wechatCount = 0
        var alipayCount = 0
        var unionpayOtherCount = 0
        var manualImportCount = 0
        var autoCaptureCount = 0

        val monthlyExpense = LongArray(12)
        val monthlyIncome = LongArray(12)
        val dayCounts = HashMap<LocalDate, Int>()
        val dayExpenseCents = HashMap<LocalDate, Long>()
        val expenseDates = HashSet<LocalDate>()

        val merchantMap = LinkedHashMap<String, MerchantAgg>()
        val categoryMap = LinkedHashMap<String, CategoryAgg>()

        var earliestMorning: MomentCandidate? = null
        var latestNight: MomentCandidate? = null
        var maxSingleExpense: MomentCandidate? = null

        db.rawQuery(
            """SELECT r.amount, r.direction, r.merchant, r.category, r.occurred_at, r.source, r.origin, COALESCE(r.source_type, '')
               FROM records r
               WHERE r.state = 'POSTED' AND r.amount > 0
                 AND r.occurred_at >= ? AND r.occurred_at < ?
                 AND NOT (r.direction = 'EXPENSE' AND COALESCE(r.reimburse_status, 'NONE') = 'REIMBURSED')
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
                 $whereBook
               ORDER BY r.occurred_at ASC, r.id ASC""",
            args,
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val amount = cursor.getLong(0)
                val dir = cursor.getString(1) ?: Direction.EXPENSE.name
                val merchant = cursor.getString(2).trim().ifEmpty { "日常消费" }
                val category = cursor.getString(3).trim().ifEmpty { "其他" }
                val occurredAt = cursor.getLong(4)
                val source = cursor.getString(5) ?: "MANUAL"
                val origin = cursor.getString(6) ?: ""
                val sourceType = cursor.getString(7) ?: ""

                val zdt = Instant.ofEpochMilli(occurredAt).atZone(zone)
                val localDate = zdt.toLocalDate()
                val mIdx = zdt.monthValue - 1

                val platform = classifyPlatform(source, origin, sourceType)
                when (platform) {
                    "wechat" -> wechatCount++
                    "alipay" -> alipayCount++
                    "unionpay_other" -> unionpayOtherCount++
                    else -> manualImportCount++
                }
                if ((source == "OCR" && origin.startsWith("payment_auto:")) || source == "SMS" || source == "NOTIFICATION") {
                    autoCaptureCount++
                }

                if (dir == Direction.INCOME.name) {
                    incomeCents = safeAdd(incomeCents, amount)
                    incomeCount++
                    monthlyIncome[mIdx] = safeAdd(monthlyIncome[mIdx], amount)
                    continue
                }

                expenseCents = safeAdd(expenseCents, amount)
                expenseCount++
                monthlyExpense[mIdx] = safeAdd(monthlyExpense[mIdx], amount)
                expenseDates.add(localDate)
                dayCounts[localDate] = (dayCounts[localDate] ?: 0) + 1
                dayExpenseCents[localDate] = safeAdd(dayExpenseCents[localDate] ?: 0L, amount)

                val mKey = merchant.lowercase(Locale.ROOT)
                val mAgg = merchantMap.getOrPut(mKey) { MerchantAgg(displayName = merchant) }
                mAgg.count++
                mAgg.amountCents = safeAdd(mAgg.amountCents, amount)

                val cAgg = categoryMap.getOrPut(category) { CategoryAgg() }
                cAgg.count++
                cAgg.amountCents = safeAdd(cAgg.amountCents, amount)

                val minuteOfDay = zdt.hour * 60 + zdt.minute
                val dateText = "${zdt.monthValue}月${zdt.dayOfMonth}日"
                val timeText = timeFmt.format(zdt)
                val candidate = MomentCandidate(
                    occurredAt = occurredAt,
                    minuteOfDay = minuteOfDay,
                    dateText = dateText,
                    timeText = timeText,
                    merchant = merchant,
                    category = category,
                    amountCents = amount,
                )

                if (maxSingleExpense == null || amount > maxSingleExpense!!.amountCents) {
                    maxSingleExpense = candidate
                }
                if (zdt.hour in 4..8) {
                    if (earliestMorning == null || minuteOfDay < earliestMorning!!.minuteOfDay) {
                        earliestMorning = candidate
                    }
                }
                if (zdt.hour >= 22 || zdt.hour <= 3) {
                    val nightRank = if (zdt.hour >= 22) minuteOfDay else minuteOfDay + 24 * 60
                    val prevRank = earliestNightRank(latestNight)
                    if (latestNight == null || nightRank > prevRank) {
                        latestNight = candidate
                    }
                }
            }
        }

        val totalCount = expenseCount + incomeCount
        val hasRecords = totalCount > 0
        val surplusCents = incomeCents - expenseCents
        val savingsRatePct = if (incomeCents > 0L) {
            round((surplusCents.toDouble() * 1000.0) / incomeCents.toDouble()) / 10.0
        } else {
            null
        }

        val platformsJson = JSONArray().apply {
            val entries = listOf(
                Triple("wechat", "微信支付", wechatCount),
                Triple("alipay", "支付宝", alipayCount),
                Triple("unionpay_other", "云闪付 / 电商平台", unionpayOtherCount),
                Triple("manual_import", "手动与导入", manualImportCount),
            )
            for ((key, label, count) in entries) {
                val pct = if (totalCount > 0) round((count.toDouble() * 1000.0) / totalCount.toDouble()) / 10.0 else 0.0
                put(
                    JSONObject()
                        .put("key", key)
                        .put("label", label)
                        .put("count", count)
                        .put("sharePct", pct),
                )
            }
        }
        val autoCapturePct = if (totalCount > 0) {
            round((autoCaptureCount.toDouble() * 1000.0) / totalCount.toDouble()) / 10.0
        } else {
            0.0
        }

        val todayDate = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val elapsedDays = when {
            year < todayDate.year -> LocalDate.of(year, 12, 31).dayOfYear
            year == todayDate.year -> todayDate.dayOfYear
            else -> 0
        }
        val zeroSpendDays = (elapsedDays - expenseDates.count {
            it.year == year && (year != todayDate.year || !it.isAfter(todayDate))
        }).coerceAtLeast(0)

        val busiestDate = dayCounts.entries.maxWithOrNull(
            compareBy<Map.Entry<LocalDate, Int>> { it.value }
                .thenBy { dayExpenseCents[it.key] ?: 0L },
        )?.key
        val busiestDayJson = busiestDate?.let { d ->
            JSONObject()
                .put("date", d.toString())
                .put("dateText", "${d.monthValue}月${d.dayOfMonth}日")
                .put("count", dayCounts[d] ?: 0)
                .put("expenseCents", dayExpenseCents[d] ?: 0L)
        } ?: JSONObject.NULL

        val activeExpenseMonths = (1..12).filter { monthlyExpense[it - 1] > 0L }
        val peakMonth = activeExpenseMonths.maxByOrNull { monthlyExpense[it - 1] }
        val frugalMonth = activeExpenseMonths.minByOrNull { monthlyExpense[it - 1] }

        val topMerchants = merchantMap.values
            .sortedWith(compareByDescending<MerchantAgg> { it.count }.thenByDescending { it.amountCents }.thenBy { it.displayName })
            .take(5)
        val topMerchantsJson = JSONArray().apply {
            for (item in topMerchants) {
                val share = if (expenseCents > 0L) round((item.amountCents.toDouble() * 1000.0) / expenseCents.toDouble()) / 10.0 else 0.0
                put(
                    JSONObject()
                        .put("merchant", item.displayName)
                        .put("count", item.count)
                        .put("amountCents", item.amountCents)
                        .put("sharePct", share),
                )
            }
        }

        val sortedCategories = categoryMap.entries
            .sortedWith(compareByDescending<Map.Entry<String, CategoryAgg>> { it.value.amountCents }.thenByDescending { it.value.count })
            .take(5)
        val topCategoriesJson = JSONArray().apply {
            for ((cat, agg) in sortedCategories) {
                val share = if (expenseCents > 0L) round((agg.amountCents.toDouble() * 1000.0) / expenseCents.toDouble()) / 10.0 else 0.0
                put(
                    JSONObject()
                        .put("name", cat)
                        .put("amountCents", agg.amountCents)
                        .put("count", agg.count)
                        .put("sharePct", share),
                )
            }
        }

        val (coolingAbandonedCount, coolingSavedCents) = SubscriptionAndCoolingSentinel.coolingStatsForYear(
            store = store,
            year = year,
            allBooks = allBooks,
            zone = zone,
        )
        val annualCfo = store.annualFinancialReview(
            year = year,
            nowMs = nowMs,
            zone = zone,
            bookUid = if (allBooks) null else cleanActiveBook,
        )
        val wishesOverview = LedgerWishes(store).overview(db)
        val wishFlags = JSONArray()
        val rawGoals = wishesOverview.optJSONArray("goals") ?: JSONArray()
        for (i in 0 until minOf(4, rawGoals.length())) {
            val g = rawGoals.optJSONObject(i) ?: continue
            val target = g.optLong("target", 1L).coerceAtLeast(1L)
            val saved = g.optLong("saved", 0L).coerceAtLeast(0L)
            val pct = ((saved * 100L) / target).toInt().coerceIn(0, 100)
            wishFlags.put(
                JSONObject()
                    .put("name", g.optString("name", "心愿"))
                    .put("savedCents", saved)
                    .put("targetCents", target)
                    .put("pct", pct),
            )
        }

        val persona = resolvePersona(
            expenseCount = expenseCount,
            savingsRatePct = savingsRatePct,
            autoCapturePct = autoCapturePct,
            topCategory = sortedCategories.firstOrNull()?.key,
            hasLateNight = latestNight != null,
            coolingAbandonedCount = coolingAbandonedCount,
        )

        val monthlySeries = JSONArray().apply {
            for (m in 1..12) {
                put(
                    JSONObject()
                        .put("month", m)
                        .put("expenseCents", monthlyExpense[m - 1])
                        .put("incomeCents", monthlyIncome[m - 1]),
                )
            }
        }

        val activeBookName = if (allBooks) {
            "全部账本合并"
        } else {
            cleanActiveBook?.let { store.getBook(it)?.name } ?: LedgerBook.DEFAULT_NAME
        }

        return JSONObject()
            .put("ok", true)
            .put("year", year)
            .put("allBooks", allBooks)
            .put("scopeLabel", activeBookName)
            .put("availableYears", JSONArray(availableYears))
            .put("hasRecords", hasRecords)
            .put("totalCount", totalCount)
            .put("autoCaptureCount", autoCaptureCount)
            .put("autoCapturePct", autoCapturePct)
            .put("platforms", platformsJson)
            .put("monthlySeries", monthlySeries)
            .put(
                "moments",
                JSONObject()
                    .put("earliestMorning", earliestMorning?.toJson() ?: JSONObject.NULL)
                    .put("latestNight", latestNight?.toJson() ?: JSONObject.NULL)
                    .put("busiestDay", busiestDayJson)
                    .put("zeroSpendDays", zeroSpendDays)
                    .put("elapsedDays", elapsedDays)
                    .put(
                        "peakMonth",
                        if (peakMonth != null) JSONObject().put("month", peakMonth).put("expenseCents", monthlyExpense[peakMonth - 1]) else JSONObject.NULL,
                    )
                    .put(
                        "frugalMonth",
                        if (frugalMonth != null) JSONObject().put("month", frugalMonth).put("expenseCents", monthlyExpense[frugalMonth - 1]) else JSONObject.NULL,
                    ),
            )
            .put(
                "favorites",
                JSONObject()
                    .put("topMerchants", topMerchantsJson)
                    .put("topCategories", topCategoriesJson)
                    .put("maxSingleExpense", maxSingleExpense?.toJson() ?: JSONObject.NULL),
            )
            .put(
                "health",
                JSONObject()
                    .put("incomeCents", incomeCents)
                    .put("expenseCents", expenseCents)
                    .put("surplusCents", surplusCents)
                    .put("incomeCount", incomeCount)
                    .put("expenseCount", expenseCount)
                    .put("savingsRatePct", savingsRatePct ?: JSONObject.NULL)
                    .put("hasAssetSnapshots", annualCfo.hasAssetSnapshots)
                    .put("startNetWorthCents", annualCfo.startNetWorthCents)
                    .put("endNetWorthCents", annualCfo.endNetWorthCents)
                    .put("netWorthDeltaCents", annualCfo.netWorthDeltaCents)
                    .put("coolingAbandonedCount", coolingAbandonedCount)
                    .put("coolingSavedCents", coolingSavedCents)
                    .put("activeWishes", wishFlags),
            )
            .put("persona", persona)
    }

    private fun earliestNightRank(candidate: MomentCandidate?): Int {
        if (candidate == null) return -1
        val hour = candidate.minuteOfDay / 60
        return if (hour >= 22) candidate.minuteOfDay else candidate.minuteOfDay + 24 * 60
    }

    private fun discoverAvailableYears(
        db: android.database.sqlite.SQLiteDatabase,
        currentYear: Int,
        requestedYear: Int,
        zone: ZoneId,
    ): List<Int> {
        val years = linkedSetOf(currentYear, requestedYear)
        db.rawQuery(
            """SELECT DISTINCT strftime('%Y', occurred_at/1000, 'unixepoch', 'localtime') AS y
               FROM records r
               WHERE r.state = 'POSTED'
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            null,
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val y = cursor.getString(0)?.toIntOrNull()
                if (y != null && y in 2000..2100) years.add(y)
            }
        }
        return years.sortedDescending()
    }

    private fun classifyPlatform(source: String, origin: String, sourceType: String): String {
        val o = origin.lowercase(Locale.ROOT)
        val st = sourceType.lowercase(Locale.ROOT)
        return when {
            o.contains("com.tencent.mm") || o.contains("wechat") || origin.contains("微信") || st.contains("wechat") -> "wechat"
            o.contains("com.eg.android.alipaygphone") || o.contains("alipay") || origin.contains("支付宝") || st.contains("alipay") -> "alipay"
            o.contains("unionpay") || o.contains("jingdong") || o.contains("meituan") || o.contains("pinduoduo") ||
                o.contains("taobao") || origin.contains("云闪付") || origin.contains("京东") || origin.contains("美团") ||
                origin.contains("拼多多") || source in setOf("SMS", "NOTIFICATION") -> "unionpay_other"
            else -> "manual_import"
        }
    }

    private fun resolvePersona(
        expenseCount: Int,
        savingsRatePct: Double?,
        autoCapturePct: Double,
        topCategory: String?,
        hasLateNight: Boolean,
        coolingAbandonedCount: Int,
    ): JSONObject {
        if (expenseCount == 0) {
            return JSONObject()
                .put("title", "账本蓄力官")
                .put("badge", "整装待发")
                .put("description", "导入今年微信/支付宝账单或开启自动记账，即刻点亮你的跨平台年度故事。")
        }
        return when {
            (savingsRatePct != null && savingsRatePct >= 30.0) || coolingAbandonedCount >= 3 -> JSONObject()
                .put("title", "人间清醒储蓄家")
                .put("badge", "克制与秩序并存")
                .put("description", "消费有度、留存有方，每一笔精打细算都在为更自由的生活跑道蓄能。")
            autoCapturePct >= 60.0 -> JSONObject()
                .put("title", "高效率数字极客")
                .put("badge", "无感自动化典范")
                .put("description", "大部分流水无需手动补记即稳妥落袋，把时间还给真正重要的事。")
            topCategory == "餐饮" -> JSONObject()
                .put("title", "烟火气美食鉴赏官")
                .put("badge", "好好吃饭最重要")
                .put("description", "认真对待每一顿热气腾腾的三餐与咖啡时光，生活滋味藏在细水长流里。")
            hasLateNight -> JSONObject()
                .put("title", "深夜灵感生活家")
                .put("badge", "夜色温柔记录者")
                .put("description", "即便在城市灯火阑珊的深夜时刻，你的收支轨迹也依然清晰可控。")
            else -> JSONObject()
                .put("title", "稳健长期主义者")
                .put("badge", "步履稳健")
                .put("description", "不疾不徐地记录每一次生活选择，在琐碎日常中掌控自己的财务节拍。")
        }
    }

    private fun safeAdd(a: Long, b: Long): Long = try {
        Math.addExact(a, b)
    } catch (_: ArithmeticException) {
        Long.MAX_VALUE / 2
    }
}
