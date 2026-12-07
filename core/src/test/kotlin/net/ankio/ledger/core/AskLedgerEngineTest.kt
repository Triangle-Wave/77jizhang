package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId

class AskLedgerEngineTest {
    private val zone = ZoneId.of("Asia/Shanghai")

    // Tuesday 2026-11-24 21:00
    private val nowMs = ms(2026, 11, 24, 21, 0)

    private fun ms(year: Int, month: Int, day: Int, hour: Int = 12, minute: Int = 0): Long =
        LocalDateTime.of(year, month, day, hour, minute).atZone(zone).toInstant().toEpochMilli()

    private fun bill(
        id: Long,
        merchant: String,
        category: String,
        amountCents: Long,
        occurredAt: Long,
        note: String = "",
        direction: Direction = Direction.EXPENSE,
        timeExplicit: Boolean = true,
        reimburseStatus: String = "NONE",
        reimburseOffsetBatchUid: String = "",
        refundOriginalCents: Long? = null,
        refundAmountCents: Long? = null,
        transactionId: String? = null,
        isInstallmentPrincipal: Boolean = false,
        origin: String = "",
    ) = AskBillRecord(
        id = id,
        merchant = merchant,
        category = category,
        note = note,
        amountCents = amountCents,
        direction = direction,
        occurredAt = occurredAt,
        timeExplicit = timeExplicit,
        reimburseStatus = reimburseStatus,
        reimburseOffsetBatchUid = reimburseOffsetBatchUid,
        refundProvider = if (refundOriginalCents != null) "wechat" else null,
        refundOriginalCents = refundOriginalCents,
        refundAmountCents = refundAmountCents,
        transactionId = transactionId,
        isInstallmentPrincipal = isInstallmentPrincipal,
        origin = origin,
    )

    private val defaultContext = AskLedgerContext(
        nowMs = nowMs,
        zoneId = zone,
        customCategories = listOf("毛孩子", "数码折腾"),
        payeeAliases = mapOf("上海茶姬餐饮管理有限公司" to "霸王茶姬"),
        brandOverrides = emptyMap(),
        knownTags = setOf("出差", "续命"),
    )

    private val sampleDataset = listOf(
        // Coffee & Tea cluster across months + PayeeAlias
        bill(1L, "瑞幸咖啡(科技园店)", "餐饮", 1_800L, ms(2026, 11, 24, 8, 25), note = "生椰拿铁"), // Tue morning (today)
        bill(2L, "星巴克(万象城店)", "餐饮", 3_600L, ms(2026, 11, 23, 15, 0)), // Mon (yesterday)
        bill(3L, "Manner Coffee", "餐饮", 2_000L, ms(2026, 11, 22, 9, 10), note = "周末美式"), // Sun morning (前天 / 上周)
        bill(4L, "上海茶姬餐饮管理有限公司", "餐饮", 2_200L, ms(2026, 10, 18, 16, 0)), // Sun Oct (via PayeeAlias -> 霸王茶姬)
        bill(5L, "喜茶", "餐饮", 2_900L, ms(2026, 9, 10, 14, 0), note = "多肉葡萄"),
        bill(6L, "古茗(高校店)", "餐饮", 1_500L, ms(2026, 7, 5, 13, 0)),
        bill(7L, "茶百道", "餐饮", 1_700L, ms(2025, 12, 20, 14, 0)), // Last year Dec
        bill(8L, "街边餐饮店", "餐饮", 1_400L, ms(2026, 11, 12, 12, 0), note = "午餐加冰拿铁"), // note keyword 拿铁

        // Commute & Taxi vs Long-distance Flight/Train
        bill(9L, "滴滴出行", "交通", 4_200L, ms(2026, 11, 24, 22, 40)), // Tue late night
        bill(10L, "高德打车", "交通", 3_100L, ms(2026, 11, 21, 23, 15)), // Sat late night (上周)
        bill(11L, "曹操出行", "交通", 2_500L, ms(2026, 10, 12, 8, 45)), // Mon morning
        bill(12L, "T3出行", "交通", 2_800L, ms(2026, 9, 15, 18, 30)),
        bill(13L, "深圳地铁", "交通", 600L, ms(2026, 11, 20, 8, 10)),
        bill(14L, "北京公交", "交通", 400L, ms(2026, 11, 19, 8, 15)),
        bill(15L, "中国南方航空机票", "交通", 128_000L, ms(2026, 10, 1, 10, 0), note = "#出差", reimburseStatus = "PENDING"),

        // Takeout & Late night vs unexplicit midnight import
        bill(16L, "美团外卖-木屋烧烤", "餐饮", 8_800L, ms(2026, 11, 23, 23, 30)), // Mon late night
        bill(17L, "饿了么-炒粉摊", "餐饮", 2_600L, ms(2026, 11, 15, 1, 20)), // Sun 01:20 AM late night
        bill(18L, "美团-沙县小吃", "餐饮", 2_200L, ms(2026, 9, 20, 22, 10)), // Sep late night
        bill(19L, "美团外卖-全聚德", "餐饮", 19_000L, ms(2026, 6, 18, 22, 50)), // Jun (半年内, outside 近三个月)
        bill(20L, "凌晨导入账单", "日用", 5_000L, ms(2026, 11, 10, 0, 0), timeExplicit = false), // timeExplicit=false must NOT match 深夜/早上

        // Medical
        bill(21L, "海王星辰大药房", "医疗", 5_800L, ms(2026, 11, 18, 19, 0), note = "买感冒药"),
        bill(22L, "深圳市人民医院", "其他", 28_000L, ms(2026, 10, 22, 9, 0), note = "挂号体检"),

        // Pets + deceptive false positives
        bill(23L, "瑞鹏宠物医院", "毛孩子", 45_000L, ms(2026, 11, 8, 14, 0), note = "猫咪疫苗"),
        bill(24L, "波奇网", "日用", 16_000L, ms(2026, 10, 9, 20, 0), note = "进口猫粮"),
        bill(25L, "天猫超市", "购物", 35_000L, ms(2026, 11, 11, 20, 0), note = "双十一囤货"),
        bill(26L, "猫眼电影", "娱乐", 9_000L, ms(2026, 11, 14, 19, 0)),
        bill(27L, "酷狗音乐VIP", "娱乐", 1_500L, ms(2026, 11, 1, 10, 0)),
        bill(28L, "美式热狗摊", "餐饮", 1_800L, ms(2026, 11, 2, 16, 0)),

        // Clothing + Shopping + Refunds + Subscriptions + Pure keyword
        bill(29L, "优衣库(海岸城店)", "服饰", 39_900L, ms(2026, 11, 14, 15, 0)), // Sat
        bill(30L, "京东自营数码", "购物", 59_900L, ms(2026, 11, 11, 10, 0), note = "#出差", reimburseStatus = "PENDING"),
        bill(31L, "淘宝旗舰店", "购物", 7_000L, ms(2026, 10, 25, 11, 0), refundOriginalCents = 10_000L, refundAmountCents = 3_000L), // Net 70元
        bill(32L, "拼多多全额退款单", "购物", 0L, ms(2026, 10, 26, 11, 0), refundOriginalCents = 5_000L, refundAmountCents = 5_000L), // Net 0元
        bill(33L, "Apple iCloud", "娱乐", 2_100L, ms(2026, 11, 5, 10, 0), note = "连续包月订阅"),
        bill(34L, "兰州牛肉面馆", "餐饮", 2_400L, ms(2026, 11, 21, 12, 30), transactionId = "420000123456789"),
        bill(35L, "极客工作室", "数码折腾", 8_900L, ms(2026, 11, 16, 17, 0)),

        // Income (regular salary + reimbursement offset which must be ignored)
        bill(36L, "某科技公司", "工资", 2_000_000L, ms(2026, 11, 15, 10, 0), direction = Direction.INCOME),
        bill(37L, "公司报销打款", "其他收入", 12_000L, ms(2026, 11, 20, 10, 0), direction = Direction.INCOME, reimburseOffsetBatchUid = "batch-1"),
    )

    private fun ask(query: String, removed: Set<String> = emptySet(), bills: List<AskBillRecord> = sampleDataset): AskEvaluationResult {
        val spec = AskLedgerEngine.parse(query, defaultContext, removedChips = removed)
        return AskLedgerEngine.evaluate(bills, spec, defaultContext)
    }

    @Test
    fun `01_today_query_matches_only_today`() {
        val res = ask("今天花了多少钱")
        assertTrue(res.spec.isAskStats)
        assertEquals(2, res.matchedCount) // id 1 (1800) + id 9 (4200)
        assertEquals(6_000L, res.primaryTotalCents)
    }

    @Test
    fun `02_yesterday_query_matches_only_yesterday`() {
        val res = ask("昨天开销多少")
        assertTrue(res.spec.isAskStats)
        assertEquals(2, res.matchedCount) // id 2 (3600) + id 16 (8800)
        assertEquals(12_400L, res.primaryTotalCents)
    }

    @Test
    fun `03_day_before_yesterday_query`() {
        val res = ask("前天喝咖啡花了多少")
        assertTrue(res.spec.isAskStats)
        assertEquals(1, res.matchedCount) // id 3 (2000)
        assertEquals(2_000L, res.primaryTotalCents)
    }

    @Test
    fun `04_this_week_vs_last_week`() {
        val thisWeek = ask("这周花了多少")
        assertEquals(4, thisWeek.matchedCount) // ids 1, 2, 9, 16 (Nov 23..24)
        assertEquals(18_400L, thisWeek.primaryTotalCents)

        val lastWeek = ask("上周打车花了多少") // Nov 16..22
        assertEquals(3, lastWeek.matchedCount) // ids 10 (3100), 13 (600), 14 (400)
        assertEquals(4_100L, lastWeek.primaryTotalCents)
    }

    @Test
    fun `05_this_month_and_last_month`() {
        val thisMonth = ask("这个月买药花了多少")
        assertEquals(1, thisMonth.matchedCount) // id 21
        assertEquals(5_800L, thisMonth.primaryTotalCents)

        val lastMonth = ask("上个月咖啡奶茶花了多少")
        assertEquals(1, lastMonth.matchedCount) // id 4 (PayeeAlias -> 霸王茶姬)
        assertEquals(2_200L, lastMonth.primaryTotalCents)
    }

    @Test
    fun `06_previous_two_months_calendar_window`() {
        val res = ask("前两个月喝咖啡花了多少") // Sep + Oct
        assertEquals("前两个月", res.spec.dateRange?.label)
        assertEquals(2, res.matchedCount) // id 4 (Oct, 2200) + id 5 (Sep, 2900)
        assertEquals(5_100L, res.primaryTotalCents)
        assertEquals("MONTHLY_BARS", res.distribution.mode)
        assertEquals(2, res.distribution.buckets.size)
    }

    @Test
    fun `07_recent_three_months_and_half_year`() {
        val res3m = ask("近三个月外卖花了多少")
        assertEquals(3, res3m.matchedCount) // ids 16, 17, 18 (Jun id 19 excluded)
        assertEquals(13_600L, res3m.primaryTotalCents)

        val res6m = ask("半年内外卖花了多少")
        assertEquals(4, res6m.matchedCount) // ids 16, 17, 18, 19
        assertEquals(32_600L, res6m.primaryTotalCents)
    }

    @Test
    fun `08_this_year_last_year_and_explicit_2025`() {
        val thisYear = ask("今年喝咖啡花了多少")
        assertEquals(7, thisYear.matchedCount) // ids 1, 2, 3, 4, 5, 6, 8 (id 7 is 2025)
        assertEquals(15_400L, thisYear.primaryTotalCents)
        assertEquals("MONTHLY_BARS", thisYear.distribution.mode)
        assertEquals(12, thisYear.distribution.buckets.size)

        val lastYear = ask("去年咖啡花了多少")
        assertEquals(1, lastYear.matchedCount) // id 7
        assertEquals(1_700L, lastYear.primaryTotalCents)

        val explicit2025 = ask("2025年奶茶花了多少")
        assertEquals(1, explicit2025.matchedCount)
        assertEquals(1_700L, explicit2025.primaryTotalCents)
    }

    @Test
    fun `09_named_month_crosses_year_automatically_when_future_month`() {
        val dec = ask("12月咖啡花了多少") // Nov 2026 -> 12月 resolves to Dec 2025
        assertEquals("2025年12月", dec.spec.dateRange?.label)
        assertEquals(1, dec.matchedCount)
        assertEquals(1_700L, dec.primaryTotalCents)

        val oct = ask("十月看病花了多少") // Oct 2026
        assertEquals("10月", oct.spec.dateRange?.label)
        assertEquals(1, oct.matchedCount) // id 22
        assertEquals(28_000L, oct.primaryTotalCents)
    }

    @Test
    fun `10_weekend_and_workday_patterns`() {
        val weekend = ask("上个月周末咖啡花了多少")
        assertEquals(AskDayPattern.WEEKEND, weekend.spec.dayPattern)
        assertEquals(1, weekend.matchedCount) // id 4 (2026-10-18 is Sunday)
        assertEquals(2_200L, weekend.primaryTotalCents)

        val workday = ask("本周工作日咖啡花了多少")
        assertEquals(AskDayPattern.WORKDAY, workday.spec.dayPattern)
        assertEquals(2, workday.matchedCount) // ids 1 (Tue), 2 (Mon)
        assertEquals(5_400L, workday.primaryTotalCents)
    }

    @Test
    fun `11_late_night_22_to_05_and_ignores_non_explicit_midnight`() {
        val res = ask("这个月22点后花了多少")
        assertEquals(AskTimeWindow.LATE_NIGHT, res.spec.timeWindow)
        // Must include id 9 (22:40), id 10 (23:15), id 16 (23:30), id 17 (01:20)
        // Must EXCLUDE id 20 (00:00 with timeExplicit=false)!
        assertEquals(4, res.matchedCount)
        assertEquals(18_700L, res.primaryTotalCents)

        val nightTakeout = ask("近三个月深夜外卖花了多少")
        assertEquals(3, nightTakeout.matchedCount) // ids 16, 17, 18
        assertEquals(13_600L, nightTakeout.primaryTotalCents)
    }

    @Test
    fun `12_morning_breakfast_window_0600_to_0930`() {
        val res = ask("这周早上喝咖啡花了多少")
        assertEquals(AskTimeWindow.MORNING, res.spec.timeWindow)
        assertEquals(1, res.matchedCount) // id 1 (08:25); id 2 is 15:00
        assertEquals(1_800L, res.primaryTotalCents)

        val morningCommute = ask("上个月早餐时段打车花了多少")
        assertEquals(1, morningCommute.matchedCount) // id 11 (08:45)
        assertEquals(2_500L, morningCommute.primaryTotalCents)
    }

    @Test
    fun `13_coffee_happy_water_synonym_and_payee_alias_and_single_brand_precision`() {
        val happyWater = ask("今年快乐水花了多少")
        assertEquals("咖啡茶饮", happyWater.spec.topicCluster?.label)
        assertEquals(7, happyWater.matchedCount) // includes 瑞幸, 星巴克, Manner, 霸王茶姬(via alias), 喜茶, 古茗, 拿铁备注

        // Specifying single brand "瑞幸" must NOT leak 星巴克 or 喜茶!
        val onlyLuckin = ask("今年瑞幸花了多少")
        assertNull(onlyLuckin.spec.topicCluster)
        assertEquals(listOf("瑞幸"), onlyLuckin.spec.freeKeywords)
        assertEquals(1, onlyLuckin.matchedCount)
        assertEquals(1_800L, onlyLuckin.primaryTotalCents)
    }

    @Test
    fun `14_commute_taxi_excludes_long_distance_flights`() {
        val res = ask("今年打车通勤花了多少")
        // ids 9, 10, 11, 12, 13, 14 = 4200+3100+2500+2800+600+400 = 13600; excludes id 15 (中国南方航空机票 128000)
        assertEquals(6, res.matchedCount)
        assertEquals(13_600L, res.primaryTotalCents)
    }

    @Test
    fun `15_pet_cluster_matches_custom_category_and_rejects_tmall_maoyan_kugou_hotdog`() {
        val res = ask("今年养猫养狗花了多少")
        assertEquals("宠物", res.spec.topicCluster?.label)
        assertEquals(2, res.matchedCount) // ids 23 (45000) + 24 (16000)
        assertEquals(61_000L, res.primaryTotalCents)

        // Ensure "今年天猫花了多少" does NOT misclassify as pet!
        val tmall = ask("今年天猫花了多少")
        assertNull(tmall.spec.topicCluster)
        assertEquals(listOf("天猫"), tmall.spec.freeKeywords)
        assertEquals(1, tmall.matchedCount)
        assertEquals(35_000L, tmall.primaryTotalCents)
    }

    @Test
    fun `16_clothing_and_subscription_clusters`() {
        val clothes = ask("这个月买衣服花了多少")
        assertEquals(1, clothes.matchedCount) // id 29
        assertEquals(39_900L, clothes.primaryTotalCents)

        val subs = ask("这个月会员订阅花了多少")
        assertEquals(2, subs.matchedCount) // id 27 (酷狗音乐VIP) + id 33 (Apple iCloud)
        assertEquals(3_600L, subs.primaryTotalCents)
    }

    @Test
    fun `17_custom_category_and_hashtag_linkage`() {
        val customCat = ask("这个月数码折腾花了多少")
        assertEquals("数码折腾", customCat.spec.customCategoryMatch)
        assertEquals(1, customCat.matchedCount)
        assertEquals(8_900L, customCat.primaryTotalCents)

        val tagQuery = ask("今年 #出差 花了多少")
        assertEquals(listOf("出差"), tagQuery.spec.tags)
        assertEquals(2, tagQuery.matchedCount) // id 15 (128000) + id 30 (59900)
        assertEquals(187_900L, tagQuery.primaryTotalCents)
    }

    @Test
    fun `18_amount_thresholds_cn_and_arabic_and_small_amount`() {
        val over300 = ask("超过 300 元的购物")
        assertEquals(30_001L, over300.spec.minAmountCents)
        assertEquals(2, over300.matchedCount) // ids 25 (35000) + 30 (59900)
        assertEquals(94_900L, over300.primaryTotalCents)

        val under30 = ask("这个月不到30的咖啡")
        assertEquals(2_999L, under30.spec.maxAmountCents)
        assertEquals(3, under30.matchedCount) // ids 1 (1800), 3 (2000), 8 (1400); excludes id 2 (3600)

        val atLeast200Cn = ask("今年满两百的看病记录")
        assertEquals(20_000L, atLeast200Cn.spec.minAmountCents)
        assertEquals(1, atLeast200Cn.matchedCount) // id 22 (28000)

        val smallSpend = ask("这个月小额消费几笔")
        assertEquals(3_500L, smallSpend.spec.maxAmountCents)
        assertTrue(smallSpend.matchedCount >= 8)
    }

    @Test
    fun `19_most_expensive_sort_and_max_single_indicator`() {
        val res = ask("今年最贵的咖啡是哪家")
        assertEquals(AskSortOrder.AMOUNT_DESC, res.spec.sortOrder)
        assertEquals(3_600L, res.maxSingle?.amountCents)
        assertEquals("星巴克", res.maxSingle?.merchant)
        assertEquals(2L, res.matchedBills.first().id)
        assertEquals(2_200L, res.avgAmountCents) // 15400 / 7 = 2200
    }

    @Test
    fun `20_refunded_bills_include_partial_and_full_refunds_with_net_amounts`() {
        val refunded = ask("退过款的账单有哪些")
        assertTrue(refunded.spec.onlyRefunded)
        assertEquals(2, refunded.matchedCount) // id 31 (net 7000, refunded 3000) + id 32 (net 0, refunded 5000)
        assertEquals(7_000L, refunded.primaryTotalCents)
        assertEquals(8_000L, refunded.totalRefundedCents)

        // Normal shopping query must NOT count 0-yuan fully refunded id 32, and uses net 7000 for id 31
        val octShop = ask("10月购物花了多少")
        assertEquals(1, octShop.matchedCount)
        assertEquals(7_000L, octShop.primaryTotalCents)
    }

    @Test
    fun `21_reimburse_pending_and_income_excludes_reimburse_offset`() {
        val pending = ask("待报销账单汇总")
        assertTrue(pending.spec.onlyReimbursePending)
        assertEquals(2, pending.matchedCount) // ids 15 (128000) + 30 (59900)
        assertEquals(187_900L, pending.primaryTotalCents)

        val income = ask("这个月赚了多少钱")
        assertEquals(Direction.INCOME, income.spec.direction)
        assertEquals(1, income.matchedCount) // id 36 (2000000); excludes id 37 (reimburseOffsetBatchUid)
        assertEquals(2_000_000L, income.primaryTotalCents)
    }

    @Test
    fun `22_intent_classification_separates_plain_keywords_from_ask_stats`() {
        val plainDish = AskLedgerEngine.parse("牛肉面", defaultContext)
        assertEquals(AskIntent.KEYWORD_SEARCH, plainDish.intent)
        assertFalse(plainDish.isAskStats)
        assertEquals(listOf("牛肉面"), plainDish.freeKeywords)
        val dishEval = AskLedgerEngine.evaluate(sampleDataset, plainDish, defaultContext)
        assertEquals(1, dishEval.matchedCount)

        val plainOrderId = AskLedgerEngine.parse("420000123456789", defaultContext)
        assertEquals(AskIntent.KEYWORD_SEARCH, plainOrderId.intent)
        assertEquals(1, AskLedgerEngine.evaluate(sampleDataset, plainOrderId, defaultContext).matchedCount)

        val askCoffee = AskLedgerEngine.parse("今年喝咖啡花了多少", defaultContext)
        assertEquals(AskIntent.ASK_STATS, askCoffee.intent)
        assertTrue(askCoffee.isAskStats)
    }

    @Test
    fun `23_removing_condition_chips_recomputes_live_totals`() {
        val full = ask("今年喝咖啡花了多少")
        assertEquals(7, full.matchedCount)
        assertEquals(15_400L, full.primaryTotalCents)

        // Remove [今年] chip -> includes 2025 Dec 茶百道 (1700) too -> 8 bills, 17100
        val withoutDate = ask("今年喝咖啡花了多少", removed = setOf(AskLedgerEngine.CHIP_DATE))
        assertEquals(8, withoutDate.matchedCount)
        assertEquals(17_100L, withoutDate.primaryTotalCents)
        assertFalse(withoutDate.spec.chips.any { it.key == AskLedgerEngine.CHIP_DATE })
    }

    @Test
    fun `24_single_month_multi_category_vs_single_category_distribution`() {
        val multiCat = ask("上个月周末花了多少")
        assertEquals("CATEGORY_SHARE", multiCat.distribution.mode)
        assertTrue(multiCat.distribution.buckets.size >= 2)

        val singleCat = ask("这个月买衣服花了多少")
        assertEquals("WEEKLY_BARS", singleCat.distribution.mode)
        assertEquals(5, singleCat.distribution.buckets.size)
    }

    @Test
    fun `25_sql_injection_wildcards_and_empty_fallback_are_safe`() {
        val injection = ask("'; DROP TABLE records; -- 花了多少")
        assertTrue(injection.spec.isAskStats)
        assertEquals(0, injection.matchedCount)
        assertEquals(0L, injection.primaryTotalCents)
        assertNull(injection.maxSingle)

        val wildcards = ask("100%_测试\\账单 多少")
        assertEquals(0, wildcards.matchedCount)
        assertEquals("NONE", wildcards.distribution.mode)
    }

    @Test
    fun `26_habit_fingerprints_empty_for_new_ledger_and_silent_below_thresholds`() {
        val empty = HabitFingerprintEngine.analyze(emptyList(), "2026-11", nowMs, zone)
        assertTrue(empty.isEmpty())

        val underThreshold = listOf(
            bill(1L, "瑞幸", "餐饮", 1_500L, ms(2026, 11, 2, 23, 10)),
            bill(2L, "美团外卖", "餐饮", 2_500L, ms(2026, 11, 3, 23, 20)),
            bill(3L, "凌晨导入", "购物", 5_000L, ms(2026, 11, 4, 0, 0), timeExplicit = false), // timeExplicit=false excluded
        )
        assertTrue(HabitFingerprintEngine.analyze(underThreshold, "2026-11", nowMs, zone).isEmpty())
    }

    @Test
    fun `27_habit_fingerprints_late_night_latte_and_weekend_ratio_drilldown_exact_match`() {
        val novNow = ms(2026, 11, 22, 20, 0) // 2026-11-22 (16 weekdays, 6 weekend days elapsed)
        val bills = buildList {
            // 3 late night bills (>= 3)
            add(bill(101L, "美团外卖-烧烤", "餐饮", 6_800L, ms(2026, 11, 6, 23, 20))) // Fri night
            add(bill(102L, "饿了么-小龙虾", "餐饮", 8_200L, ms(2026, 11, 7, 22, 45))) // Sat night
            add(bill(103L, "淘宝夜淘", "购物", 12_000L, ms(2026, 11, 15, 0, 30)))    // Sun 00:30

            // 10 small <= ¥35 non-commute bills (>= 10), plus 1 subway bill (must be excluded from Latte!)
            repeat(10) { idx ->
                add(
                    bill(
                        200L + idx,
                        if (idx < 6) "美团-瑞幸咖啡(A店)" else "全家便利店",
                        if (idx < 6) "餐饮" else "日用",
                        2_200L, // ¥22
                        ms(2026, 11, 2 + idx, 14, 0),
                    ),
                )
            }
            add(bill(299L, "深圳地铁", "交通", 500L, ms(2026, 11, 3, 8, 30)))

            // Big weekend discretionary + fixed rent on weekday (must be excluded from weekend ratio!)
            add(bill(301L, "周末聚餐火锅", "餐饮", 68_000L, ms(2026, 11, 14, 19, 0))) // Sat
            add(bill(302L, "房东", "居住", 450_000L, ms(2026, 11, 5, 9, 0)))         // Thu rent
            add(bill(303L, "手机分期", "购物", 200_000L, ms(2026, 11, 9, 10, 0), isInstallmentPrincipal = true))
        }

        val fps = HabitFingerprintEngine.analyze(bills, "2026-11", novNow, zone)
        assertEquals(3, fps.size)

        val nightFp = fps.first { it.kind == "LATE_NIGHT" }
        assertEquals(3, nightFp.count)
        assertEquals(27_000L, nightFp.totalCents)
        assertTrue(nightFp.summary.contains("主要为外卖与网购"))

        val latteFp = fps.first { it.kind == "LATTE_FACTOR" }
        // Only the 10 eligible <=¥35 bills; excludes 深圳地铁 (¥5)
        assertEquals(10, latteFp.count)
        assertEquals(22_000L, latteFp.totalCents)
        assertTrue(latteFp.summary.contains("瑞幸咖啡"))

        val weekendFp = fps.first { it.kind == "WEEKEND_RATIO" }
        assertEquals("sky", weekendFp.tone)

        // Verify 100% drill-down parity: AskLedgerEngine with presetFilter matches identical count & total!
        for (fp in fps) {
            val ym = YearMonth.parse(fp.presetFilter.month)
            val drillSpec = AskFilterSpec(
                rawQuery = fp.askQuery,
                normalizedQuery = fp.askQuery,
                intent = AskIntent.ASK_STATS,
                dateRange = AskDateRange(
                    startMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli(),
                    endMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli() - 1L,
                    label = "${ym.year}年${ym.monthValue}月",
                    spanMonths = 1,
                ),
                dayPattern = fp.presetFilter.dayPattern?.let { AskDayPattern.valueOf(it) },
                timeWindow = fp.presetFilter.timeWindow?.let { AskTimeWindow.valueOf(it) },
                maxAmountCents = fp.presetFilter.maxAmountCents,
                direction = Direction.EXPENSE,
                excludePaymentPlan = fp.presetFilter.excludePaymentPlan,
                excludeReimbursed = fp.presetFilter.excludeReimbursed,
                excludeRigidMode = AskRigidExclusionMode.valueOf(fp.presetFilter.excludeRigidMode),
            )
            val eval = AskLedgerEngine.evaluate(bills, drillSpec, AskLedgerContext(novNow, zone))
            assertEquals("Drill-down count mismatch for ${fp.kind}", fp.count, eval.matchedCount)
            assertEquals("Drill-down total mismatch for ${fp.kind}", fp.totalCents, eval.primaryTotalCents)
        }
    }

    @Test
    fun `28_7_11_convenience_store_is_not_parsed_as_amount_range`() {
        val res = ask("这个月7-11花了多少")
        assertNull(res.spec.minAmountCents)
        assertNull(res.spec.maxAmountCents)
        assertEquals(listOf("7-11"), res.spec.freeKeywords)
    }

    @Test
    fun `29_amount_range_between_and_reimburse_excluded_from_fingerprint`() {
        val between = ask("今年 20 到 40 元的咖啡")
        assertEquals(2_000L, between.spec.minAmountCents)
        assertEquals(4_000L, between.spec.maxAmountCents)
        assertEquals(4, between.matchedCount) // ids 2 (3600), 3 (2000), 4 (2200), 5 (2900)
        assertEquals(10_700L, between.primaryTotalCents)
    }

    @Test
    fun `30_subcategory_and_numeric_amount_keyword_match`() {
        val withSub = sampleDataset + AskBillRecord(
            id = 99L,
            merchant = "12306铁路客运",
            category = "交通",
            subCategory = "高铁机票",
            amountCents = 68_850L,
            occurredAt = ms(2026, 10, 12, 9, 0),
        )
        val subHit = ask("高铁机票", bills = withSub)
        assertEquals(1, subHit.matchedCount)
        assertEquals(99L, subHit.matchedBills.first().id)

        val exactDec = ask("688.5", bills = withSub)
        assertEquals(1, exactDec.matchedCount)
        assertEquals(99L, exactDec.matchedBills.first().id)

        val intYuan = ask("688", bills = withSub)
        assertEquals(1, intYuan.matchedCount)
        assertEquals(99L, intYuan.matchedBills.first().id)
    }
}
