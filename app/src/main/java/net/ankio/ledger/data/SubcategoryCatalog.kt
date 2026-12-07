package net.ankio.ledger.data

import net.ankio.ledger.core.Direction

/**
 * Custom or overridden second-level subcategory entry persisted in SQLite `custom_subcategories`
 * and synchronized across ZIP backups and cloud sync.
 */
data class CustomSubcategoryRow(
    val direction: Direction,
    val parentCategory: String,
    val name: String,
    val sortOrder: Int = 0,
    val isHidden: Boolean = false,
    val updatedAt: Long = 0L,
) {
    fun validate() {
        require(parentCategory.isNotBlank() && parentCategory.length <= 40 && parentCategory == parentCategory.trim()) {
            "一级分类名称需为 1 至 40 个字符"
        }
        require(SubcategoryCatalog.isValidName(name)) {
            "二级分类名称需为 1 至 40 个字符，且不能包含换行或斜杠"
        }
        require(sortOrder >= 0) { "排序权重无效" }
        require(updatedAt >= 0L) { "更新时间无效" }
    }
}

/**
 * Built-in high-frequency second-level presets and deterministic merge/validation helpers.
 * Top-level `category` stays cleanly separated from `subCategory` so budgets, charts,
 * and legacy clients continue operating on first-level categories without breakage.
 */
object SubcategoryCatalog {
    const val MAX_NAME_LENGTH = 40

    val builtInExpensePresets: Map<String, List<String>> = linkedMapOf(
        "餐饮" to listOf("三餐", "咖啡茶饮", "外卖水果", "聚餐"),
        "交通" to listOf("公共交通", "打车", "高铁机票", "养车加油"),
        "购物" to listOf("日用百货", "数码电器", "美妆护肤"),
        "居住" to listOf("房租房贷", "水电燃气", "物业宽带"),
        "娱乐" to listOf("影音会员", "游戏周边", "运动演出"),
        "服饰" to listOf("日常穿搭", "鞋靴箱包"),
        "医疗" to listOf("门诊挂号", "常备药品", "体检齿科"),
        "日用" to listOf("居家清洁", "个护纸品"),
    )

    val builtInIncomePresets: Map<String, List<String>> = linkedMapOf(
        "工资" to listOf("基本薪资", "奖金绩效", "兼职副业"),
        "投资" to listOf("理财收益", "股息分红"),
    )

    fun builtInPresetsFor(direction: Direction): Map<String, List<String>> = when (direction) {
        Direction.EXPENSE -> builtInExpensePresets
        Direction.INCOME -> builtInIncomePresets
    }

    fun isBuiltInPreset(direction: Direction, parentCategory: String, name: String): Boolean =
        builtInPresetsFor(direction)[parentCategory]?.contains(name) == true

    fun isValidName(raw: String): Boolean {
        val clean = raw.trim()
        return clean.isNotEmpty() &&
            clean.length <= MAX_NAME_LENGTH &&
            clean == raw &&
            '\n' !in clean &&
            '\r' !in clean &&
            '/' !in clean
    }

    fun sanitizeOptional(raw: String?): String {
        val clean = raw?.trim()?.replace(Regex("[\\r\\n/]+"), " ")?.trim().orEmpty()
        return if (clean.length <= MAX_NAME_LENGTH) clean else clean.take(MAX_NAME_LENGTH).trim()
    }

    private data class Candidate(
        val name: String,
        val sortOrder: Int,
        val hidden: Boolean,
        val presetIndex: Int,
    )

    fun resolveForParent(
        direction: Direction,
        parentCategory: String,
        customRows: List<CustomSubcategoryRow>,
    ): List<String> {
        val cleanParent = parentCategory.trim()
        if (cleanParent.isEmpty()) return emptyList()
        val presets = builtInPresetsFor(direction)[cleanParent].orEmpty()
        val byName = LinkedHashMap<String, Candidate>()
        presets.forEachIndexed { index, preset ->
            byName[preset] = Candidate(
                name = preset,
                sortOrder = (index + 1) * 10,
                hidden = false,
                presetIndex = index,
            )
        }
        for (row in customRows) {
            if (row.direction != direction || row.parentCategory != cleanParent) continue
            val existing = byName[row.name]
            byName[row.name] = Candidate(
                name = row.name,
                sortOrder = row.sortOrder,
                hidden = row.isHidden,
                presetIndex = existing?.presetIndex ?: Int.MAX_VALUE,
            )
        }
        return byName.values
            .filter { !it.hidden }
            .sortedWith(
                compareBy<Candidate> { it.sortOrder }
                    .thenBy { it.presetIndex }
                    .thenBy { it.name },
            )
            .map { it.name }
    }

    fun resolveAllForDirection(
        direction: Direction,
        parentCategories: List<String>,
        customRows: List<CustomSubcategoryRow>,
    ): Map<String, List<String>> {
        val result = LinkedHashMap<String, List<String>>()
        for (parent in parentCategories) {
            val subs = resolveForParent(direction, parent, customRows)
            if (subs.isNotEmpty()) {
                result[parent] = subs
            }
        }
        // Include any custom rows whose parent might be an extra/renamed parent category.
        for (row in customRows) {
            if (row.direction == direction && !row.isHidden && row.parentCategory !in result) {
                val subs = resolveForParent(direction, row.parentCategory, customRows)
                if (subs.isNotEmpty()) {
                    result[row.parentCategory] = subs
                }
            }
        }
        return result
    }
}
