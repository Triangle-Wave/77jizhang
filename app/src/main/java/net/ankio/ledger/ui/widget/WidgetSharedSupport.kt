package net.ankio.ledger.ui.widget

import android.content.Context
import android.content.SharedPreferences
import net.ankio.ledger.core.Direction
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale
import java.util.UUID
import kotlin.math.abs

data class YuanParts(
    val symbol: String,
    val integerPart: String,
    val decimalPart: String,
)

enum class WidgetSkin(
    val id: String,
    val label: String,
    val subtitle: String,
    val vipOnly: Boolean,
    val canvasBase: Int,
    val glowTopLeft: Int,
    val glowTopRight: Int,
    val ctaStart: Int,
    val ctaEnd: Int,
    val ctaGlow: Int,
    val accent: Int,
    val accentSoft: Int,
    val themePack: String? = null,
) {
    CLASSIC_PEACH(
        id = "classic_peach",
        label = "奶油蜜桃",
        subtitle = "经典粉奶柔光 · 免费常驻",
        vipOnly = false,
        canvasBase = 0xFFFFFBF7.toInt(),
        glowTopLeft = 0xBDFFF3DE.toInt(),
        glowTopRight = 0xBDFFE7E6.toInt(),
        ctaStart = 0xFFFFA062.toInt(),
        ctaEnd = 0xFFFA6552.toInt(),
        ctaGlow = 0x50FA6552,
        accent = 0xFFEA5E44.toInt(),
        accentSoft = 0xFFFFF0EA.toInt(),
    ),
    MINT_SODA(
        id = "mint_soda",
        label = "薄荷海盐",
        subtitle = "马卡龙清透冰薄荷 · VIP 限定",
        vipOnly = true,
        canvasBase = 0xFFF6FCFA.toInt(),
        glowTopLeft = 0xBDD8F6EA.toInt(),
        glowTopRight = 0xBDDCF0FF.toInt(),
        ctaStart = 0xFF4EC99B.toInt(),
        ctaEnd = 0xFF28A478.toInt(),
        ctaGlow = 0x4828A478,
        accent = 0xFF218460.toInt(),
        accentSoft = 0xFFE2F7EE.toInt(),
    ),
    TARO_VELVET(
        id = "taro_velvet",
        label = "香芋奶冻",
        subtitle = "柔和丁香香芋紫 · VIP 限定",
        vipOnly = true,
        canvasBase = 0xFFFCF9FF.toInt(),
        glowTopLeft = 0xBDEFDEFF.toInt(),
        glowTopRight = 0xBDFFE4F0.toInt(),
        ctaStart = 0xFFA480FF.toInt(),
        ctaEnd = 0xFF7B57E0.toInt(),
        ctaGlow = 0x487B57E0,
        accent = 0xFF6844C7.toInt(),
        accentSoft = 0xFFF2EAFF.toInt(),
    ),
    GILT_HONEY(
        id = "gilt_honey",
        label = "流金蜜桃",
        subtitle = "暖白流金晨光 · VIP 限定",
        vipOnly = true,
        canvasBase = 0xFFFFFCF7.toInt(),
        glowTopLeft = 0xBDFFEDC2.toInt(),
        glowTopRight = 0xBDFFE2D6.toInt(),
        ctaStart = 0xFFFFB257.toInt(),
        ctaEnd = 0xFFF06C43.toInt(),
        ctaGlow = 0x50F06C43,
        accent = 0xFFD9562E.toInt(),
        accentSoft = 0xFFFFEFE3.toInt(),
    ),
    NORDIC_TITANIUM(
        id = "nordic_titanium",
        label = "浅海琉璃",
        subtitle = "浅海浮光水波 · VIP 限定",
        vipOnly = true,
        canvasBase = 0xFFEEF8FA.toInt(),
        glowTopLeft = 0xBDC4F0F7.toInt(),
        glowTopRight = 0xBDE2EEFF.toInt(),
        ctaStart = 0xFF4FD1C5.toInt(),
        ctaEnd = 0xFF168CA3.toInt(),
        ctaGlow = 0x48168CA3,
        accent = 0xFF0E7490.toInt(),
        accentSoft = 0xFFDFF7FA.toInt(),
    ),
    ;

    companion object {
        internal fun selectedOrPackDefault(storedId: String?, themeId: String): WidgetSkin? {
            if (!storedId.isNullOrBlank()) return fromId(storedId)
            return entries.firstOrNull { it.themePack == themeId }
        }

        fun fromId(raw: String?): WidgetSkin {
            val clean = raw?.trim()?.lowercase(Locale.ROOT).orEmpty()
            if (clean == "sea_glass") return NORDIC_TITANIUM
            return entries.firstOrNull { it.id == clean } ?: CLASSIC_PEACH
        }
    }
}

object QuickTapDebounceGuard {
    private val memoryTimestamps = HashMap<Long, Long>()

    /**
     * Pure JVM-testable debounce check preventing double-posting when a home screen
     * quick-tap capsule is tapped repeatedly within [windowMs].
     */
    fun shouldAllowTap(
        history: MutableMap<Long, Long>,
        templateId: Long,
        nowMs: Long,
        windowMs: Long = WidgetSharedSupport.DEBOUNCE_WINDOW_MS,
    ): Boolean {
        if (templateId <= 0L) return false
        val previous = history[templateId]
        if (previous != null && nowMs >= previous && (nowMs - previous) < windowMs) {
            return false
        }
        val pruneThreshold = windowMs * 4L
        if (history.size > 32) {
            val iterator = history.entries.iterator()
            while (iterator.hasNext()) {
                val entry = iterator.next()
                if (nowMs < entry.value || (nowMs - entry.value) >= pruneThreshold) {
                    iterator.remove()
                }
            }
        }
        history[templateId] = nowMs
        return true
    }

    @Synchronized
    fun tryAcquireTap(
        context: Context,
        templateId: Long,
        nowMs: Long = System.currentTimeMillis(),
        windowMs: Long = WidgetSharedSupport.DEBOUNCE_WINDOW_MS,
    ): Boolean {
        if (templateId <= 0L) return false
        val prefs = WidgetSharedSupport.prefs(context)
        val prefKey = "${WidgetSharedSupport.KEY_LAST_TAP_PREFIX}$templateId"
        val persistedLast = prefs.getLong(prefKey, Long.MIN_VALUE)
        if (persistedLast != Long.MIN_VALUE && nowMs >= persistedLast && (nowMs - persistedLast) < windowMs) {
            memoryTimestamps[templateId] = persistedLast
            return false
        }
        if (!shouldAllowTap(memoryTimestamps, templateId, nowMs, windowMs)) {
            return false
        }
        prefs.edit().putLong(prefKey, nowMs).commit()
        return true
    }

    @Synchronized
    fun refreshTapTimestamp(
        context: Context,
        templateId: Long,
        nowMs: Long = System.currentTimeMillis(),
    ) {
        if (templateId <= 0L) return
        memoryTimestamps[templateId] = nowMs
        val prefKey = "${WidgetSharedSupport.KEY_LAST_TAP_PREFIX}$templateId"
        WidgetSharedSupport.prefs(context).edit().putLong(prefKey, nowMs).commit()
    }

    @Synchronized
    internal fun resetForTests(context: Context? = null) {
        memoryTimestamps.clear()
        if (context != null) {
            val editor = WidgetSharedSupport.prefs(context).edit()
            WidgetSharedSupport.prefs(context).all.keys
                .filter { it.startsWith(WidgetSharedSupport.KEY_LAST_TAP_PREFIX) }
                .forEach(editor::remove)
            editor.commit()
        }
    }
}

object WidgetSharedSupport {
    const val PREFS_NAME = "ledger_widget_prefs"
    const val ACTION_TOGGLE_WIDGET_PRIVACY = "net.ankio.ledger.action.TOGGLE_WIDGET_PRIVACY"
    const val ACTION_EXECUTE_QUICK_TAP = "net.ankio.ledger.action.EXECUTE_QUICK_TAP"
    const val EXTRA_WIDGET_TOKEN = "widget_auth_token"
    const val EXTRA_TEMPLATE_ID = "template_id"
    const val SCREEN_QUICK_VOICE = "quick-voice"
    const val DEBOUNCE_WINDOW_MS = 1_200L
    const val MASKED_AMOUNT_TEXT = "¥ ****"
    const val MASKED_STARS = "****"

    internal const val KEY_PRIVACY_MASKED = "widget_privacy_masked"
    internal const val KEY_AUTH_TOKEN = "widget_auth_token"
    internal const val KEY_LAST_TAP_PREFIX = "last_tap_"
    internal const val KEY_WIDGET_SKIN = "widget_skin_id"

    private val ICON_ID_PATTERN = Regex("[a-z0-9-]+")

    private val EXPENSE_CATEGORY_ICONS = mapOf(
        "餐饮" to "dining",
        "交通" to "transit",
        "购物" to "shopping",
        "娱乐" to "entertainment",
        "居住" to "housing",
        "医疗" to "medical",
        "教育" to "education",
        "服饰" to "clothing",
        "日用" to "household",
        "通讯" to "phone",
        "人情" to "social",
        "其他" to "other",
    )

    private val INCOME_CATEGORY_ICONS = mapOf(
        "工资" to "salary",
        "奖金" to "bonus",
        "礼物" to "gift",
        "退款" to "refund",
        "其他收入" to "other-income",
    )

    private val KEYWORD_ICON_RULES: List<Pair<List<String>, String>> = listOf(
        listOf("地铁", "轻轨", "轨道", "metro") to "metro",
        listOf("美式", "拿铁", "瑞幸", "星巴克", "咖啡", "coffee") to "coffee",
        listOf("奶茶", "果茶", "霸王茶姬", "喜茶", "奈雪", "茶饮") to "milk-tea",
        listOf("早餐", "早饭", "早点") to "breakfast",
        listOf("外卖", "盒饭", "便当") to "takeout",
        listOf("火锅", "麻辣烫", "烤肉", "串串") to "hotpot",
        listOf("水果", "果切") to "fruit",
        listOf("零食", "坚果", "薯片") to "snack",
        listOf("甜点", "蛋糕", "面包", "烘焙", "冰淇淋") to "dessert",
        listOf("买菜", "蔬菜", "生鲜") to "vegetables",
        listOf("打车", "滴滴", "网约车", "出租") to "taxi",
        listOf("单车", "骑行", "自行车") to "bicycle",
        listOf("高铁", "火车", "动车", "12306") to "train",
        listOf("机票", "飞机", "航班") to "flight",
        listOf("加油", "油费", "汽油") to "fuel",
        listOf("停车") to "parking",
        listOf("超市", "便利店", "罗森", "全家", "711") to "supermarket",
        listOf("网购", "淘宝", "京东", "拼多多", "快递") to "online",
        listOf("美妆", "护肤", "口红") to "beauty",
        listOf("水费") to "water-bill",
        listOf("电费") to "power-bill",
        listOf("燃气", "煤气") to "gas-bill",
        listOf("宽带", "网费") to "internet",
        listOf("房租") to "rent",
        listOf("电影", "影院") to "cinema",
        listOf("健身", "运动", "羽毛球", "篮球") to "fitness",
        listOf("宠物", "猫粮", "狗粮", "猫咪", "狗狗") to "pet",
    )

    internal fun prefs(context: Context): SharedPreferences =
        (context.applicationContext ?: context).getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    @Synchronized
    fun isPrivacyMasked(context: Context): Boolean =
        prefs(context).getBoolean(KEY_PRIVACY_MASKED, false)

    @Synchronized
    fun setPrivacyMasked(context: Context, masked: Boolean) {
        prefs(context).edit().putBoolean(KEY_PRIVACY_MASKED, masked).commit()
    }

    @Synchronized
    fun togglePrivacyMasked(context: Context): Boolean {
        val next = !isPrivacyMasked(context)
        prefs(context).edit().putBoolean(KEY_PRIVACY_MASKED, next).commit()
        return next
    }

    @Synchronized
    fun selectedSkin(context: Context): WidgetSkin {
        val raw = prefs(context).getString(KEY_WIDGET_SKIN, null)
        WidgetSkin.selectedOrPackDefault(raw, net.ankio.ledger.ui.theme.AppAppearance.current(context).id)?.let { return it }
        if (raw.isNullOrBlank() && net.ankio.ledger.ui.theme.AppAppearance.current(context).id == "theme-3") {
            return WidgetSkin.NORDIC_TITANIUM
        }
        return WidgetSkin.fromId(raw)
    }

    @Synchronized
    fun setSelectedSkin(context: Context, skin: WidgetSkin) {
        prefs(context).edit().putString(KEY_WIDGET_SKIN, skin.id).commit()
    }

    fun resolveEffectiveSkin(selected: WidgetSkin, isVipActive: Boolean): WidgetSkin =
        if (selected.vipOnly && !isVipActive) WidgetSkin.CLASSIC_PEACH else selected

    fun effectiveSkin(context: Context, isVipActive: Boolean? = null): WidgetSkin {
        val vip = isVipActive ?: (((context.applicationContext ?: context) as? net.ankio.ledger.LedgerApp)?.cloud?.isVipActive() == true)
        val raw = prefs(context).getString(KEY_WIDGET_SKIN, null)
        val themeId = net.ankio.ledger.ui.theme.AppAppearance.current(context).id
        WidgetSkin.selectedOrPackDefault(raw, themeId)?.let { return resolveEffectiveSkin(it, vip) }
        if (raw.isNullOrBlank() && themeId == "theme-3") {
            return resolveEffectiveSkin(WidgetSkin.NORDIC_TITANIUM, vip)
        }
        return resolveEffectiveSkin(WidgetSkin.fromId(raw), vip)
    }

    @Synchronized
    fun ensureAuthToken(context: Context): String {
        val preferences = prefs(context)
        val existing = preferences.getString(KEY_AUTH_TOKEN, null)
        if (!existing.isNullOrBlank()) return existing
        val created = UUID.randomUUID().toString()
        preferences.edit().putString(KEY_AUTH_TOKEN, created).commit()
        return created
    }

    @Synchronized
    fun verifyAuthToken(context: Context, candidate: String?): Boolean {
        if (candidate.isNullOrBlank()) return false
        val expected = prefs(context).getString(KEY_AUTH_TOKEN, null) ?: return false
        return expected == candidate
    }

    fun splitYuanParts(cents: Long): YuanParts {
        val safeCents = abs(cents.coerceAtLeast(0L))
        val intVal = safeCents / 100L
        val decVal = (safeCents % 100L).toInt()
        val intFormatter = DecimalFormat("#,##0", DecimalFormatSymbols(Locale.US))
        val intText = intFormatter.format(intVal)
        val decText = ".${decVal.toString().padStart(2, '0')}"
        return YuanParts(symbol = "¥", integerPart = intText, decimalPart = decText)
    }

    fun formatCompactCapsulePrice(cents: Long): String {
        val safeCents = cents.coerceAtLeast(0L)
        val yuan = safeCents / 100L
        val rem = (safeCents % 100L).toInt()
        val intFormatter = DecimalFormat("#,##0", DecimalFormatSymbols(Locale.US))
        val intText = intFormatter.format(yuan)
        return when {
            rem == 0 -> "¥$intText"
            rem % 10 == 0 -> "¥$intText.${rem / 10}"
            else -> "¥$intText.${rem.toString().padStart(2, '0')}"
        }
    }

    fun shortenCapsuleTitle(title: String, merchant: String = ""): String {
        val cleanTitle = title.trim()
        val cleanMerchant = merchant.trim()
        val candidate = cleanTitle.ifEmpty { cleanMerchant.ifEmpty { "速记" } }
        return when {
            candidate == "地铁通勤" -> "地铁"
            candidate == "工作简餐" -> "简餐"
            candidate == "日常咖啡" -> if (cleanMerchant.contains("美式")) "美式" else "咖啡"
            candidate.length > 5 -> candidate.take(5)
            else -> candidate
        }
    }

    fun resolveStickerAssetId(
        category: String,
        direction: Direction = Direction.EXPENSE,
        title: String = "",
        merchant: String = "",
        subCategory: String = "",
        customIconId: String? = null,
    ): String {
        val cleanCustom = customIconId?.trim().orEmpty()
        if (cleanCustom.isNotEmpty() &&
            !cleanCustom.startsWith("photo:") &&
            cleanCustom != "default" &&
            ICON_ID_PATTERN.matches(cleanCustom)
        ) {
            return cleanCustom
        }

        val combined = "$title $merchant $subCategory $category".lowercase(Locale.ROOT)
        for ((keywords, iconId) in KEYWORD_ICON_RULES) {
            if (keywords.any { combined.contains(it) }) {
                return iconId
            }
        }

        val cleanCategory = category.trim()
        val fallbackMap = if (direction == Direction.INCOME) INCOME_CATEGORY_ICONS else EXPENSE_CATEGORY_ICONS
        return fallbackMap[cleanCategory]
            ?: EXPENSE_CATEGORY_ICONS[cleanCategory]
            ?: INCOME_CATEGORY_ICONS[cleanCategory]
            ?: "default"
    }
}
