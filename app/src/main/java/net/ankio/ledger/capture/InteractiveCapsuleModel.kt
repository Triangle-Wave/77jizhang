package net.ankio.ledger.capture

import android.view.WindowManager
import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.PaymentApps
import net.ankio.ledger.data.LedgerBook
import java.util.Locale

internal data class BookOption(val uid: String?, val name: String)

internal data class CapsuleUserConfig(
    val mode: String = InteractiveCapsuleModel.MODE_ISLAND,
    val durationMs: Long = InteractiveCapsuleModel.DEFAULT_DURATION_MS,
    val quickCategory: Boolean = true,
    val quickBook: Boolean = true,
    val quickReimburse: Boolean = true,
    val quickUndo: Boolean = true,
    val subCategory: String = "",
    val subcategoriesByParent: Map<String, List<String>> = emptyMap(),
)

internal data class InteractiveCapsulePalette(
    val surface: Int,
    val surfaceBorder: Int,
    val shadowColor: Int,
    val headerStart: Int,
    val headerEnd: Int,
    val bookWellBg: Int,
    val okBadgeBg: Int,
    val timerStart: Int,
    val timerEnd: Int,
    val ink: Int,
    val inkSecondary: Int,
    val muted: Int,
    val divider: Int,
    val expenseInk: Int,
    val incomeInk: Int,
    val collapsedPillBg: Int,
    val collapsedPillInk: Int,
    val collapsedIncomeBg: Int,
    val collapsedIncomeInk: Int,
    val selectedCatStart: Int,
    val selectedCatEnd: Int,
    val selectedCatInk: Int,
    val wellBg: Int,
    val wellInk: Int,
    val rippleColor: Int,
    val bookSelectedBg: Int,
    val bookSelectedInk: Int,
    val bookSelectedBorder: Int,
    val reimburseActiveBg: Int,
    val reimburseActiveInk: Int,
    val reimburseActiveBorder: Int,
    val undoBg: Int,
    val undoInk: Int,
) {
    fun allColors(): List<Int> = listOf(
        surface,
        surfaceBorder,
        shadowColor,
        headerStart,
        headerEnd,
        bookWellBg,
        okBadgeBg,
        timerStart,
        timerEnd,
        ink,
        inkSecondary,
        muted,
        divider,
        expenseInk,
        incomeInk,
        collapsedPillBg,
        collapsedPillInk,
        collapsedIncomeBg,
        collapsedIncomeInk,
        selectedCatStart,
        selectedCatEnd,
        selectedCatInk,
        wellBg,
        wellInk,
        rippleColor,
        bookSelectedBg,
        bookSelectedInk,
        bookSelectedBorder,
        reimburseActiveBg,
        reimburseActiveInk,
        reimburseActiveBorder,
        undoBg,
        undoInk,
    )

    companion object {
        val themeTwo = InteractiveCapsulePalette(
            surface = 0xFFFFFFFF.toInt(),
            surfaceBorder = 0x1432231C,
            shadowColor = 0x299E6C56,
            headerStart = 0xFFFFF5E6.toInt(),
            headerEnd = 0xFFFFEAE8.toInt(),
            bookWellBg = 0xFFF9F6F3.toInt(),
            okBadgeBg = 0xFF2B9B6D.toInt(),
            timerStart = 0xFFFFA062.toInt(),
            timerEnd = 0xFFFA6552.toInt(),
            ink = 0xFF221B18.toInt(),
            inkSecondary = 0xFF5E534D.toInt(),
            muted = 0xFF8C8079.toInt(),
            divider = 0x1232231C,
            expenseInk = 0xFFEA5E44.toInt(),
            incomeInk = 0xFF237855.toInt(),
            collapsedPillBg = 0xFFFFF0EA.toInt(),
            collapsedPillInk = 0xFFD94F35.toInt(),
            collapsedIncomeBg = 0xFFE0EFFF.toInt(),
            collapsedIncomeInk = 0xFF2F69A6.toInt(),
            selectedCatStart = 0xFFFFA062.toInt(),
            selectedCatEnd = 0xFFFA6552.toInt(),
            selectedCatInk = 0xFFFFFFFF.toInt(),
            wellBg = 0xFFF7F4F1.toInt(),
            wellInk = 0xFF5E534D.toInt(),
            rippleColor = 0x22FA6552,
            bookSelectedBg = 0xFFE0EFFF.toInt(),
            bookSelectedInk = 0xFF2F69A6.toInt(),
            bookSelectedBorder = 0x6172A9E8,
            reimburseActiveBg = 0xFFDCF5EA.toInt(),
            reimburseActiveInk = 0xFF237855.toInt(),
            reimburseActiveBorder = 0x5C58B98E,
            undoBg = 0xFFFFEAE9.toInt(),
            undoInk = 0xFFCC3833.toInt(),
        )

        val themeThree = InteractiveCapsulePalette(
            surface = 0xFFFFFFFF.toInt(),
            surfaceBorder = 0x2626AEC0,
            shadowColor = 0x240E7490,
            headerStart = 0xFFE4F8FB.toInt(),
            headerEnd = 0xFFF3FCFE.toInt(),
            bookWellBg = 0xFFF0F9FB.toInt(),
            okBadgeBg = 0xFF157F64.toInt(),
            timerStart = 0xFF4FD1C5.toInt(),
            timerEnd = 0xFF168CA3.toInt(),
            ink = 0xFF132E35.toInt(),
            inkSecondary = 0xFF385963.toInt(),
            muted = 0xFF668792.toInt(),
            divider = 0x14132E35,
            expenseInk = 0xFF0E7490.toInt(),
            incomeInk = 0xFF157F64.toInt(),
            collapsedPillBg = 0xFFDFF7FA.toInt(),
            collapsedPillInk = 0xFF0E7490.toInt(),
            collapsedIncomeBg = 0xFFDCF7EC.toInt(),
            collapsedIncomeInk = 0xFF157F64.toInt(),
            selectedCatStart = 0xFF4AD2CF.toInt(),
            selectedCatEnd = 0xFF168CA3.toInt(),
            selectedCatInk = 0xFFFFFFFF.toInt(),
            wellBg = 0xFFE6F4F7.toInt(),
            wellInk = 0xFF385963.toInt(),
            rippleColor = 0x2226AEC0,
            bookSelectedBg = 0xFFDFF7FA.toInt(),
            bookSelectedInk = 0xFF0E7490.toInt(),
            bookSelectedBorder = 0x5526AEC0,
            reimburseActiveBg = 0xFFDCF7EC.toInt(),
            reimburseActiveInk = 0xFF157F64.toInt(),
            reimburseActiveBorder = 0x5534C7A0,
            undoBg = 0xFFFFE8EC.toInt(),
            undoInk = 0xFFBE3747.toInt(),
        )

        val classic = InteractiveCapsulePalette(
            surface = 0xFFFFFFFF.toInt(),
            surfaceBorder = 0x140F172A,
            shadowColor = 0x220F172A,
            headerStart = 0xFFF8FAFC.toInt(),
            headerEnd = 0xFFFFFFFF.toInt(),
            bookWellBg = 0xFFF1F5F9.toInt(),
            okBadgeBg = 0xFF146B55.toInt(),
            timerStart = 0xFF146B55.toInt(),
            timerEnd = 0xFF146B55.toInt(),
            ink = 0xFF0F172A.toInt(),
            inkSecondary = 0xFF475569.toInt(),
            muted = 0xFF64748B.toInt(),
            divider = 0x140F172A,
            expenseInk = 0xFF0F172A.toInt(),
            incomeInk = 0xFF146B55.toInt(),
            collapsedPillBg = 0xFFE6F4F0.toInt(),
            collapsedPillInk = 0xFF146B55.toInt(),
            collapsedIncomeBg = 0xFFE0F2FE.toInt(),
            collapsedIncomeInk = 0xFF0369A1.toInt(),
            selectedCatStart = 0xFF146B55.toInt(),
            selectedCatEnd = 0xFF146B55.toInt(),
            selectedCatInk = 0xFFFFFFFF.toInt(),
            wellBg = 0xFFF1F5F9.toInt(),
            wellInk = 0xFF334155.toInt(),
            rippleColor = 0x22146B55,
            bookSelectedBg = 0xFFE0F2FE.toInt(),
            bookSelectedInk = 0xFF0369A1.toInt(),
            bookSelectedBorder = 0x550284C7,
            reimburseActiveBg = 0xFFD1FAE5.toInt(),
            reimburseActiveInk = 0xFF065F46.toInt(),
            reimburseActiveBorder = 0x5510B981,
            undoBg = 0xFFFEE2E2.toInt(),
            undoInk = 0xFFB91C1C.toInt(),
        )
    }
}

internal data class InteractiveCapsuleData(
    val recordId: Long,
    val merchant: String,
    val amountCents: Long,
    val direction: Direction,
    val category: String,
    val bookUid: String?,
    val reimburseStatus: String,
    val note: String,
    val orderedCategories: List<String>,
    val bookOptions: List<BookOption>,
    val originLabel: String = "自动记账",
    val paymentKey: String = "",
    val durationMs: Long = InteractiveCapsuleModel.DEFAULT_DURATION_MS,
    val quickCategory: Boolean = true,
    val quickBook: Boolean = true,
    val quickReimburse: Boolean = true,
    val quickUndo: Boolean = true,
    val subCategory: String = "",
    val subcategoriesByParent: Map<String, List<String>> = emptyMap(),
)

internal object InteractiveCapsuleModel {
    const val MODE_ISLAND = "ISLAND"
    const val MODE_MINIMAL = "MINIMAL"
    const val FAST_DURATION_MS = 3_500L
    const val DEFAULT_DURATION_MS = 5_000L
    const val CALM_DURATION_MS = 8_000L
    const val COLLAPSED_TIMEOUT_MS = DEFAULT_DURATION_MS
    const val MINIMAL_TIMEOUT_MS = 2_000L
    const val POST_EDIT_DISMISS_MS = 1_600L
    const val EXPANDED_IDLE_TIMEOUT_MS = 10_000L
    const val UNDO_FEEDBACK_MS = 800L
    const val REIMBURSE_TAG = "待报销"

    private val ALLOWED_DURATIONS = longArrayOf(FAST_DURATION_MS, DEFAULT_DURATION_MS, CALM_DURATION_MS)

    fun normalizeMode(raw: String?): String =
        if (raw?.trim()?.equals(MODE_MINIMAL, ignoreCase = true) == true) MODE_MINIMAL else MODE_ISLAND

    fun normalizeDurationMs(raw: Long): Long =
        ALLOWED_DURATIONS.minByOrNull { kotlin.math.abs(it - raw) } ?: DEFAULT_DURATION_MS

    fun resolveOriginLabel(origin: String?): String {
        val text = origin.orEmpty().lowercase(Locale.ROOT)
        return when {
            PaymentApps.WECHAT in text || "wechat" in text -> "微信支付"
            PaymentApps.ALIPAY.lowercase(Locale.ROOT) in text || "alipay" in text -> "支付宝"
            PaymentApps.TAOBAO in text -> "淘宝"
            PaymentApps.MEITUAN in text -> "美团"
            PaymentApps.JD in text -> "京东"
            PaymentApps.PINDUODUO in text -> "拼多多"
            PaymentApps.DOUYIN in text -> "抖音"
            PaymentApps.UNIONPAY in text -> "云闪付"
            text.startsWith("shake:") -> "摇一摇补录"
            else -> "自动记账"
        }
    }

    private val CORE_EXPENSE_ORDER = listOf(
        "餐饮", "交通", "购物", "日用", "娱乐", "医疗", "居住", "服饰", "其他",
    )
    private val CORE_INCOME_ORDER = listOf(
        "工资", "奖金", "礼物", "退款", "其他收入",
    )

    fun collapsedWindowFlags(interactive: Boolean): Int =
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            if (interactive) 0 else WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE

    fun expandedWindowFlags(): Int =
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH

    fun isPostedBillFeedback(message: String): Boolean =
        message.startsWith("已记账") || message.startsWith("已记收入")

    fun formatSignedAmount(cents: Long, direction: Direction?): String = when (direction) {
        Direction.EXPENSE -> "-¥${Money.format(cents)}"
        Direction.INCOME -> "+¥${Money.format(cents)}"
        null -> "¥${Money.format(cents)}"
    }

    fun isReimburseActive(reimburseStatus: String, @Suppress("UNUSED_PARAMETER") note: String): Boolean {
        val status = reimburseStatus.trim().uppercase(Locale.ROOT)
        return status == "PENDING" || status == "REIMBURSED"
    }

    fun computeReimburseToggle(
        direction: Direction?,
        currentStatus: String,
        currentNote: String,
    ): Triple<String, Boolean, String>? {
        val status = currentStatus.trim().uppercase(Locale.ROOT)
        if (direction != Direction.EXPENSE || status == "REIMBURSED") return null
        return if (status == "PENDING") {
            val nextNote = if (BillTags.contains(currentNote, REIMBURSE_TAG)) {
                BillTags.toggle(currentNote, REIMBURSE_TAG)
            } else {
                currentNote.trim()
            }
            Triple("NONE", false, nextNote)
        } else {
            val nextNote = BillTags.appendImportedTags(currentNote, listOf(REIMBURSE_TAG), maxLength = 500)
            Triple("PENDING", true, nextNote)
        }
    }

    fun orderCategories(
        currentCategory: String,
        direction: Direction,
        allCategories: List<String>,
        recentCategories: List<String>,
    ): List<String> {
        val available = allCategories.toSet()
        val ordered = LinkedHashSet<String>()
        if (currentCategory.isNotBlank()) ordered.add(currentCategory)
        recentCategories.filterTo(ordered) { it in available }
        val defaults = if (direction == Direction.INCOME) CORE_INCOME_ORDER else CORE_EXPENSE_ORDER
        defaults.filterTo(ordered) { it in available }
        ordered.addAll(allCategories)
        return ordered.toList()
    }

    fun buildBookOptions(customBooks: List<LedgerBook>): List<BookOption> {
        if (customBooks.isEmpty()) return emptyList()
        return buildList(customBooks.size + 1) {
            add(BookOption(null, LedgerBook.DEFAULT_NAME))
            for (book in customBooks) {
                add(BookOption(book.uid.trim().lowercase(Locale.ROOT), book.name))
            }
        }
    }
}
