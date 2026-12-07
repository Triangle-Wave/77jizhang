package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale
import java.util.UUID

/**
 * Positive, anxiety-free Milestone Vault ("软陶财务里程碑勋章馆" · 24-Badge Collector Edition).
 * Every badge is monotonic (never revoked or reset) and driven by real positive financial behaviors.
 */
object MilestoneVaultStore {
    const val TABLE_NAME = "user_milestones"
    const val MAX_UNLOCKED_AT = 4_102_444_800_000L
    const val MAX_SUMMARY_LENGTH = 240

    // Chapter 1: Companionship (长情 · 6)
    const val CODE_FIRST_RECORD = "FIRST_RECORD"
    const val CODE_HUNDRED_BILLS = "HUNDRED_BILLS"
    const val CODE_SIX_MONTHS = "SIX_MONTHS"
    const val CODE_MEMORY_KEEPER = "MEMORY_KEEPER"
    const val CODE_THOUSAND_BILLS = "THOUSAND_BILLS"
    const val CODE_TWELVE_MONTHS = "TWELVE_MONTHS"

    // Chapter 2: Discipline (自律 · 6)
    const val CODE_COOLING_SAVER = "COOLING_SAVER"
    const val CODE_BUDGET_SURPLUS = "BUDGET_SURPLUS"
    const val CODE_ON_TIME_KEEPER = "ON_TIME_KEEPER"
    const val CODE_COOLING_MASTER = "COOLING_MASTER"
    const val CODE_BUDGET_THREE_MONTHS = "BUDGET_THREE_MONTHS"
    const val CODE_REIMBURSE_CLEARED = "REIMBURSE_CLEARED"

    // Chapter 3: Wealth (财富 · 6)
    const val CODE_FIRST_CHECKUP = "FIRST_CHECKUP"
    const val CODE_RUNWAY_HALF_YEAR = "RUNWAY_HALF_YEAR"
    const val CODE_WISH_FULFILLED = "WISH_FULFILLED"
    const val CODE_THREE_BUCKETS = "THREE_BUCKETS"
    const val CODE_RUNWAY_ONE_YEAR = "RUNWAY_ONE_YEAR"
    const val CODE_THREE_WISHES = "THREE_WISHES"

    // Chapter 4: Community & Companion Craft (共创与同行 · 6)
    const val CODE_AUTO_CAPTURE_TWENTY = "AUTO_CAPTURE_TWENTY"
    const val CODE_NEAT_ORGANIZER = "NEAT_ORGANIZER"
    const val CODE_LONG_TERM_GEAR = "LONG_TERM_GEAR"
    const val CODE_SHARED_COMPANION = "SHARED_COMPANION"
    const val CODE_VAULT_GUARDIAN = "VAULT_GUARDIAN"
    const val CODE_CO_CREATOR = "CO_CREATOR"

    private const val COOLING_SAVER_TARGET_CENTS = 50_000L // ¥500.00
    private const val COOLING_MASTER_TARGET_CENTS = 200_000L // ¥2,000.00
    private const val MEMORY_KEEPER_TARGET = 15
    private const val THOUSAND_BILLS_TARGET = 1_000
    private const val TWELVE_MONTHS_TARGET = 12
    private const val ON_TIME_PLANS_TARGET = 3
    private const val BUDGET_MONTHS_TARGET = 3
    private const val THREE_WISHES_TARGET = 3
    private const val AUTO_CAPTURE_TARGET = 20
    private const val ORGANIZER_RULES_TARGET = 3
    private const val GEAR_DAYS_TARGET = 90
    private const val GEAR_USES_TARGET = 30

    private val LOWER_UUID_PATTERN = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
    private val YUAN_AMOUNT_REGEX = Regex("¥\\s*[\\d,]+(?:\\.\\d{1,2})?")

    data class MilestoneMeta(
        val code: String,
        val order: Int,
        val title: String,
        val groupKey: String,
        val groupTitle: String,
        val tone: String,
        val conditionText: String,
        val gentleMessage: String,
        val defaultSummary: String,
        val actionTarget: String,
        val actionLabel: String,
        val tier: Int = 1,
    )

    data class UnlockedMilestone(
        val code: String,
        val uid: String,
        val unlockedAt: Long,
        val snapshotSummary: String,
    ) {
        fun validate() {
            require(code in ALL_CODES) { "勋章代码无效" }
            require(LOWER_UUID_PATTERN.matches(uid)) { "勋章唯一标识无效" }
            require(unlockedAt in 1L..MAX_UNLOCKED_AT) { "勋章解锁时间无效" }
            require(snapshotSummary.length <= MAX_SUMMARY_LENGTH) { "勋章纪念摘要过长" }
        }
    }

    val DEFINITIONS: List<MilestoneMeta> = listOf(
        // ---------- Chapter 1: 记账初体验与长情 (01..06) ----------
        MilestoneMeta(
            code = CODE_FIRST_RECORD,
            order = 1,
            title = "初见77",
            groupKey = "companionship",
            groupTitle = "记账初体验与长情",
            tone = "peach",
            conditionText = "记下第 1 笔有效账单",
            gentleMessage = "从第一笔开始，看见生活的真实纹理。",
            defaultSummary = "记下第 1 笔真实日常账单",
            actionTarget = "manual",
            actionLabel = "记一笔账",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_HUNDRED_BILLS,
            order = 2,
            title = "百笔成诗",
            groupKey = "companionship",
            groupTitle = "记账初体验与长情",
            tone = "butter",
            conditionText = "累计有效账单达 100 笔",
            gentleMessage = "点滴不曾被遗忘，每一笔都算作认真生活的回响。",
            defaultSummary = "累计沉淀 100 笔真实生活账单",
            actionTarget = "manual",
            actionLabel = "继续记录",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_SIX_MONTHS,
            order = 3,
            title = "岁月账房",
            groupKey = "companionship",
            groupTitle = "记账初体验与长情",
            tone = "lavender",
            conditionText = "累计在 6 个不同自然月留有账单",
            gentleMessage = "不追连签不断档，跨过春夏秋冬依然记得回来照看账本。",
            defaultSummary = "累计跨越 6 个自然月的温柔陪伴",
            actionTarget = "ledger",
            actionLabel = "回看账单",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_MEMORY_KEEPER,
            order = 4,
            title = "拾光手札",
            groupKey = "companionship",
            groupTitle = "记账初体验与长情",
            tone = "sky",
            conditionText = "累计为 15 笔有效账单留下备注或票据图",
            gentleMessage = "数字记下开销，那一行小字与照片留住了当时的温度。",
            defaultSummary = "珍藏 15 笔有故事的生活手记",
            actionTarget = "memory-gallery",
            actionLabel = "看手账",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_THOUSAND_BILLS,
            order = 5,
            title = "千笔长卷",
            groupKey = "companionship",
            groupTitle = "记账初体验与长情",
            tone = "peach",
            conditionText = "累计有效账单达 1,000 笔",
            gentleMessage = "千笔烟火成卷，日子在从容记录里愈发清晰。",
            defaultSummary = "累计沉淀 1,000 笔真实生活账单",
            actionTarget = "manual",
            actionLabel = "继续记录",
            tier = 2,
        ),
        MilestoneMeta(
            code = CODE_TWELVE_MONTHS,
            order = 6,
            title = "四季周全",
            groupKey = "companionship",
            groupTitle = "记账初体验与长情",
            tone = "mint",
            conditionText = "累计在 12 个不同自然月留有账单",
            gentleMessage = "走过完整四季冷暖，账本早已成为懂你的老朋友。",
            defaultSummary = "跨越 12 个自然月的长情相伴",
            actionTarget = "ledger",
            actionLabel = "回看账单",
            tier = 2,
        ),

        // ---------- Chapter 2: 理性克制与自律 (07..12) ----------
        MilestoneMeta(
            code = CODE_COOLING_SAVER,
            order = 7,
            title = "人间清醒",
            groupKey = "discipline",
            groupTitle = "理性克制与自律",
            tone = "mint",
            conditionText = "冷静期主动“拔草放弃”累计省满 ¥500",
            gentleMessage = "给欲望留一段散步的时间，把钱留给真正心动的事。",
            defaultSummary = "冷静拔草累计守住 ¥500+ 心仪预算",
            actionTarget = "cooling-pool",
            actionLabel = "前往冷静期",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_BUDGET_SURPLUS,
            order = 8,
            title = "月度掌舵人",
            groupKey = "discipline",
            groupTitle = "理性克制与自律",
            tone = "sky",
            conditionText = "任一已结束自然月（设月预算且记账 ≥10 笔）结余率 ≥ 15%",
            gentleMessage = "不靠紧绷省钱，而是温柔地把控收支节奏。",
            defaultSummary = "实现月度预算结余率 ≥ 15%",
            actionTarget = "budget-center",
            actionLabel = "看看预算",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_ON_TIME_KEEPER,
            order = 9,
            title = "守时契约",
            groupKey = "discipline",
            groupTitle = "理性克制与自律",
            tone = "butter",
            conditionText = "累计按期确认 3 笔定期收付固定账单",
            gentleMessage = "把固定收支安顿得井井有条，生活便少了匆忙与遗忘。",
            defaultSummary = "按期履约确认 3 笔固定收付计划",
            actionTarget = "payment-plans",
            actionLabel = "看固定收付",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_COOLING_MASTER,
            order = 10,
            title = "定力宗师",
            groupKey = "discipline",
            groupTitle = "理性克制与自律",
            tone = "lavender",
            conditionText = "冷静期主动“拔草放弃”累计省满 ¥2,000",
            gentleMessage = "每一次温柔克制，都在为真正重要的生活投票。",
            defaultSummary = "冷静拔草累计守住心仪预算防线",
            actionTarget = "cooling-pool",
            actionLabel = "前往冷静期",
            tier = 2,
        ),
        MilestoneMeta(
            code = CODE_BUDGET_THREE_MONTHS,
            order = 11,
            title = "四时有度",
            groupKey = "discipline",
            groupTitle = "理性克制与自律",
            tone = "peach",
            conditionText = "累计 3 个已结束自然月实现预算结余率 ≥ 15%",
            gentleMessage = "张弛有度从不是一时兴起，而是自然而然的生活默契。",
            defaultSummary = "累计 3 个自然月实现预算结余率 ≥ 15%",
            actionTarget = "budget-center",
            actionLabel = "看看预算",
            tier = 2,
        ),
        MilestoneMeta(
            code = CODE_REIMBURSE_CLEARED,
            order = 12,
            title = "颗粒归仓",
            groupKey = "discipline",
            groupTitle = "理性克制与自律",
            tone = "mint",
            conditionText = "完成 1 次垫付报销核销回款结清",
            gentleMessage = "每一笔奔波垫付都妥善回笼，不让糊涂账消耗自己。",
            defaultSummary = "完成垫付报销核销 · 垫资颗粒归仓",
            actionTarget = "reimbursements",
            actionLabel = "管理报销",
            tier = 1,
        ),

        // ---------- Chapter 3: 财富掌控与圆梦 (13..18) ----------
        MilestoneMeta(
            code = CODE_FIRST_CHECKUP,
            order = 13,
            title = "心中有数",
            groupKey = "wealth",
            groupTitle = "财富掌控与圆梦",
            tone = "peach",
            conditionText = "首次完成一次「资产极速盘点」",
            gentleMessage = "核对一次全部家底，把模糊的不安变成笃定。",
            defaultSummary = "首次完成资产极速盘点",
            actionTarget = "assets",
            actionLabel = "资产盘点",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_RUNWAY_HALF_YEAR,
            order = 14,
            title = "自由底气",
            groupKey = "wealth",
            groupTitle = "财富掌控与圆梦",
            tone = "mint",
            conditionText = "自由生活跑道首次达到 ≥ 6.0 个月",
            gentleMessage = "半年从容缓冲垫已备好，这是给未来自己的温柔底气。",
            defaultSummary = "自由生活跑道达到 6.0+ 个月",
            actionTarget = "assets",
            actionLabel = "查看跑道",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_WISH_FULFILLED,
            order = 15,
            title = "心愿成真",
            groupKey = "wealth",
            groupTitle = "财富掌控与圆梦",
            tone = "butter",
            conditionText = "首次圆满达成一个心愿储蓄目标",
            gentleMessage = "攒下的不是数字，而是如约而至的小欢喜。",
            defaultSummary = "首次圆满达成心愿储蓄目标",
            actionTarget = "wish-savings",
            actionLabel = "心愿储蓄",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_THREE_BUCKETS,
            order = 16,
            title = "三仓稳筑",
            groupKey = "wealth",
            groupTitle = "财富掌控与圆梦",
            tone = "sky",
            conditionText = "正余额资产账户同时配齐活钱、稳健、长期三层资金仓",
            gentleMessage = "日常活钱、稳健安全垫与长远储备各安其位，从容应对风雨。",
            defaultSummary = "配齐活钱、稳健、长期三层资产资金仓",
            actionTarget = "assets",
            actionLabel = "配置资产",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_RUNWAY_ONE_YEAR,
            order = 17,
            title = "海阔天空",
            groupKey = "wealth",
            groupTitle = "财富掌控与圆梦",
            tone = "lavender",
            conditionText = "自由生活跑道首次达到 ≥ 12.0 个月",
            gentleMessage = "整整一年的自由安全垫，让你拥有随时按下暂停键的勇气。",
            defaultSummary = "自由生活跑道达到 12.0+ 个月",
            actionTarget = "assets",
            actionLabel = "查看跑道",
            tier = 2,
        ),
        MilestoneMeta(
            code = CODE_THREE_WISHES,
            order = 18,
            title = "繁星满罐",
            groupKey = "wealth",
            groupTitle = "财富掌控与圆梦",
            tone = "peach",
            conditionText = "累计圆满达成 3 个心愿储蓄目标",
            gentleMessage = "把憧憬一颗颗攒进星光罐，热爱的事终会件件有着落。",
            defaultSummary = "累计圆满达成 3 个心愿储蓄目标",
            actionTarget = "wish-savings",
            actionLabel = "心愿储蓄",
            tier = 2,
        ),

        // ---------- Chapter 4: 共创与同行荣誉 (19..24) ----------
        MilestoneMeta(
            code = CODE_AUTO_CAPTURE_TWENTY,
            order = 19,
            title = "默契捕手",
            groupKey = "community",
            groupTitle = "共创与同行荣誉",
            tone = "mint",
            conditionText = "灵动识别无感自动入账累计达 20 笔",
            gentleMessage = "不必每次驻足手敲，付款瞬间的默契已被稳稳接住。",
            defaultSummary = "灵动识别无感入账 20+ 笔账单",
            actionTarget = "smart-capsule",
            actionLabel = "灵动胶囊",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_NEAT_ORGANIZER,
            order = 20,
            title = "秩序美学",
            groupKey = "community",
            groupTitle = "共创与同行荣誉",
            tone = "butter",
            conditionText = "建立 ≥ 3 条商户归类规则或自定义分类",
            gentleMessage = "亲手理顺账本脉络，每一类收支都贴合你独特的生活方式。",
            defaultSummary = "定制 3+ 项专属分类与商户归类规则",
            actionTarget = "expense-category",
            actionLabel = "整理分类",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_LONG_TERM_GEAR,
            order = 21,
            title = "物尽其用",
            groupKey = "community",
            groupTitle = "共创与同行荣誉",
            tone = "sky",
            conditionText = "装备工坊至少 1 件装备陪伴满 90 天或使用 30 次",
            gentleMessage = "好物不在多而在久伴，每一次使用都在沉淀真实价值。",
            defaultSummary = "长期主义装备陪伴满 90+ 天",
            actionTarget = "gear-studio",
            actionLabel = "装备工坊",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_SHARED_COMPANION,
            order = 22,
            title = "同行搭档",
            groupKey = "community",
            groupTitle = "共创与同行荣誉",
            tone = "peach",
            conditionText = "开启多人共享账本或完成 1 次 AA 分摊拆分",
            gentleMessage = "账目清清爽爽，同行路上每一份默契都更轻盈。",
            defaultSummary = "开启多人共享账本或完成 AA 协作",
            actionTarget = "shared-aa",
            actionLabel = "共享与AA",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_VAULT_GUARDIAN,
            order = 23,
            title = "账本守夜人",
            groupKey = "community",
            groupTitle = "共创与同行荣誉",
            tone = "mint",
            conditionText = "完成 1 次本地备份导出、自动备份或云端守护",
            gentleMessage = "给珍贵的生活记忆加上双重保险，岁月变迁亦安心无虞。",
            defaultSummary = "已完成账本加密备份与安心守护",
            actionTarget = "backup-center",
            actionLabel = "备份中心",
            tier = 1,
        ),
        MilestoneMeta(
            code = CODE_CO_CREATOR,
            order = 24,
            title = "早期共建者",
            groupKey = "community",
            groupTitle = "共创与同行荣誉",
            tone = "lavender",
            conditionText = "首次参与共创实验室投票或提交有效产品反馈",
            gentleMessage = "谢谢你在早期同行，77 记账的每一寸打磨都有你的回声。",
            defaultSummary = "参与 77 共创实验室共建",
            actionTarget = "co-creation",
            actionLabel = "去共创投票",
            tier = 1,
        ),
    )

    val DEFINITION_MAP: Map<String, MilestoneMeta> = DEFINITIONS.associateBy { it.code }
    val ALL_CODES: Set<String> = DEFINITION_MAP.keys
    val TIER_TWO_CODES: Set<String> = DEFINITIONS.filter { it.tier >= 2 }.mapTo(hashSetOf()) { it.code }

    fun ensureTables(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS $TABLE_NAME (
                code TEXT PRIMARY KEY NOT NULL,
                uid TEXT NOT NULL UNIQUE,
                unlocked_at INTEGER NOT NULL,
                snapshot_summary TEXT NOT NULL DEFAULT ''
            )""",
        )
        val cols = HashSet<String>()
        db.rawQuery("PRAGMA table_info($TABLE_NAME)", null).use { c ->
            val nameIdx = c.getColumnIndex("name")
            while (c.moveToNext()) {
                if (nameIdx >= 0) cols.add(c.getString(nameIdx))
            }
        }
        if ("uid" !in cols) {
            db.execSQL("ALTER TABLE $TABLE_NAME ADD COLUMN uid TEXT NOT NULL DEFAULT ''")
        }
        if ("unlocked_at" !in cols) {
            db.execSQL("ALTER TABLE $TABLE_NAME ADD COLUMN unlocked_at INTEGER NOT NULL DEFAULT 1")
        }
        if ("snapshot_summary" !in cols) {
            db.execSQL("ALTER TABLE $TABLE_NAME ADD COLUMN snapshot_summary TEXT NOT NULL DEFAULT ''")
        }
        db.execSQL("CREATE INDEX IF NOT EXISTS user_milestones_unlocked_idx ON $TABLE_NAME(unlocked_at DESC, code ASC)")
    }

    private fun hasTable(db: SQLiteDatabase, table: String): Boolean =
        db.rawQuery("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1", arrayOf(table))
            .use { it.moveToFirst() }

    private fun hasColumn(db: SQLiteDatabase, table: String, column: String): Boolean =
        db.rawQuery("PRAGMA table_info($table)", null).use { c ->
            val nameIdx = c.getColumnIndex("name")
            while (c.moveToNext()) {
                if (nameIdx >= 0 && c.getString(nameIdx) == column) return@use true
            }
            false
        }

    private fun countRows(db: SQLiteDatabase, table: String, whereClause: String = ""): Int {
        if (!hasTable(db, table)) return 0
        val sql = if (whereClause.isBlank()) {
            "SELECT COUNT(*) FROM $table"
        } else {
            "SELECT COUNT(*) FROM $table WHERE $whereClause"
        }
        return db.rawQuery(sql, null).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
    }

    fun listUnlocked(db: SQLiteDatabase): List<UnlockedMilestone> {
        if (!hasTable(db, TABLE_NAME)) return emptyList()
        return db.rawQuery(
            "SELECT code, uid, unlocked_at, snapshot_summary FROM $TABLE_NAME ORDER BY unlocked_at DESC, code ASC",
            null,
        ).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val code = c.getString(0)
                    if (code !in ALL_CODES) continue
                    val rawUid = c.getString(1).trim().lowercase(Locale.ROOT)
                    val uid = if (LOWER_UUID_PATTERN.matches(rawUid)) rawUid else UUID.randomUUID().toString().lowercase(Locale.ROOT)
                    val unlockedAt = c.getLong(2).coerceIn(1L, MAX_UNLOCKED_AT)
                    val summary = c.getString(3).take(MAX_SUMMARY_LENGTH)
                    add(UnlockedMilestone(code, uid, unlockedAt, summary))
                }
            }
        }
    }

    fun mergeMilestone(db: SQLiteDatabase, item: UnlockedMilestone): Boolean {
        item.validate()
        ensureTables(db)
        val existing = db.rawQuery(
            "SELECT uid, unlocked_at, snapshot_summary FROM $TABLE_NAME WHERE code = ? LIMIT 1",
            arrayOf(item.code),
        ).use { c ->
            if (!c.moveToFirst()) null else Triple(c.getString(0), c.getLong(1), c.getString(2))
        }
        if (existing == null) {
            db.insertWithOnConflict(
                TABLE_NAME,
                null,
                ContentValues().apply {
                    put("code", item.code)
                    put("uid", item.uid)
                    put("unlocked_at", item.unlockedAt)
                    put("snapshot_summary", item.snapshotSummary)
                },
                SQLiteDatabase.CONFLICT_IGNORE,
            )
            return true
        }
        if (item.unlockedAt < existing.second) {
            db.update(
                TABLE_NAME,
                ContentValues().apply {
                    put("uid", item.uid)
                    put("unlocked_at", item.unlockedAt)
                    if (item.snapshotSummary.isNotBlank()) put("snapshot_summary", item.snapshotSummary)
                },
                "code = ?",
                arrayOf(item.code),
            )
            return true
        }
        return false
    }

    private fun unlockSingleEventBadge(
        store: LedgerStore,
        code: String,
        summary: String,
        nowMs: Long,
    ): UnlockedMilestone? = synchronized(store) {
        val db = store.writableDatabase
        ensureTables(db)
        val alreadyUnlocked = db.rawQuery(
            "SELECT 1 FROM $TABLE_NAME WHERE code = ? LIMIT 1",
            arrayOf(code),
        ).use { it.moveToFirst() }
        if (alreadyUnlocked) return@synchronized null
        val cleanSummary = summary.trim().take(MAX_SUMMARY_LENGTH).ifEmpty {
            DEFINITION_MAP.getValue(code).defaultSummary
        }
        val cleanTime = nowMs.coerceIn(1L, MAX_UNLOCKED_AT)
        val item = UnlockedMilestone(
            code = code,
            uid = UUID.randomUUID().toString().lowercase(Locale.ROOT),
            unlockedAt = cleanTime,
            snapshotSummary = cleanSummary,
        )
        val inserted = db.insertWithOnConflict(
            TABLE_NAME,
            null,
            ContentValues().apply {
                put("code", item.code)
                put("uid", item.uid)
                put("unlocked_at", item.unlockedAt)
                put("snapshot_summary", item.snapshotSummary)
            },
            SQLiteDatabase.CONFLICT_IGNORE,
        )
        if (inserted > 0L) item else null
    }

    fun unlockCoCreator(
        store: LedgerStore,
        summary: String = "参与 77 共创实验室共建",
        nowMs: Long = System.currentTimeMillis(),
    ): UnlockedMilestone? = unlockSingleEventBadge(store, CODE_CO_CREATOR, summary, nowMs)

    fun unlockVaultGuardian(
        store: LedgerStore,
        summary: String = "已完成账本加密备份与安心守护",
        nowMs: Long = System.currentTimeMillis(),
    ): UnlockedMilestone? = unlockSingleEventBadge(store, CODE_VAULT_GUARDIAN, summary, nowMs)

    private data class LedgerMetrics(
        val validBillCount: Int,
        val distinctMonths: Int,
        val memoryRecordCount: Int,
        val autoCapturedCount: Int,
        val coolingAbandonedCount: Int,
        val coolingAbandonedSavedCents: Long,
        val bestEndedBudgetMonth: String?,
        val bestEndedBudgetSurplusPct: Double?,
        val bestEndedBudgetCount: Int,
        val surplusEndedMonthsCount: Int,
        val maxEndedMonthCount: Int,
        val paidOccurrenceCount: Int,
        val reimburseSettledCount: Int,
        val reimburseSettledCents: Long,
        val checkupCount: Int,
        val lastCheckupCheckedCount: Int,
        val coveredBucketTiers: Int,
        val runwayMonths: Double?,
        val runwayEligible: Boolean,
        val runwayOneYearEligible: Boolean,
        val fulfilledWishCount: Int,
        val fulfilledWishName: String?,
        val fulfilledWishAt: Long?,
        val organizerRuleCount: Int,
        val qualifiedGearName: String?,
        val qualifiedGearDays: Int,
        val qualifiedGearUses: Int,
        val bestGearDays: Int,
        val bestGearUses: Int,
        val sharedCollaborationCount: Int,
        val vaultProtected: Boolean,
    )

    private fun collectMetrics(
        store: LedgerStore,
        db: SQLiteDatabase,
        nowMs: Long,
        zone: ZoneId,
        vaultProtected: Boolean,
        screenshotRecordIds: Set<Long>,
    ): LedgerMetrics {
        val hasOffsetCol = hasColumn(db, "records", "reimburse_offset_batch_uid")
        val hasAaCol = hasColumn(db, "records", "aa_meta")
        val hasBookCol = hasColumn(db, "records", "book_uid")
        val hasExcludeCol = hasColumn(db, "records", "exclude_from_budget")
        val hasSourceCol = hasColumn(db, "records", "source")
        val hasNoteCol = hasColumn(db, "records", "note")
        val hasReimburseCol = hasColumn(db, "records", "reimburse_status")
        val offsetSql = if (hasOffsetCol) " AND COALESCE(r.reimburse_offset_batch_uid, '') = ''" else ""
        val aaSql = if (hasAaCol) " AND ${AaModels.NOT_SETTLEMENT_SQL}" else ""
        val bookSelect = if (hasBookCol) "COALESCE(r.book_uid, '')" else "''"
        val excludeSelect = if (hasExcludeCol) "COALESCE(r.exclude_from_budget, 0)" else "0"
        val sourceSelect = if (hasSourceCol) "COALESCE(r.source, 'MANUAL')" else "'MANUAL'"
        val noteSelect = if (hasNoteCol) "COALESCE(r.note, '')" else "''"
        val deletionsSql = if (hasTable(db, "record_deletions")) {
            " AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)"
        } else {
            ""
        }

        var validBillCount = 0
        var memoryRecordCount = 0
        var autoCapturedCount = 0
        val monthsSet = HashSet<String>()
        val zonedNow = Instant.ofEpochMilli(nowMs).atZone(zone)
        val currentYm = YearMonth.from(zonedNow)
        val todayDate = zonedNow.toLocalDate()

        data class MonthBookKey(val month: String, val bookUid: String)
        val endedMonthCounts = HashMap<MonthBookKey, Int>()
        val endedMonthRawExpense = HashMap<MonthBookKey, Long>()

        if (hasTable(db, "records")) {
            db.rawQuery(
                """SELECT r.occurred_at, r.direction, r.amount, $bookSelect, $excludeSelect,
                          r.id, $sourceSelect, $noteSelect
                   FROM records r
                   WHERE r.state = 'POSTED'
                     AND r.amount > 0
                     $offsetSql
                     $aaSql
                     $deletionsSql""",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val occurredAt = c.getLong(0)
                    val direction = c.getString(1)
                    val amount = c.getLong(2)
                    val bookUid = c.getString(3).trim()
                    val excludeFromBudget = c.getInt(4) == 1
                    val recordId = c.getLong(5)
                    val source = c.getString(6).trim().uppercase(Locale.ROOT)
                    val note = c.getString(7).trim()

                    validBillCount++
                    if (source.isNotEmpty() && source != "MANUAL") {
                        autoCapturedCount++
                    }
                    if (note.isNotEmpty() || recordId in screenshotRecordIds) {
                        memoryRecordCount++
                    }

                    val ym = YearMonth.from(Instant.ofEpochMilli(occurredAt).atZone(zone))
                    val ymStr = ym.toString()
                    monthsSet.add(ymStr)

                    if (ym.isBefore(currentYm)) {
                        val key = MonthBookKey(ymStr, bookUid)
                        endedMonthCounts[key] = (endedMonthCounts[key] ?: 0) + 1
                        if (direction == Direction.EXPENSE.name && !excludeFromBudget) {
                            endedMonthRawExpense[key] = (endedMonthRawExpense[key] ?: 0L) + amount
                        }
                    }
                }
            }
        }

        var coolingAbandonedCount = 0
        var coolingAbandonedSavedCents = 0L
        if (hasTable(db, "impulse_cooling_items")) {
            db.rawQuery(
                "SELECT COUNT(*), COALESCE(SUM(amount_cents), 0) FROM impulse_cooling_items WHERE status = 'ABANDONED'",
                null,
            ).use { c ->
                if (c.moveToFirst()) {
                    coolingAbandonedCount = c.getInt(0)
                    coolingAbandonedSavedCents = c.getLong(1).coerceAtLeast(0L)
                }
            }
        }

        val activeBooks = if (hasTable(db, "ledger_books")) {
            db.rawQuery("SELECT uid FROM ledger_books WHERE deleted_at IS NULL", null).use { c ->
                buildSet { while (c.moveToNext()) add(c.getString(0)) }
            }
        } else {
            emptySet()
        }

        var bestEndedMonth: String? = null
        var bestSurplusPct: Double? = null
        var bestMonthCount = 0
        var maxEndedCount = 0
        val surplusMonthsSet = HashSet<String>()

        val sortedCandidates = endedMonthCounts.entries.sortedWith(
            compareBy<Map.Entry<MonthBookKey, Int>> { it.key.month }.thenBy { it.key.bookUid },
        )
        for ((key, count) in sortedCandidates) {
            if (key.bookUid.isNotEmpty() && key.bookUid !in activeBooks) continue
            if (count > maxEndedCount) maxEndedCount = count
            if (count < 10) continue
            val bookArg = key.bookUid.ifEmpty { null }
            val budgetCents = runCatching {
                LedgerPlans(store, bookArg).budgetAmountForMonth(key.month, db)
            }.getOrNull() ?: continue
            if (budgetCents <= 0L) continue
            val deltaCents = runCatching {
                LedgerInstallments.monthlyAmortizationSummary(store, bookArg, key.month, zone).budgetDeltaCents
            }.getOrDefault(0L)
            val effectiveSpent = ((endedMonthRawExpense[key] ?: 0L) + deltaCents).coerceAtLeast(0L)
            val surplusCents = budgetCents - effectiveSpent
            // Integer check avoids floating-point boundary drift: surplus / budget >= 15%
            if (surplusCents > 0L && surplusCents * 100L >= budgetCents * 15L) {
                surplusMonthsSet.add(key.month)
                val pct = kotlin.math.round((surplusCents.toDouble() * 1000.0) / budgetCents.toDouble()) / 10.0
                if (bestEndedMonth == null) {
                    bestEndedMonth = key.month
                    bestSurplusPct = pct
                    bestMonthCount = count
                }
            }
        }

        val paidOccurrenceCount = countRows(db, "payment_occurrences")

        var reimburseSettledCount = 0
        var reimburseSettledCents = 0L
        if (hasTable(db, "reimbursement_settlements")) {
            db.rawQuery(
                "SELECT COUNT(*), COALESCE(SUM(actual_received_cents), 0) FROM reimbursement_settlements",
                null,
            ).use { c ->
                if (c.moveToFirst()) {
                    reimburseSettledCount = c.getInt(0)
                    reimburseSettledCents = c.getLong(1).coerceAtLeast(0L)
                }
            }
        }
        if (reimburseSettledCount == 0 && hasTable(db, "records") && hasReimburseCol) {
            db.rawQuery(
                """SELECT COUNT(*), COALESCE(SUM(r.amount), 0)
                   FROM records r
                   WHERE r.state = 'POSTED'
                     AND COALESCE(r.reimburse_status, 'NONE') = 'REIMBURSED'
                     $deletionsSql""",
                null,
            ).use { c ->
                if (c.moveToFirst()) {
                    reimburseSettledCount = c.getInt(0)
                    reimburseSettledCents = c.getLong(1).coerceAtLeast(0L)
                }
            }
        }

        var checkupCount = 0
        var lastCheckupChecked = 0
        if (hasTable(db, "account_snapshots")) {
            val lastBatch = db.rawQuery(
                """SELECT batch_uid FROM account_snapshots
                   WHERE event_type = 'CHECKUP'
                   ORDER BY recorded_at DESC, id DESC LIMIT 1""",
                null,
            ).use { c -> if (c.moveToFirst()) c.getString(0) else null }
            if (lastBatch != null) {
                checkupCount = 1
                lastCheckupChecked = db.rawQuery(
                    "SELECT COUNT(*) FROM account_snapshots WHERE event_type = 'CHECKUP' AND batch_uid = ?",
                    arrayOf(lastBatch),
                ).use { c -> if (c.moveToFirst()) c.getInt(0) else 1 }
            } else {
                checkupCount = db.rawQuery(
                    "SELECT COUNT(*) FROM account_snapshots WHERE event_type = 'CHECKUP'",
                    null,
                ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
                lastCheckupChecked = checkupCount
            }
        }

        var hasLiquidBucket = false
        var hasSteadyBucket = false
        var hasLongTermBucket = false
        if (hasTable(db, "accounts")) {
            val bucketCol = if (hasColumn(db, "accounts", "bucket")) "COALESCE(bucket, '')" else "''"
            db.rawQuery(
                "SELECT kind, $bucketCol FROM accounts WHERE type = 'ASSET' AND amount > 0",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val kind = c.getString(0).orEmpty()
                    val rawBucket = c.getString(1).orEmpty().trim()
                    val resolved = runCatching {
                        LedgerAccount.resolveBucket(rawBucket.ifEmpty { null }, kind, AccountType.ASSET)
                    }.getOrDefault(AccountBucket.LIQUID)
                    when (resolved) {
                        AccountBucket.LIQUID -> hasLiquidBucket = true
                        AccountBucket.STEADY -> hasSteadyBucket = true
                        AccountBucket.GROWTH, AccountBucket.RESERVE -> hasLongTermBucket = true
                        AccountBucket.DEBT -> Unit
                    }
                }
            }
        }
        val coveredBucketTiers = listOf(hasLiquidBucket, hasSteadyBucket, hasLongTermBucket).count { it }

        val runway = runCatching { store.assetRunway(nowMs, zone) }.getOrNull()
        val baseRunwayValid = runway != null &&
            runway.months != null &&
            runway.safetyCents > 0L &&
            runway.monthlyBurnCents > 0L
        val runwayEligible = baseRunwayValid && (runway?.months ?: 0.0) >= 6.0
        val runwayOneYearEligible = baseRunwayValid && (runway?.months ?: 0.0) >= 12.0

        var fulfilledWishCount = 0
        var fulfilledWishName: String? = null
        var fulfilledWishAt: Long? = null
        if (hasTable(db, "wishes")) {
            fulfilledWishCount = countRows(db, "wishes", "status = 'FULFILLED' AND fulfilled_at IS NOT NULL")
            db.rawQuery(
                """SELECT name, fulfilled_at FROM wishes
                   WHERE status = 'FULFILLED' AND fulfilled_at IS NOT NULL
                   ORDER BY fulfilled_at ASC LIMIT 1""",
                null,
            ).use { c ->
                if (c.moveToFirst()) {
                    fulfilledWishName = c.getString(0)
                    fulfilledWishAt = c.getLong(1)
                }
            }
        }

        val organizerRuleCount =
            countRows(db, "wechat_merchant_categories") +
                countRows(db, "merchant_brand_overrides") +
                countRows(
                    db,
                    "custom_subcategories",
                    if (hasTable(db, "custom_subcategories") && hasColumn(db, "custom_subcategories", "is_hidden")) {
                        "COALESCE(is_hidden, 0) = 0"
                    } else {
                        ""
                    },
                ) +
                countRows(db, "custom_categories")

        var qualifiedGearName: String? = null
        var qualifiedGearDays = 0
        var qualifiedGearUses = 0
        var bestGearDays = 0
        var bestGearUses = 0
        if (hasTable(db, "gear_items")) {
            db.rawQuery(
                "SELECT name, purchased_date, use_count, status, retired_date FROM gear_items ORDER BY created_at ASC",
                null,
            ).use { c ->
                while (c.moveToNext()) {
                    val gName = c.getString(0).orEmpty().trim()
                    val purchasedRaw = c.getString(1).orEmpty().trim()
                    val uses = c.getInt(2).coerceAtLeast(0)
                    val status = c.getString(3).orEmpty().trim()
                    val retiredRaw = if (c.isNull(4)) "" else c.getString(4).orEmpty().trim()
                    val startDate = runCatching { LocalDate.parse(purchasedRaw) }.getOrNull()
                    val endDate = if (status == "RETIRED" && retiredRaw.isNotEmpty()) {
                        runCatching { LocalDate.parse(retiredRaw) }.getOrNull() ?: todayDate
                    } else {
                        todayDate
                    }
                    val days = if (startDate != null) {
                        ChronoUnit.DAYS.between(startDate, endDate).coerceAtLeast(0L).toInt()
                    } else {
                        0
                    }
                    if (days > bestGearDays) bestGearDays = days
                    if (uses > bestGearUses) bestGearUses = uses
                    if (qualifiedGearName == null && (days >= GEAR_DAYS_TARGET || uses >= GEAR_USES_TARGET)) {
                        qualifiedGearName = gName.ifEmpty { "长期装备" }
                        qualifiedGearDays = days
                        qualifiedGearUses = uses
                    }
                }
            }
        }

        val sharedMetaCount = if (hasTable(db, "shared_book_meta")) {
            countRows(db, "shared_book_meta", "member_count >= 2 OR COALESCE(invite_code, '') != ''")
        } else {
            0
        }
        val sharedCollaborationCount =
            sharedMetaCount +
                countRows(db, "aa_book_profiles") +
                countRows(db, "bill_split_groups")

        return LedgerMetrics(
            validBillCount = validBillCount,
            distinctMonths = monthsSet.size,
            memoryRecordCount = memoryRecordCount,
            autoCapturedCount = autoCapturedCount,
            coolingAbandonedCount = coolingAbandonedCount,
            coolingAbandonedSavedCents = coolingAbandonedSavedCents,
            bestEndedBudgetMonth = bestEndedMonth,
            bestEndedBudgetSurplusPct = bestSurplusPct,
            bestEndedBudgetCount = bestMonthCount,
            surplusEndedMonthsCount = surplusMonthsSet.size,
            maxEndedMonthCount = maxEndedCount,
            paidOccurrenceCount = paidOccurrenceCount,
            reimburseSettledCount = reimburseSettledCount,
            reimburseSettledCents = reimburseSettledCents,
            checkupCount = checkupCount,
            lastCheckupCheckedCount = lastCheckupChecked,
            coveredBucketTiers = coveredBucketTiers,
            runwayMonths = runway?.months,
            runwayEligible = runwayEligible,
            runwayOneYearEligible = runwayOneYearEligible,
            fulfilledWishCount = fulfilledWishCount,
            fulfilledWishName = fulfilledWishName,
            fulfilledWishAt = fulfilledWishAt,
            organizerRuleCount = organizerRuleCount,
            qualifiedGearName = qualifiedGearName,
            qualifiedGearDays = qualifiedGearDays,
            qualifiedGearUses = qualifiedGearUses,
            bestGearDays = bestGearDays,
            bestGearUses = bestGearUses,
            sharedCollaborationCount = sharedCollaborationCount,
            vaultProtected = vaultProtected,
        )
    }

    private fun buildUnlockSummary(code: String, m: LedgerMetrics): String? = when (code) {
        CODE_FIRST_RECORD -> if (m.validBillCount >= 1) "记下第 1 笔真实生活账单" else null
        CODE_HUNDRED_BILLS -> if (m.validBillCount >= 100) "累计记录 ${m.validBillCount} 笔日常账单" else null
        CODE_SIX_MONTHS -> if (m.distinctMonths >= 6) "已跨越 ${m.distinctMonths} 个自然月的温柔陪伴" else null
        CODE_MEMORY_KEEPER -> if (m.memoryRecordCount >= MEMORY_KEEPER_TARGET) {
            "珍藏 ${m.memoryRecordCount} 笔有故事的生活手记"
        } else {
            null
        }
        CODE_THOUSAND_BILLS -> if (m.validBillCount >= THOUSAND_BILLS_TARGET) {
            "累计沉淀 ${m.validBillCount} 笔真实生活账单"
        } else {
            null
        }
        CODE_TWELVE_MONTHS -> if (m.distinctMonths >= TWELVE_MONTHS_TARGET) {
            "跨越 ${m.distinctMonths} 个自然月的长情相伴"
        } else {
            null
        }
        CODE_COOLING_SAVER -> if (m.coolingAbandonedSavedCents >= COOLING_SAVER_TARGET_CENTS) {
            val yuan = Money.format(m.coolingAbandonedSavedCents).removeSuffix(".00")
            "累计冷静拔草 ${m.coolingAbandonedCount} 次 · 省下 ¥$yuan"
        } else {
            null
        }
        CODE_BUDGET_SURPLUS -> if (m.bestEndedBudgetMonth != null && m.bestEndedBudgetSurplusPct != null) {
            "${m.bestEndedBudgetMonth} 预算结余率 ${String.format(Locale.US, "%.1f", m.bestEndedBudgetSurplusPct)}%"
        } else {
            null
        }
        CODE_ON_TIME_KEEPER -> if (m.paidOccurrenceCount >= ON_TIME_PLANS_TARGET) {
            "按期履约确认 ${m.paidOccurrenceCount} 笔固定收付计划"
        } else {
            null
        }
        CODE_COOLING_MASTER -> if (m.coolingAbandonedSavedCents >= COOLING_MASTER_TARGET_CENTS) {
            val yuan = Money.format(m.coolingAbandonedSavedCents).removeSuffix(".00")
            "累计冷静拔草 ${m.coolingAbandonedCount} 次 · 省下 ¥$yuan"
        } else {
            null
        }
        CODE_BUDGET_THREE_MONTHS -> if (m.surplusEndedMonthsCount >= BUDGET_MONTHS_TARGET) {
            "累计 ${m.surplusEndedMonthsCount} 个自然月预算结余率 ≥ 15%"
        } else {
            null
        }
        CODE_REIMBURSE_CLEARED -> if (m.reimburseSettledCount >= 1) {
            if (m.reimburseSettledCents > 0L) {
                val yuan = Money.format(m.reimburseSettledCents).removeSuffix(".00")
                "完成垫付报销核销 · 回款 ¥$yuan"
            } else {
                "完成垫付报销核销 · 垫资颗粒归仓"
            }
        } else {
            null
        }
        CODE_FIRST_CHECKUP -> if (m.checkupCount >= 1) {
            val n = m.lastCheckupCheckedCount.coerceAtLeast(1)
            "首次完成资产极速盘点 · 核对 $n 个账户"
        } else {
            null
        }
        CODE_RUNWAY_HALF_YEAR -> if (m.runwayEligible && m.runwayMonths != null) {
            "自由生活跑道达到 ${String.format(Locale.US, "%.1f", m.runwayMonths)} 个月"
        } else {
            null
        }
        CODE_WISH_FULFILLED -> if (m.fulfilledWishName != null) {
            "圆满达成心愿「${m.fulfilledWishName.take(24)}」"
        } else {
            null
        }
        CODE_THREE_BUCKETS -> if (m.coveredBucketTiers >= 3) {
            "配齐活钱、稳健、长期三层资产资金仓"
        } else {
            null
        }
        CODE_RUNWAY_ONE_YEAR -> if (m.runwayOneYearEligible && m.runwayMonths != null) {
            "自由生活跑道达到 ${String.format(Locale.US, "%.1f", m.runwayMonths)} 个月"
        } else {
            null
        }
        CODE_THREE_WISHES -> if (m.fulfilledWishCount >= THREE_WISHES_TARGET) {
            "累计圆满达成 ${m.fulfilledWishCount} 个心愿储蓄目标"
        } else {
            null
        }
        CODE_AUTO_CAPTURE_TWENTY -> if (m.autoCapturedCount >= AUTO_CAPTURE_TARGET) {
            "灵动识别无感入账 ${m.autoCapturedCount} 笔账单"
        } else {
            null
        }
        CODE_NEAT_ORGANIZER -> if (m.organizerRuleCount >= ORGANIZER_RULES_TARGET) {
            "定制 ${m.organizerRuleCount} 项专属分类与商户归类规则"
        } else {
            null
        }
        CODE_LONG_TERM_GEAR -> if (m.qualifiedGearName != null) {
            val cleanName = m.qualifiedGearName.take(18)
            if (m.qualifiedGearDays >= GEAR_DAYS_TARGET) {
                "长期装备「$cleanName」已陪伴 ${m.qualifiedGearDays} 天"
            } else {
                "长期装备「$cleanName」已使用 ${m.qualifiedGearUses} 次"
            }
        } else {
            null
        }
        CODE_SHARED_COMPANION -> if (m.sharedCollaborationCount >= 1) {
            "开启多人共享账本或完成 AA 协作分摊"
        } else {
            null
        }
        CODE_VAULT_GUARDIAN -> if (m.vaultProtected) {
            "已完成账本加密备份与安心守护"
        } else {
            null
        }
        else -> null
    }

    fun evaluateAndUnlock(
        store: LedgerStore,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
        vaultProtected: Boolean = false,
        screenshotRecordIds: Set<Long> = emptySet(),
    ): List<UnlockedMilestone> = synchronized(store) {
        val db = store.writableDatabase
        ensureTables(db)
        val existingCodes = listUnlocked(db).mapTo(hashSetOf()) { it.code }
        val candidates = DEFINITIONS.filter { it.code != CODE_CO_CREATOR && it.code !in existingCodes }
        if (candidates.isEmpty()) return@synchronized emptyList()

        val metrics = collectMetrics(store, db, nowMs, zone, vaultProtected, screenshotRecordIds)
        val cleanNow = nowMs.coerceIn(1L, MAX_UNLOCKED_AT)
        val newlyUnlocked = ArrayList<UnlockedMilestone>()

        db.beginTransaction()
        try {
            for (meta in candidates) {
                val summary = buildUnlockSummary(meta.code, metrics) ?: continue
                val record = UnlockedMilestone(
                    code = meta.code,
                    uid = UUID.randomUUID().toString().lowercase(Locale.ROOT),
                    unlockedAt = cleanNow,
                    snapshotSummary = summary.take(MAX_SUMMARY_LENGTH),
                )
                val inserted = db.insertWithOnConflict(
                    TABLE_NAME,
                    null,
                    ContentValues().apply {
                        put("code", record.code)
                        put("uid", record.uid)
                        put("unlocked_at", record.unlockedAt)
                        put("snapshot_summary", record.snapshotSummary)
                    },
                    SQLiteDatabase.CONFLICT_IGNORE,
                )
                if (inserted > 0L) {
                    newlyUnlocked.add(record)
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        newlyUnlocked
    }

    fun desensitizeSummary(code: String, rawSummary: String): String {
        if (rawSummary.isBlank()) {
            return DEFINITION_MAP[code]?.defaultSummary?.let { YUAN_AMOUNT_REGEX.replace(it, "心仪预算") } ?: ""
        }
        if (code == CODE_COOLING_SAVER) {
            val cleaned = rawSummary.replace(Regex("·\\s*省下\\s*¥[\\d,]+(?:\\.\\d{1,2})?"), "· 守住冲动消费防线")
            return YUAN_AMOUNT_REGEX.replace(cleaned, "心仪预算")
        }
        if (code == CODE_COOLING_MASTER) {
            val cleaned = rawSummary.replace(Regex("·\\s*省下\\s*¥[\\d,]+(?:\\.\\d{1,2})?"), "· 炼成消费定力防线")
            return YUAN_AMOUNT_REGEX.replace(cleaned, "心仪预算")
        }
        if (code == CODE_REIMBURSE_CLEARED) {
            val cleaned = rawSummary.replace(Regex("·\\s*回款\\s*¥[\\d,]+(?:\\.\\d{1,2})?"), "· 垫资颗粒归仓")
            return YUAN_AMOUNT_REGEX.replace(cleaned, "垫付款项")
        }
        if (code == CODE_LONG_TERM_GEAR) {
            val cleaned = rawSummary.replace(Regex("「[^」]{1,32}」"), "")
                .replace(Regex("\\s+"), " ")
                .trim()
            return YUAN_AMOUNT_REGEX.replace(cleaned, "目标额度")
        }
        return YUAN_AMOUNT_REGEX.replace(rawSummary, "目标额度")
    }

    private fun progressFor(code: String, m: LedgerMetrics): Pair<String, Int> = when (code) {
        CODE_FIRST_RECORD -> if (m.validBillCount >= 1) "已达成" to 100 else "记下第 1 笔有效账单即可点亮" to 0
        CODE_HUNDRED_BILLS -> {
            val done = m.validBillCount.coerceIn(0, 100)
            "已记 $done / 100 笔" to done
        }
        CODE_SIX_MONTHS -> {
            val done = m.distinctMonths.coerceIn(0, 6)
            "已记录 $done / 6 个自然月" to ((done * 100) / 6)
        }
        CODE_MEMORY_KEEPER -> {
            val done = m.memoryRecordCount.coerceIn(0, MEMORY_KEEPER_TARGET)
            "已珍藏 $done / $MEMORY_KEEPER_TARGET 笔生活手记" to ((done * 100) / MEMORY_KEEPER_TARGET)
        }
        CODE_THOUSAND_BILLS -> {
            val done = m.validBillCount.coerceIn(0, THOUSAND_BILLS_TARGET)
            "已记 $done / $THOUSAND_BILLS_TARGET 笔" to ((done * 100) / THOUSAND_BILLS_TARGET)
        }
        CODE_TWELVE_MONTHS -> {
            val done = m.distinctMonths.coerceIn(0, TWELVE_MONTHS_TARGET)
            "已记录 $done / $TWELVE_MONTHS_TARGET 个自然月" to ((done * 100) / TWELVE_MONTHS_TARGET)
        }
        CODE_COOLING_SAVER -> {
            val saved = m.coolingAbandonedSavedCents.coerceIn(0L, COOLING_SAVER_TARGET_CENTS)
            val savedYuan = Money.format(saved).removeSuffix(".00")
            "已理性拔草省下 ¥$savedYuan / ¥500" to ((saved * 100L) / COOLING_SAVER_TARGET_CENTS).toInt()
        }
        CODE_BUDGET_SURPLUS -> {
            if (m.bestEndedBudgetMonth != null) "已达成" to 100
            else if (m.maxEndedMonthCount > 0) "上个自然月设预算且记满 10 笔结余 ≥15%" to ((m.maxEndedMonthCount.coerceAtMost(9) * 10))
            else "设好月预算，月末稳稳留出 15% 结余" to 0
        }
        CODE_ON_TIME_KEEPER -> {
            val done = m.paidOccurrenceCount.coerceIn(0, ON_TIME_PLANS_TARGET)
            "已按期履约 $done / $ON_TIME_PLANS_TARGET 次" to ((done * 100) / ON_TIME_PLANS_TARGET)
        }
        CODE_COOLING_MASTER -> {
            val saved = m.coolingAbandonedSavedCents.coerceIn(0L, COOLING_MASTER_TARGET_CENTS)
            val savedYuan = Money.format(saved).removeSuffix(".00")
            "已理性拔草省下 ¥$savedYuan / ¥2000" to ((saved * 100L) / COOLING_MASTER_TARGET_CENTS).toInt()
        }
        CODE_BUDGET_THREE_MONTHS -> {
            val done = m.surplusEndedMonthsCount.coerceIn(0, BUDGET_MONTHS_TARGET)
            "已达标 $done / $BUDGET_MONTHS_TARGET 个自然月" to ((done * 100) / BUDGET_MONTHS_TARGET)
        }
        CODE_REIMBURSE_CLEARED -> {
            if (m.reimburseSettledCount >= 1) "已达成" to 100
            else "完成 1 次垫付报销核销即可点亮" to 0
        }
        CODE_FIRST_CHECKUP -> if (m.checkupCount >= 1) "已达成" to 100 else "去资产页完成 1 次极速盘点" to 0
        CODE_RUNWAY_HALF_YEAR -> {
            val months = m.runwayMonths ?: 0.0
            if (m.runwayEligible) "已达成" to 100
            else if (months > 0.0) "当前跑道 ${String.format(Locale.US, "%.1f", months)} / 6.0 个月" to ((months / 6.0) * 100.0).toInt().coerceIn(0, 99)
            else "配置活钱与稳健安全垫可测算跑道" to 0
        }
        CODE_WISH_FULFILLED -> if (m.fulfilledWishName != null) "已达成" to 100 else "达成 1 个心愿储蓄目标即可点亮" to 0
        CODE_THREE_BUCKETS -> {
            val done = m.coveredBucketTiers.coerceIn(0, 3)
            "已配齐 $done / 3 层资产资金仓" to ((done * 100) / 3)
        }
        CODE_RUNWAY_ONE_YEAR -> {
            val months = m.runwayMonths ?: 0.0
            if (m.runwayOneYearEligible) "已达成" to 100
            else if (months > 0.0) "当前跑道 ${String.format(Locale.US, "%.1f", months)} / 12.0 个月" to ((months / 12.0) * 100.0).toInt().coerceIn(0, 99)
            else "配置活钱与稳健安全垫可测算跑道" to 0
        }
        CODE_THREE_WISHES -> {
            val done = m.fulfilledWishCount.coerceIn(0, THREE_WISHES_TARGET)
            "已达成 $done / $THREE_WISHES_TARGET 个心愿目标" to ((done * 100) / THREE_WISHES_TARGET)
        }
        CODE_AUTO_CAPTURE_TWENTY -> {
            val done = m.autoCapturedCount.coerceIn(0, AUTO_CAPTURE_TARGET)
            "已无感入账 $done / $AUTO_CAPTURE_TARGET 笔" to ((done * 100) / AUTO_CAPTURE_TARGET)
        }
        CODE_NEAT_ORGANIZER -> {
            val done = m.organizerRuleCount.coerceIn(0, ORGANIZER_RULES_TARGET)
            "已定制 $done / $ORGANIZER_RULES_TARGET 项分类或规则" to ((done * 100) / ORGANIZER_RULES_TARGET)
        }
        CODE_LONG_TERM_GEAR -> {
            if (m.qualifiedGearName != null) {
                "已达成" to 100
            } else {
                val dayPct = ((m.bestGearDays.coerceIn(0, GEAR_DAYS_TARGET) * 100) / GEAR_DAYS_TARGET)
                val usePct = ((m.bestGearUses.coerceIn(0, GEAR_USES_TARGET) * 100) / GEAR_USES_TARGET)
                if (dayPct == 0 && usePct == 0) {
                    "登记 1 件长期装备陪伴满 90 天或 30 次" to 0
                } else if (dayPct >= usePct) {
                    "装备已陪伴 ${m.bestGearDays.coerceAtMost(GEAR_DAYS_TARGET)} / $GEAR_DAYS_TARGET 天" to dayPct.coerceAtMost(99)
                } else {
                    "装备已使用 ${m.bestGearUses.coerceAtMost(GEAR_USES_TARGET)} / $GEAR_USES_TARGET 次" to usePct.coerceAtMost(99)
                }
            }
        }
        CODE_SHARED_COMPANION -> {
            if (m.sharedCollaborationCount >= 1) "已达成" to 100
            else "开启共享账本或完成 1 次 AA 分摊" to 0
        }
        CODE_VAULT_GUARDIAN -> {
            if (m.vaultProtected) "已达成" to 100
            else "完成 1 次本地备份或云端同步守护" to 0
        }
        CODE_CO_CREATOR -> "在共创实验室投票或提交反馈即可点亮" to 0
        else -> "" to 0
    }

    fun overviewJson(
        store: LedgerStore,
        nowMs: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
        vaultProtected: Boolean = false,
        screenshotRecordIds: Set<Long> = emptySet(),
    ): JSONObject = synchronized(store) {
        val db = store.readableDatabase
        val unlockedRows = listUnlocked(db).associateBy { it.code }
        val metrics = collectMetrics(store, db, nowMs, zone, vaultProtected, screenshotRecordIds)

        val itemsArray = JSONArray()
        for (meta in DEFINITIONS) {
            val unlocked = unlockedRows[meta.code]
            val isUnlocked = unlocked != null
            val rawSummary = unlocked?.snapshotSummary?.ifBlank { meta.defaultSummary } ?: meta.defaultSummary
            val safeSummary = desensitizeSummary(meta.code, rawSummary)
            val (progressText, progressPct) = if (isUnlocked) "已点亮" to 100 else progressFor(meta.code, metrics)
            itemsArray.put(
                JSONObject()
                    .put("code", meta.code)
                    .put("order", meta.order)
                    .put("tier", meta.tier)
                    .put("title", meta.title)
                    .put("groupKey", meta.groupKey)
                    .put("groupTitle", meta.groupTitle)
                    .put("tone", meta.tone)
                    .put("conditionText", meta.conditionText)
                    .put("gentleMessage", meta.gentleMessage)
                    .put("actionTarget", meta.actionTarget)
                    .put("actionLabel", meta.actionLabel)
                    .put("unlocked", isUnlocked)
                    .put("unlockedAt", unlocked?.unlockedAt ?: JSONObject.NULL)
                    .put("snapshotSummary", if (isUnlocked) rawSummary else "")
                    .put("safeSummary", if (isUnlocked) safeSummary else "")
                    .put("progressText", progressText)
                    .put("progressPct", progressPct),
            )
        }

        val recentArray = JSONArray()
        unlockedRows.values
            .sortedWith(compareByDescending<UnlockedMilestone> { it.unlockedAt }.thenBy { DEFINITION_MAP[it.code]?.order ?: 99 })
            .take(3)
            .forEach { rec ->
                val meta = DEFINITION_MAP.getValue(rec.code)
                recentArray.put(
                    JSONObject()
                        .put("code", rec.code)
                        .put("tier", meta.tier)
                        .put("title", meta.title)
                        .put("tone", meta.tone)
                        .put("unlockedAt", rec.unlockedAt)
                        .put("snapshotSummary", rec.snapshotSummary.ifBlank { meta.defaultSummary }),
                )
            }

        JSONObject()
            .put("ok", true)
            .put("unlockedCount", unlockedRows.size)
            .put("totalCount", DEFINITIONS.size)
            .put("recentUnlocked", recentArray)
            .put("items", itemsArray)
    }

    fun toJson(item: UnlockedMilestone): JSONObject {
        val meta = DEFINITION_MAP.getValue(item.code)
        val rawSummary = item.snapshotSummary.ifBlank { meta.defaultSummary }
        return JSONObject()
            .put("code", item.code)
            .put("uid", item.uid)
            .put("tier", meta.tier)
            .put("title", meta.title)
            .put("groupTitle", meta.groupTitle)
            .put("tone", meta.tone)
            .put("gentleMessage", meta.gentleMessage)
            .put("unlockedAt", item.unlockedAt)
            .put("snapshotSummary", rawSummary)
            .put("safeSummary", desensitizeSummary(item.code, rawSummary))
    }
}
