package net.ankio.ledger.data

import net.ankio.ledger.core.Money
import java.util.UUID

/** Custom account book metadata isolated at bill/budget level while sharing account-level assets and goals. */
data class LedgerBook(
    val uid: String = UUID.randomUUID().toString(),
    val name: String,
    val icon: String = DEFAULT_ICON,
    val sortOrder: Int = 0,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = createdAt,
    val deletedAt: Long? = null,
    val totalBudgetCents: Long? = null,
) {
    fun normalized(): LedgerBook = copy(
        uid = uid.trim().lowercase(),
        name = name.trim(),
        icon = icon.trim(),
    )

    fun validate() {
        require(uid.matches(UUID_REGEX)) { "账本标识无效" }
        require(name.trim() == name && name.length in 1..24 && name != DEFAULT_NAME) {
            "账本名称需为 1 至 24 个字符，且不能与默认账本重名"
        }
        require(icon in ICONS) { "账本图标无效" }
        require(sortOrder in 0..999) { "账本排序超出范围" }
        require(createdAt in 1L..MAX_TIMESTAMP_MS && updatedAt in 1L..MAX_TIMESTAMP_MS) {
            "账本时间超出范围"
        }
        require(totalBudgetCents == null || totalBudgetCents in 1L..Money.MAX_CENTS) {
            "专项账本总预算超出范围"
        }
    }

    companion object {
        const val DEFAULT_NAME = "日常账本"
        const val DEFAULT_ICON = "daily"
        const val MAX_CUSTOM_BOOKS = 20
        private const val MAX_TIMESTAMP_MS = 4_102_444_800_000L
        private val UUID_REGEX = Regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$")

        val ICONS = listOf(
            "daily",
            "travel",
            "home",
            "work",
            "study",
            "baby",
            "car",
            "pet",
            "wedding",
            "gift",
        )
    }
}
