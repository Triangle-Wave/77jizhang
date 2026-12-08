package net.ankio.ledger.data

import android.database.sqlite.SQLiteDatabase

/**
 * 删除 v9 之后才引入的计划、储蓄、心愿与账单计划表。
 * 真实 v6/v7 库不含这些表，迁移链在旧版本分支里会重新创建它们；
 * 若保留，onUpgrade 的 CREATE TABLE / ALTER TABLE 会在测试里重复执行而抛错。
 */
internal fun SQLiteDatabase.rewindPlanSchemaToBeforeVersionNine() {
    listOf(
        "wish_records", "wish_action_requests", "wishes",
        "payment_occurrences", "payment_plans",
        "monthly_budget_category_limits", "monthly_budgets",
        "savings_deposits", "savings_withdrawals", "savings_goals",
    ).forEach { execSQL("DROP TABLE IF EXISTS $it") }
}
