package net.ankio.ledger.core

import java.math.BigDecimal
import java.text.Normalizer
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.temporal.TemporalAdjusters
import java.util.Locale
import kotlin.math.abs

enum class AskIntent {
    KEYWORD_SEARCH,
    ASK_STATS,
}

enum class AskDayPattern {
    WEEKEND,
    WORKDAY,
}

enum class AskTimeWindow {
    LATE_NIGHT, // 22:00 - 05:00
    MORNING,    // 06:00 - 09:30
}

enum class AskSortOrder {
    TIME_DESC,
    AMOUNT_DESC,
}

enum class AskRigidExclusionMode {
    NONE,
    LATTE_NON_COMMUTE,
    FIXED_HOUSING_INSTALLMENT,
}

data class AskDateRange(
    val startMs: Long,
    val endMs: Long,
    val label: String,
    val spanMonths: Int,
)

data class AskTopicCluster(
    val id: String,
    val label: String,
    val matchTerms: List<String>,
    val categoryKeywords: List<String> = emptyList(),
    val channelPrefixes: List<String> = emptyList(),
    val excludeCategories: Set<String> = emptySet(),
    val excludeMerchantTerms: List<String> = emptyList(),
    val requireCategoryMatchIfChannelPrefix: Boolean = false,
) {
    val lowerMatchTerms: List<String> = matchTerms.map { it.lowercase(Locale.ROOT) }
    val lowerCategoryKeywords: List<String> = categoryKeywords.map { it.lowercase(Locale.ROOT) }
    val lowerExcludeCategories: Set<String> = excludeCategories.mapTo(HashSet()) { it.lowercase(Locale.ROOT) }
    val lowerExcludeMerchantTerms: List<String> = excludeMerchantTerms.map { it.lowercase(Locale.ROOT) }
}

data class AskConditionChip(
    val key: String,
    val label: String,
    val tone: String, // peach | sky | lavender | butter | mint
    val removable: Boolean = true,
)

data class AskLedgerContext(
    val nowMs: Long = System.currentTimeMillis(),
    val zoneId: ZoneId = ZoneId.systemDefault(),
    val customCategories: List<String> = emptyList(),
    val payeeAliases: Map<String, String> = emptyMap(),
    val brandOverrides: Map<String, BrandOverrideRule> = emptyMap(),
    val knownTags: Set<String> = emptySet(),
)

data class AskBillRecord(
    val id: Long,
    val uid: String = "",
    val merchant: String,
    val category: String,
    val subCategory: String = "",
    val note: String = "",
    val amountCents: Long,
    val direction: Direction = Direction.EXPENSE,
    val occurredAt: Long,
    val timeExplicit: Boolean = true,
    val bookUid: String? = null,
    val bookName: String = "日常账本",
    val source: String = "MANUAL",
    val state: String = "POSTED",
    val transactionId: String? = null,
    val authorName: String? = null,
    val reimburseStatus: String = "NONE",
    val reimburseOffsetBatchUid: String = "",
    val refundProvider: String? = null,
    val refundOriginalCents: Long? = null,
    val refundAmountCents: Long? = null,
    val refundMode: String? = null,
    val refundId: String? = null,
    val hasScreenshot: Boolean = false,
    val hasMerchantIcon: Boolean = false,
    val merchantIconKey: String? = null,
    val merchantIconRevision: Int = 0,
    val paymentProvider: String? = null,
    val splitMembers: List<String> = emptyList(),
    val excludeFromBudget: Boolean = false,
    val isInstallmentPrincipal: Boolean = false,
    val origin: String = "",
) {
    /**
     * Net out-of-pocket amount in CNY cents after refunds.
     * SQLite `records.amount` already stores net paid cents when a refund is attached,
     * while synthetic tests may supply `refundOriginalCents` + `refundAmountCents`.
     */
    val netAmountCents: Long
        get() = if (refundOriginalCents != null && refundAmountCents != null) {
            (refundOriginalCents - refundAmountCents).coerceAtLeast(0L)
        } else {
            amountCents.coerceAtLeast(0L)
        }

    val effectiveRefundedCents: Long
        get() = (refundAmountCents ?: 0L).coerceAtLeast(0L)
}

data class AskFilterSpec(
    val rawQuery: String,
    val normalizedQuery: String,
    val intent: AskIntent,
    val dateRange: AskDateRange? = null,
    val dayPattern: AskDayPattern? = null,
    val timeWindow: AskTimeWindow? = null,
    val topicCluster: AskTopicCluster? = null,
    val customCategoryMatch: String? = null,
    val tags: List<String> = emptyList(),
    val freeKeywords: List<String> = emptyList(),
    val minAmountCents: Long? = null,
    val maxAmountCents: Long? = null,
    val amountLabel: String? = null,
    val direction: Direction? = null, // null means ALL
    val directionExplicit: Boolean = false,
    val sortOrder: AskSortOrder = AskSortOrder.TIME_DESC,
    val onlyRefunded: Boolean = false,
    val onlyReimbursePending: Boolean = false,
    val excludePaymentPlan: Boolean = false,
    val excludeReimbursed: Boolean = false,
    val excludeRigidMode: AskRigidExclusionMode = AskRigidExclusionMode.NONE,
    val chips: List<AskConditionChip> = emptyList(),
    val removedChips: Set<String> = emptySet(),
) {
    val isAskStats: Boolean get() = intent == AskIntent.ASK_STATS
}

data class AskDistributionBucket(
    val key: String,
    val label: String,
    val amountCents: Long,
    val count: Int,
    val sharePct: Double,
    val tone: String = "peach",
)

data class AskDistribution(
    val mode: String, // NONE | MONTHLY_BARS | CATEGORY_SHARE | WEEKLY_BARS
    val buckets: List<AskDistributionBucket>,
)

data class AskMaxSingleRecord(
    val id: Long,
    val merchant: String,
    val category: String,
    val amountCents: Long,
    val occurredAt: Long,
)

data class AskEvaluationResult(
    val spec: AskFilterSpec,
    val matchedBills: List<AskBillRecord>,
    val matchedCount: Int,
    val expenseCount: Int,
    val incomeCount: Int,
    val totalExpenseCents: Long,
    val totalIncomeCents: Long,
    val totalRefundedCents: Long,
    val primaryTotalCents: Long,
    val avgAmountCents: Long,
    val maxSingle: AskMaxSingleRecord?,
    val distribution: AskDistribution,
)

/**
 * Pure offline, deterministic Chinese natural-language bill parser & aggregator.
 * Zero external network calls, zero Android/SQLite dependencies.
 */
object AskLedgerEngine {
    const val MAX_QUERY_LENGTH = 200

    const val CHIP_DATE = "date"
    const val CHIP_DAY_PATTERN = "day_pattern"
    const val CHIP_TIME_WINDOW = "time_window"
    const val CHIP_TOPIC = "topic"
    const val CHIP_CUSTOM_CATEGORY = "custom_category"
    const val CHIP_TAG = "tag"
    const val CHIP_KEYWORD = "keyword"
    const val CHIP_AMOUNT = "amount"
    const val CHIP_REFUND = "refund"
    const val CHIP_REIMBURSE = "reimburse"
    const val CHIP_SORT = "sort"
    const val CHIP_RIGID = "rigid"
    const val CHIP_DIRECTION = "direction"

    private val RIGID_LATTE_CATEGORIES = setOf("交通", "居住", "医疗", "教育", "通讯")
    private val COMMUTE_OR_UTILITY_MERCHANT_TOKENS = listOf(
        "地铁", "公交", "巴士", "一卡通", "交通卡", "滴滴", "高德打车", "曹操", "t3", "出租车",
        "共享单车", "哈啰", "青桔", "加油", "停车", "高速", "过路费",
        "房租", "租金", "物业", "电费", "水费", "燃气", "煤气", "话费", "宽带", "话费充值",
    )
    private val FIXED_HOUSING_KEYWORDS = listOf(
        "房租", "租金", "房贷", "按揭", "物业费", "取暖费", "供暖费", "房屋押金",
    )
    private val FALSE_PET_TERMS = listOf(
        "天猫", "猫眼", "猫屎", "酷狗", "搜狗", "热狗", "狗不理",
    )

    val BUILTIN_CLUSTERS: List<AskTopicCluster> = listOf(
        AskTopicCluster(
            id = "coffee_tea",
            label = "咖啡茶饮",
            matchTerms = listOf(
                "瑞幸", "luckin", "星巴克", "starbucks", "manner", "库迪", "cotti",
                "m stand", "mstand", "tims", "seesaw", "皮爷", "peet", "蓝瓶",
                "喜茶", "heytea", "霸王茶姬", "chagee", "奈雪", "nayuki",
                "古茗", "茶百道", "蜜雪冰城", "mixue", "一点点", "coco都可", "coco",
                "沪上阿姨", "茶颜悦色", "书亦", "益禾堂", "柠季", "乐乐茶", "甜啦啦",
                "咖啡", "拿铁", "美式", "摩卡", "卡布奇诺", "星冰乐", "生椰",
                "奶茶", "果茶", "柠檬茶", "茶饮", "快乐水", "可乐", "百事", "雪碧", "元气森林", "气泡水",
            ),
            categoryKeywords = listOf("咖啡", "奶茶", "茶饮", "饮品"),
            excludeMerchantTerms = listOf("热狗", "美式汉堡", "美式炸鸡", "美式烤肉", "美式牛排", "美式快餐"),
        ),
        AskTopicCluster(
            id = "commute_taxi",
            label = "打车通勤",
            matchTerms = listOf(
                "滴滴", "didi", "高德打车", "高德易行", "曹操", "t3", "享道", "如祺",
                "花小猪", "首汽", "嘀嗒", "顺风车", "出租车", "网约车", "打车", "快车", "专车",
                "地铁", "轨道交通", "公交", "巴士", "一卡通", "交通卡", "乘车码",
                "共享单车", "哈啰", "青桔", "美团单车", "通勤", "出行",
            ),
            categoryKeywords = listOf("交通", "通勤", "出行"),
            excludeMerchantTerms = listOf("机票", "航空", "航班", "高铁", "火车票", "12306", "动车", "邮轮"),
        ),
        AskTopicCluster(
            id = "takeout",
            label = "外卖",
            matchTerms = listOf(
                "美团外卖", "饿了么", "淘宝闪购", "京东秒送", "美团闪购",
                "肯德基宅急送", "麦乐送", "必胜客宅急送", "外卖", "点餐", "配送费",
            ),
            categoryKeywords = listOf("外卖"),
            channelPrefixes = listOf("美团外卖", "饿了么", "美团-", "美团—", "美团 ", "饿了么-", "饿了么 "),
            requireCategoryMatchIfChannelPrefix = true,
        ),
        AskTopicCluster(
            id = "medical",
            label = "医疗买药",
            matchTerms = listOf(
                "药房", "大药房", "药店", "买药", "美团买药", "京东健康", "阿里健康",
                "叮当快药", "海王星辰", "老百姓", "益丰", "一心堂", "同仁堂",
                "医院", "诊所", "门诊", "社康", "挂号", "体检", "牙科", "口腔",
                "医保", "感冒", "退烧", "布洛芬", "医疗", "医药", "看病",
            ),
            categoryKeywords = listOf("医疗", "医药", "看病"),
            excludeCategories = setOf("宠物", "毛孩子"),
            excludeMerchantTerms = listOf("宠物医院", "动物医院", "兽医", "宠物诊所"),
        ),
        AskTopicCluster(
            id = "pet",
            label = "宠物",
            matchTerms = listOf(
                "宠物", "猫咪", "猫粮", "猫砂", "猫罐", "猫条", "猫抓板", "驱虫", "绝育", "疫苗",
                "宠物医院", "瑞鹏", "瑞派", "芭比堂", "波奇", "pidan", "皇家", "渴望", "爱肯拿", "麦富迪",
                "狗狗", "狗粮", "遛狗", "铲屎", "毛孩子", "修勾", "猫", "狗",
            ),
            categoryKeywords = listOf("宠物", "猫", "狗"),
        ),
        AskTopicCluster(
            id = "clothing",
            label = "服饰穿搭",
            matchTerms = listOf(
                "优衣库", "uniqlo", "zara", "ur", "h&m", "无印良品", "muji",
                "nike", "耐克", "adidas", "阿迪", "lululemon", "迪卡侬", "波司登",
                "李宁", "安踏", "斐乐", "fila", "得物", "唯品会",
                "衣服", "女装", "男装", "外套", "羽绒服", "卫衣", "裤子", "牛仔裤",
                "裙子", "鞋", "球鞋", "运动鞋", "靴子", "服饰", "穿搭",
            ),
            categoryKeywords = listOf("服饰", "穿搭", "服装"),
        ),
        AskTopicCluster(
            id = "subscription",
            label = "会员订阅",
            matchTerms = listOf(
                "会员", "订阅", "连续包月", "连续包年", "自动续费", "vip", "svip", "88vip", "plus会员",
                "icloud", "app store", "apple services", "netflix", "spotify", "youtube",
                "chatgpt", "openai", "claude", "copilot", "cursor", "notion", "wps",
                "百度网盘", "夸克网盘", "爱奇艺", "腾讯视频", "优酷", "芒果tv", "bilibili", "大会员",
                "qq音乐", "网易云音乐", "黑胶vip", "山姆会员费", "盒马x会员", "续费",
            ),
            categoryKeywords = listOf("会员", "订阅"),
        ),
        AskTopicCluster(
            id = "shopping",
            label = "购物消费",
            matchTerms = listOf("淘宝", "天猫", "京东", "拼多多", "抖音", "小红书", "唯品会", "得物", "网购", "购物", "百货", "商城"),
            categoryKeywords = listOf("购物", "网购"),
        ),
        AskTopicCluster(
            id = "groceries_daily",
            label = "买菜日用",
            matchTerms = listOf("买菜", "菜市场", "生鲜", "朴朴", "叮咚买菜", "小象超市", "美团买菜", "盒马", "山姆", "永辉", "大润发", "沃尔玛", "超市", "便利店", "711", "7-eleven", "全家", "罗森", "日用", "日用品"),
            categoryKeywords = listOf("日用", "买菜"),
        ),
        AskTopicCluster(
            id = "dining",
            label = "餐饮饮食",
            matchTerms = listOf("餐饮", "吃饭", "聚餐", "餐厅", "火锅", "烧烤", "烤肉", "面馆", "食堂", "早饭", "早餐", "午饭", "午餐", "晚饭", "晚餐", "夜宵", "宵夜", "零食", "水果", "甜品", "面包"),
            categoryKeywords = listOf("餐饮", "美食", "夜宵"),
        ),
        AskTopicCluster(
            id = "housing",
            label = "居住水电",
            matchTerms = listOf("房租", "租金", "房贷", "按揭", "物业", "水电", "电费", "水费", "燃气", "煤气", "暖气", "居住"),
            categoryKeywords = listOf("居住"),
        ),
        AskTopicCluster(
            id = "entertainment",
            label = "影音娱乐",
            matchTerms = listOf("电影", "影城", "猫眼", "淘票票", "游戏", "steam", "switch", "ktv", "剧本杀", "密室", "演唱会", "演出", "娱乐"),
            categoryKeywords = listOf("娱乐"),
        ),
        AskTopicCluster(
            id = "education",
            label = "学习教育",
            matchTerms = listOf("书", "书店", "课程", "网课", "培训", "学费", "考试", "报名费", "文具", "教育"),
            categoryKeywords = listOf("教育"),
        ),
        AskTopicCluster(
            id = "telecom",
            label = "话费宽带",
            matchTerms = listOf("话费", "流量", "宽带", "网费", "中国移动", "中国联通", "中国电信", "通讯"),
            categoryKeywords = listOf("通讯"),
        ),
        AskTopicCluster(
            id = "social_gift",
            label = "人情礼金",
            matchTerms = listOf("红包", "礼金", "随礼", "份子钱", "请客", "送礼", "压岁钱", "人情"),
            categoryKeywords = listOf("人情"),
        ),
    )

    private val TOPIC_TRIGGERS: List<Pair<Regex, String>> = listOf(
        Regex("""(?:肥宅快乐水|快乐水|冰美式|生椰拿铁|卡布奇诺|星冰乐|柠檬茶|气泡水|手冲|咖啡|拿铁|美式|摩卡|奶茶|果茶|茶饮|喝茶|下午茶)""", RegexOption.IGNORE_CASE) to "coffee_tea",
        Regex("""(?:网约车|出租车|打车|叫车|顺风车|通勤|坐地铁|乘地铁|坐公交|出行)""", RegexOption.IGNORE_CASE) to "commute_taxi",
        Regex("""(?:点外卖|叫外卖|外卖)""", RegexOption.IGNORE_CASE) to "takeout",
        Regex("""(?:买药|看病|医药费|医疗费|医疗|看牙|牙科|口腔|挂号|体检|医院|药店|药房)""", RegexOption.IGNORE_CASE) to "medical",
        Regex("""(?:猫主子|铲屎|毛孩子|修勾|宠物医院|宠物|猫咪|猫粮|猫砂|猫罐|猫条|狗狗|狗粮|遛狗|养猫|养狗|(?<!天)猫(?!眼|屎)|(?<!酷|搜|热)狗(?!不理))""", RegexOption.IGNORE_CASE) to "pet",
        Regex("""(?:买衣服|买鞋|衣服|穿搭|服饰|服装|外套|羽绒服|卫衣|裤子|牛仔裤|裙子|鞋子|球鞋|运动鞋|靴子)""", RegexOption.IGNORE_CASE) to "clothing",
        Regex("""(?:充会员|开会员|续费|会员|订阅|自动续费|连续包月|连续包年)""", RegexOption.IGNORE_CASE) to "subscription",
        Regex("""(?:网购|购物|买东西)""", RegexOption.IGNORE_CASE) to "shopping",
        Regex("""(?:买菜|菜市场|超市|便利店|日用品|日用|生鲜)""", RegexOption.IGNORE_CASE) to "groceries_daily",
        Regex("""(?:餐饮|吃饭|下馆子|聚餐|食堂|早饭|早餐|午饭|午餐|晚饭|晚餐|夜宵|宵夜)""", RegexOption.IGNORE_CASE) to "dining",
        Regex("""(?:房租|房贷|水电煤|水电费|水电|物业费|居住)""", RegexOption.IGNORE_CASE) to "housing",
        Regex("""(?:看电影|电影|娱乐|游戏|演唱会)""", RegexOption.IGNORE_CASE) to "entertainment",
        Regex("""(?:教育|培训|学费|买书|课程)""", RegexOption.IGNORE_CASE) to "education",
        Regex("""(?:话费|流量|宽带|网费|通讯)""", RegexOption.IGNORE_CASE) to "telecom",
        Regex("""(?:人情|礼金|随礼|份子钱|红包|请客)""", RegexOption.IGNORE_CASE) to "social_gift",
    )

    // Regexes for temporal parsing (ordered from longest/most specific to shorter)
    private val REGEX_ISO_DATE = Regex("""(?<![\d.])((?:19|20)\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})(?![\d.])""")
    private val REGEX_ISO_MONTH = Regex("""(?<![\d.])((?:19|20)\d{2})[/\-.](0?[1-9]|1[0-2])(?![\d.\-/])""")
    private val REGEX_EXPLICIT_YEAR_MONTH = Regex("""((?:19|20)\d{2})\s*年\s*([一二三四五六七八九十0-9]{1,2})\s*月(?:份)?""")
    private val REGEX_REL_YEAR_MONTH = Regex("""(今年|去年|前年|本年)\s*([一二三四五六七八九十0-9]{1,2})\s*月(?:份)?""")
    private val REGEX_EXPLICIT_YEAR = Regex("""((?:19|20)\d{2})\s*年""")
    private val REGEX_MULTI_MONTH = Regex("""(前两个月|前2个月|近两个月|最近两个月|近2个月|近三个月|最近三个月|过去三个月|近3个月|最近3个月|半年内|近半年|最近半年|过去半年|近六个月|近6个月)""")
    private val REGEX_SINGLE_REL_MONTH = Regex("""(上上个月|上个月|上月|这个月|本月|当月)""")
    private val REGEX_REL_YEAR = Regex("""(今年|本年|去年|上一年|前年)""")
    private val REGEX_REL_WEEK = Regex("""(上个?周|上星期|上礼拜|这周|本周|这星期|本星期|这礼拜)""")
    private val REGEX_REL_DAY = Regex("""(大前天|前天|昨天|昨日|今天|今日|今早|今晨|今晚|昨早|昨晨|昨晚|前晚)""")
    private val REGEX_NAMED_MONTH = Regex("""(?<![个每0-9一二三四五六七八九十])(十二|十一|十|[一二三四五六七八九]|1[0-2]|0?[1-9])\s*月(?:份)?(?![底初0-9日号])""")

    private val REGEX_DAY_PATTERN = Regex("""(周六日|双休日|礼拜六日|周末|工作日|周内|上班日)""")
    private val REGEX_LATE_NIGHT = Regex("""(22\s*[:：]?\s*00\s*[以之]?后|22\s*点\s*[以之]?后|晚上?\s*[1十]0\s*点\s*[以之]?后|深夜|夜宵|宵夜|半夜|夜间|夜里)""")
    private val REGEX_MORNING = Regex("""(早餐时段|早高峰|早上|早晨|清晨|早餐|早饭|早点|今早|昨早|今晨|昨晨)""")

    // Amount modifiers
    private const val AMT_NUM = """(?:[0-9]{1,9}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[零一二两三四五六七八九十百千万壹贰叁肆伍陆柒捌玖拾佰仟点]+)"""
    private val REGEX_AMT_BETWEEN = Regex("""(?<![A-Za-z0-9\-])($AMT_NUM)\s*(?:元|块|圆)?\s*(?:到|至|-|~|～)\s*($AMT_NUM)\s*(?:元|块|圆)?(?![A-Za-z0-9\-])""")
    private val REGEX_AMT_GT = Regex("""(?:超过|大于|高于|多于)\s*($AMT_NUM)\s*(?:元|块|圆)?""")
    private val REGEX_AMT_GE_PRE = Regex("""(?:满|至少|不少于|不低于|起)\s*($AMT_NUM)\s*(?:元|块|圆)?""")
    private val REGEX_AMT_GE_POST = Regex("""($AMT_NUM)\s*(?:元|块|圆)?\s*(?:以上|及以上|起)""")
    private val REGEX_AMT_LT = Regex("""(?:不到|低于|少于|小于|不足)\s*($AMT_NUM)\s*(?:元|块|圆)?""")
    private val REGEX_AMT_LE_PRE = Regex("""(?:不超过|至多|最多)\s*($AMT_NUM)\s*(?:元|块|圆)?""")
    private val REGEX_AMT_LE_POST = Regex("""($AMT_NUM)\s*(?:元|块|圆)?\s*(?:以内|以下|及以下)""")
    private val REGEX_AMT_SMALL = Regex("""小额(?:消费|支出|账单)?""")
    private val REGEX_AMT_LARGE = Regex("""大额(?:消费|支出|账单)?""")

    // State / intent / filler words
    private val REGEX_SORT_MAX = Regex("""(?:最贵的?|最高的一笔|最大的一笔|花得最多的一笔|最贵一笔|单笔最高)""")
    private val REGEX_REFUNDED = Regex("""(?:退过款的?|有退款的?|含退款的?|退了款的?|部分退款|退款的?)""")
    private val REGEX_REIMBURSE = Regex("""(?:待报销的?|未报销的?|可报销的?|要报销的?|需报销的?)""")
    private val REGEX_INCOME = Regex("""(?:收入|赚了多少|挣了多少|赚了|挣了|进账|入账|发了多少工资|工资多少|奖金多少)""")
    private val REGEX_EXPENSE_HINT = Regex("""(?:花了|花掉|花费|消费|开销|支出|花销|实付|净支出)""")
    private val REGEX_QUESTION_CUE = Regex("""(?:多少|花掉|花了|花费|开销|消费|支出|赚了|挣了|几次|几笔|哪家|哪个|最贵|最高|均价|平均|汇总|统计|一共|总共|合计|总计|累计|明细|账单)""")
    private val REGEX_INLINE_TAG = Regex("""#([^\s#,，;；/、#]{1,20})""")

    private val MULTI_CHAR_FILLER_REGEX = Regex(
        """(?:请问|帮我|查一下|查查|看看|算算|统计一下|统计|汇总|一共|总共|合计|总计|累计|花掉|花了|花费|花销|开销|消费|支出|赚了|挣了|进账|入账|多少钱|多少|有哪些|哪些|有什么|什么|有几笔|有几次|哪几笔|哪几次|哪几个|几笔|几次|哪家|哪个|最贵的?|最高|均价|平均|时候|时段|之间|块钱|账单|记录|明细|去吃|去喝|去买|去坐|吃过|喝过|买过|点过|坐过|我们)""",
    )
    private val SINGLE_CHAR_FILLER_REGEX = Regex(
        """(?<![\u4e00-\u9fa5A-Za-z0-9])(?:我|在|的|了|吗|呢|啊|吧|呀|哦|嘛|里|内|中|元|块|圆|笔|次|钱|都|是|有|去|买|喝|吃|坐|点|看|查|算)(?![\u4e00-\u9fa5A-Za-z0-9])|(?:的|了|吗|呢)(?=\s|$)""",
    )

    fun parse(
        rawQuery: String,
        context: AskLedgerContext = AskLedgerContext(),
        removedChips: Set<String> = emptySet(),
        forceStats: Boolean = false,
    ): AskFilterSpec {
        val normalized = normalize(rawQuery).replace(Regex("\\s+"), " ").trim().take(MAX_QUERY_LENGTH)
        if (normalized.isEmpty()) {
            return AskFilterSpec(
                rawQuery = rawQuery,
                normalizedQuery = "",
                intent = if (forceStats) AskIntent.ASK_STATS else AskIntent.KEYWORD_SEARCH,
                removedChips = removedChips,
            )
        }

        val today = Instant.ofEpochMilli(context.nowMs).atZone(context.zoneId).toLocalDate()
        var working = normalized

        // 1. Extract inline #tags first
        val tags = mutableListOf<String>()
        if ('#' in working) {
            working = REGEX_INLINE_TAG.replace(working) { m ->
                BillTags.normalizeTagName(m.groupValues[1])?.let { tag ->
                    if (tags.none { it.equals(tag, ignoreCase = true) }) tags.add(tag)
                }
                " "
            }
        }

        // 2. Time of day window (before number/date stripping)
        var timeWindow: AskTimeWindow? = null
        var implicitDinnerOrBreakfastTopic: String? = null
        REGEX_LATE_NIGHT.find(working)?.let { m ->
            timeWindow = AskTimeWindow.LATE_NIGHT
            if (m.value == "夜宵" || m.value == "宵夜") {
                implicitDinnerOrBreakfastTopic = "dining"
            }
            working = working.replaceRange(m.range, " ")
        }
        if (timeWindow == null) {
            REGEX_MORNING.find(working)?.let { m ->
                timeWindow = AskTimeWindow.MORNING
                if (m.value in setOf("早餐", "早饭", "早点")) {
                    implicitDinnerOrBreakfastTopic = "dining"
                }
                if (m.value.startsWith("今")) {
                    working = working.replaceRange(m.range, " 今天 ")
                } else if (m.value.startsWith("昨")) {
                    working = working.replaceRange(m.range, " 昨天 ")
                } else {
                    working = working.replaceRange(m.range, " ")
                }
            }
        }

        // 3. Day of week pattern (周末 / 工作日)
        var dayPattern: AskDayPattern? = null
        REGEX_DAY_PATTERN.find(working)?.let { m ->
            dayPattern = if (m.value.contains("工作日") || m.value.contains("周内") || m.value.contains("上班日")) {
                AskDayPattern.WORKDAY
            } else {
                AskDayPattern.WEEKEND
            }
            working = working.replaceRange(m.range, " ")
        }

        // 4. Date range extraction (longest patterns first)
        val hasAsciiDigit = working.any { it in '0'..'9' }
        val hasAnyNumChar = hasAsciiDigit || working.any { it in "零一二两三四五六七八九十百千万壹贰叁肆伍陆柒捌玖拾佰仟" }
        var dateRange: AskDateRange? = null
        fun consumeDate(range: IntRange, resolved: AskDateRange) {
            if (dateRange == null) {
                dateRange = resolved
                working = working.replaceRange(range, " ")
            }
        }

        if (hasAsciiDigit) {
            REGEX_ISO_DATE.find(working)?.let { m ->
                val yr = m.groupValues[1].toIntOrNull()
                val mo = m.groupValues[2].toIntOrNull()
                val da = m.groupValues[3].toIntOrNull()
                val ld = if (yr != null && mo != null && da != null) {
                    runCatching { LocalDate.of(yr, mo, da) }.getOrNull()
                } else {
                    null
                }
                if (ld != null) {
                    consumeDate(
                        m.range,
                        AskDateRange(
                            startMs = ld.atStartOfDay(context.zoneId).toInstant().toEpochMilli(),
                            endMs = ld.plusDays(1).atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L,
                            label = ld.toString(),
                            spanMonths = 1,
                        ),
                    )
                }
            }
            if (dateRange == null) {
                REGEX_ISO_MONTH.find(working)?.let { m ->
                    val yr = m.groupValues[1].toIntOrNull()
                    val mo = m.groupValues[2].toIntOrNull()
                    if (yr != null && mo != null && mo in 1..12) {
                        val ym = YearMonth.of(yr, mo)
                        consumeDate(m.range, monthRange(ym, "${yr}年${mo}月", context.zoneId))
                    }
                }
            }
            if (dateRange == null) {
                REGEX_EXPLICIT_YEAR_MONTH.find(working)?.let { m ->
                    val yr = m.groupValues[1].toIntOrNull()
                    val mo = SpokenNumberParser.parseSmallInt(m.groupValues[2])
                    if (yr != null && mo != null && mo in 1..12) {
                        val ym = YearMonth.of(yr, mo)
                        consumeDate(m.range, monthRange(ym, "${yr}年${mo}月", context.zoneId))
                    }
                }
            }
        }
        if (dateRange == null && hasAnyNumChar) {
            REGEX_REL_YEAR_MONTH.find(working)?.let { m ->
                val yr = when (m.groupValues[1]) {
                    "去年" -> today.year - 1
                    "前年" -> today.year - 2
                    else -> today.year
                }
                val mo = SpokenNumberParser.parseSmallInt(m.groupValues[2])
                if (mo != null && mo in 1..12) {
                    val ym = YearMonth.of(yr, mo)
                    val label = if (yr == today.year) "${mo}月" else "${yr}年${mo}月"
                    consumeDate(m.range, monthRange(ym, label, context.zoneId))
                }
            }
        }
        if (dateRange == null) {
            REGEX_MULTI_MONTH.find(working)?.let { m ->
                val token = m.value
                val currentYm = YearMonth.from(today)
                val resolved = when {
                    token.startsWith("前") -> {
                        val startYm = currentYm.minusMonths(2)
                        val endYm = currentYm.minusMonths(1)
                        AskDateRange(
                            startMs = startYm.atDay(1).atStartOfDay(context.zoneId).toInstant().toEpochMilli(),
                            endMs = endYm.plusMonths(1).atDay(1).atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L,
                            label = "前两个月",
                            spanMonths = 2,
                        )
                    }
                    token.contains("两") || token.contains("2") -> {
                        val startDate = today.minusMonths(2)
                        AskDateRange(
                            startMs = startDate.atStartOfDay(context.zoneId).toInstant().toEpochMilli(),
                            endMs = today.plusDays(1).atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L,
                            label = "近两个月",
                            spanMonths = 3,
                        )
                    }
                    token.contains("半") || token.contains("六") || token.contains("6") -> {
                        val startDate = today.minusMonths(6)
                        AskDateRange(
                            startMs = startDate.atStartOfDay(context.zoneId).toInstant().toEpochMilli(),
                            endMs = today.plusDays(1).atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L,
                            label = "半年内",
                            spanMonths = 6,
                        )
                    }
                    else -> {
                        val startDate = today.minusMonths(3)
                        AskDateRange(
                            startMs = startDate.atStartOfDay(context.zoneId).toInstant().toEpochMilli(),
                            endMs = today.plusDays(1).atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L,
                            label = "近三个月",
                            spanMonths = 3,
                        )
                    }
                }
                consumeDate(m.range, resolved)
            }
        }
        if (dateRange == null) {
            REGEX_SINGLE_REL_MONTH.find(working)?.let { m ->
                val currentYm = YearMonth.from(today)
                val resolved = when (m.value) {
                    "上上个月" -> monthRange(currentYm.minusMonths(2), "上上个月", context.zoneId)
                    "上个月", "上月" -> monthRange(currentYm.minusMonths(1), "上个月", context.zoneId)
                    else -> monthRange(currentYm, "这个月", context.zoneId)
                }
                consumeDate(m.range, resolved)
            }
        }
        if (dateRange == null && hasAsciiDigit) {
            REGEX_EXPLICIT_YEAR.find(working)?.let { m ->
                val yr = m.groupValues[1].toIntOrNull()
                if (yr != null && yr in 2000..2100) {
                    val startMs = LocalDate.of(yr, 1, 1).atStartOfDay(context.zoneId).toInstant().toEpochMilli()
                    val endMs = LocalDate.of(yr + 1, 1, 1).atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L
                    consumeDate(m.range, AskDateRange(startMs, endMs, "${yr}年", 12))
                }
            }
        }
        if (dateRange == null) {
            REGEX_REL_YEAR.find(working)?.let { m ->
                val (yr, label) = when (m.value) {
                    "去年", "上一年" -> (today.year - 1) to "去年"
                    "前年" -> (today.year - 2) to "前年"
                    else -> today.year to "今年"
                }
                val startMs = LocalDate.of(yr, 1, 1).atStartOfDay(context.zoneId).toInstant().toEpochMilli()
                val endMs = LocalDate.of(yr + 1, 1, 1).atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L
                consumeDate(m.range, AskDateRange(startMs, endMs, label, 12))
            }
        }
        if (dateRange == null) {
            REGEX_REL_WEEK.find(working)?.let { m ->
                val thisMonday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
                val isLast = m.value.startsWith("上")
                val startDay = if (isLast) thisMonday.minusWeeks(1) else thisMonday
                val endDayExclusive = startDay.plusWeeks(1)
                consumeDate(
                    m.range,
                    AskDateRange(
                        startMs = startDay.atStartOfDay(context.zoneId).toInstant().toEpochMilli(),
                        endMs = endDayExclusive.atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L,
                        label = if (isLast) "上周" else "这周",
                        spanMonths = if (startDay.monthValue == endDayExclusive.minusDays(1).monthValue) 1 else 2,
                    ),
                )
            }
        }
        if (dateRange == null) {
            REGEX_REL_DAY.find(working)?.let { m ->
                val targetDay = when (m.value) {
                    "大前天" -> today.minusDays(3)
                    "前天", "前晚" -> today.minusDays(2)
                    "昨天", "昨日", "昨早", "昨晨", "昨晚" -> today.minusDays(1)
                    else -> today
                }
                val label = when {
                    m.value.startsWith("大前") -> "大前天"
                    m.value.startsWith("前") -> "前天"
                    m.value.startsWith("昨") -> "昨天"
                    else -> "今天"
                }
                consumeDate(
                    m.range,
                    AskDateRange(
                        startMs = targetDay.atStartOfDay(context.zoneId).toInstant().toEpochMilli(),
                        endMs = targetDay.plusDays(1).atStartOfDay(context.zoneId).toInstant().toEpochMilli() - 1L,
                        label = label,
                        spanMonths = 1,
                    ),
                )
            }
        }
        if (dateRange == null && hasAnyNumChar) {
            REGEX_NAMED_MONTH.find(working)?.let { m ->
                val mo = SpokenNumberParser.parseSmallInt(m.groupValues[1])
                if (mo != null && mo in 1..12) {
                    val targetYear = if (mo > today.monthValue) today.year - 1 else today.year
                    val ym = YearMonth.of(targetYear, mo)
                    val label = if (targetYear == today.year) "${mo}月" else "${targetYear}年${mo}月"
                    consumeDate(m.range, monthRange(ym, label, context.zoneId))
                }
            }
        }

        // 5. Status / sort / direction modifiers
        var sortOrder = AskSortOrder.TIME_DESC
        REGEX_SORT_MAX.find(working)?.let { m ->
            sortOrder = AskSortOrder.AMOUNT_DESC
            working = working.replaceRange(m.range, " ")
        }

        var onlyRefunded = false
        if ('退' in working) {
            REGEX_REFUNDED.find(working)?.let { m ->
                onlyRefunded = true
                working = working.replaceRange(m.range, " ")
            }
        }

        var onlyReimbursePending = false
        if ("报销" in working) {
            REGEX_REIMBURSE.find(working)?.let { m ->
                onlyReimbursePending = true
                working = working.replaceRange(m.range, " ")
            }
        }

        var directionExplicit = false
        var explicitDirection: Direction? = null
        if (REGEX_INCOME.containsMatchIn(working)) {
            directionExplicit = true
            explicitDirection = Direction.INCOME
            working = REGEX_INCOME.replace(working, " ")
        }

        val hasQuestionCue = REGEX_QUESTION_CUE.containsMatchIn(normalized) ||
            REGEX_EXPENSE_HINT.containsMatchIn(normalized) ||
            directionExplicit

        // 6. Amount modifiers
        var minAmountCents: Long? = null
        var maxAmountCents: Long? = null
        var amountLabel: String? = null

        fun parseAmtCents(numToken: String): Long? {
            val dec = SpokenNumberParser.parseNumber(numToken) ?: return null
            if (dec <= BigDecimal.ZERO) return null
            val cents = dec.multiply(BigDecimal(100)).toLong()
            return cents.takeIf { it in 1L..Money.MAX_CENTS }
        }

        fun formatAmtShort(cents: Long): String {
            val formatted = Money.format(cents)
            return if (formatted.endsWith(".00")) formatted.dropLast(3) else formatted
        }

        if (hasAnyNumChar) {
            REGEX_AMT_BETWEEN.find(working)?.let { m ->
                val compactMatch = m.value.replace(" ", "")
                val hasUnitOrTilde = compactMatch.any { it in charArrayOf('元', '块', '圆', '到', '至', '~', '～') }
                val a = parseAmtCents(m.groupValues[1])
                val b = parseAmtCents(m.groupValues[2])
                if (a != null && b != null && (hasUnitOrTilde || (a < b && compactMatch != "7-11"))) {
                    val lo = minOf(a, b)
                    val hi = maxOf(a, b)
                    minAmountCents = lo
                    maxAmountCents = hi
                    amountLabel = "¥${formatAmtShort(lo)}~${formatAmtShort(hi)}"
                    working = working.replaceRange(m.range, " ")
                }
            }
            if (minAmountCents == null && maxAmountCents == null) {
                REGEX_AMT_GT.find(working)?.let { m ->
                    parseAmtCents(m.groupValues[1])?.let { c ->
                        minAmountCents = (c + 1L).coerceAtMost(Money.MAX_CENTS)
                        amountLabel = "超过 ¥${formatAmtShort(c)}"
                        working = working.replaceRange(m.range, " ")
                    }
                }
            }
            if (minAmountCents == null) {
                (REGEX_AMT_GE_PRE.find(working) ?: REGEX_AMT_GE_POST.find(working))?.let { m ->
                    parseAmtCents(m.groupValues[1])?.let { c ->
                        minAmountCents = c
                        amountLabel = "满 ¥${formatAmtShort(c)}"
                        working = working.replaceRange(m.range, " ")
                    }
                }
            }
            if (maxAmountCents == null) {
                REGEX_AMT_LT.find(working)?.let { m ->
                    parseAmtCents(m.groupValues[1])?.let { c ->
                        maxAmountCents = (c - 1L).coerceAtLeast(1L)
                        amountLabel = "不到 ¥${formatAmtShort(c)}"
                        working = working.replaceRange(m.range, " ")
                    }
                }
            }
            if (maxAmountCents == null) {
                (REGEX_AMT_LE_PRE.find(working) ?: REGEX_AMT_LE_POST.find(working))?.let { m ->
                    parseAmtCents(m.groupValues[1])?.let { c ->
                        maxAmountCents = c
                        amountLabel = "¥${formatAmtShort(c)} 以内"
                        working = working.replaceRange(m.range, " ")
                    }
                }
            }
        }
        REGEX_AMT_SMALL.find(working)?.let { m ->
            if (minAmountCents == null && maxAmountCents == null) {
                maxAmountCents = 3_500L
                amountLabel = "小额 ≤¥35"
            }
            working = working.replaceRange(m.range, " ")
        }
        if (minAmountCents == null && maxAmountCents == null) {
            REGEX_AMT_LARGE.find(working)?.let { m ->
                minAmountCents = 50_000L
                amountLabel = "大额 ≥¥500"
                working = working.replaceRange(m.range, " ")
            }
        }

        // Combine min+max label if both were matched separately
        if (minAmountCents != null && maxAmountCents != null && amountLabel?.contains("~") != true) {
            amountLabel = "¥${formatAmtShort(minAmountCents!!)}~${formatAmtShort(maxAmountCents!!)}"
        }

        // 7. Topic / custom category / tag / free keyword extraction
        var topicCluster: AskTopicCluster? = null
        var customCategoryMatch: String? = null
        val leftoverPreTopic = working.replace(Regex("\\s+"), " ").trim()

        // First check explicit user custom categories sorted longest-first
        val matchedCustomCat = context.customCategories
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .sortedByDescending { it.length }
            .firstOrNull { cat ->
                leftoverPreTopic.contains(cat, ignoreCase = true) ||
                    normalized.contains(cat, ignoreCase = true)
            }

        // Check known hashtags mentioned without '#' when no custom category matched directly
        if (tags.isEmpty() && context.knownTags.isNotEmpty()) {
            val matchedKnownTag = context.knownTags
                .mapNotNull { BillTags.normalizeTagName(it) }
                .sortedByDescending { it.length }
                .firstOrNull { tag ->
                    leftoverPreTopic.contains(tag, ignoreCase = true)
                }
            if (matchedKnownTag != null && matchedCustomCat == null) {
                // Only treat as tag filter if it isn't just a generic builtin cluster word
                val isBuiltinWord = TOPIC_TRIGGERS.any { it.first.containsMatchIn(matchedKnownTag) }
                if (!isBuiltinWord) {
                    tags.add(matchedKnownTag)
                    working = working.replace(matchedKnownTag, " ", ignoreCase = true)
                }
            }
        }

        // Check built-in synonym clusters
        val matchedClusterPair = TOPIC_TRIGGERS.firstNotNullOfOrNull { (regex, clusterId) ->
            if (regex.containsMatchIn(working)) regex to clusterId else null
        }

        if (matchedClusterPair != null) {
            val baseCluster = BUILTIN_CLUSTERS.first { it.id == matchedClusterPair.second }
            // Also link user custom categories whose names resonate with this cluster
            val extraCustomCats = context.customCategories
                .map { it.trim() }
                .filter { cat ->
                    cat.isNotEmpty() && (
                        baseCluster.matchTerms.any { term -> cat.contains(term, ignoreCase = true) } ||
                            baseCluster.categoryKeywords.any { kw -> cat.contains(kw, ignoreCase = true) }
                        )
                }
            topicCluster = if (extraCustomCats.isNotEmpty()) {
                baseCluster.copy(
                    categoryKeywords = (baseCluster.categoryKeywords + extraCustomCats).distinct(),
                )
            } else {
                baseCluster
            }
            working = matchedClusterPair.first.replace(working, " ")
        } else if (matchedCustomCat != null) {
            customCategoryMatch = matchedCustomCat
            working = working.replace(matchedCustomCat, " ", ignoreCase = true)
        } else if (implicitDinnerOrBreakfastTopic != null) {
            topicCluster = BUILTIN_CLUSTERS.firstOrNull { it.id == implicitDinnerOrBreakfastTopic }
        }

        // Clean leftover natural-language filler tokens into free keywords
        val cleanedRemainder = cleanFreeKeywords(working)
        val freeKeywords = if (cleanedRemainder.isNotEmpty()) {
            cleanedRemainder.split(Regex("\\s+")).filter { it.isNotEmpty() }
        } else {
            emptyList()
        }

        // 8. Intent determination (before applying chip removals!)
        val hasStructuredSignal = dateRange != null ||
            dayPattern != null ||
            timeWindow != null ||
            minAmountCents != null ||
            maxAmountCents != null ||
            onlyRefunded ||
            onlyReimbursePending ||
            sortOrder == AskSortOrder.AMOUNT_DESC ||
            directionExplicit ||
            hasQuestionCue

        val intent = if (forceStats || hasStructuredSignal) {
            AskIntent.ASK_STATS
        } else {
            AskIntent.KEYWORD_SEARCH
        }

        // Default direction in ASK_STATS is EXPENSE unless user asked about income or removed direction chip
        val rawDirection: Direction? = when {
            directionExplicit -> explicitDirection
            intent == AskIntent.ASK_STATS -> Direction.EXPENSE
            else -> null
        }

        // 9. Apply removedChips for interactive "×" chip removal
        val effectiveDateRange = if (CHIP_DATE in removedChips) null else dateRange
        val effectiveDayPattern = if (CHIP_DAY_PATTERN in removedChips) null else dayPattern
        val effectiveTimeWindow = if (CHIP_TIME_WINDOW in removedChips) null else timeWindow
        val effectiveTopic = if (CHIP_TOPIC in removedChips) null else topicCluster
        val effectiveCustomCat = if (CHIP_CUSTOM_CATEGORY in removedChips) null else customCategoryMatch
        val effectiveTags = tags.filterNot { "${CHIP_TAG}:$it" in removedChips || CHIP_TAG in removedChips }
        val effectiveFreeKeywords = if (CHIP_KEYWORD in removedChips) emptyList() else freeKeywords
        val effectiveMinCents = if (CHIP_AMOUNT in removedChips) null else minAmountCents
        val effectiveMaxCents = if (CHIP_AMOUNT in removedChips) null else maxAmountCents
        val effectiveAmtLabel = if (CHIP_AMOUNT in removedChips) null else amountLabel
        val effectiveRefund = if (CHIP_REFUND in removedChips) false else onlyRefunded
        val effectiveReimburse = if (CHIP_REIMBURSE in removedChips) false else onlyReimbursePending
        val effectiveSort = if (CHIP_SORT in removedChips) AskSortOrder.TIME_DESC else sortOrder
        val effectiveDirection = if (CHIP_DIRECTION in removedChips) null else rawDirection

        val specWithoutChips = AskFilterSpec(
            rawQuery = rawQuery,
            normalizedQuery = normalized,
            intent = intent,
            dateRange = effectiveDateRange,
            dayPattern = effectiveDayPattern,
            timeWindow = effectiveTimeWindow,
            topicCluster = effectiveTopic,
            customCategoryMatch = effectiveCustomCat,
            tags = effectiveTags,
            freeKeywords = effectiveFreeKeywords,
            minAmountCents = effectiveMinCents,
            maxAmountCents = effectiveMaxCents,
            amountLabel = effectiveAmtLabel,
            direction = effectiveDirection,
            directionExplicit = directionExplicit && CHIP_DIRECTION !in removedChips,
            sortOrder = effectiveSort,
            onlyRefunded = effectiveRefund,
            onlyReimbursePending = effectiveReimburse,
            removedChips = removedChips,
        )

        return specWithoutChips.copy(chips = buildChips(specWithoutChips))
    }

    fun buildChips(spec: AskFilterSpec): List<AskConditionChip> {
        val chips = mutableListOf<AskConditionChip>()
        spec.dateRange?.let { chips += AskConditionChip(CHIP_DATE, it.label, "peach") }
        spec.dayPattern?.let {
            chips += AskConditionChip(
                CHIP_DAY_PATTERN,
                if (it == AskDayPattern.WEEKEND) "周末" else "工作日",
                "sky",
            )
        }
        spec.timeWindow?.let {
            chips += AskConditionChip(
                CHIP_TIME_WINDOW,
                if (it == AskTimeWindow.LATE_NIGHT) "深夜 22:00-05:00" else "早上 06:00-09:30",
                "lavender",
            )
        }
        spec.topicCluster?.let { chips += AskConditionChip(CHIP_TOPIC, it.label, "mint") }
        spec.customCategoryMatch?.let { chips += AskConditionChip(CHIP_CUSTOM_CATEGORY, it, "mint") }
        for (tag in spec.tags) {
            chips += AskConditionChip("$CHIP_TAG:$tag", "#$tag", "sky")
        }
        if (spec.freeKeywords.isNotEmpty()) {
            chips += AskConditionChip(CHIP_KEYWORD, spec.freeKeywords.joinToString(" "), "peach")
        }
        spec.amountLabel?.let { chips += AskConditionChip(CHIP_AMOUNT, it, "butter") }
        if (spec.onlyRefunded) chips += AskConditionChip(CHIP_REFUND, "含退款", "mint")
        if (spec.onlyReimbursePending) chips += AskConditionChip(CHIP_REIMBURSE, "待报销", "butter")
        if (spec.sortOrder == AskSortOrder.AMOUNT_DESC) chips += AskConditionChip(CHIP_SORT, "最贵优先", "peach")
        when (spec.excludeRigidMode) {
            AskRigidExclusionMode.LATTE_NON_COMMUTE ->
                chips += AskConditionChip(CHIP_RIGID, "非交通刚需", "butter")
            AskRigidExclusionMode.FIXED_HOUSING_INSTALLMENT ->
                chips += AskConditionChip(CHIP_RIGID, "不含房租分期", "sky")
            AskRigidExclusionMode.NONE -> Unit
        }
        spec.direction?.let { dir ->
            chips += AskConditionChip(
                CHIP_DIRECTION,
                if (dir == Direction.INCOME) "收入" else "净支出",
                if (dir == Direction.INCOME) "mint" else "peach",
            )
        }
        return chips
    }

    /**
     * Evaluate [spec] in memory over [bills] and compute summary metrics + distribution bars.
     */
    fun evaluate(
        bills: List<AskBillRecord>,
        spec: AskFilterSpec,
        context: AskLedgerContext = AskLedgerContext(),
    ): AskEvaluationResult {
        val brandCache = HashMap<String, Pair<String, String>>()
        val matched = bills.filter { bill ->
            matchesBill(bill, spec, context, brandCache)
        }.let { filtered ->
            if (spec.sortOrder == AskSortOrder.AMOUNT_DESC) {
                filtered.sortedWith(
                    compareByDescending<AskBillRecord> { it.netAmountCents }
                        .thenByDescending { it.occurredAt }
                        .thenByDescending { it.id },
                )
            } else {
                filtered.sortedWith(
                    compareByDescending<AskBillRecord> { it.occurredAt }
                        .thenByDescending { it.id },
                )
            }
        }

        var expenseCount = 0
        var incomeCount = 0
        var totalExpenseCents = 0L
        var totalIncomeCents = 0L
        var totalRefundedCents = 0L

        for (bill in matched) {
            if (bill.direction == Direction.INCOME) {
                incomeCount++
                totalIncomeCents += bill.netAmountCents
            } else {
                expenseCount++
                totalExpenseCents += bill.netAmountCents
                totalRefundedCents += bill.effectiveRefundedCents
            }
        }

        val primaryTotalCents = when (spec.direction) {
            Direction.INCOME -> totalIncomeCents
            Direction.EXPENSE -> totalExpenseCents
            null -> totalExpenseCents - totalIncomeCents
        }
        val relevantCount = when (spec.direction) {
            Direction.INCOME -> incomeCount
            Direction.EXPENSE -> expenseCount
            null -> matched.size
        }
        val avgAmountCents = if (relevantCount > 0) kotlin.math.round(primaryTotalCents.toDouble() / relevantCount.toDouble()).toLong() else 0L

        val maxCandidate = matched
            .filter { spec.direction == null || it.direction == spec.direction }
            .maxWithOrNull(compareBy<AskBillRecord> { it.netAmountCents }.thenByDescending { it.occurredAt })
        val maxSingle = maxCandidate?.let {
            val resolvedName = MerchantBrandNormalizer.resolveBrand(it.merchant, context.brandOverrides, context.payeeAliases).brandName
            AskMaxSingleRecord(
                id = it.id,
                merchant = resolvedName.ifBlank { it.merchant.ifBlank { it.category } },
                category = it.category,
                amountCents = it.netAmountCents,
                occurredAt = it.occurredAt,
            )
        }

        val distribution = computeDistribution(matched, spec, context.zoneId)

        return AskEvaluationResult(
            spec = spec,
            matchedBills = matched,
            matchedCount = matched.size,
            expenseCount = expenseCount,
            incomeCount = incomeCount,
            totalExpenseCents = totalExpenseCents,
            totalIncomeCents = totalIncomeCents,
            totalRefundedCents = totalRefundedCents,
            primaryTotalCents = primaryTotalCents,
            avgAmountCents = avgAmountCents,
            maxSingle = maxSingle,
            distribution = distribution,
        )
    }

    fun matchesBill(
        bill: AskBillRecord,
        spec: AskFilterSpec,
        context: AskLedgerContext,
    ): Boolean = matchesBill(bill, spec, context, null)

    private fun matchesBill(
        bill: AskBillRecord,
        spec: AskFilterSpec,
        context: AskLedgerContext,
        brandCache: MutableMap<String, Pair<String, String>>?,
    ): Boolean {
        if (bill.state != "POSTED") return false
        if (bill.direction == Direction.INCOME && bill.reimburseOffsetBatchUid.isNotEmpty()) return false
        if (spec.direction != null && bill.direction != spec.direction) return false

        val net = bill.netAmountCents
        if (!spec.onlyRefunded && net <= 0L) return false
        if (spec.minAmountCents != null && net < spec.minAmountCents) return false
        if (spec.maxAmountCents != null && net > spec.maxAmountCents) return false

        if (spec.onlyRefunded && bill.effectiveRefundedCents <= 0L) return false
        if (spec.onlyReimbursePending && bill.reimburseStatus != "PENDING") return false
        if (spec.excludePaymentPlan && bill.origin == "payment-plan") return false
        if (spec.excludeReimbursed && bill.reimburseStatus == "REIMBURSED") return false

        when (spec.excludeRigidMode) {
            AskRigidExclusionMode.LATTE_NON_COMMUTE -> if (!isLatteEligible(bill)) return false
            AskRigidExclusionMode.FIXED_HOUSING_INSTALLMENT -> if (!isDailyNonFixed(bill)) return false
            AskRigidExclusionMode.NONE -> Unit
        }

        spec.dateRange?.let { dr ->
            if (bill.occurredAt < dr.startMs || bill.occurredAt > dr.endMs) return false
        }

        spec.dayPattern?.let { dp ->
            val dow = Instant.ofEpochMilli(bill.occurredAt).atZone(context.zoneId).dayOfWeek
            val isWeekend = dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY
            if (dp == AskDayPattern.WEEKEND && !isWeekend) return false
            if (dp == AskDayPattern.WORKDAY && isWeekend) return false
        }

        spec.timeWindow?.let { tw ->
            when (tw) {
                AskTimeWindow.LATE_NIGHT -> if (!matchesLateNight(bill, context.zoneId)) return false
                AskTimeWindow.MORNING -> if (!matchesMorningWindow(bill, context.zoneId)) return false
            }
        }

        if (spec.tags.isNotEmpty()) {
            val billTags = BillTags.extract(bill.note).map { it.lowercase(Locale.ROOT) }.toSet()
            if (spec.tags.any { it.lowercase(Locale.ROOT) !in billTags }) return false
        }

        spec.customCategoryMatch?.let { customCat ->
            val catMatch = bill.category.equals(customCat, ignoreCase = true) ||
                bill.category.contains(customCat, ignoreCase = true) ||
                bill.subCategory.equals(customCat, ignoreCase = true) ||
                bill.subCategory.contains(customCat, ignoreCase = true) ||
                bill.note.contains(customCat, ignoreCase = true)
            if (!catMatch) return false
        }

        if (spec.topicCluster == null && spec.freeKeywords.isEmpty()) {
            return true
        }

        val (resolvedBrand, reverseAliasText) = brandCache?.getOrPut(bill.merchant) {
            val resolved = MerchantBrandNormalizer.resolveBrand(
                bill.merchant,
                context.brandOverrides,
                context.payeeAliases,
            ).brandName
            resolved to buildReverseAliasText(bill.merchant, resolved, context.payeeAliases)
        } ?: run {
            val resolved = MerchantBrandNormalizer.resolveBrand(
                bill.merchant,
                context.brandOverrides,
                context.payeeAliases,
            ).brandName
            resolved to buildReverseAliasText(bill.merchant, resolved, context.payeeAliases)
        }

        spec.topicCluster?.let { cluster ->
            if (!matchesCluster(bill, resolvedBrand, reverseAliasText, cluster)) return false
        }

        if (spec.freeKeywords.isNotEmpty()) {
            val extractedTags = BillTags.extract(bill.note).joinToString(" ")
            val haystack = buildString {
                append(bill.merchant).append(' ')
                append(resolvedBrand).append(' ')
                append(reverseAliasText).append(' ')
                append(bill.category).append(' ')
                append(bill.subCategory).append(' ')
                append(bill.note).append(' ')
                append(extractedTags).append(' ')
                append(bill.transactionId.orEmpty()).append(' ')
                append(bill.authorName.orEmpty())
            }.lowercase(Locale.ROOT)

            for (kw in spec.freeKeywords) {
                val lowerKw = kw.lowercase(Locale.ROOT)
                if (haystack.contains(lowerKw)) continue
                if (matchesNumericAmountKeyword(net, lowerKw)) continue
                return false
            }
        }

        return true
    }

    private val PLAIN_AMOUNT_KEYWORD = Regex("""^\d{1,7}(?:\.\d{1,2})?$""")

    private fun matchesNumericAmountKeyword(netAmountCents: Long, lowerKw: String): Boolean {
        if (!PLAIN_AMOUNT_KEYWORD.matches(lowerKw)) return false
        val targetCents = runCatching { BigDecimal(lowerKw).movePointRight(2).toLong() }.getOrNull() ?: return false
        if (netAmountCents == targetCents) return true
        val fixed = String.format(Locale.US, "%.2f", netAmountCents / 100.0)
        return if (lowerKw.contains('.')) {
            fixed.startsWith(lowerKw)
        } else {
            fixed.substringBefore('.') == lowerKw
        }
    }

    /** Shared exact time-of-day predicates used by both AskLedgerEngine and HabitFingerprintEngine. */
    fun matchesLateNight(bill: AskBillRecord, zoneId: ZoneId): Boolean {
        if (!bill.timeExplicit) return false
        val hour = Instant.ofEpochMilli(bill.occurredAt).atZone(zoneId).hour
        return hour >= 22 || hour < 5
    }

    fun matchesMorningWindow(bill: AskBillRecord, zoneId: ZoneId): Boolean {
        if (!bill.timeExplicit) return false
        val time = Instant.ofEpochMilli(bill.occurredAt).atZone(zoneId).toLocalTime()
        val minuteOfDay = time.hour * 60 + time.minute
        return minuteOfDay in 360..570 // 06:00 .. 09:30 inclusive
    }

    fun isLatteEligible(bill: AskBillRecord): Boolean {
        if (bill.direction != Direction.EXPENSE || bill.netAmountCents <= 0L) return false
        if (bill.origin == "payment-plan") return false
        val cat = bill.category.trim()
        if (cat in RIGID_LATTE_CATEGORIES) return false
        val text = "${bill.merchant} ${bill.note}".lowercase(Locale.ROOT)
        if (COMMUTE_OR_UTILITY_MERCHANT_TOKENS.any { text.contains(it) }) return false
        return true
    }

    fun isDailyNonFixed(bill: AskBillRecord): Boolean {
        if (bill.direction != Direction.EXPENSE || bill.netAmountCents <= 0L) return false
        if (bill.isInstallmentPrincipal) return false
        if (bill.origin == "payment-plan") return false
        val cat = bill.category.trim()
        if (cat == "居住" || cat == "住房") return false
        val text = "${bill.merchant} ${bill.note}".lowercase(Locale.ROOT)
        if (FIXED_HOUSING_KEYWORDS.any { text.contains(it) }) return false
        return true
    }

    private fun buildReverseAliasText(
        rawMerchant: String,
        resolvedBrand: String,
        payeeAliases: Map<String, String>,
    ): String {
        if (payeeAliases.isEmpty()) return ""
        val rawLower = rawMerchant.trim().lowercase(Locale.ROOT)
        val brandLower = resolvedBrand.trim().lowercase(Locale.ROOT)
        val matched = mutableListOf<String>()
        for ((aliasRaw, aliasDisplay) in payeeAliases) {
            val dispLower = aliasDisplay.trim().lowercase(Locale.ROOT)
            if (dispLower == rawLower || dispLower == brandLower || aliasRaw == rawLower) {
                matched.add(aliasRaw)
                matched.add(aliasDisplay)
            }
        }
        return matched.joinToString(" ")
    }

    private fun matchesCluster(
        bill: AskBillRecord,
        resolvedBrand: String,
        reverseAliasText: String,
        cluster: AskTopicCluster,
    ): Boolean {
        val catLower = bill.category.trim().lowercase(Locale.ROOT)
        val subLower = bill.subCategory.trim().lowercase(Locale.ROOT)
        val merchantLower = "${bill.merchant} $resolvedBrand $reverseAliasText".lowercase(Locale.ROOT)
        val noteLower = bill.note.lowercase(Locale.ROOT)
        val fullLower = "$merchantLower $catLower $subLower $noteLower"

        if (cluster.lowerExcludeCategories.any { catLower == it }) {
            return false
        }
        if (cluster.lowerExcludeMerchantTerms.any { merchantLower.contains(it) }) {
            return false
        }

        // Pet cluster requires masking deceptive compound brands like 天猫/猫眼/酷狗/热狗
        val petMaskedFull = if (cluster.id == "pet") {
            var cleaned = fullLower
            for (bad in FALSE_PET_TERMS) {
                cleaned = cleaned.replace(bad, " ")
            }
            cleaned
        } else {
            fullLower
        }

        if (cluster.lowerCategoryKeywords.any { kw -> catLower.contains(kw) || subLower.contains(kw) }) {
            // For commute_taxi, category=="交通" already survived excludeMerchantTerms above
            return true
        }

        val targetText = if (cluster.id == "pet") petMaskedFull else fullLower
        if (cluster.lowerMatchTerms.any { term -> targetText.contains(term) }) {
            return true
        }

        if (cluster.channelPrefixes.isNotEmpty()) {
            val hasPrefix = cluster.channelPrefixes.any { prefix ->
                bill.merchant.trim().startsWith(prefix, ignoreCase = true)
            }
            if (hasPrefix) {
                if (!cluster.requireCategoryMatchIfChannelPrefix || catLower == "餐饮") {
                    return true
                }
            }
        }

        return false
    }

    private fun computeDistribution(
        matched: List<AskBillRecord>,
        spec: AskFilterSpec,
        zoneId: ZoneId,
    ): AskDistribution {
        val scoped = matched.filter { spec.direction == null || it.direction == spec.direction }
        if (scoped.isEmpty()) return AskDistribution("NONE", emptyList())

        val distinctMonths = scoped
            .map { YearMonth.from(Instant.ofEpochMilli(it.occurredAt).atZone(zoneId)) }
            .distinct()
            .sorted()

        val spansMultiMonth = (spec.dateRange != null && spec.dateRange.spanMonths >= 2) || distinctMonths.size >= 2
        if (spansMultiMonth) {
            val monthWindow = buildMonthlyAxis(spec.dateRange, distinctMonths, zoneId)
            val sums = LinkedHashMap<YearMonth, Pair<Long, Int>>()
            for (ym in monthWindow) sums[ym] = 0L to 0
            for (bill in scoped) {
                val ym = YearMonth.from(Instant.ofEpochMilli(bill.occurredAt).atZone(zoneId))
                val prev = sums[ym] ?: (0L to 0)
                sums[ym] = (prev.first + bill.netAmountCents) to (prev.second + 1)
            }
            val total = sums.values.sumOf { it.first }.coerceAtLeast(1L)
            val buckets = sums.entries.map { (ym, pair) ->
                AskDistributionBucket(
                    key = ym.toString(),
                    label = "${ym.monthValue}月",
                    amountCents = pair.first,
                    count = pair.second,
                    sharePct = kotlin.math.round((pair.first * 1000.0) / total) / 10.0,
                    tone = "peach",
                )
            }
            return AskDistribution("MONTHLY_BARS", buckets)
        }

        // Single month or shorter: category share if >= 2 categories, otherwise weekly bars
        val byCat = LinkedHashMap<String, Pair<Long, Int>>()
        for (bill in scoped) {
            val cat = bill.category.trim().ifEmpty { "其他" }
            val prev = byCat[cat] ?: (0L to 0)
            byCat[cat] = (prev.first + bill.netAmountCents) to (prev.second + 1)
        }
        val tones = listOf("peach", "butter", "mint", "sky", "lavender")
        if (byCat.size >= 2) {
            val sortedCats = byCat.entries.sortedByDescending { it.value.first }
            val total = sortedCats.sumOf { it.value.first }.coerceAtLeast(1L)
            val top = sortedCats.take(4).mapIndexed { idx, e ->
                AskDistributionBucket(
                    key = e.key,
                    label = e.key,
                    amountCents = e.value.first,
                    count = e.value.second,
                    sharePct = kotlin.math.round((e.value.first * 1000.0) / total) / 10.0,
                    tone = tones[idx % tones.size],
                )
            }.toMutableList()
            if (sortedCats.size > 4) {
                val rest = sortedCats.drop(4)
                val restSum = rest.sumOf { it.value.first }
                val restCnt = rest.sumOf { it.value.second }
                top += AskDistributionBucket(
                    key = "其他",
                    label = "其他",
                    amountCents = restSum,
                    count = restCnt,
                    sharePct = kotlin.math.round((restSum * 1000.0) / total) / 10.0,
                    tone = "lavender",
                )
            }
            return AskDistribution("CATEGORY_SHARE", top)
        }

        // Weekly bars within the single month
        val ym = distinctMonths.first()
        val weekCount = if (ym.lengthOfMonth() > 28) 5 else 4
        val weekSums = LongArray(weekCount)
        val weekCounts = IntArray(weekCount)
        for (bill in scoped) {
            val day = Instant.ofEpochMilli(bill.occurredAt).atZone(zoneId).dayOfMonth
            val idx = ((day - 1) / 7).coerceIn(0, weekCount - 1)
            weekSums[idx] += bill.netAmountCents
            weekCounts[idx]++
        }
        val total = weekSums.sum().coerceAtLeast(1L)
        val weekLabels = listOf("1-7日", "8-14日", "15-21日", "22-28日", "29日+")
        val buckets = (0 until weekCount).map { idx ->
            AskDistributionBucket(
                key = "w${idx + 1}",
                label = weekLabels[idx],
                amountCents = weekSums[idx],
                count = weekCounts[idx],
                sharePct = kotlin.math.round((weekSums[idx] * 1000.0) / total) / 10.0,
                tone = tones[idx % tones.size],
            )
        }
        return AskDistribution("WEEKLY_BARS", buckets)
    }

    private fun buildMonthlyAxis(
        dateRange: AskDateRange?,
        dataMonths: List<YearMonth>,
        zoneId: ZoneId,
    ): List<YearMonth> {
        if (dateRange != null && dateRange.spanMonths >= 2) {
            val startYm = YearMonth.from(Instant.ofEpochMilli(dateRange.startMs).atZone(zoneId))
            val endYm = YearMonth.from(Instant.ofEpochMilli(dateRange.endMs).atZone(zoneId))
            val out = mutableListOf<YearMonth>()
            var cur = startYm
            while (!cur.isAfter(endYm) && out.size < 12) {
                out.add(cur)
                cur = cur.plusMonths(1)
            }
            if (out.isNotEmpty()) return out
        }
        if (dataMonths.isEmpty()) return emptyList()
        val first = dataMonths.first()
        val last = dataMonths.last()
        val out = mutableListOf<YearMonth>()
        var cur = first
        while (!cur.isAfter(last) && out.size < 12) {
            out.add(cur)
            cur = cur.plusMonths(1)
        }
        return out
    }

    private fun monthRange(ym: YearMonth, label: String, zoneId: ZoneId): AskDateRange {
        val start = ym.atDay(1).atStartOfDay(zoneId).toInstant().toEpochMilli()
        val end = ym.plusMonths(1).atDay(1).atStartOfDay(zoneId).toInstant().toEpochMilli() - 1L
        return AskDateRange(start, end, label, 1)
    }

    private fun cleanFreeKeywords(working: String): String {
        var s = MULTI_CHAR_FILLER_REGEX.replace(working, " ")
        s = s.replace(Regex("[？?！!。，,、·~～:：；;()（）\\[\\]【】\"'“”‘’]+"), " ")
        do {
            val prev = s
            s = SINGLE_CHAR_FILLER_REGEX.replace(s, " ")
        } while (s != prev)
        s = s.replace(Regex("\\s+"), " ").trim()
        return s
    }

    /** Formats cents concisely for chip/summary text (strips trailing .00). */
    fun formatYuanCompact(cents: Long): String {
        val formatted = Money.format(abs(cents))
        return if (formatted.endsWith(".00")) formatted.dropLast(3) else formatted
    }
}
