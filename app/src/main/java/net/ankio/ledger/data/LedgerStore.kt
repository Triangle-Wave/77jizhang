package net.ankio.ledger.data

import android.content.ContentValues
import net.ankio.ledger.ocr.MerchantIconEncoding
import net.ankio.ledger.ocr.IconLocalization
import android.graphics.BitmapFactory
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.cloud.CloudItem
import net.ankio.ledger.cloud.CloudPlans
import net.ankio.ledger.cloud.canonical
import net.ankio.ledger.cloud.sha256
import net.ankio.ledger.core.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class LedgerRecord(
    val id: Long = 0,
    val uid: String = UUID.randomUUID().toString(),
    val capture: Capture,
    val bill: ParsedBill,
    val state: RecordState,
    val reason: String = bill.reason,
    val duplicateId: Long? = null,
    val note: String = "",
    val identities: List<TransactionIdentity> = emptyList(),
    val sourceType: String? = null,
    val sourceRefId: String? = null,
    val idempotencyKey: String? = null,
    val bookUid: String? = null,
    val reimburseStatus: String = "NONE",
    val excludeFromBudget: Boolean = false,
    val reimbursedAt: Long? = null,
    val reimbursedNote: String? = null,
    val authorName: String? = null,
    val splitMembers: List<String> = emptyList(),
) {
    fun existing() = ExistingBill(id, capture.source, capture.origin, capture.text,
        bill.amountCents, bill.direction, bill.merchant, bill.occurredAt, bill.transactionId, bill.timeExplicit)
}

private const val WECHAT_DRAFT_REASON = "请确认微信支付账单"
private const val WECHAT_POSTED_REASON = "已确认微信支付账单"
internal val LedgerRecord.isWechatPaymentDraft: Boolean
    get() = state == RecordState.REVIEW && reason == WECHAT_DRAFT_REASON

sealed class IngestResult {
    data class Saved(val record: LedgerRecord, val updated: Boolean = false, val supplemented: Boolean = false,
        val needsWechatConfirmation: Boolean = false) : IngestResult()
    data object DuplicateSkipped : IngestResult()
    data object Ignored : IngestResult()
    data class Skipped(val message:String):IngestResult()
}

data class DeletedRecord(val id:Long,val expiresAt:Long)

internal data class ScreenshotMatch(val recordId: Long?, val exact: Boolean, val message: String)

internal data class ScreenshotBatchLine(
    val key: Long, val capture: Capture, val detected: ParsedBill, val bill: ParsedBill, val note: String,
    val image: java.io.File, val merchantIcon: ByteArray?, val acceptedMatch: String?
)

internal class ScreenshotBatchConflict(val key: Long, val match: ScreenshotMatch, val earlierImage: Long?) :
    IllegalStateException("账单重复情况已变化，请重新核对")

data class MerchantCategoryRule(
    val merchantKey: String,
    val merchantName: String,
    val category: String,
    val updatedAt: Long,
    val matchingBillCount: Int,
    val matchMode: String = "EXACT",
    val targetBookUid: String? = null,
    val autoTag: String = "",
    val autoReimburse: Boolean = false,
    val minAmountCents: Long = 0L,
    val afterHour: Int = -1,
)

data class BookAllTimeStats(
    val expenseCents: Long,
    val incomeCents: Long,
    val recordCount: Int,
    val firstOccurredAt: Long?,
    val lastOccurredAt: Long?,
)

data class BookSummaryReport(
    val book: LedgerBook,
    val expenseCents: Long,
    val incomeCents: Long,
    val expenseCount: Int,
    val incomeCount: Int,
    val firstOccurredAt: Long?,
    val lastOccurredAt: Long?,
    val spanDays: Int,
    val budgetUsedPct: Double?,
    val topCategories: List<MonthlyCategoryShare>,
)

data class ReimbursementPoolItem(
    val id: Long,
    val uid: String,
    val merchant: String,
    val category: String,
    val amountCents: Long,
    val occurredAt: Long,
    val note: String,
    val bookUid: String?,
    val bookName: String,
    val excludeFromBudget: Boolean,
)

data class ReimbursementSummary(
    val pendingCount: Int,
    val pendingAmountCents: Long,
    val settledMonthCount: Int,
    val settledMonthAmountCents: Long,
    val items: List<ReimbursementPoolItem>,
)

data class SharedBookMeta(
    val bookUid: String,
    val inviteCode: String?,
    val ownerUserId: String,
    val isOwner: Boolean,
    val memberCount: Int,
    val membersJson: String,
    val lastRevision: Long,
    val syncedAt: Long,
)

data class TagStat(
    val tag: String,
    val amountCents: Long,
    val count: Int,
)

class LedgerStore(context: Context, private val name: String = "ledger.db", private val screenshots: ScreenshotStore = ScreenshotStore.get(context)) : SQLiteOpenHelper(context, name, null, 21) {
    private val appContext = context.applicationContext
    internal fun widgetContext(): Context = appContext ?: throw IllegalStateException("Context unavailable")
    private fun bookPrefs() = appContext.getSharedPreferences("ledger_books", Context.MODE_PRIVATE)
    private fun activeBookPrefKey() = "active_book:$name"
    private fun imageOwner(id: Long) = "ledger:$name:$id"
    private fun historyOwner(id: Long, sequence: Int) = if (sequence == 1) imageOwner(id) else "ledger:$name:$id:history:$sequence"
    override fun onOpen(db:SQLiteDatabase) {
        super.onOpen(db)
        if(db.isReadOnly)return
        LedgerInstallments.ensureTables(db)
        upgradeToVersionTwentyOne(db)
        // Migrate one durable reference before clearing each legacy BLOB; safe to resume after a crash.
        var migratedBytes=0L
        db.rawQuery("SELECT i.record_id,length(i.image),r.received_at FROM capture_images i JOIN records r ON i.record_id=r.id WHERE i.image IS NOT NULL",null).use { c ->
            while(c.moveToNext()) {
                val image=LegacyScreenshots.read(db,"capture_images","record_id",c.getLong(0),c.getInt(1))
                screenshots.put(imageOwner(c.getLong(0)),image,c.getLong(2),"HISTORY")
                db.execSQL("UPDATE capture_images SET image=NULL WHERE record_id=?",arrayOf(c.getLong(0)))
                migratedBytes+=image.size
            }
        }
        db.rawQuery("SELECT h.record_id,h.sequence,d.record_id FROM capture_history h LEFT JOIN record_deletions d ON d.record_id=h.record_id", null).use { c ->
            while(c.moveToNext()) screenshots.state(historyOwner(c.getLong(0),c.getInt(1)),if(c.isNull(2))"HISTORY" else "UNDO")
        }
        LegacyScreenshots.compact(db,migratedBytes)
    }
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""CREATE TABLE records (
            id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL UNIQUE,
            source TEXT NOT NULL, origin TEXT NOT NULL, raw_text TEXT NOT NULL,
            received_at INTEGER NOT NULL, amount INTEGER, direction TEXT,
            merchant TEXT NOT NULL, category TEXT NOT NULL, occurred_at INTEGER NOT NULL,
            transaction_id TEXT, reliable INTEGER NOT NULL, time_explicit INTEGER NOT NULL,
            state TEXT NOT NULL, reason TEXT NOT NULL, duplicate_id INTEGER, note TEXT NOT NULL)""")
        db.execSQL("CREATE INDEX records_time ON records(occurred_at)")
        db.execSQL("CREATE INDEX records_transaction ON records(transaction_id)")
        db.execSQL("CREATE INDEX records_received ON records(received_at)")
        db.execSQL("CREATE TABLE capture_events (event_key TEXT PRIMARY KEY NOT NULL, received_at INTEGER NOT NULL)")
        createAccountsAndCategories(db)
        createCaptureImages(db)
        createMerchantIcons(db)
        createRefunds(db)
        createIdentitiesAndUndo(db)
        LedgerWishes.addBillProvenance(db)
        LedgerPlans.createBudgetTable(db)
        LedgerPlans.addBudgetSettings(db)
        LedgerPayments.createTables(db)
        LedgerWishes.create(db)
        createWechatMerchantCategories(db)
        createAccountSnapshots(db)
        createAssetCheckupReminder(db)
        upgradeToMultiBooks(db)
        upgradeToVersionTwenty(db)
        upgradeToVersionTwentyOne(db)
        LedgerInstallments.ensureTables(db)
    }

    private fun periodBounds(period: String, zone: java.time.ZoneId): Pair<Long, Long> {
        val trimmed = period.trim()
        return when {
            Regex("\\d{4}-\\d{2}").matches(trimmed) -> {
                val ym = java.time.YearMonth.parse(trimmed)
                val start = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
                val end = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
                start to end
            }
            Regex("\\d{4}").matches(trimmed) -> {
                val year = trimmed.toInt()
                val startDay = java.time.LocalDate.of(year, 1, 1)
                val start = startDay.atStartOfDay(zone).toInstant().toEpochMilli()
                val end = startDay.plusYears(1).atStartOfDay(zone).toInstant().toEpochMilli()
                start to end
            }
            else -> throw IllegalArgumentException("周期格式须为 yyyy-MM 或 yyyy：$period")
        }
    }

    internal fun zeroSpendStats(
        month: String,
        bookUid: String? = activeBookUid(),
        nowMs: Long = System.currentTimeMillis(),
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): Pair<Int, Int> {
        val ym = java.time.YearMonth.parse(month)
        val today = java.time.Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val currentYm = java.time.YearMonth.from(today)
        val elapsedDays = when {
            ym.isBefore(currentYm) -> ym.lengthOfMonth()
            ym == currentYm -> today.dayOfMonth.coerceIn(1, ym.lengthOfMonth())
            else -> 0
        }
        if (elapsedDays <= 0) return 0 to 0
        val cleanBook = normalizeBookUid(bookUid).orEmpty()
        val startMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val endMs = ym.atDay(elapsedDays).plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val spendDays = hashSetOf<Int>()
        readableDatabase.rawQuery(
            """SELECT r.occurred_at FROM records r
               WHERE r.state='POSTED' AND r.direction='EXPENSE' AND r.amount>0
                 AND r.occurred_at>=? AND r.occurred_at<?
                 AND COALESCE(r.book_uid,'')=?
                 AND COALESCE(r.reimburse_status,'NONE')<>'REIMBURSED'
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
            arrayOf(startMs.toString(), endMs.toString(), cleanBook),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val day = java.time.Instant.ofEpochMilli(cursor.getLong(0)).atZone(zone).dayOfMonth
                if (day in 1..elapsedDays) spendDays.add(day)
            }
        }
        return (elapsedDays - spendDays.size).coerceAtLeast(0) to elapsedDays
    }

    fun merchantRanking(
        period: String,
        direction: Direction = Direction.EXPENSE,
        sortBy: String = "amount",
        limit: Int = 20,
        bookUid: String? = activeBookUid(),
        nowMs: Long = System.currentTimeMillis(),
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): JSONObject {
        val (startMs, endMs) = periodBounds(period, zone)
        val cleanSort = if (sortBy.trim().lowercase(java.util.Locale.ROOT) == "count") "count" else "amount"
        val capped = limit.coerceIn(1, 100)
        val cleanBookUid = normalizeBookUid(bookUid).orEmpty()
        val displayNames = LinkedHashMap<String, String>()
        val amountsByMerchant = LinkedHashMap<String, Long>()
        val countsByMerchant = LinkedHashMap<String, Int>()
        val catAmounts = LinkedHashMap<String, LinkedHashMap<String, Long>>()
        var totalAmountCents = 0L

        readableDatabase.rawQuery(
            """SELECT r.merchant, r.category, r.amount FROM records r
               WHERE r.state='POSTED' AND r.direction=? AND r.amount>0
                 AND r.occurred_at>=? AND r.occurred_at<?
                 AND COALESCE(r.book_uid,'')=?
                 AND NOT (r.direction='EXPENSE' AND COALESCE(r.reimburse_status,'NONE')='REIMBURSED')
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
            arrayOf(direction.name, startMs.toString(), endMs.toString(), cleanBookUid),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val rawMerchant = (if (cursor.isNull(0)) "" else cursor.getString(0)).trim().ifEmpty { "未命名商户" }
                val key = rawMerchant.lowercase(java.util.Locale.ROOT)
                val cat = (if (cursor.isNull(1)) "" else cursor.getString(1)).trim().ifEmpty { "其他" }
                val amount = cursor.getLong(2)
                totalAmountCents += amount
                if (!displayNames.containsKey(key)) displayNames[key] = rawMerchant
                amountsByMerchant[key] = (amountsByMerchant[key] ?: 0L) + amount
                countsByMerchant[key] = (countsByMerchant[key] ?: 0) + 1
                val byCat = catAmounts.getOrPut(key) { LinkedHashMap() }
                byCat[cat] = (byCat[cat] ?: 0L) + amount
            }
        }

        val ranked = displayNames.keys.map { key ->
            val amt = amountsByMerchant[key] ?: 0L
            val cnt = countsByMerchant[key] ?: 0
            val avg = if (cnt > 0) amt / cnt else 0L
            val topCat = catAmounts[key]?.entries?.maxByOrNull { it.value }?.key ?: "其他"
            val share = if (totalAmountCents > 0L) kotlin.math.round((amt.toDouble() * 1000.0) / totalAmountCents.toDouble()) / 10.0 else 0.0
            MerchantRankItem(
                merchantName = displayNames.getValue(key),
                category = topCat,
                amountCents = amt,
                count = cnt,
                avgCents = avg,
                sharePct = share,
                isLatteFactor = direction == Direction.EXPENSE && cnt >= 5 && avg in 1L..5_000L,
            )
        }.sortedWith(
            if (cleanSort == "count") {
                compareByDescending<MerchantRankItem> { it.count }.thenByDescending { it.amountCents }.thenBy { it.merchantName }
            } else {
                compareByDescending<MerchantRankItem> { it.amountCents }.thenByDescending { it.count }.thenBy { it.merchantName }
            },
        )

        val (zeroSpendDays, elapsedDays) = if (Regex("\\d{4}-\\d{2}").matches(period.trim())) {
            zeroSpendStats(period.trim(), bookUid, nowMs, zone)
        } else 0 to 0

        val itemsArray = JSONArray()
        for (item in ranked.take(capped)) {
            itemsArray.put(
                JSONObject()
                    .put("merchantName", item.merchantName)
                    .put("category", item.category)
                    .put("amountCents", item.amountCents)
                    .put("count", item.count)
                    .put("avgCents", item.avgCents)
                    .put("sharePct", item.sharePct)
                    .put("isLatteFactor", item.isLatteFactor),
            )
        }
        return JSONObject()
            .put("ok", true)
            .put("period", period.trim())
            .put("direction", direction.name)
            .put("sortBy", cleanSort)
            .put("totalAmountCents", totalAmountCents)
            .put("totalMerchantCount", ranked.size)
            .put("elapsedDays", elapsedDays)
            .put("zeroSpendDays", zeroSpendDays)
            .put("latteCount", ranked.count { it.isLatteFactor })
            .put("items", itemsArray)
    }

    fun tagRanking(
        period: String,
        direction: Direction? = null,
        bookUid: String? = activeBookUid(),
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): List<TagStat> {
        val (startMs, endMs) = periodBounds(period, zone)
        val cleanBookUid = normalizeBookUid(bookUid).orEmpty()
        val sql = buildString {
            append(
                """SELECT r.amount, r.note FROM records r
                   WHERE r.state='POSTED' AND r.amount>0
                     AND r.occurred_at>=? AND r.occurred_at<?
                     AND COALESCE(r.book_uid,'')=?
                     AND NOT (r.direction='EXPENSE' AND COALESCE(r.reimburse_status,'NONE')='REIMBURSED')
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
            )
            if (direction != null) append(" AND r.direction=?")
        }
        val args = if (direction != null) {
            arrayOf(startMs.toString(), endMs.toString(), cleanBookUid, direction.name)
        } else {
            arrayOf(startMs.toString(), endMs.toString(), cleanBookUid)
        }
        val displayNames = LinkedHashMap<String, String>()
        val sums = LinkedHashMap<String, Long>()
        val counts = LinkedHashMap<String, Int>()
        readableDatabase.rawQuery(sql, args).use { cursor ->
            while (cursor.moveToNext()) {
                val amount = cursor.getLong(0)
                val note = if (cursor.isNull(1)) "" else cursor.getString(1)
                for (tag in BillTags.extract(note)) {
                    val key = tag.lowercase(java.util.Locale.ROOT)
                    if (!displayNames.containsKey(key)) displayNames[key] = tag
                    sums[key] = (sums[key] ?: 0L) + amount
                    counts[key] = (counts[key] ?: 0) + 1
                }
            }
        }
        return displayNames.keys.map { key ->
            TagStat(
                tag = displayNames.getValue(key),
                amountCents = sums[key] ?: 0L,
                count = counts[key] ?: 0,
            )
        }.sortedWith(compareByDescending<TagStat> { it.amountCents }.thenByDescending { it.count }.thenBy { it.tag })
    }

    fun popularTags(bookUid: String? = activeBookUid(), limit: Int = 10): List<String> {
        val capped = limit.coerceIn(1, 30)
        val cleanBookUid = normalizeBookUid(bookUid).orEmpty()
        val displayNames = LinkedHashMap<String, String>()
        val counts = LinkedHashMap<String, Int>()
        val firstOrder = LinkedHashMap<String, Int>()
        var order = 0
        readableDatabase.rawQuery(
            """SELECT r.note FROM records r
               WHERE r.state='POSTED' AND COALESCE(r.book_uid,'')=?
                 AND NOT (r.direction='EXPENSE' AND COALESCE(r.reimburse_status,'NONE')='REIMBURSED')
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)
               ORDER BY r.occurred_at DESC, r.id DESC
               LIMIT 500""",
            arrayOf(cleanBookUid),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val note = if (cursor.isNull(0)) "" else cursor.getString(0)
                for (tag in BillTags.extract(note)) {
                    val key = tag.lowercase(java.util.Locale.ROOT)
                    if (!displayNames.containsKey(key)) {
                        displayNames[key] = tag
                        firstOrder[key] = order++
                    }
                    counts[key] = (counts[key] ?: 0) + 1
                }
            }
        }
        return displayNames.keys.sortedWith(
            compareByDescending<String> { counts[it] ?: 0 }.thenBy { firstOrder[it] ?: Int.MAX_VALUE },
        ).take(capped).map { displayNames.getValue(it) }
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        check(oldVersion in 1..20 && newVersion == 21) { "Unsupported database migration $oldVersion → $newVersion" }
        if (oldVersion < 13) {
            LedgerWishes.addBillProvenance(db)
            if (oldVersion < 8) upgradeToVersionEight(db, oldVersion)
            if (oldVersion < 9) LedgerPlans.createTables(db)
            if (oldVersion < 10) LedgerPlans.addSavingsSettings(db)
            if (oldVersion < 11) LedgerPlans.createWithdrawals(db)
            if (oldVersion < 12) {
                PlanIdentity.addSavingsUids(db)
                when {
                    oldVersion < 9 -> LedgerPayments.createTables(db)
                    oldVersion < 11 -> LedgerPayments.migrateV10(db)
                    else -> LedgerPayments.migrateV11(db)
                }
            }
            LedgerWishes.migrate(db)
        }
        if (oldVersion < 14) LedgerPlans.addBudgetSettings(db)
        if (oldVersion < 15) createWechatMerchantCategories(db)
        if (oldVersion < 17) {
            upgradeAccountsToBuckets(db)
            createAssetCheckupReminder(db)
        }
        if (oldVersion < 16) {
            createAccountSnapshots(db)
            ensureAccountBaselines(db, System.currentTimeMillis())
        }
        if (oldVersion < 18) {
            upgradeToMultiBooks(db)
        }
        if (oldVersion < 19) {
            upgradeToVersionNineteen(db)
        }
        if (oldVersion < 20) {
            upgradeToVersionTwenty(db)
        }
        if (oldVersion < 21) {
            upgradeToVersionTwentyOne(db)
        }
    }

    private fun upgradeToVersionTwentyOne(db: SQLiteDatabase) {
        val recCols = db.rawQuery("PRAGMA table_info(records)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        if ("split_members" !in recCols) {
            db.execSQL("ALTER TABLE records ADD COLUMN split_members TEXT NOT NULL DEFAULT ''")
        }
        val ruleCols = db.rawQuery("PRAGMA table_info(wechat_merchant_categories)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        if ("match_mode" !in ruleCols) {
            db.execSQL("ALTER TABLE wechat_merchant_categories ADD COLUMN match_mode TEXT NOT NULL DEFAULT 'EXACT'")
        }
        if ("target_book_uid" !in ruleCols) {
            db.execSQL("ALTER TABLE wechat_merchant_categories ADD COLUMN target_book_uid TEXT")
        }
        if ("auto_tag" !in ruleCols) {
            db.execSQL("ALTER TABLE wechat_merchant_categories ADD COLUMN auto_tag TEXT NOT NULL DEFAULT ''")
        }
        if ("auto_reimburse" !in ruleCols) {
            db.execSQL("ALTER TABLE wechat_merchant_categories ADD COLUMN auto_reimburse INTEGER NOT NULL DEFAULT 0")
        }
        if ("min_amount_cents" !in ruleCols) {
            db.execSQL("ALTER TABLE wechat_merchant_categories ADD COLUMN min_amount_cents INTEGER NOT NULL DEFAULT 0")
        }
        if ("after_hour" !in ruleCols) {
            db.execSQL("ALTER TABLE wechat_merchant_categories ADD COLUMN after_hour INTEGER NOT NULL DEFAULT -1")
        }
    }

    private fun upgradeToVersionTwenty(db: SQLiteDatabase) {
        val planCols = db.rawQuery("PRAGMA table_info(payment_plans)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        val addedCycle = "cycle" !in planCols
        if (addedCycle) {
            db.execSQL("ALTER TABLE payment_plans ADD COLUMN cycle TEXT NOT NULL DEFAULT 'MONTHLY'")
            db.execSQL("UPDATE payment_plans SET cycle = CASE WHEN repeat_monthly = 1 THEN 'MONTHLY' ELSE 'ONCE' END")
        }
        if ("plan_direction" !in planCols) {
            db.execSQL("ALTER TABLE payment_plans ADD COLUMN plan_direction TEXT NOT NULL DEFAULT 'EXPENSE'")
        }
        val occCols = db.rawQuery("PRAGMA table_info(payment_occurrences)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        if ("plan_direction" !in occCols) {
            db.execSQL("ALTER TABLE payment_occurrences ADD COLUMN plan_direction TEXT NOT NULL DEFAULT 'EXPENSE'")
        }
        val recCols = db.rawQuery("PRAGMA table_info(records)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        if ("reimburse_status" !in recCols) {
            db.execSQL("ALTER TABLE records ADD COLUMN reimburse_status TEXT NOT NULL DEFAULT 'NONE'")
        }
        if ("exclude_from_budget" !in recCols) {
            db.execSQL("ALTER TABLE records ADD COLUMN exclude_from_budget INTEGER NOT NULL DEFAULT 0")
        }
        if ("reimbursed_at" !in recCols) {
            db.execSQL("ALTER TABLE records ADD COLUMN reimbursed_at INTEGER")
        }
        if ("reimbursed_note" !in recCols) {
            db.execSQL("ALTER TABLE records ADD COLUMN reimbursed_note TEXT")
        }
        if ("author_name" !in recCols) {
            db.execSQL("ALTER TABLE records ADD COLUMN author_name TEXT")
        }
        db.execSQL("CREATE INDEX IF NOT EXISTS records_reimburse ON records(reimburse_status, occurred_at)")
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS shared_book_meta (
                book_uid TEXT PRIMARY KEY NOT NULL,
                invite_code TEXT,
                owner_user_id TEXT NOT NULL,
                is_owner INTEGER NOT NULL DEFAULT 0,
                member_count INTEGER NOT NULL DEFAULT 1,
                members_json TEXT NOT NULL DEFAULT '[]',
                last_revision INTEGER NOT NULL DEFAULT 0,
                synced_at INTEGER NOT NULL DEFAULT 0
            )""",
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS shared_sync_bases (
                book_uid TEXT NOT NULL,
                item_kind TEXT NOT NULL,
                item_key TEXT NOT NULL,
                revision INTEGER NOT NULL DEFAULT 0,
                content_hash TEXT NOT NULL,
                PRIMARY KEY (book_uid, item_kind, item_key)
            )""",
        )
    }

    private fun upgradeToVersionNineteen(db: SQLiteDatabase) {
        val bookCols = db.rawQuery("PRAGMA table_info(ledger_books)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        if ("total_budget_cents" !in bookCols) {
            db.execSQL("ALTER TABLE ledger_books ADD COLUMN total_budget_cents INTEGER CHECK(total_budget_cents IS NULL OR total_budget_cents > 0)")
        }
        val merchantCols = db.rawQuery("PRAGMA table_info(wechat_merchant_categories)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        if ("merchant_name" !in merchantCols) {
            db.execSQL("ALTER TABLE wechat_merchant_categories ADD COLUMN merchant_name TEXT NOT NULL DEFAULT ''")
        }
        if ("updated_at" !in merchantCols) {
            db.execSQL("ALTER TABLE wechat_merchant_categories ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0")
        }
        db.execSQL("UPDATE wechat_merchant_categories SET merchant_name = merchant_key WHERE merchant_name = ''")
    }

    private fun upgradeToMultiBooks(db: SQLiteDatabase) {
        val hasBookUid = db.rawQuery("PRAGMA table_info(records)", null).use { c ->
            var found = false
            while (c.moveToNext()) {
                if (c.getString(1) == "book_uid") {
                    found = true
                    break
                }
            }
            found
        }
        if (!hasBookUid) {
            db.execSQL("ALTER TABLE records ADD COLUMN book_uid TEXT")
        }
        db.execSQL("CREATE INDEX IF NOT EXISTS records_book_time ON records(book_uid, occurred_at)")
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS ledger_books (
                uid TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                icon TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                deleted_at INTEGER,
                total_budget_cents INTEGER CHECK(total_budget_cents IS NULL OR total_budget_cents > 0)
            )""",
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS ledger_books_active ON ledger_books(deleted_at, sort_order, created_at)")
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS book_monthly_budgets (
                book_uid TEXT NOT NULL,
                month TEXT NOT NULL,
                amount INTEGER NOT NULL CHECK(amount > 0),
                carry_forward INTEGER NOT NULL DEFAULT 0 CHECK(carry_forward IN (0,1)),
                warn_at_80 INTEGER NOT NULL DEFAULT 1 CHECK(warn_at_80 IN (0,1)),
                PRIMARY KEY (book_uid, month)
            )""",
        )
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS book_monthly_budget_category_limits (
                book_uid TEXT NOT NULL,
                month TEXT NOT NULL,
                category TEXT NOT NULL,
                amount INTEGER NOT NULL CHECK(amount > 0),
                PRIMARY KEY (book_uid, month, category)
            )""",
        )
    }

    internal fun normalizeBookUid(uid: String?): String? =
        uid?.trim()?.takeIf(String::isNotEmpty)?.lowercase()

    private fun createAssetCheckupReminder(db: SQLiteDatabase) {
        db.execSQL("""CREATE TABLE IF NOT EXISTS asset_checkup_reminder (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            frequency TEXT NOT NULL DEFAULT 'OFF' CHECK (frequency IN ('OFF', 'BIWEEKLY', 'MONTHLY')),
            day_of_month INTEGER NOT NULL DEFAULT 15 CHECK (day_of_month BETWEEN 1 AND 28),
            hour INTEGER NOT NULL DEFAULT 20 CHECK (hour BETWEEN 0 AND 23),
            minute INTEGER NOT NULL DEFAULT 0 CHECK (minute BETWEEN 0 AND 59),
            next_trigger_at INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL DEFAULT 0
        )""")
    }

    private fun upgradeAccountsToBuckets(db: SQLiteDatabase) {
        val columns = db.rawQuery("PRAGMA table_info(accounts)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        val addedBucket = "bucket" !in columns
        if (addedBucket) {
            db.execSQL("ALTER TABLE accounts ADD COLUMN bucket TEXT NOT NULL DEFAULT 'LIQUID'")
        }
        val updates = db.rawQuery("SELECT id, kind, type, bucket FROM accounts", null).use { c ->
            buildList {
                while (c.moveToNext()) {
                    val id = c.getLong(0)
                    val kind = c.getString(1)
                    val type = AccountType.valueOf(c.getString(2))
                    val existingBucket = runCatching { AccountBucket.valueOf(c.getString(3)) }.getOrNull()
                    if (addedBucket || existingBucket == null || !LedgerAccount.validBucket(existingBucket, type)) {
                        add(id to LedgerAccount.defaultBucket(kind, type).name)
                    }
                }
            }
        }
        for ((id, bucketName) in updates) {
            db.update("accounts", ContentValues().apply { put("bucket", bucketName) }, "id = ?", arrayOf(id.toString()))
        }
    }

    private fun createWechatMerchantCategories(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS wechat_merchant_categories (
                merchant_key TEXT PRIMARY KEY NOT NULL,
                category TEXT NOT NULL,
                merchant_name TEXT NOT NULL DEFAULT '',
                updated_at INTEGER NOT NULL DEFAULT 0
            )""",
        )
    }

    private fun createAccountSnapshots(db: SQLiteDatabase) {
        db.execSQL("""CREATE TABLE IF NOT EXISTS account_snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uid TEXT NOT NULL UNIQUE,
            account_uid TEXT NOT NULL,
            account_name TEXT NOT NULL,
            account_kind TEXT NOT NULL,
            account_type TEXT NOT NULL,
            previous_cents INTEGER,
            amount_cents INTEGER NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            event_type TEXT NOT NULL,
            batch_uid TEXT,
            recorded_at INTEGER NOT NULL
        )""")
        db.execSQL("CREATE INDEX IF NOT EXISTS account_snapshots_time ON account_snapshots(recorded_at ASC, id ASC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS account_snapshots_account ON account_snapshots(account_uid, recorded_at DESC, id DESC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS account_snapshots_batch ON account_snapshots(batch_uid)")
    }

    private fun upgradeToVersionEight(db: SQLiteDatabase, oldVersion: Int) {
        // SQLiteOpenHelper wraps this migration in a transaction; existing bills remain untouched.
        if (oldVersion == 1) createAccountsAndCategories(db)
        if (oldVersion < 3) createCaptureImages(db)
        if (oldVersion < 5) {
            if (oldVersion == 4) db.execSQL("ALTER TABLE merchant_icons RENAME TO legacy_merchant_icons")
            createMerchantIcons(db)
            db.query("records", arrayOf("id", "merchant"), null, null, null, null, null).use { cursor ->
                while (cursor.moveToNext()) linkMerchantIcon(db, cursor.getLong(0), cursor.getString(1), null)
            }
            if (oldVersion == 4) migratePreviewIcons(db)
        }
        if (oldVersion in 3..5) {
            db.execSQL("ALTER TABLE capture_images RENAME TO legacy_capture_images")
            createCaptureImages(db)
            db.execSQL("INSERT INTO capture_images(record_id,image) SELECT record_id,image FROM legacy_capture_images")
            db.execSQL("DROP TABLE legacy_capture_images")
        }
        createRefunds(db)
        db.execSQL("""INSERT OR IGNORE INTO capture_history(record_id,sequence,at,kind,amount,refunded,raw_text,refund_mode)
            SELECT id,1,received_at,'payment',amount,0,raw_text,'cumulative' FROM records""")
        createIdentitiesAndUndo(db)
        db.query("records",null,null,null,null,null,null).use { c -> while(c.moveToNext()) {
            val record=read(c)
            val captured=db.rawQuery("SELECT raw_text FROM capture_history WHERE record_id=?",arrayOf(record.id.toString())).use { h->
                buildList { while(h.moveToNext())addAll(TransactionIdentities.from(record.capture.copy(text=h.getString(0)),record.bill.copy(transactionId=null))) }
            }
            val recovered=(TransactionIdentities.from(record.capture,record.bill)+captured).distinct().groupBy { it.scope }.values.filter { it.size==1 }.flatten()
            persistIdentities(db,record.id,recovered)
        } }
    }

    private fun createIdentitiesAndUndo(db:SQLiteDatabase) {
        val columns=db.rawQuery("PRAGMA table_info(records)",null).use { c->buildSet { while(c.moveToNext())add(c.getString(1)) } }
        if("transaction_identities" !in columns)db.execSQL("ALTER TABLE records ADD COLUMN transaction_identities TEXT NOT NULL DEFAULT '[]'")
        db.execSQL("CREATE TABLE IF NOT EXISTS record_identities(record_id INTEGER NOT NULL,scope TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(record_id,scope))")
        db.execSQL("CREATE INDEX IF NOT EXISTS identities_lookup ON record_identities(scope,value)")
        db.execSQL("CREATE TABLE IF NOT EXISTS record_deletions(record_id INTEGER PRIMARY KEY NOT NULL,expires_at INTEGER NOT NULL)")
        db.execSQL("CREATE INDEX IF NOT EXISTS records_state_time ON records(state,occurred_at DESC,id DESC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS records_time_id ON records(occurred_at DESC,id DESC)")
    }

    private fun identities(record:LedgerRecord)=(record.identities+TransactionIdentities.from(record.capture,record.bill)).distinct()
    private fun identitiesConflict(old:LedgerRecord,capture:Capture,bill:ParsedBill):Boolean {
        val incoming=TransactionIdentities.from(capture,bill)
        return old.identities.any { previous->incoming.any { it.scope==previous.scope && it.value!=previous.value } }
    }
    private fun primaryIssuerConflictsWithCapture(capture:Capture,bill:ParsedBill):Boolean {
        val id=bill.transactionId ?: return false
        if(TransactionIdentities.reservedPrimary(capture,id))return true
        val claimed=TransactionIdentities.from(capture,bill).filter { it.value==id }
        return claimed.isNotEmpty() && claimed.none { it.scope==DuplicateDetector.identityScope(capture) }
    }
    private fun persistIdentities(db:SQLiteDatabase,id:Long,ids:List<TransactionIdentity>) {
        val valid=ids.distinct();require(valid.groupBy { it.scope }.all { (_,items)->items.size==1 }) { "交易标识冲突" }
        db.delete("record_identities","record_id=?",arrayOf(id.toString()))
        valid.forEach { identity-> require(TransactionIdentities.valid(identity))
            db.insertOrThrow("record_identities",null,ContentValues().apply {
                put("record_id",id);put("scope",identity.scope);put("value",identity.value)
            })
        }
        db.update("records",ContentValues().apply { put("transaction_identities",TransactionIdentities.encode(valid)) },"id=?",arrayOf(id.toString()))
    }

    private fun identityMatch(db:SQLiteDatabase,capture:Capture,bill:ParsedBill):LedgerRecord? {
        val incoming=TransactionIdentities.from(capture,bill)
        if(incoming.isEmpty())return null
        val ids=incoming.flatMap { identity->db.rawQuery("SELECT record_id FROM record_identities WHERE scope=? AND value=?",arrayOf(identity.scope,identity.value))
            .use { c->buildList { while(c.moveToNext())add(c.getLong(0)) } } }.distinct()
        if(ids.size!=1)return null
        val old=get(ids.single())?:return null
        if(old.state!=RecordState.POSTED || old.bill.direction!=bill.direction || (old.bill.refund?.originalAmountCents ?: old.bill.amountCents)!=bill.amountCents)return null
        val combined=(old.identities+incoming).distinct()
        if(combined.groupBy { it.scope }.any { (_,items)->items.size>1 })return null
        return old.copy(identities=combined)
    }

    /** Read-only resolution for feedback after an already-known capture. */
    fun matchingIdentity(capture:Capture,bill:ParsedBill):LedgerRecord? = identityMatch(readableDatabase,capture,bill)?.let { get(it.id) }

    private fun createRefunds(db: SQLiteDatabase) {
        val columns=db.rawQuery("PRAGMA table_info(records)",null).use { c -> buildSet { while(c.moveToNext())add(c.getString(1)) } }
        mapOf("refund_provider" to "TEXT","refund_original" to "INTEGER","refund_amount" to "INTEGER",
            "refund_mode" to "TEXT","refund_id" to "TEXT").forEach { (column,type) ->
            if(column !in columns)db.execSQL("ALTER TABLE records ADD COLUMN $column $type")
        }
        db.execSQL("""CREATE TABLE IF NOT EXISTS capture_history(record_id INTEGER NOT NULL,sequence INTEGER NOT NULL,
            at INTEGER NOT NULL,kind TEXT NOT NULL,amount INTEGER,refunded INTEGER NOT NULL,
            raw_text TEXT NOT NULL,refund_mode TEXT NOT NULL,refund_id TEXT,refund_amount INTEGER,
            PRIMARY KEY(record_id,sequence))""")
    }

    private fun createMerchantIcons(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE merchant_icons (record_id INTEGER PRIMARY KEY NOT NULL, merchant_key TEXT NOT NULL)")
        db.execSQL("CREATE INDEX merchant_icons_key ON merchant_icons(merchant_key)")
        db.execSQL("CREATE TABLE merchant_icon_assets (merchant_key TEXT PRIMARY KEY NOT NULL, image BLOB NOT NULL)")
    }

    private fun linkMerchantIcon(db: SQLiteDatabase, id: Long, merchant: String, image: ByteArray?) {
        val key = MerchantNames.key(merchant) ?: return
        // References also exist for bills without a crop, so a later icon serves earlier same-name bills.
        db.insertWithOnConflict("merchant_icons", null, ContentValues().apply {
            put("record_id", id); put("merchant_key", key)
        }, SQLiteDatabase.CONFLICT_REPLACE)
        if (image != null) {
            val existing=db.query("merchant_icon_assets",arrayOf("image"),"merchant_key=?",arrayOf(key),null,null,null).use { if(it.moveToFirst())it.getBlob(0) else null }
            if(existing==null || !IconLocalization.usableThumbnail(existing) && IconLocalization.usableThumbnail(image))
                db.insertWithOnConflict("merchant_icon_assets", null, ContentValues().apply {
                    put("merchant_key", key); put("image", image)
                }, SQLiteDatabase.CONFLICT_REPLACE)
        }
    }

    private fun iconKey(db: SQLiteDatabase, id: Long): String? = db.query("merchant_icons", arrayOf("merchant_key"),
        "record_id = ?", arrayOf(id.toString()), null, null, null).use { if (it.moveToFirst()) it.getString(0) else null }

    private fun pruneIcon(db: SQLiteDatabase, key: String?) {
        if (key != null) db.execSQL("DELETE FROM merchant_icon_assets WHERE merchant_key = ? AND NOT EXISTS " +
            "(SELECT 1 FROM merchant_icons WHERE merchant_key = ?)", arrayOf(key, key))
    }

    /** Enrich a proven payment without replacing financial fields or user-authored names.
     * A short OCR truncation is repairable only when its original raw line survives and
     * the new screenshot independently corroborates the longer display name. */
    private fun enrichPaymentPresentation(db:SQLiteDatabase,original:LedgerRecord,capture:Capture,bill:ParsedBill,image:ByteArray?):LedgerRecord {
        fun compact(value:String)=java.text.Normalizer.normalize(value,java.text.Normalizer.Form.NFKC)
            .filterNot(Char::isWhitespace).lowercase(java.util.Locale.ROOT)
        val before=compact(original.bill.merchant);val after=compact(bill.merchant)
        val sameName=MerchantNames.key(bill.merchant)?.let { it==MerchantNames.key(original.bill.merchant) }==true
        val incomingLines=capture.text.lineSequence().map(::compact).filter(String::isNotBlank).toList()
        val sharedIdentity=original.identities.any { it in TransactionIdentities.from(capture,bill) }
        val originalEvidence=original.capture.text.lineSequence().map(::compact).any { it==before }
        val corroborated=incomingLines.count { it==after }>=2 ||
            incomingLines.any { it==after } && incomingLines.any { it.contains(after) && it.endsWith("公司") }
        val repair=!sameName && bill.reliable && sharedIdentity &&
            original.capture.source in setOf(Source.OCR,Source.IMAGE) && capture.source in setOf(Source.OCR,Source.IMAGE) &&
            (LocalOcrBillParser.isMerchantInterfaceText(before) ||
                before.length>=3 && after.length-before.length in 1..2 && after.startsWith(before)) &&
            originalEvidence && corroborated && MerchantNames.key(bill.merchant)!=null
        val result=if(repair) {
            check(db.update("records",ContentValues().apply { put("merchant",bill.merchant) },"id=?",arrayOf(original.id.toString()))==1)
            val previousKey=iconKey(db,original.id)
            linkMerchantIcon(db,original.id,bill.merchant,image?:merchantIcon(original.id))
            pruneIcon(db,previousKey)
            original.copy(bill=original.bill.copy(merchant=bill.merchant))
        }else original
        if(sameName)linkMerchantIcon(db,original.id,original.bill.merchant,image)
        return result
    }

    /** Internal pre-release v4 used one PNG per record; preserve these when upgrading a preview. */
    private fun migratePreviewIcons(db: SQLiteDatabase) {
        db.rawQuery("SELECT l.merchant_key, a.image FROM legacy_merchant_icons a JOIN merchant_icons l ON a.record_id = l.record_id ORDER BY a.record_id", null).use { cursor ->
            while (cursor.moveToNext()) {
                val input = cursor.getBlob(1)
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(input, 0, input.size, bounds)
                if (bounds.outWidth !in 1..128 || bounds.outHeight !in 1..128) continue
                val bitmap = BitmapFactory.decodeByteArray(input, 0, input.size) ?: continue
                try {
                    val image = MerchantIconEncoding.encode(bitmap) ?: continue
                    db.insertWithOnConflict("merchant_icon_assets", null, ContentValues().apply {
                        put("merchant_key", cursor.getString(0)); put("image", image)
                    }, SQLiteDatabase.CONFLICT_IGNORE)
                } finally { bitmap.recycle() }
            }
        }
        db.execSQL("DROP TABLE legacy_merchant_icons")
    }

    private fun createCaptureImages(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE capture_images (record_id INTEGER PRIMARY KEY NOT NULL, image BLOB)")
    }

    private fun createAccountsAndCategories(db: SQLiteDatabase) {
        db.execSQL("""CREATE TABLE accounts (
            id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount >= 0),
            kind TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('ASSET', 'LIABILITY')),
            bucket TEXT NOT NULL DEFAULT 'LIQUID'
                CHECK((type = 'ASSET' AND bucket IN ('LIQUID', 'STEADY', 'GROWTH', 'RESERVE'))
                   OR (type = 'LIABILITY' AND bucket = 'DEBT')))""")
        db.execSQL("""CREATE TABLE custom_categories (
            name TEXT NOT NULL, direction TEXT NOT NULL CHECK(direction IN ('EXPENSE', 'INCOME')),
            PRIMARY KEY(direction, name))""")
    }

    fun hasCaptureEvent(key:String):Boolean=readableDatabase.rawQuery("SELECT 1 FROM capture_events WHERE event_key=?",arrayOf(key)).use { it.moveToFirst() }

    @Synchronized fun rememberCaptureEvent(key:String) {
        writableDatabase.insertWithOnConflict("capture_events",null,ContentValues().apply {
            put("event_key",key);put("received_at",System.currentTimeMillis())
        },SQLiteDatabase.CONFLICT_IGNORE)
    }

    private fun isRecentlyDeleted(db: SQLiteDatabase, capture: Capture, bill: ParsedBill,
        incoming: Collection<TransactionIdentity>): Boolean =
        db.rawQuery("SELECT r.* FROM records r JOIN record_deletions d ON d.record_id=r.id", null).use { cursor ->
            while (cursor.moveToNext()) {
                val old = read(cursor)
                if (old.bill.amountCents == bill.amountCents && old.bill.direction == bill.direction &&
                    (old.identities.any { it in incoming } || old.capture.origin == capture.origin &&
                        old.capture.text.filterNot(Char::isWhitespace) == capture.text.filterNot(Char::isWhitespace))) return@use true
            }
            false
        }

    private fun refundedPaymentMatch(capture: Capture, bill: ParsedBill, screenshot: ByteArray?, issuerConflict: Boolean):
        Pair<LedgerRecord?, LedgerRecord?> {
        val provider = paymentProvider(capture)
        val originals = if (bill.direction == Direction.EXPENSE && !issuerConflict && provider != null) query(
            "state='POSTED' AND refund_provider IS NOT NULL AND refund_original=?",
            arrayOf(bill.amountCents?.toString() ?: "")
        ).filter {
            val refund = it.bill.refund ?: return@filter false
            it.state == RecordState.POSTED && paymentProvider(it.capture) == provider &&
                refund.originalAmountCents == bill.amountCents
        } else emptyList()
        val exact = originals.singleOrNull { old ->
            (!bill.transactionId.isNullOrBlank() && old.bill.transactionId == bill.transactionId) ||
                (screenshot != null && screenshots.matches(imageOwner(old.id), screenshot) &&
                    (bill.transactionId.isNullOrBlank() || old.bill.transactionId.isNullOrBlank() ||
                        old.bill.transactionId == bill.transactionId))
        }
        val possible = if (exact != null) null else originals.firstOrNull { old ->
            (bill.transactionId.isNullOrBlank() || old.bill.transactionId.isNullOrBlank()) &&
                bill.timeExplicit && old.bill.timeExplicit && kotlin.math.abs(bill.occurredAt - old.bill.occurredAt) <= 120_000 &&
                MerchantNames.key(bill.merchant)?.let { it == MerchantNames.key(old.bill.merchant) } == true
        }
        return exact to possible
    }

    private fun paymentDuplicate(db: SQLiteDatabase, capture: Capture, bill: ParsedBill,
        incoming: Collection<TransactionIdentity>, issuerConflict: Boolean, excluding: Long = 0): Duplicate {
        val near = db.query("records", null,
            "NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id) AND amount=? AND COALESCE(direction,'')=? AND (transaction_id = ? OR occurred_at BETWEEN ? AND ? OR received_at BETWEEN ? AND ?)",
            arrayOf(bill.amountCents?.toString() ?: "", bill.direction?.name ?: "", bill.transactionId ?: "",
                (bill.occurredAt - 120_000).toString(), (bill.occurredAt + 120_000).toString(),
                (capture.receivedAt - 30_000).toString(), (capture.receivedAt + 30_000).toString()),
            null, null, "id DESC"
        ).use { cursor -> buildList {
            while (cursor.moveToNext()) {
                val old = read(cursor)
                if (old.id != excluding && !(issuerConflict && old.bill.transactionId == bill.transactionId) &&
                    old.identities.none { oldId -> incoming.any { it.scope == oldId.scope && it.value != oldId.value } }) add(old.existing())
            }
        } }
        val duplicate = DuplicateDetector.find(capture, bill, near)
        if (duplicate !is Duplicate.Exact) return duplicate
        val owners = paymentIdentityOwners(db, incoming).filterNot { it == excluding }
        return if (owners.size > 1) Duplicate.Possible(duplicate.id) else duplicate
    }

    private fun paymentIdentityOwners(db: SQLiteDatabase, incoming: Collection<TransactionIdentity>): List<Long> =
        incoming.flatMap { identity ->
            db.rawQuery("SELECT record_id FROM record_identities WHERE scope=? AND value=?", arrayOf(identity.scope, identity.value))
                .use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.getLong(0)) } }
        }.distinct()

    @Synchronized internal fun screenshotMatch(capture: Capture, bill: ParsedBill, edited: ParsedBill, image: ByteArray): ScreenshotMatch? {
        val db = readableDatabase
        val ownerPrefix = "ledger:$name:"
        val sameImage = screenshots.matchingOwners(image, ownerPrefix).firstNotNullOfOrNull { owner ->
            owner.removePrefix(ownerPrefix).toLongOrNull()?.let(::get)
        }
        if (sameImage != null) return ScreenshotMatch(sameImage.id, true, "同一张截图已关联账单")
        fun screen(candidate: ParsedBill): ScreenshotMatch? {
            val incoming = TransactionIdentities.from(capture, candidate)
            if (isRecentlyDeleted(db, capture, candidate, incoming)) return ScreenshotMatch(null, true, "账单已删除")
            val certain = (if (candidate.reliable) identityMatch(db, capture, candidate) else null)
                ?: uniqueAutomaticPayment(capture, candidate) ?: uniqueRepeatedPayment(capture, candidate)
            if (certain != null) return ScreenshotMatch(certain.id, true, "确切重复")
            val issuerConflict = primaryIssuerConflictsWithCapture(capture, candidate)
            val (refunded, possibleRefunded) = refundedPaymentMatch(capture, candidate, image, issuerConflict)
            if (refunded != null) return ScreenshotMatch(refunded.id, true, "已记录这笔付款及退款")
            val duplicate = paymentDuplicate(db, capture, candidate, incoming, issuerConflict)
            if (duplicate is Duplicate.Exact) return ScreenshotMatch(duplicate.id, true, "确切重复")
            if (possibleRefunded != null) return ScreenshotMatch(possibleRefunded.id, false, "疑似为已退款账单的原付款")
            val possible = (duplicate as? Duplicate.Possible)?.id
                ?: automaticPaymentCandidates(capture, candidate).firstOrNull { isAutomaticPayment(it) }?.id
            if (possible != null) return ScreenshotMatch(possible, false, "疑似与已有账单重复")
            // Corrections can change an imported amount without changing the provider's order identity.
            val sameOrder = paymentIdentityOwners(db, incoming).firstNotNullOfOrNull { id ->
                get(id)?.takeUnless { identitiesConflict(it, capture, candidate) }
            }
            return sameOrder?.let { ScreenshotMatch(it.id, false, "已有账单使用相同交易单号，请核对") }
        }
        val recognized = screen(bill)
        if (bill == edited || recognized?.exact == true) return recognized
        val changed = screen(edited)
        return if (changed?.exact == true) changed else recognized ?: changed
    }

    @Synchronized internal fun confirmScreenshotBatch(lines: List<ScreenshotBatchLine>, keepImages: Boolean, bookUid: String? = null): List<Long> {
        require(lines.isNotEmpty()) { "请选择要导入的账单" }
        val cleanBook = normalizeBookUid(bookUid)
        val db = writableDatabase
        val kept = mutableListOf<String>()
        val saved = linkedMapOf<Long, Long>()
        try {
            db.beginTransaction()
            try {
                for (line in lines) {
                    val bill = line.bill
                    val amount = bill.amountCents
                    require(bill.refund == null && amount != null && amount in 1..Money.MAX_CENTS &&
                        bill.direction != null && bill.timeExplicit && bill.occurredAt > 0 &&
                        bill.category.isNotBlank() && bill.merchant.isNotBlank()) { "请补全账单信息" }
                    val image = line.image.readBytes()
                    val match = screenshotMatch(line.capture, line.detected, bill, image)
                    if (match != null) {
                        val earlier = match.recordId?.let(saved::get)
                        val target = earlier?.let { "image:$it" } ?: "record:${match.recordId}"
                        if (match.exact || target != line.acceptedMatch) throw ScreenshotBatchConflict(line.key, match, earlier)
                    }
                    val record = LedgerRecord(capture = line.capture, bill = bill.copy(reliable = true, reason = ""),
                        state = RecordState.POSTED, note = line.note, bookUid = cleanBook)
                    val id = db.insertOrThrow("records", null, values(record))
                    persistIdentities(db, id, identities(record))
                    if (keepImages) {
                        val owner = imageOwner(id)
                        kept.add(owner)
                        screenshots.put(owner, image, record.capture.receivedAt, "HISTORY")
                        db.insertOrThrow("capture_images", null, ContentValues().apply { put("record_id", id) })
                    }
                    insertHistory(db, id, RecordCaptureHistory(1, record.capture.receivedAt, "payment", amount, 0,
                        record.capture.text, keepImages))
                    linkMerchantIcon(db, id, bill.merchant, if (keepImages) line.merchantIcon else null)
                    saved[id] = line.key
                }
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
        } catch (error: Throwable) {
            kept.forEach(screenshots::release)
            throw error
        }
        val expenseTimes = lines.filter { it.bill.direction == Direction.EXPENSE }.map { it.bill.occurredAt }
        if (expenseTimes.isNotEmpty()) {
            appContext?.let { ctx ->
                runCatching { BudgetAlertNotifier.onBatchExpensesSaved(ctx, this, cleanBook, expenseTimes) }
            }
        }
        return saved.keys.toList()
    }

    @Synchronized
    fun ingest(capture: Capture, bill: ParsedBill, eventKey: String? = null, screenshot: ByteArray? = null,
        merchantIcon: ByteArray? = null, requireReview: Boolean = false, confirmWechatPayment: Boolean = false,
        bookUid: String? = null): IngestResult {
        val result = ingestInternal(capture, bill, eventKey, screenshot, merchantIcon, requireReview, confirmWechatPayment, bookUid)
        if (result is IngestResult.Saved && !result.supplemented &&
            result.record.state == RecordState.POSTED && result.record.bill.direction == Direction.EXPENSE) {
            appContext?.let { ctx ->
                runCatching { BudgetAlertNotifier.onPostedExpenseSaved(ctx, this, result.record) }
                runCatching { SubscriptionAndCoolingSentinel.onPostedExpenseSaved(ctx, this, result.record) }
            }
        }
        return result
    }

    private fun ingestInternal(capture: Capture, bill: ParsedBill, eventKey: String? = null, screenshot: ByteArray? = null,
        merchantIcon: ByteArray? = null, requireReview: Boolean = false, confirmWechatPayment: Boolean = false,
        bookUid: String? = null): IngestResult {
        require(screenshot == null || screenshot.isNotEmpty() && screenshot.size <= 5 * 1024 * 1024) { "Invalid screenshot size" }
        require(merchantIcon == null || merchantIcon.isNotEmpty() && merchantIcon.size <= 128 * 1024) { "Invalid icon size" }
        val cleanBook = normalizeBookUid(bookUid)
        val db = writableDatabase
        db.beginTransaction()
        try {
            val incomingIdentities=TransactionIdentities.from(capture,bill)
            val primaryIssuerConflict=primaryIssuerConflictsWithCapture(capture,bill)
            if(isRecentlyDeleted(db,capture,bill,incomingIdentities)) { db.setTransactionSuccessful();return IngestResult.Skipped("账单已删除") }
            if (eventKey != null) {
                val replay = db.rawQuery("SELECT 1 FROM capture_events WHERE event_key = ?", arrayOf(eventKey)).use { it.moveToFirst() }
                if (replay) { db.setTransactionSuccessful(); return IngestResult.DuplicateSkipped }
                db.insertOrThrow("capture_events", null, ContentValues().apply {
                    put("event_key", eventKey); put("received_at", capture.receivedAt)
                })
                db.delete("capture_events", "received_at < ?", arrayOf((capture.receivedAt - 7 * 86_400_000L).toString()))
            }
            if (bill.refund != null) {
                val result = ingestRefund(db, capture, bill, screenshot, requireReview, merchantIcon, cleanBook)
                db.setTransactionSuccessful()
                return result
            }
            val askWechatConfirmation = confirmWechatPayment && bill.reliable &&
                bill.direction == Direction.EXPENSE && bill.amountCents != null
            // An edited amount doesn't make the same scoped transaction ID a new payment.
            if (askWechatConfirmation && !primaryIssuerConflict && paymentIdentityOwners(db, incomingIdentities)
                    .any { id -> get(id)?.let { old ->
                        old.state == RecordState.POSTED && old.reason == WECHAT_POSTED_REASON &&
                            old.bill.direction == bill.direction && old.bill.amountCents != bill.amountCents &&
                            !identitiesConflict(old, capture, bill)
                    } == true }) {
                db.setTransactionSuccessful()
                return IngestResult.DuplicateSkipped
            }
            val identified=if(!requireReview && bill.reliable)identityMatch(db,capture,bill) else null
            if(identified!=null) {
                val enriched=identified.identities!=get(identified.id)?.identities
                persistIdentities(db,identified.id,identified.identities)
                val supplemented=appendPaymentScreenshot(db,identified,capture,screenshot)
                val presented=enrichPaymentPresentation(db,identified,capture,bill,merchantIcon)
                db.setTransactionSuccessful()
                return if(supplemented || enriched || presented!=identified) IngestResult.Saved(presented,supplemented=supplemented)
                    else IngestResult.DuplicateSkipped
            }
            val automatic = if(!requireReview) uniqueAutomaticPayment(capture,bill) else null
            if(automatic!=null) {
                val completed=completePaymentIdentity(db,automatic,bill)
                val supplemented=appendPaymentScreenshot(db,completed,capture,screenshot)
                linkMerchantIcon(db,completed.id,completed.bill.merchant,merchantIcon)
                db.setTransactionSuccessful()
                return IngestResult.Saved(completed,supplemented=supplemented)
            }
            val repeated=if(!requireReview && eventKey==null)uniqueRepeatedPayment(capture,bill) else null
            if(repeated!=null) {
                val supplemented=appendPaymentScreenshot(db,repeated,capture,screenshot)
                linkMerchantIcon(db,repeated.id,repeated.bill.merchant,merchantIcon)
                db.setTransactionSuccessful()
                return IngestResult.Saved(repeated,supplemented=supplemented)
            }
            // Reopening the original payment must never undo a later refund or add another expense.
            val (refundedOriginal,refundedPaymentCandidate) = refundedPaymentMatch(capture,bill,screenshot,primaryIssuerConflict)
            if (refundedOriginal != null) {
                val supplemented = bill.reliable && appendPaymentScreenshot(db, refundedOriginal, capture, screenshot)
                db.setTransactionSuccessful()
                return if (supplemented) IngestResult.Saved(refundedOriginal, supplemented=true) else IngestResult.DuplicateSkipped
            }
            val duplicate=paymentDuplicate(db,capture,bill,incomingIdentities,primaryIssuerConflict)
            if (duplicate is Duplicate.Exact) {
                val previous = requireNotNull(get(duplicate.id))
                val promoted=previous.state==RecordState.REVIEW && !previous.isWechatPaymentDraft && !askWechatConfirmation &&
                    previous.duplicateId==null && previous.bill.refund==null &&
                    previous.capture.source in setOf(Source.OCR,Source.IMAGE) && !requireReview && bill.reliable
                val original=if(promoted)previous.copy(bill=bill,state=RecordState.POSTED,reason=bill.reason,duplicateId=null)
                    else enrichPaymentPresentation(db,previous,capture,bill,merchantIcon)
                if(promoted)check(db.update("records",values(original),"id=?",arrayOf(original.id.toString()))==1)
                if(promoted)linkMerchantIcon(db,original.id,original.bill.merchant,merchantIcon)
                persistIdentities(db,original.id,(original.identities+incomingIdentities).distinct())
                val supplemented = bill.reliable && appendPaymentScreenshot(db, original, capture, screenshot)
                db.setTransactionSuccessful()
                return if (supplemented || promoted || original!=previous) IngestResult.Saved(original, supplemented=supplemented) else IngestResult.DuplicateSkipped
            }
            val automaticCandidate=automaticPaymentCandidates(capture,bill).firstOrNull { isAutomaticPayment(it) }
            val possible = duplicate as? Duplicate.Possible ?: refundedPaymentCandidate?.let { Duplicate.Possible(it.id) }
                ?: automaticCandidate?.let { Duplicate.Possible(it.id) }
            val needsWechatConfirmation = askWechatConfirmation && possible == null && !requireReview
            val reason = if(refundedPaymentCandidate!=null) "疑似为已退款账单的原付款页面，请核对后保存"
                else if (possible != null) "疑似与已有账单重复，请核对后保存"
                else if (needsWechatConfirmation) WECHAT_DRAFT_REASON else bill.reason
            val aliasedMerchant = PayeeAliasAndTrialReport.resolveBillMerchant(db, bill.merchant)
            val matchedRule = if (bill.direction == Direction.EXPENSE) {
                matchAutoRule(db, aliasedMerchant, bill.amountCents, bill.occurredAt)
                    ?: if (aliasedMerchant != bill.merchant) matchAutoRule(db, bill.merchant, bill.amountCents, bill.occurredAt) else null
            } else null
            val category = when {
                needsWechatConfirmation -> matchedRule?.category ?: wechatCategory(db, bill)
                bill.direction == Direction.EXPENSE -> matchedRule?.category ?: bill.category
                else -> bill.category
            }
            val effectiveBook = matchedRule?.targetBookUid?.takeIf { targetUid ->
                db.rawQuery("SELECT 1 FROM ledger_books WHERE uid=? AND deleted_at IS NULL", arrayOf(targetUid)).use { it.moveToFirst() }
            } ?: cleanBook
            val effectiveNote = if (!matchedRule?.autoTag.isNullOrBlank()) {
                BillTags.appendImportedTags("", listOf(matchedRule!!.autoTag), maxLength = 500)
            } else ""
            val effectiveReimburse = if (bill.direction == Direction.EXPENSE && matchedRule?.autoReimburse == true) "PENDING" else "NONE"
            val effectiveExcludeBudget = effectiveReimburse == "PENDING"
            val record = LedgerRecord(capture = capture, bill = bill.copy(merchant = aliasedMerchant, reason = reason, category = category),
                state = if (!requireReview && !needsWechatConfirmation && bill.reliable && bill.amountCents != null && bill.direction != null && possible == null)
                    RecordState.POSTED else RecordState.REVIEW,
                reason = reason,
                duplicateId = possible?.id,
                note = effectiveNote,
                bookUid = effectiveBook,
                reimburseStatus = effectiveReimburse,
                excludeFromBudget = effectiveExcludeBudget)
            val id = db.insertOrThrow("records", null, values(record))
            persistIdentities(db,id,identities(record))
            if (screenshot != null) {
                screenshots.put(imageOwner(id), screenshot, capture.receivedAt, "HISTORY")
                db.insertOrThrow("capture_images", null, ContentValues().apply { put("record_id", id) })
            }
            insertHistory(db, id, RecordCaptureHistory(1,capture.receivedAt,"payment",bill.amountCents,0,capture.text,screenshot != null))
            linkMerchantIcon(db, id, aliasedMerchant, merchantIcon)
            db.setTransactionSuccessful()
            return IngestResult.Saved(requireNotNull(get(id)), needsWechatConfirmation = needsWechatConfirmation)
        } finally { db.endTransaction() }
    }

    /** Without an identifier only the identical captured payload can supplement a payment.
     * Merchant/amount/minute alone can describe two genuine purchases. */
    private fun uniqueRepeatedPayment(capture:Capture,bill:ParsedBill):LedgerRecord? {
        if(!bill.reliable || bill.refund!=null || bill.reason.startsWith("已识别即时支付成功页") || capture.source !in setOf(Source.OCR,Source.IMAGE) ||
            bill.amountCents==null || bill.direction==null)return null
        val merchant=MerchantNames.key(bill.merchant)?:return null
        val provider=paymentProvider(capture)
        return query("state='POSTED' AND refund_provider IS NULL AND source IN ('OCR','IMAGE') AND amount=? AND direction=? AND received_at BETWEEN ? AND ?",
            arrayOf(bill.amountCents.toString(),bill.direction!!.name,(capture.receivedAt-120_000).toString(),(capture.receivedAt+120_000).toString())).filter { old ->
            val sameChannel=if(provider!=null)paymentProvider(old.capture)==provider else old.capture.origin==capture.origin
            val noConflictingId=bill.transactionId.isNullOrBlank() || old.bill.transactionId.isNullOrBlank() || bill.transactionId==old.bill.transactionId
            val sameTime=old.capture.text.filterNot(Char::isWhitespace)==capture.text.filterNot(Char::isWhitespace) &&
                kotlin.math.abs(capture.receivedAt-old.capture.receivedAt)<=120_000
            old.state==RecordState.POSTED && old.bill.refund==null && old.capture.source in setOf(Source.OCR,Source.IMAGE) && sameChannel && noConflictingId && !identitiesConflict(old,capture,bill) &&
                (bill.transactionId.isNullOrBlank() || old.bill.transactionId.isNullOrBlank()) &&
                old.bill.amountCents==bill.amountCents && old.bill.direction==bill.direction &&
                MerchantNames.key(old.bill.merchant)==merchant && sameTime
        }.singleOrNull()
    }

    /** Upgrade only earlier linked duplicate drafts, retaining all evidence on the posted payment. */
    @Synchronized fun reconcilePendingDuplicates():Map<Long,Long> {
        val merged=mutableMapOf<Long,Long>()
        // Older shopping captures did not populate order IDs. Recover only explicit
        // labelled identity from stored OCR; never infer identity from amount/name.
        val db=writableDatabase
        // A narrow projection also handles Unicode-blank legacy IDs exactly as Kotlin
        // does, without decoding OCR text for the already-identified history.
        val unidentified=db.rawQuery("SELECT id,transaction_id FROM records WHERE source IN ('OCR','IMAGE') AND refund_provider IS NULL "+
            "AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id)",null).use { c ->
            buildList { while(c.moveToNext())if(c.isNull(1) || c.getString(1).isBlank())add(c.getLong(0)) }
        }
        for(recordId in unidentified) {
            val record=get(recordId)?:continue
            val texts=(listOf(record.capture.text)+captureHistory(record.id).map { it.rawText }).distinct()
            val id=texts.mapNotNull { raw -> LocalOcrBillParser.transactionId(raw.lines().map { LocalOcrLine(it) }) }.distinct().singleOrNull()?:continue
            db.update("records",ContentValues().apply { put("transaction_id",id) },"id=?",arrayOf(record.id.toString()))
            persistIdentities(db,record.id,(record.identities+TransactionIdentities.from(record.capture,record.bill.copy(transactionId=id))).distinct())
        }
        // Only IDs repeated with the same financial fields can belong to a duplicate group.
        // Scope, conflicting identities and user-note checks remain in Kotlin below.
        val groups=query("state='POSTED' AND refund_provider IS NULL AND source IN ('OCR','IMAGE') AND transaction_id IN ("+
            "SELECT transaction_id FROM records WHERE state='POSTED' AND refund_provider IS NULL AND source IN ('OCR','IMAGE') "+
            "AND amount IS NOT NULL AND direction IS NOT NULL AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id) "+
            "GROUP BY transaction_id,amount,direction HAVING COUNT(*)>1)",null).filter { it.state==RecordState.POSTED && it.bill.refund==null &&
            !primaryIssuerConflictsWithCapture(it.capture,it.bill) &&
            it.capture.source in setOf(Source.OCR,Source.IMAGE) && !it.bill.transactionId.isNullOrBlank() &&
            it.bill.amountCents!=null && it.bill.direction!=null && DuplicateDetector.identityScope(it.capture)!=null }
            .groupBy { listOf(DuplicateDetector.identityScope(it.capture),it.bill.transactionId,it.bill.amountCents,it.bill.direction) }
        for(copies in groups.values.filter { it.size>1 }) {
            val ordered=copies.sortedWith(compareBy<LedgerRecord> { it.capture.receivedAt }.thenBy { it.id })
            val original=ordered.first()
            for(copy in ordered.drop(1)) {
                // Conflicting user notes require an explicit edit; don't discard one.
                val current=get(original.id)?:continue
                if(current.note.isNotBlank() && copy.note.isNotBlank() && current.note!=copy.note)continue
                db.beginTransaction()
                try {
                    val entries=captureHistory(copy.id)
                    if(entries.isEmpty())appendPaymentScreenshot(db,current,copy.capture,screenshot(copy.id))
                    else entries.forEach { entry -> appendPaymentScreenshot(db,current,copy.capture.copy(text=entry.rawText,receivedAt=entry.at),historyScreenshot(copy.id,entry.sequence)) }
                    if(current.note.isBlank() && copy.note.isNotBlank())db.update("records",ContentValues().apply { put("note",copy.note) },"id=?",arrayOf(current.id.toString()))
                    if(MerchantNames.key(current.bill.merchant)==MerchantNames.key(copy.bill.merchant))linkMerchantIcon(db,current.id,current.bill.merchant,merchantIcon(copy.id))
                    delete(copy.id);merged[copy.id]=current.id
                    db.setTransactionSuccessful()
                } finally { db.endTransaction() }
            }
        }
        for(pending in query("state='REVIEW' AND duplicate_id IS NOT NULL AND reason LIKE '疑似与已有账单重复%'",null)) {
            val original=uniqueRepeatedPayment(pending.capture,pending.bill)?:continue
            val db=writableDatabase;db.beginTransaction()
            try {
                val entries=captureHistory(pending.id)
                if(entries.isEmpty())appendPaymentScreenshot(db,original,pending.capture,screenshot(pending.id))
                else entries.forEach { entry -> appendPaymentScreenshot(db,original,pending.capture.copy(text=entry.rawText,receivedAt=entry.at),historyScreenshot(pending.id,entry.sequence)) }
                linkMerchantIcon(db,original.id,original.bill.merchant,merchantIcon(pending.id))
                delete(pending.id);merged[pending.id]=original.id
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
        }
        return merged
    }

    @Synchronized fun repairMerchantLabel(id:Long,recognized:ParsedBill,icon:ByteArray?):Boolean {
        val old=get(id)?:return false
        if(old.capture.source !in setOf(Source.OCR,Source.IMAGE) || !LocalOcrBillParser.isMerchantInterfaceText(old.bill.merchant) ||
            !recognized.reliable || recognized.amountCents!=old.bill.amountCents || recognized.direction!=old.bill.direction ||
            LocalOcrBillParser.isMerchantInterfaceText(recognized.merchant) || MerchantNames.key(recognized.merchant)==null)return false
        if(old.bill.merchant !in setOf("全称","名称") && old.capture.text.lineSequence().none {
            it.filterNot(Char::isWhitespace)==old.bill.merchant.filterNot(Char::isWhitespace)
        })return false
        val db=writableDatabase;db.beginTransaction()
        try {
            db.update("records",ContentValues().apply { put("merchant",recognized.merchant) },"id=?",arrayOf(id.toString()))
            val previousKey=iconKey(db,id)
            linkMerchantIcon(db,id,recognized.merchant,icon);pruneIcon(db,previousKey);db.setTransactionSuccessful();return true
        } finally { db.endTransaction() }
    }

    fun merchantLabelRepairCandidates():List<LedgerRecord> = query("source IN ('OCR','IMAGE') AND " +
        "(merchant IN ('全称','名称') OR merchant LIKE '%门店%' OR merchant LIKE '%人喜欢%' OR merchant LIKE '%人收藏%' OR merchant LIKE '%人关注%')",null)
        .filter { LocalOcrBillParser.isMerchantInterfaceText(it.bill.merchant) }

    @Synchronized fun discardStandaloneRefundReceipts():List<Long> = readableDatabase.rawQuery(
        "SELECT id,raw_text FROM records WHERE source IN ('OCR','IMAGE') AND refund_provider IS NULL "+
            "AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id) ORDER BY occurred_at DESC,id DESC",null).use { c ->
        buildList { while(c.moveToNext())if(StandaloneRefundReceipt.matches(c.getString(1)))add(c.getLong(0)) }
    }.also { ids -> ids.forEach(::delete) }

    /** Withdraw only untouched machine drafts that the recognition gate now rejects. */
    @Synchronized fun discardRejectedDrafts():Map<Long,String> = query("state='REVIEW' AND source IN ('OCR','IMAGE')",null).filter {
        it.state==RecordState.REVIEW && it.note.isBlank() &&
            it.capture.source in setOf(Source.OCR,Source.IMAGE)
    }.mapNotNull { record -> TransactionRejection.reason(record.capture.text)?.let { record.id to it } }
        .toMap().also { drafts -> drafts.keys.forEach(::delete) }

    internal fun wechatExpenseCategories(): List<String> = (LedgerPlans.builtInExpenseCategories +
        customCategories().filter { it.direction == Direction.EXPENSE }.map { it.name }).toList()

    fun isRememberableMerchant(merchant: String): Boolean {
        val clean = merchant.trim()
        if (clean.isEmpty() || MerchantNames.key(clean) == null) return false
        return clean !in wechatExpenseCategories()
    }

    internal fun rememberedMerchantCategory(merchant: String): String? =
        rememberedMerchantCategory(readableDatabase, merchant)

    private fun ruleHourMatches(afterHour: Int, occurredAt: Long, zone: java.time.ZoneId = java.time.ZoneId.systemDefault()): Boolean {
        if (afterHour !in 0..23) return true
        val hour = java.time.Instant.ofEpochMilli(occurredAt).atZone(zone).hour
        return if (afterHour >= 20) (hour >= afterHour || hour < 5) else (hour >= afterHour)
    }

    private fun ruleConditionsMatch(
        rule: MerchantCategoryRule,
        merchant: String,
        amountCents: Long?,
        occurredAt: Long,
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): Boolean {
        if (rule.minAmountCents > 0L && (amountCents == null || amountCents < rule.minAmountCents)) return false
        if (!ruleHourMatches(rule.afterHour, occurredAt, zone)) return false
        return if (rule.matchMode == "CONTAINS") {
            val kw = rule.merchantName.trim()
            kw.isNotEmpty() && merchant.contains(kw, ignoreCase = true)
        } else {
            val targetKey = MerchantNames.key(merchant) ?: return false
            rule.merchantKey == targetKey
        }
    }

    private fun readAutoRule(cursor: Cursor, validCategories: Set<String>): MerchantCategoryRule? {
        val cat = cursor.getString(1)
        if (cat !in validCategories) return null
        val key = cursor.getString(0)
        val name = cursor.getString(2).trim().ifEmpty { key.take(12) }
        val mode = cursor.getString(4).takeIf { it in setOf("EXACT", "CONTAINS") } ?: "EXACT"
        val rawBook = if (cursor.isNull(5)) null else normalizeBookUid(cursor.getString(5))
        return MerchantCategoryRule(
            merchantKey = key,
            merchantName = name,
            category = cat,
            updatedAt = cursor.getLong(3),
            matchingBillCount = 0,
            matchMode = mode,
            targetBookUid = rawBook,
            autoTag = cursor.getString(6).orEmpty(),
            autoReimburse = cursor.getInt(7) == 1,
            minAmountCents = cursor.getLong(8).coerceAtLeast(0L),
            afterHour = cursor.getInt(9).coerceIn(-1, 23),
        )
    }

    private fun loadAllAutoRules(db: SQLiteDatabase, validCategories: Set<String>): List<MerchantCategoryRule> =
        db.rawQuery(
            """SELECT merchant_key, category, merchant_name, updated_at,
                      COALESCE(match_mode,'EXACT'), target_book_uid, COALESCE(auto_tag,''),
                      COALESCE(auto_reimburse,0), COALESCE(min_amount_cents,0), COALESCE(after_hour,-1)
               FROM wechat_merchant_categories
               ORDER BY updated_at DESC, merchant_key ASC""",
            null,
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) readAutoRule(cursor, validCategories)?.let(::add)
            }
        }

    internal fun matchAutoRule(
        db: SQLiteDatabase,
        merchant: String,
        amountCents: Long? = null,
        occurredAt: Long = System.currentTimeMillis(),
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): MerchantCategoryRule? {
        val categories = wechatExpenseCategories().toSet()
        val rules = loadAllAutoRules(db, categories)
        val exactMatch = rules.firstOrNull { it.matchMode == "EXACT" && ruleConditionsMatch(it, merchant, amountCents, occurredAt, zone) }
        if (exactMatch != null) return exactMatch
        return rules
            .filter { it.matchMode == "CONTAINS" }
            .sortedWith(compareByDescending<MerchantCategoryRule> { it.merchantName.length }.thenByDescending { it.updatedAt })
            .firstOrNull { ruleConditionsMatch(it, merchant, amountCents, occurredAt, zone) }
    }

    private fun rememberedMerchantCategory(db: SQLiteDatabase, merchant: String): String? =
        matchAutoRule(db, merchant, amountCents = null, occurredAt = System.currentTimeMillis())?.category

    fun merchantCategoryMap(db: SQLiteDatabase = readableDatabase): Map<String, String> {
        val categories = wechatExpenseCategories().toSet()
        return db.rawQuery(
            "SELECT merchant_key, category FROM wechat_merchant_categories WHERE COALESCE(match_mode,'EXACT')='EXACT'",
            null,
        ).use { cursor ->
            buildMap {
                while (cursor.moveToNext()) {
                    val key = cursor.getString(0)
                    val category = cursor.getString(1)
                    if (category in categories) put(key, category)
                }
            }
        }
    }

    fun merchantCategoryRules(): List<MerchantCategoryRule> {
        val db = readableDatabase
        val categories = wechatExpenseCategories().toSet()
        val rules = loadAllAutoRules(db, categories)
        val countsByKey = mutableMapOf<String, Int>()
        val expenses = mutableListOf<Triple<String, Long?, Long>>()
        db.rawQuery(
            """SELECT merchant, amount, occurred_at FROM records r
               WHERE r.direction = 'EXPENSE'
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            null,
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val m = cursor.getString(0)
                val amt = if (cursor.isNull(1)) null else cursor.getLong(1)
                val occ = cursor.getLong(2)
                expenses.add(Triple(m, amt, occ))
                MerchantNames.key(m)?.let { countsByKey[it] = (countsByKey[it] ?: 0) + 1 }
            }
        }
        return rules.map { rule ->
            val count = if (rule.matchMode == "EXACT" && rule.minAmountCents == 0L && rule.afterHour == -1) {
                countsByKey[rule.merchantKey] ?: 0
            } else {
                expenses.count { (m, amt, occ) -> ruleConditionsMatch(rule, m, amt, occ) }
            }
            rule.copy(matchingBillCount = count)
        }
    }

    fun countSameMerchantExpenseBills(merchant: String, excludeId: Long, targetCategory: String): Int {
        if (!isRememberableMerchant(merchant)) return 0
        val key = MerchantNames.key(merchant) ?: return 0
        return readableDatabase.rawQuery(
            """SELECT r.merchant, r.category FROM records r
               WHERE r.direction = 'EXPENSE' AND r.id <> ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            arrayOf(excludeId.toString()),
        ).use { cursor ->
            var count = 0
            while (cursor.moveToNext()) {
                if (MerchantNames.key(cursor.getString(0)) == key && cursor.getString(1) != targetCategory) {
                    count++
                }
            }
            count
        }
    }

    @Synchronized
    fun saveMerchantCategoryRule(
        merchantName: String,
        category: String,
        applyToHistory: Boolean,
        nowMs: Long = System.currentTimeMillis(),
        matchMode: String = "EXACT",
        targetBookUid: String? = null,
        autoTag: String = "",
        autoReimburse: Boolean = false,
        minAmountCents: Long = 0L,
        afterHour: Int = -1,
    ): Pair<MerchantCategoryRule, Int> {
        val cleanMode = matchMode.trim().uppercase(java.util.Locale.ROOT)
        require(cleanMode in setOf("EXACT", "CONTAINS")) { "规则匹配模式无效" }
        val cleanName = merchantName.trim()
        val categories = wechatExpenseCategories()
        require(category in categories) { "请选择现有的支出分类" }
        val key = if (cleanMode == "CONTAINS") {
            require(cleanName.length in 2..40) { "关键词匹配需输入 2 至 40 个字符" }
            require(cleanName !in categories && !cleanName.contains('#')) { "关键词不能与分类名重复或包含 #" }
            "contains:" + sha256(cleanName.lowercase(java.util.Locale.ROOT).toByteArray(Charsets.UTF_8)).take(32)
        } else {
            require(cleanName.isNotEmpty() && cleanName.length <= 120) { "请输入 1 至 120 个字符的商户名称" }
            require(isRememberableMerchant(cleanName)) { "请输入具体商户名称，不能使用通用名称或分类名" }
            requireNotNull(MerchantNames.key(cleanName)) { "无法识别该商户名称" }
        }
        val cleanBookUid = normalizeBookUid(targetBookUid)
        if (cleanBookUid != null) {
            require(getBook(cleanBookUid) != null) { "规则目标账本不存在" }
        }
        val cleanAutoTag = if (autoTag.isBlank()) {
            ""
        } else {
            val normalized = BillTags.normalizeTagName(autoTag)
                ?: throw IllegalArgumentException("规则标签格式无效（最多 20 字，不含空格或符号）")
            require(normalized.length <= 24) { "规则标签过长" }
            normalized
        }
        require(minAmountCents in 0L..Money.MAX_CENTS) { "规则最低金额超出范围" }
        require(afterHour in -1..23) { "规则触发时段无效" }

        val rule = MerchantCategoryRule(
            merchantKey = key,
            merchantName = cleanName,
            category = category,
            updatedAt = nowMs,
            matchingBillCount = 0,
            matchMode = cleanMode,
            targetBookUid = cleanBookUid,
            autoTag = cleanAutoTag,
            autoReimburse = autoReimburse,
            minAmountCents = minAmountCents,
            afterHour = afterHour,
        )

        val db = writableDatabase
        val affectedBooks = linkedSetOf<String?>()
        var totalMatching = 0
        var updatedCount = 0
        db.beginTransaction()
        try {
            check(
                db.insertWithOnConflict(
                    "wechat_merchant_categories",
                    null,
                    ContentValues().apply {
                        put("merchant_key", rule.merchantKey)
                        put("category", rule.category)
                        put("merchant_name", rule.merchantName)
                        put("updated_at", rule.updatedAt)
                        put("match_mode", rule.matchMode)
                        if (rule.targetBookUid == null) putNull("target_book_uid") else put("target_book_uid", rule.targetBookUid)
                        put("auto_tag", rule.autoTag)
                        put("auto_reimburse", if (rule.autoReimburse) 1 else 0)
                        put("min_amount_cents", rule.minAmountCents)
                        put("after_hour", rule.afterHour)
                    },
                    SQLiteDatabase.CONFLICT_REPLACE,
                ) != -1L,
            ) { "商户分类规则保存失败" }

            db.rawQuery(
                """SELECT r.id, r.merchant, r.category, r.book_uid, r.amount, r.occurred_at, r.note, COALESCE(r.reimburse_status,'NONE')
                   FROM records r
                   WHERE r.direction = 'EXPENSE'
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
                null,
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    val recId = cursor.getLong(0)
                    val recMerchant = cursor.getString(1)
                    val oldCategory = cursor.getString(2)
                    val oldBook = if (cursor.isNull(3)) null else normalizeBookUid(cursor.getString(3))
                    val recAmount = if (cursor.isNull(4)) null else cursor.getLong(4)
                    val recOccurredAt = cursor.getLong(5)
                    val oldNote = if (cursor.isNull(6)) "" else cursor.getString(6)
                    val oldReimburse = cursor.getString(7)

                    if (!ruleConditionsMatch(rule, recMerchant, recAmount, recOccurredAt)) continue
                    totalMatching++
                    if (!applyToHistory) continue

                    val nextValues = ContentValues()
                    var changedRow = false
                    if (oldCategory != rule.category) {
                        nextValues.put("category", rule.category)
                        changedRow = true
                    }
                    if (rule.autoTag.isNotEmpty()) {
                        val mergedNote = BillTags.appendImportedTags(oldNote, listOf(rule.autoTag), maxLength = 500)
                        if (mergedNote != oldNote) {
                            nextValues.put("note", mergedNote)
                            changedRow = true
                        }
                    }
                    if (rule.targetBookUid != null && oldBook != rule.targetBookUid) {
                        nextValues.put("book_uid", rule.targetBookUid)
                        changedRow = true
                    }
                    if (rule.autoReimburse && oldReimburse == "NONE") {
                        nextValues.put("reimburse_status", "PENDING")
                        nextValues.put("exclude_from_budget", 1)
                        changedRow = true
                    }
                    if (changedRow) {
                        updatedCount += db.update("records", nextValues, "id = ?", arrayOf(recId.toString()))
                        affectedBooks.add(oldBook)
                        if (rule.targetBookUid != null) affectedBooks.add(rule.targetBookUid)
                    }
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        if (updatedCount > 0) {
            appContext?.let { ctx ->
                runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(ctx) }
                runCatching {
                    for (book in affectedBooks) {
                        BudgetAlertNotifier.reconcileBook(ctx, this, book)
                    }
                }
            }
        }
        return rule.copy(matchingBillCount = totalMatching) to updatedCount
    }

    @Synchronized
    fun deleteMerchantCategoryRule(merchantKey: String): Boolean {
        val clean = merchantKey.trim().lowercase(java.util.Locale.ROOT)
        require(clean.isNotEmpty()) { "规则标识无效" }
        return writableDatabase.delete("wechat_merchant_categories", "merchant_key = ?", arrayOf(clean)) > 0
    }

    private fun wechatCategory(db: SQLiteDatabase, bill: ParsedBill): String {
        val categories = wechatExpenseCategories()
        val remembered = rememberedMerchantCategory(db, bill.merchant)
        if (remembered != null) return remembered
        return when (bill.category) {
            "餐饮美食" -> "餐饮"
            "交通出行" -> "交通"
            "购物消费" -> "购物"
            "日用购物" -> "日用"
            "医疗健康" -> "医疗"
            else -> bill.category.takeIf { it in categories } ?: "其他"
        }
    }

    @Synchronized
    internal fun confirmWechatPayment(id: Long, cents: Long, category: String, note: String, remember: Boolean): LedgerRecord {
        val draft = wechatPaymentDraft(id)
        require(category in wechatExpenseCategories()) { "请选择现有的支出分类" }
        require(note.length <= 500) { "备注不能超过 500 个字" }
        val key = if (remember) requireNotNull(MerchantNames.key(draft.bill.merchant)) { "无法记住此商户" } else null
        return saveEdited(draft.copy(bill = draft.bill.copy(amountCents = cents, category = category), note = note.trim()), key)
    }

    @Synchronized
    internal fun ignoreWechatPayment(id: Long) {
        wechatPaymentDraft(id)
        delete(id)
    }

    private fun wechatPaymentDraft(id: Long): LedgerRecord =
        checkNotNull(get(id)?.takeIf { it.isWechatPaymentDraft }) { "此笔已经处理，请关闭弹层" }

    @Synchronized
    fun saveEdited(record: LedgerRecord): LedgerRecord = saveEdited(record, null)

    private fun saveEdited(record: LedgerRecord, rememberWechatMerchant: String?): LedgerRecord {
        val amount = record.bill.amountCents
        val previous=record.id.takeIf { it!=0L }?.let(::get)
        require(record.bill.refund == null || record.id != 0L && previous?.state == RecordState.POSTED) { "请通过关联原账单确认退款" }
        require(amount != null && (amount > 0 || amount == 0L && validRefundSummary(record.bill))) { "请输入有效金额" }
        require(record.bill.refund == null || validRefundSummary(record.bill)) { "退款账单金额必须等于原付金额减累计退款" }
        if (record.id != 0L) {
            require(previous?.bill?.refund == null || record.bill.refund == previous.bill.refund && amount == previous.bill.amountCents) { "退款账单请保留实付金额" }
        }
        require(amount <= Money.MAX_CENTS) { "金额过大" }
        require(record.bill.direction != null) { "请选择收入或支出" }
        // Category/note edits must not erase the native success-page provenance used by later details.
        val samePayment = previous != null && previous.bill.direction == record.bill.direction &&
            previous.bill.merchant == record.bill.merchant && previous.bill.occurredAt == record.bill.occurredAt &&
            previous.bill.timeExplicit == record.bill.timeExplicit
        val provenance = if (samePayment && (previous.isWechatPaymentDraft || previous.reason == WECHAT_POSTED_REASON))
            WECHAT_POSTED_REASON
        else previous?.takeIf { isAutomaticPayment(it) && it.bill.amountCents==record.bill.amountCents &&
            it.bill.direction==record.bill.direction && it.bill.merchant==record.bill.merchant &&
            it.bill.occurredAt==record.bill.occurredAt && it.bill.timeExplicit==record.bill.timeExplicit }?.reason.orEmpty()
        val cleanReimburse = normalizeReimburseStatus(record.bill.direction, record.reimburseStatus)
        val cleanExcludeFromBudget = record.bill.direction == Direction.EXPENSE && record.excludeFromBudget
        val cleanReimbursedAt = if (cleanReimburse == "REIMBURSED") (record.reimbursedAt ?: previous?.reimbursedAt ?: System.currentTimeMillis()) else null
        val cleanReimbursedNote = if (cleanReimburse != "NONE") record.reimbursedNote?.trim()?.take(120)?.takeIf(String::isNotEmpty) else null
        val posted = record.copy(identities=previous?.identities ?: record.identities,bill = record.bill.copy(reliable = true, reason = provenance),
            sourceType=previous?.sourceType ?: record.sourceType, sourceRefId=previous?.sourceRefId ?: record.sourceRefId,
            idempotencyKey=previous?.idempotencyKey ?: record.idempotencyKey,
            bookUid=normalizeBookUid(record.bookUid),
            reimburseStatus=cleanReimburse,
            excludeFromBudget=cleanExcludeFromBudget,
            reimbursedAt=cleanReimbursedAt,
            reimbursedNote=cleanReimbursedNote,
            authorName=record.authorName ?: previous?.authorName,
            splitMembers=normalizeSplitMembers(record.splitMembers),
            state = RecordState.POSTED, reason = provenance, duplicateId = null)
        val db = writableDatabase
        db.beginTransaction()
        return try {
            if (previous?.isWechatPaymentDraft == true) {
                val incoming = identities(previous)
                val sameTransactionPosted = paymentIdentityOwners(db, incoming).any { id ->
                    id != previous.id && get(id)?.let { it.state == RecordState.POSTED &&
                        !identitiesConflict(it, previous.capture, previous.bill) } == true
                }
                val duplicate = paymentDuplicate(db, previous.capture, previous.bill, incoming,
                    primaryIssuerConflictsWithCapture(previous.capture, previous.bill), excluding = previous.id)
                check(!sameTransactionPosted && duplicate == Duplicate.None) { "账本已有相同或疑似重复的账单，请先核对" }
            }
            val previousKey = if (record.id == 0L) null else iconKey(db, record.id)
            val id = if (record.id == 0L) db.insertOrThrow("records", null, values(posted)) else {
                check(previous!=null && db.update("records", values(posted),
                    "id = ? AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id)", arrayOf(record.id.toString())) == 1) { "账单已被删除" }
                record.id
            }
            persistIdentities(db,id,identities(posted))
            if (record.id == 0L) insertHistory(db,id,RecordCaptureHistory(1,record.capture.receivedAt,"payment",amount,0,record.capture.text,false))
            db.delete("merchant_icons", "record_id = ?", arrayOf(id.toString()))
            linkMerchantIcon(db, id, posted.bill.merchant, null)
            pruneIcon(db, previousKey)
            if (rememberWechatMerchant != null) {
                check(db.insertWithOnConflict("wechat_merchant_categories", null, ContentValues().apply {
                    put("merchant_key", rememberWechatMerchant)
                    put("category", posted.bill.category)
                    put("merchant_name", posted.bill.merchant.trim())
                    put("updated_at", System.currentTimeMillis())
                }, SQLiteDatabase.CONFLICT_REPLACE) != -1L) { "商户分类保存失败" }
            }
            db.setTransactionSuccessful()
            requireNotNull(get(id))
        } finally { db.endTransaction() }.also { saved ->
            appContext?.let { ctx ->
                runCatching {
                    val prevBook = normalizeBookUid(previous?.bookUid)
                    val nextBook = normalizeBookUid(saved.bookUid)
                    if (previous != null && prevBook != nextBook) {
                        BudgetAlertNotifier.reconcileBook(ctx, this, prevBook)
                    }
                    if (saved.bill.direction == Direction.EXPENSE) {
                        BudgetAlertNotifier.onPostedExpenseSaved(ctx, this, saved)
                        if (saved.state == RecordState.POSTED && (previous == null || previous.state != RecordState.POSTED)) {
                            SubscriptionAndCoolingSentinel.onPostedExpenseSaved(ctx, this, saved)
                        }
                    } else if (previous?.bill?.direction == Direction.EXPENSE) {
                        BudgetAlertNotifier.reconcileBook(ctx, this, nextBook)
                    }
                    net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(ctx)
                }
            }
        }
    }

    fun get(id: Long): LedgerRecord? = readableDatabase.query("records", null, "id = ? AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id)",
        arrayOf(id.toString()), null, null, null).use { if (it.moveToFirst()) read(it) else null }

    fun captureHistory(recordId: Long): List<RecordCaptureHistory> = readableDatabase.query("capture_history", null,
        "record_id=?",arrayOf(recordId.toString()),null,null,"sequence ASC").use { c -> buildList {
        while(c.moveToNext()) {
            fun text(key:String)=c.getString(c.getColumnIndexOrThrow(key))
            fun number(key:String)=c.getLong(c.getColumnIndexOrThrow(key))
            fun optional(key:String):Long?=c.getColumnIndexOrThrow(key).let { if(c.isNull(it))null else c.getLong(it) }
            val sequence=number("sequence").toInt()
            add(RecordCaptureHistory(sequence,number("at"),text("kind"),optional("amount"),number("refunded"),text("raw_text"),
                screenshots.contains(historyOwner(recordId,sequence)),text("refund_mode"),text("refund_id"),optional("refund_amount")))
        }
    } }

    fun historyScreenshot(recordId: Long, sequence: Int): ByteArray? {
        val exists=readableDatabase.rawQuery("SELECT 1 FROM capture_history WHERE record_id=? AND sequence=?",
            arrayOf(recordId.toString(),sequence.toString())).use { it.moveToFirst() }
        if(!exists)return null
        return screenshots.image(historyOwner(recordId,sequence))
    }

    /** Lightweight change tokens; the home screen never needs every OCR transcript. */
    fun historyRevisions(availableOwners: Set<String>,recordIds:Set<Long>?=null): Map<Long,String> = readableDatabase.rawQuery(
        "SELECT record_id,sequence,at FROM capture_history"+idFilter(recordIds)+" ORDER BY record_id,sequence",null).use { cursor ->
        val values=linkedMapOf<Long,LongArray>()
        while(cursor.moveToNext()) {
            val id=cursor.getLong(0);val sequence=cursor.getInt(1)
            val summary=values.getOrPut(id) { longArrayOf(0,0,0,0) }
            summary[0]++;summary[1]=sequence.toLong();summary[2]=maxOf(summary[2],cursor.getLong(2))
            if(historyOwner(id,sequence) in availableOwners)summary[3]++
        }
        values.mapValues { it.value.joinToString(":") }
    }

    private fun idFilter(ids:Set<Long>?,column:String="record_id"):String {
        if(ids==null)return ""
        require(ids.all { it>0 })
        return if(ids.isEmpty())" WHERE 0" else " WHERE $column IN (${ids.joinToString(",")})"
    }

    fun availableScreenshotOwners(recordIds:Set<Long>):Set<String> {
        if(recordIds.isEmpty())return emptySet()
        val owners=recordIds.mapTo(mutableSetOf(),::imageOwner)
        readableDatabase.rawQuery("SELECT record_id,sequence FROM capture_history"+idFilter(recordIds),null).use { c->
            while(c.moveToNext())owners.add(historyOwner(c.getLong(0),c.getInt(1)))
        }
        return screenshots.availableOwners(owners)
    }

    /** Full history for rendering: avoid a separate history and screenshot query for each bill. */
    fun captureHistories(availableOwners: Set<String> = screenshots.availableOwners()): Map<Long,List<RecordCaptureHistory>> =
        readableDatabase.query("capture_history",null,null,null,null,null,"record_id ASC, sequence ASC").use { c ->
            val grouped=linkedMapOf<Long,MutableList<RecordCaptureHistory>>()
            fun text(key:String)=c.getString(c.getColumnIndexOrThrow(key))
            fun number(key:String)=c.getLong(c.getColumnIndexOrThrow(key))
            fun optional(key:String):Long?=c.getColumnIndexOrThrow(key).let { if(c.isNull(it))null else c.getLong(it) }
            while(c.moveToNext()) {
                val id=number("record_id");val sequence=number("sequence").toInt()
                grouped.getOrPut(id) { mutableListOf() }.add(RecordCaptureHistory(sequence,number("at"),text("kind"),
                    optional("amount"),number("refunded"),text("raw_text"),historyOwner(id,sequence) in availableOwners,
                    text("refund_mode"),text("refund_id"),optional("refund_amount")))
            }
            grouped
        }

    private fun insertHistory(db: SQLiteDatabase, id: Long, entry: RecordCaptureHistory) {
        db.insertOrThrow("capture_history",null,ContentValues().apply {
            put("record_id",id);put("sequence",entry.sequence);put("at",entry.at);put("kind",entry.kind)
            put("amount",entry.amountCents);put("refunded",entry.refundedCents);put("raw_text",entry.rawText)
            put("refund_mode",entry.refundMode);put("refund_id",entry.refundId);put("refund_amount",entry.refundAmountCents)
        })
    }

    /** Identity has already been checked by the caller. Evidence cannot change financial fields. */
    private fun appendPaymentScreenshot(db: SQLiteDatabase, original: LedgerRecord, capture: Capture, image: ByteArray?, kind: String = "payment_supplement"): Boolean {
        if (image == null || capture.source !in setOf(Source.OCR, Source.IMAGE)) return false
        val history = captureHistory(original.id)
        val fingerprint = java.security.MessageDigest.getInstance("SHA-256").digest(image).joinToString("") { "%02x".format(it) }
        if (screenshots.fingerprint(imageOwner(original.id)) == fingerprint || history.any {
                screenshots.fingerprint(historyOwner(original.id,it.sequence)) == fingerprint
            }) return false
        if (history.isEmpty()) insertHistory(db,original.id,RecordCaptureHistory(1,original.capture.receivedAt,
            "payment",original.bill.amountCents,0,original.capture.text,screenshots.contains(imageOwner(original.id))))
        val sequence = (history.maxOfOrNull { it.sequence } ?: 1) + 1
        val owner = historyOwner(original.id,sequence)
        screenshots.put(owner,image,capture.receivedAt,"HISTORY")
        try {
            insertHistory(db,original.id,RecordCaptureHistory(sequence,capture.receivedAt,kind,
                original.bill.amountCents,original.bill.refund?.refundedCents ?: 0,capture.text,true))
        } catch (error: Throwable) {
            screenshots.release(owner)
            throw error
        }
        return true
    }

    /** Backup restore supplies only newly imported UIDs. Existing evidence is immutable. */
    @Synchronized fun restoreHistory(recordId:Long, entries:List<RestoredCaptureHistory>) =
        restoreHistory(recordId,entries) { it.image }

    /** ZIP restore supplies metadata first and loads at most one attachment for each insertion. */
    @Synchronized fun restoreHistory(recordId:Long, entries:List<RestoredCaptureHistory>,
                                    imageProvider:(RestoredCaptureHistory)->ByteArray?) {
        val record=requireNotNull(get(recordId)) { "账单已不存在" }
        LedgerBackup.validateHistory(record,entries)
        val db=writableDatabase
        val newImageOwners=mutableListOf<String>()
        db.beginTransaction()
        try {
            val existing=captureHistory(recordId).map { it.sequence }.toSet()
            entries.filter { it.entry.sequence !in existing }.forEach { restored ->
                val image=imageProvider(restored)
                require(image==null || image.isNotEmpty() && image.size<=5*1024*1024)
                image?.let {
                    val owner=historyOwner(recordId,restored.entry.sequence)
                    if(!screenshots.contains(owner)) {
                        screenshots.put(owner,image,restored.entry.at,"HISTORY")
                        newImageOwners.add(owner)
                    }
                }
                insertHistory(db,recordId,restored.entry)
                if(restored.entry.sequence==1 && image!=null)db.insertWithOnConflict("capture_images",null,
                    ContentValues().apply { put("record_id",recordId) },SQLiteDatabase.CONFLICT_IGNORE)
            }
            db.setTransactionSuccessful()
        } catch(error:Throwable) {
            newImageOwners.forEach(screenshots::release)
            throw error
        } finally { db.endTransaction() }
    }

    private fun refundIdentityMatches(original:LedgerRecord,incoming:ParsedBill):Boolean {
        val provider=incoming.refund?.provider ?: return false
        val id=incoming.transactionId?.takeIf(String::isNotBlank) ?: return false
        return original.identities.any { it.scope==provider && it.value==id } ||
            paymentProvider(original.capture)==provider && original.bill.transactionId==id
    }

    /** SQL only narrows candidates; provider and conflict checks remain authoritative. */
    private fun postedRefundIdentityCandidates(bill:ParsedBill):List<LedgerRecord> {
        val id=bill.transactionId?.takeIf(String::isNotBlank) ?: return emptyList()
        val provider=bill.refund?.provider ?: return emptyList()
        return query("state='POSTED' AND (transaction_id=? OR EXISTS(SELECT 1 FROM record_identities i "+
            "WHERE i.record_id=records.id AND i.scope=? AND i.value=?))",arrayOf(id,provider,id))
    }

    private fun refundAmountCandidates(bill:ParsedBill):List<LedgerRecord> {
        val refund=bill.refund ?: return emptyList()
        // selectionArgs are strings; CASE has no column affinity, so compare an integer parameter.
        return query("state='POSTED' AND direction='EXPENSE' AND "+
            "(CASE WHEN refund_provider IS NULL THEN amount ELSE refund_original END)=CAST(? AS INTEGER) AND "+
            "(occurred_at BETWEEN ? AND ? OR transaction_id=? OR EXISTS(SELECT 1 FROM record_identities i "+
            "WHERE i.record_id=records.id AND i.scope=? AND i.value=?))",
            arrayOf(refund.originalAmountCents.toString(),(bill.occurredAt-120_000).toString(),(bill.occurredAt+120_000).toString(),
                bill.transactionId ?: "",refund.provider,bill.transactionId ?: ""))
    }

    private fun compatibleRefund(original:LedgerRecord, incoming:ParsedBill):Boolean {
        val refund=incoming.refund ?: return false
        return original.state==RecordState.POSTED && original.bill.direction==Direction.EXPENSE &&
            (paymentProvider(original.capture)==refund.provider || refundIdentityMatches(original,incoming)) &&
            (original.bill.refund?.originalAmountCents ?: original.bill.amountCents)==refund.originalAmountCents &&
            (original.bill.refund==null || validRefundSummary(original.bill)) &&
            (original.bill.transactionId.isNullOrBlank() || incoming.transactionId.isNullOrBlank() || refundIdentityMatches(original,incoming))
    }

    private fun isAutomaticPayment(record:LedgerRecord):Boolean = record.state==RecordState.POSTED &&
        record.capture.source==Source.OCR && !record.bill.timeExplicit && record.bill.transactionId.isNullOrBlank() &&
        kotlin.math.abs(record.capture.receivedAt-record.bill.occurredAt)<=15_000 &&
        (record.reason.startsWith("已识别即时支付成功页") || record.reason == WECHAT_POSTED_REASON &&
            captureHistory(record.id).firstOrNull()?.amountCents == record.bill.amountCents)

    /** Only a unique native live capture can gain identity from an explicitly timed order detail. */
    private fun uniqueAutomaticPayment(capture:Capture,bill:ParsedBill):LedgerRecord? {
        val provider=paymentProvider(capture) ?: return null
        if(!bill.transactionId.isNullOrBlank() && query("state='POSTED' AND transaction_id=?",arrayOf(bill.transactionId!!)).any { it.state==RecordState.POSTED && paymentProvider(it.capture)==provider &&
                it.bill.transactionId==bill.transactionId })return null
        // Count even candidates with conflicting IDs; ambiguity must never pick an arbitrary payment.
        return automaticPaymentCandidates(capture,bill).singleOrNull()?.takeIf {
            isAutomaticPayment(it) && it.bill.refund==null && it.bill.occurredAt-bill.occurredAt in -5_000L..120_000L
        }
    }

    private fun automaticPaymentCandidates(capture:Capture,bill:ParsedBill):List<LedgerRecord> {
        if(!bill.reliable || !bill.timeExplicit || bill.transactionId.isNullOrBlank() ||
            capture.source !in setOf(Source.OCR,Source.IMAGE) || bill.direction!=Direction.EXPENSE || primaryIssuerConflictsWithCapture(capture,bill))return emptyList()
        val provider=paymentProvider(capture) ?: return emptyList()
        if(bill.refund?.provider?.let { it!=provider }==true)return emptyList()
        val merchant=MerchantNames.key(bill.merchant) ?: return emptyList()
        val gross=bill.refund?.originalAmountCents ?: bill.amountCents ?: return emptyList()
        return query("state='POSTED' AND direction='EXPENSE' AND "+
            "(CASE WHEN refund_provider IS NULL THEN amount ELSE refund_original END)=CAST(? AS INTEGER) AND occurred_at BETWEEN ? AND ?",
            arrayOf(gross.toString(),(bill.occurredAt-120_000).toString(),(bill.occurredAt+120_000).toString())).filter { old -> old.state==RecordState.POSTED && old.bill.direction==Direction.EXPENSE &&
            paymentProvider(old.capture)==provider && !identitiesConflict(old,capture,bill) && (old.bill.refund?.originalAmountCents ?: old.bill.amountCents)==gross &&
            MerchantNames.key(old.bill.merchant)==merchant && kotlin.math.abs(old.bill.occurredAt-bill.occurredAt)<=120_000 }
    }

    private fun completePaymentIdentity(db:SQLiteDatabase,original:LedgerRecord,bill:ParsedBill):LedgerRecord {
        val completed=original.copy(bill=original.bill.copy(transactionId=bill.transactionId,
            occurredAt=bill.occurredAt,timeExplicit=true,reason=""),reason="")
        check(db.update("records",values(completed),"id=?",arrayOf(original.id.toString()))==1)
        persistIdentities(db,original.id,(original.identities+TransactionIdentities.from(original.capture,bill)).distinct())
        return requireNotNull(get(completed.id))
    }

    private fun matchingRefundCandidates(capture:Capture,bill:ParsedBill):List<LedgerRecord> {
        if(!validRefundEvidence(bill) || paymentProvider(capture)?.let { it!=bill.refund?.provider }==true)return emptyList()
        val merchant=MerchantNames.key(bill.merchant)
        return refundAmountCandidates(bill).filter { candidate -> compatibleRefund(candidate,bill) &&
            (refundIdentityMatches(candidate,bill) ||
                merchant!=null && merchant==MerchantNames.key(candidate.bill.merchant) &&
                    kotlin.math.abs(candidate.bill.occurredAt-bill.occurredAt)<=120_000) }
    }

    fun refundCandidates(pendingId:Long):List<LedgerRecord> {
        val pending=get(pendingId) ?: return emptyList()
        if(pending.state!=RecordState.REVIEW || !validRefundEvidence(pending.bill))return emptyList()
        return matchingRefundCandidates(pending.capture,pending.bill).filter { it.id!=pendingId }
    }

    @Synchronized internal fun screenshotRefundTargets(capture: Capture, bill: ParsedBill): List<LedgerRecord> =
        matchingRefundCandidates(capture, bill)

    @Synchronized internal fun confirmScreenshotRefund(capture: Capture, bill: ParsedBill, target: Long,
        image: ByteArray?): Long {
        val db = writableDatabase
        db.beginTransaction()
        try {
            require(validRefundEvidence(bill)) { "退款证据不完整，请重新识别" }
            require(paymentProvider(capture)?.let { it == bill.refund?.provider } != false) { "退款平台与截图来源冲突，请重新识别" }
            val original = requireNotNull(matchingRefundCandidates(capture, bill).find { it.id == target }) {
                "原账单已变更或与退款不匹配，请重新选择"
            }
            val conflict = refundConflict(original, bill)
            require(conflict == null) { conflict ?: "退款状态冲突" }
            val result = applyRefund(db, original, capture, bill, image)
            db.setTransactionSuccessful()
            return result.record.id
        } finally { db.endTransaction() }
    }

    @Synchronized fun confirmRefund(pendingId:Long,targetId:Long):IngestResult.Saved {
        val db=writableDatabase
        db.beginTransaction()
        try {
            val pending=requireNotNull(get(pendingId)) { "待确认退款已不存在" }
            require(pending.state==RecordState.REVIEW && validRefundEvidence(pending.bill)) { "退款证据不完整，请重新识别" }
            require(paymentProvider(pending.capture)?.let { it==pending.bill.refund?.provider }!=false) { "退款平台与截图来源冲突，请重新识别" }
            require(refundCandidates(pendingId).any { it.id==targetId }) { "原账单已变更或与退款不匹配，请重新选择" }
            val original=requireNotNull(get(targetId))
            val reason=refundConflict(original,pending.bill)
            require(reason==null) { reason ?: "退款状态冲突" }
            val result=applyRefund(db,original,pending.capture,pending.bill,screenshot(pendingId))
            delete(pendingId)
            db.setTransactionSuccessful()
            return result
        } finally { db.endTransaction() }
    }

    private fun ingestRefund(db:SQLiteDatabase,capture:Capture,bill:ParsedBill,image:ByteArray?,requireReview:Boolean,merchantIcon:ByteArray?=null,bookUid:String?=null):IngestResult {
        val refund=requireNotNull(bill.refund)
        val exact=if(!bill.transactionId.isNullOrBlank())postedRefundIdentityCandidates(bill).filter {
            compatibleRefund(it,bill) && refundIdentityMatches(it,bill)
        } else emptyList()
        val target=exact.singleOrNull() ?: if(exact.isEmpty())uniqueAutomaticPayment(capture,bill) else null
        val conflict=target?.let { refundConflict(it,bill) }
        val providerConflict=paymentProvider(capture)?.let { it!=refund.provider }==true
        if(!requireReview && bill.reliable && validRefundEvidence(bill) && !providerConflict && target!=null && conflict==null) {
            val original=if(isAutomaticPayment(target))completePaymentIdentity(db,target,bill) else target
            val result=applyRefund(db,original,capture,bill,image)
            if(MerchantNames.key(original.bill.merchant)==MerchantNames.key(bill.merchant))
                linkMerchantIcon(db,original.id,original.bill.merchant,merchantIcon)
            return result
        }
        val candidates=matchingRefundCandidates(capture,bill)
        val identityConflict=!bill.transactionId.isNullOrBlank() && postedRefundIdentityCandidates(bill).any {
            it.state==RecordState.POSTED && refundIdentityMatches(it,bill)
        }
        if(!requireReview && canCreateNetRefund(capture,bill))
            return insertNetRefund(db,capture,bill,image,merchantIcon,bookUid)
        val reason=when {
            !validRefundEvidence(bill) -> "退款金额或口径不完整，请重新识别成功退款详情"
            providerConflict -> "退款平台与截图来源冲突，请重新识别"
            conflict!=null -> conflict
            !bill.reliable && bill.reason.isNotBlank() -> bill.reason
            candidates.isNotEmpty() -> "发现可能对应的原支出，请核对后更新"
            identityConflict -> "原交易单号对应的金额或状态冲突，请重新核对"
            refund.mode=="single" -> "只有单次退款信息，暂无法确定最终支出，请打开完整付款详情重新识别"
            else -> "付款与退款信息不完整，请打开完整付款详情重新识别"
        }
        val pending=LedgerRecord(capture=capture,bill=bill.copy(reason=reason),state=RecordState.REVIEW,reason=reason,bookUid=bookUid)
        val id=db.insertOrThrow("records",null,values(pending))
        persistIdentities(db,id,identities(pending))
        image?.let {
            screenshots.put(imageOwner(id),it,capture.receivedAt,"HISTORY")
            db.insertOrThrow("capture_images",null,ContentValues().apply { put("record_id",id) })
        }
        insertHistory(db,id,RecordCaptureHistory(1,capture.receivedAt,"refund_pending",bill.amountCents,refund.refundedCents,capture.text,image!=null,
            refund.mode,refund.refundId,refund.refundedCents))
        return IngestResult.Saved(requireNotNull(get(id)))
    }

    private fun canCreateNetRefund(capture:Capture,bill:ParsedBill):Boolean {
        val refund=bill.refund ?: return false
        return bill.reliable && bill.timeExplicit && !bill.transactionId.isNullOrBlank() && refund.refundedCents>0 && validRefundSummary(bill) &&
            paymentProvider(capture)?.let { it==refund.provider }!=false && matchingRefundCandidates(capture,bill).isEmpty() &&
            postedRefundIdentityCandidates(bill).none { it.state==RecordState.POSTED && refundIdentityMatches(it,bill) }
    }

    private fun insertNetRefund(db:SQLiteDatabase,capture:Capture,bill:ParsedBill,image:ByteArray?,merchantIcon:ByteArray?,bookUid:String?=null):IngestResult.Saved {
        val refund=requireNotNull(bill.refund)
        require(refund.mode=="cumulative" && validRefundSummary(bill))
        val record=LedgerRecord(capture=capture,bill=bill.copy(reason=""),state=RecordState.POSTED,reason="",bookUid=bookUid)
        val id=db.insertOrThrow("records",null,values(record))
        persistIdentities(db,id,identities(record))
        try {
            image?.let {
                screenshots.put(imageOwner(id),it,capture.receivedAt,"HISTORY")
                db.insertOrThrow("capture_images",null,ContentValues().apply { put("record_id",id) })
            }
            insertHistory(db,id,RecordCaptureHistory(1,capture.receivedAt,
                if(refund.refundedCents==refund.originalAmountCents)"full_refund" else "partial_refund",
                bill.amountCents,refund.refundedCents,capture.text,image!=null,"cumulative",null,refund.refundedCents))
            linkMerchantIcon(db,id,bill.merchant,merchantIcon)
            return IngestResult.Saved(requireNotNull(get(id)))
        } catch(error:Throwable) { screenshots.release(imageOwner(id));throw error }
    }

    /** Repair old staged refunds only where the same current ingestion checks can settle them. */
    @Synchronized fun reconcilePendingRefunds():Map<Long,Long> {
        val resolved=mutableMapOf<Long,Long>()
        for(pending in query("state='REVIEW' AND refund_provider IS NOT NULL AND reliable=1 AND time_explicit=1",null).filter { it.bill.refund!=null && it.bill.reliable && it.bill.timeExplicit &&
            !it.bill.transactionId.isNullOrBlank() && validRefundEvidence(it.bill) }) {
            val db=writableDatabase
            db.beginTransaction()
            try {
                val target=postedRefundIdentityCandidates(pending.bill).filter { compatibleRefund(it,pending.bill) && refundIdentityMatches(it,pending.bill) }.singleOrNull()
                    ?: uniqueAutomaticPayment(pending.capture,pending.bill)
                if(target!=null && refundConflict(target,pending.bill)==null && paymentProvider(pending.capture)==pending.bill.refund!!.provider) {
                    val original=if(isAutomaticPayment(target))completePaymentIdentity(db,target,pending.bill) else target
                    applyRefund(db,original,pending.capture,pending.bill,screenshot(pending.id))
                    delete(pending.id);resolved[pending.id]=original.id
                } else if(canCreateNetRefund(pending.capture,pending.bill)) {
                    val settled=pending.copy(state=RecordState.POSTED,reason="",bill=pending.bill.copy(reason=""))
                    check(db.update("records",values(settled),"id=?",arrayOf(pending.id.toString()))==1)
                    db.update("capture_history",ContentValues().apply {
                        put("kind",if(pending.bill.amountCents==0L)"full_refund" else "partial_refund")
                    },"record_id=? AND sequence=1 AND kind='refund_pending'",arrayOf(pending.id.toString()))
                    resolved[pending.id]=pending.id
                }
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
        }
        return resolved
    }

    private fun refundConflict(original:LedgerRecord,bill:ParsedBill):String? {
        val refund=requireNotNull(bill.refund)
        if(!validRefundEvidence(bill))return "退款证据不完整，请重新识别"
        val history=captureHistory(original.id).filter { it.kind in setOf("partial_refund","full_refund") }
        if(history.any { it.refundMode!=refund.mode })return "累计退款与单次退款口径不同，请核对原账单"
        if(original.bill.refund!=null && history.isEmpty())return "原账单缺少退款明细，暂不能叠加退款"
        if(refund.mode=="single") {
            val prior=history.find { it.refundId==refund.refundId }
            if(prior!=null && prior.refundAmountCents!=refund.refundedCents)return "相同退款单号的金额冲突，请重新核对"
            val current=original.bill.refund?.refundedCents ?: 0
            if(prior==null && refund.refundedCents>refund.originalAmountCents-current)return "累计退款超过原付款金额，请核对退款明细"
        }
        return null
    }

    private fun applyRefund(db:SQLiteDatabase,original:LedgerRecord,capture:Capture,bill:ParsedBill,image:ByteArray?):IngestResult.Saved {
        val incoming=requireNotNull(bill.refund)
        val current=original.bill.refund?.refundedCents ?: 0L
        val history=if(incoming.mode=="single")captureHistory(original.id) else null
        val prior=history?.any { it.refundId==incoming.refundId && it.kind!="payment" }==true
        val total=if(incoming.mode=="single")if(prior)current else current+incoming.refundedCents else maxOf(current,incoming.refundedCents)
        if(total==current && original.bill.refund!=null) {
            // Another view of the same successful refund may add evidence, but an older
            // cumulative page must not replace the more recent financial state.
            val supplemented=(incoming.mode=="single" || incoming.refundedCents==current) &&
                appendPaymentScreenshot(db,original,capture,image,"refund_supplement")
            return IngestResult.Saved(original,supplemented=supplemented)
        }
        val entries=history ?: captureHistory(original.id)
        if(entries.isEmpty())insertHistory(db,original.id,RecordCaptureHistory(1,original.capture.receivedAt,
            "payment",original.bill.amountCents,0,original.capture.text,screenshots.contains(imageOwner(original.id))))
        val sequence=(entries.maxOfOrNull { it.sequence } ?: 1)+1
        // Save bytes before changing financial data; failure leaves the original amount intact.
        image?.let { screenshots.put(historyOwner(original.id,sequence),it,capture.receivedAt,"HISTORY") }
        try {
            val summary=incoming.copy(refundedCents=total,mode="cumulative",refundId=null)
            val updated=original.copy(bill=original.bill.copy(amountCents=incoming.originalAmountCents-total,refund=summary,
                transactionId=original.bill.transactionId ?: bill.transactionId))
            check(db.update("records",values(updated),"id=?",arrayOf(original.id.toString()))==1)
            persistIdentities(db,original.id,identities(updated))
            insertHistory(db,original.id,RecordCaptureHistory(sequence,capture.receivedAt,if(total==incoming.originalAmountCents)"full_refund" else "partial_refund",
                updated.bill.amountCents,total,capture.text,image!=null,incoming.mode,incoming.refundId,incoming.refundedCents))
            return IngestResult.Saved(requireNotNull(get(original.id)),updated=true)
        } catch(error:Throwable) {
            // The ledger transaction will roll back; release its uncommitted external image reference too.
            if(image!=null)screenshots.release(historyOwner(original.id,sequence))
            throw error
        }
    }

    fun posted(start: Long, end: Long): List<LedgerRecord> = query(
        "state = ? AND occurred_at >= ? AND occurred_at < ?",
        arrayOf(RecordState.POSTED.name, start.toString(), end.toString()))

    fun pending(): List<LedgerRecord> = query("state = ?", arrayOf(RecordState.REVIEW.name))
    fun all(): List<LedgerRecord> = query(null, null)
    internal fun activeRecordIdsByUid():Map<String,Long> = readableDatabase.rawQuery(
        "SELECT uid,id FROM records r WHERE NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)",null
    ).use { c->buildMap { while(c.moveToNext())put(c.getString(0),c.getLong(1)) } }
    fun screenshotIds(availableOwners: Set<String> = screenshots.availableOwners(),recordIds:Set<Long>?=null): Set<Long> =
        readableDatabase.rawQuery("SELECT record_id FROM capture_images"+idFilter(recordIds),null)
            .use { cursor -> buildSet { while (cursor.moveToNext()) { val id=cursor.getLong(0); if(imageOwner(id) in availableOwners)add(id) } } }

    fun merchantIconKeys(recordIds:Set<Long>?=null): Map<Long, String> {
        if(recordIds?.isEmpty()==true)return emptyMap()
        return readableDatabase.rawQuery("SELECT l.record_id, l.merchant_key FROM merchant_icons l " +
            "JOIN merchant_icon_assets a ON l.merchant_key = a.merchant_key"+idFilter(recordIds,"l.record_id"), null)
            .use { cursor -> buildMap { while (cursor.moveToNext()) put(cursor.getLong(0), cursor.getString(1)) } }
    }

    fun merchantIconIds(): Set<Long> = merchantIconKeys().keys

    fun merchantIconRevisions(recordIds:Set<Long>?=null):Map<String,Int> = readableDatabase.rawQuery(
        if(recordIds==null)"SELECT merchant_key,image FROM merchant_icon_assets"
        else "SELECT DISTINCT a.merchant_key,a.image FROM merchant_icon_assets a JOIN merchant_icons l ON l.merchant_key=a.merchant_key"+idFilter(recordIds,"l.record_id"),null).use { cursor ->
        buildMap { while(cursor.moveToNext())put(cursor.getString(0),cursor.getBlob(1).contentHashCode()) }
    }

    fun merchantIconAsset(key: String): ByteArray? = readableDatabase.query("merchant_icon_assets", arrayOf("image"),
        "merchant_key = ?", arrayOf(key), null, null, null).use { if (it.moveToFirst()) it.getBlob(0) else null }

    fun merchantIcon(id: Long): ByteArray? = readableDatabase.rawQuery("SELECT a.image FROM merchant_icons l " +
        "JOIN merchant_icon_assets a ON l.merchant_key = a.merchant_key WHERE l.record_id = ?",
        arrayOf(id.toString())).use { cursor -> if (cursor.moveToFirst()) cursor.getBlob(0) else null }

    /** Restored artwork must not replace an icon already learned from a local bill. */
    @Synchronized fun restoreMerchantIcon(id:Long,image:ByteArray) {
        val record=requireNotNull(get(id)) { "账单已不存在" }
        require(image.isNotEmpty() && image.size<=5*1024*1024)
        val key=MerchantNames.key(record.bill.merchant) ?: return
        writableDatabase.insertWithOnConflict("merchant_icon_assets",null,ContentValues().apply {
            put("merchant_key",key);put("image",image)
        },SQLiteDatabase.CONFLICT_IGNORE)
    }

    @Synchronized fun attachScreenshot(id:Long,image:ByteArray) {
        require(image.isNotEmpty()&&image.size<=5*1024*1024)
        require(get(id)!=null)
        screenshots.put(imageOwner(id),image,System.currentTimeMillis(),"HISTORY")
        writableDatabase.insertWithOnConflict("capture_images",null,ContentValues().apply { put("record_id",id) },SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun screenshot(id: Long): ByteArray? {
        readableDatabase // Finish a legacy migration before consulting the shared store.
        return screenshots.image(imageOwner(id))
    }

    @Synchronized fun delete(id: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val previousKey = iconKey(db, id)
            val deletedUid = db.query("records", arrayOf("uid"), "id = ?", arrayOf(id.toString()), null, null, null)
                .use { if (it.moveToFirst()) it.getString(0) else null }
            if (!deletedUid.isNullOrBlank()) {
                LedgerInstallments.ensureTables(db)
                db.delete("installment_plans", "record_uid = ?", arrayOf(deletedUid))
            }
            db.delete("record_deletions","record_id=?",arrayOf(id.toString()))
            db.delete("record_identities","record_id=?",arrayOf(id.toString()))
            db.delete("merchant_icons", "record_id = ?", arrayOf(id.toString()))
            db.delete("capture_images", "record_id = ?", arrayOf(id.toString()))
            captureHistory(id).forEach { screenshots.release(historyOwner(id,it.sequence)) }
            db.delete("capture_history", "record_id = ?", arrayOf(id.toString()))
            db.delete("records", "id = ?", arrayOf(id.toString()))
            screenshots.release(imageOwner(id))
            pruneIcon(db, previousKey)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    /** The deletion deadline is durable: process death cannot resurrect a removed bill. */
    @Synchronized fun softDelete(id:Long,now:Long=System.currentTimeMillis()):Boolean {
        val target=get(id)?:return false
        val deleted=synchronized(screenshots) {
            val inserted=writableDatabase.insertWithOnConflict("record_deletions",null,ContentValues().apply {
                put("record_id",id);put("expires_at",now+UNDO_WINDOW_MS)
            },SQLiteDatabase.CONFLICT_IGNORE)!=-1L
            if(inserted)markDeletedMedia(id,"UNDO")
            inserted
        }
        if(deleted && target.bill.direction==Direction.EXPENSE) {
            appContext?.let { ctx -> runCatching { BudgetAlertNotifier.reconcileBook(ctx, this, target.bookUid) } }
        }
        return deleted
    }

    private fun markDeletedMedia(id:Long,state:String) {
        screenshots.state(imageOwner(id),state)
        captureHistory(id).forEach { screenshots.state(historyOwner(id,it.sequence),state) }
    }

    @Synchronized fun undoDelete(id:Long,now:Long=System.currentTimeMillis()):Boolean {
        val restored=writableDatabase.delete("record_deletions","record_id=? AND expires_at>?",arrayOf(id.toString(),now.toString()))==1
        if(restored)markDeletedMedia(id,"HISTORY")
        return restored
    }

    fun pendingDeletion(now:Long=System.currentTimeMillis()):DeletedRecord? = readableDatabase.rawQuery(
        "SELECT record_id,expires_at FROM record_deletions WHERE expires_at>? ORDER BY expires_at DESC,record_id DESC LIMIT 1",arrayOf(now.toString())
    ).use { c-> if(c.moveToFirst())DeletedRecord(c.getLong(0),c.getLong(1)) else null }

    @Synchronized fun purgeExpiredDeletes(now:Long=System.currentTimeMillis()):List<Long> {
        val ids=readableDatabase.rawQuery("SELECT record_id FROM record_deletions WHERE expires_at<=?",arrayOf(now.toString()))
            .use { c->buildList { while(c.moveToNext())add(c.getLong(0)) } }
        ids.forEach(::delete)
        return ids
    }

    companion object {
        const val UNDO_WINDOW_MS = 6_000L
        const val MAX_BATCH_MOVE_RECORDS = 200
        private val SPLIT_MEMBER_PATTERN = Regex("^[A-Za-z0-9_]{1,32}$")

        fun normalizeSplitMembers(raw: List<String>): List<String> =
            raw.map { it.trim() }
                .filter { SPLIT_MEMBER_PATTERN.matches(it) }
                .distinct()
                .take(10)

        internal data class BatchMovePlan(
            val targetBookUid: String?,
            val recordIdsToUpdate: List<Long>,
        )

        internal fun planBatchBookMove(
            requestedIds: List<Long>,
            targetBookUid: String?,
            existingBookByRecordId: Map<Long, String?>,
            validCustomBookUids: Set<String>,
        ): BatchMovePlan {
            val cleanIds = requestedIds.filter { it > 0L }.distinct()
            require(cleanIds.isNotEmpty()) { "请至少选择一笔账单" }
            require(cleanIds.size <= MAX_BATCH_MOVE_RECORDS) {
                "单次最多批量迁移 $MAX_BATCH_MOVE_RECORDS 笔账单"
            }
            val cleanTarget = targetBookUid?.trim()?.takeIf(String::isNotEmpty)?.lowercase()
            if (cleanTarget != null) {
                require(cleanTarget in validCustomBookUids) { "目标账本不存在" }
            }
            require(cleanIds.all { it in existingBookByRecordId }) {
                "部分账单不存在或已删除，请刷新后重试"
            }
            val updates = cleanIds.filter { id ->
                val current = existingBookByRecordId[id]?.trim()?.takeIf(String::isNotEmpty)?.lowercase()
                current != cleanTarget
            }
            return BatchMovePlan(cleanTarget, updates)
        }
    }

    fun accounts(): List<LedgerAccount> = readableDatabase.query("accounts", null, null, null,
        null, null, "id ASC").use { cursor -> buildList { while (cursor.moveToNext()) add(readAccount(cursor)) } }

    fun getAccount(id: Long): LedgerAccount? = readableDatabase.query("accounts", null, "id = ?",
        arrayOf(id.toString()), null, null, null).use { if (it.moveToFirst()) readAccount(it) else null }

    @Synchronized
    fun saveAccount(rawAccount: LedgerAccount, recordedAt: Long = System.currentTimeMillis()): LedgerAccount {
        val account = if (rawAccount.type == AccountType.LIABILITY && rawAccount.bucket != AccountBucket.DEBT) {
            rawAccount.copy(bucket = AccountBucket.DEBT)
        } else {
            rawAccount
        }
        account.validate()
        val db = writableDatabase
        db.beginTransaction()
        try {
            if (account.id == 0L) {
                val saved = account.copy(id = db.insertOrThrow("accounts", null, accountValues(account)))
                insertSnapshot(db, AccountSnapshot.created(saved, recordedAt))
                db.setTransactionSuccessful()
                return saved
            }
            val old = db.query("accounts", null, "id = ? AND uid = ?",
                arrayOf(account.id.toString(), account.uid), null, null, null).use {
                if (it.moveToFirst()) readAccount(it) else null
            } ?: error("账户已不存在")
            if (!hasAccountSnapshot(db, old.uid)) {
                insertSnapshot(db, AccountSnapshot.created(old, maxOf(1L, recordedAt - 1L)))
            }
            check(db.update("accounts", accountValues(account), "id = ? AND uid = ?",
                arrayOf(account.id.toString(), account.uid)) == 1) { "账户已不存在" }
            if (AssetHistoryCalculator.shouldRecordAccountEdit(old, account)) {
                insertSnapshot(db, AccountSnapshot.updated(old, account, recordedAt))
            }
            db.setTransactionSuccessful()
            return account
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun updateAccountBalance(
        id: Long,
        uid: String,
        expectedCents: Long,
        amountCents: Long,
        description: String? = null,
        recordedAt: Long = System.currentTimeMillis(),
    ): Boolean {
        require(amountCents in 0..Money.MAX_CENTS) { "账户余额无效" }
        val db = writableDatabase
        db.beginTransaction()
        try {
            val old = db.query("accounts", null, "id = ? AND uid = ?",
                arrayOf(id.toString(), uid), null, null, null).use {
                if (it.moveToFirst()) readAccount(it) else null
            } ?: throw IllegalArgumentException("账户已不存在，请重新打开")
            if (old.amountCents != expectedCents) {
                throw AccountBalanceConflictException(old.id, old.name, old.amountCents, "余额已变化，请核对差额后再确认")
            }
            val nextDesc = (description ?: old.description).trim()
            require(nextDesc.length <= 80) { "账户说明最多 80 个字符" }
            if (amountCents == old.amountCents && nextDesc == old.description) {
                db.setTransactionSuccessful()
                return false
            }
            if (!hasAccountSnapshot(db, old.uid)) {
                insertSnapshot(db, AccountSnapshot.created(old, maxOf(1L, recordedAt - 1L)))
            }
            val updated = old.copy(amountCents = amountCents, description = nextDesc)
            updated.validate()
            check(db.update("accounts", accountValues(updated), "id = ? AND uid = ?",
                arrayOf(id.toString(), uid)) == 1) { "账户已不存在" }
            insertSnapshot(db, AccountSnapshot.updated(old, updated, recordedAt))
            db.setTransactionSuccessful()
            return true
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun commitAccountCheckup(
        items: List<AccountCheckupItem>,
        batchUid: String = UUID.randomUUID().toString(),
        recordedAt: Long = System.currentTimeMillis(),
    ): AccountCheckupSummary {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val current = db.query("accounts", null, null, null, null, null, "id ASC").use { cursor ->
                buildList { while (cursor.moveToNext()) add(readAccount(cursor)) }
            }
            val existingSnapshotUids = snapshotAccountUids(db)
            val plan = AssetHistoryCalculator.prepareCheckup(current, existingSnapshotUids, items, batchUid, recordedAt)
            plan.baselineSnapshots.forEach { insertSnapshot(db, it) }
            plan.updatedAccounts.forEach { updated ->
                check(db.update("accounts", accountValues(updated), "id = ? AND uid = ?",
                    arrayOf(updated.id.toString(), updated.uid)) == 1) { "账户已不存在" }
            }
            plan.checkupSnapshots.forEach { insertSnapshot(db, it) }
            db.setTransactionSuccessful()
            return plan.summary
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    internal fun addImportedAccounts(
        accounts: List<LedgerAccount>,
        recordedAt: Long = System.currentTimeMillis(),
    ): List<Long> {
        require(accounts.isNotEmpty() && accounts.all { it.id == 0L })
        val batchUid = UUID.randomUUID().toString()
        val db = writableDatabase
        db.beginTransaction()
        try {
            val ids = accounts.map { account ->
                account.validate()
                val saved = account.copy(id = db.insertOrThrow("accounts", null, accountValues(account)))
                insertSnapshot(db, AccountSnapshot.imported(saved, batchUid, recordedAt))
                saved.id
            }
            db.setTransactionSuccessful()
            return ids
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun deleteAccount(id: Long, recordedAt: Long = System.currentTimeMillis()) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val old = db.query("accounts", null, "id = ?",
                arrayOf(id.toString()), null, null, null).use {
                if (it.moveToFirst()) readAccount(it) else null
            }
            if (old != null) {
                LedgerInstallments.ensureTables(db)
                db.delete("credit_card_cycles", "account_uid = ?", arrayOf(old.uid))
                if (!hasAccountSnapshot(db, old.uid)) {
                    insertSnapshot(db, AccountSnapshot.created(old, maxOf(1L, recordedAt - 1L)))
                }
                insertSnapshot(db, AccountSnapshot.deleted(old, recordedAt))
                db.delete("accounts", "id = ?", arrayOf(id.toString()))
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    /** Cloud sync applies remote account state directly because snapshots sync as their own immutable items. */
    @Synchronized
    internal fun applySyncedAccount(account: LedgerAccount) {
        account.validate()
        val db = writableDatabase
        val existingId = db.rawQuery("SELECT id FROM accounts WHERE uid = ?", arrayOf(account.uid)).use {
            if (it.moveToFirst()) it.getLong(0) else null
        }
        if (existingId == null) {
            db.insertOrThrow("accounts", null, accountValues(account.copy(id = 0)))
        } else {
            check(db.update("accounts", accountValues(account.copy(id = existingId)), "id = ? AND uid = ?",
                arrayOf(existingId.toString(), account.uid)) == 1) { "账户已不存在" }
        }
    }

    @Synchronized
    internal fun applySyncedAccountDeletion(uid: String) {
        writableDatabase.delete("accounts", "uid = ?", arrayOf(uid))
    }

    @Synchronized
    internal fun ensureAccountBaselines(recordedAt: Long = System.currentTimeMillis()) {
        ensureAccountBaselines(writableDatabase, recordedAt)
    }

    private fun ensureAccountBaselines(db: SQLiteDatabase, recordedAt: Long) {
        val current = db.query("accounts", null, null, null, null, null, "id ASC").use { cursor ->
            buildList { while (cursor.moveToNext()) add(readAccount(cursor)) }
        }
        if (current.isEmpty()) return
        val existingUids = snapshotAccountUids(db)
        AssetHistoryCalculator.ensureBaselineSnapshots(current, existingUids, recordedAt).forEach {
            insertSnapshot(db, it)
        }
    }

    private fun hasAccountSnapshot(db: SQLiteDatabase, accountUid: String): Boolean =
        db.rawQuery("SELECT 1 FROM account_snapshots WHERE account_uid = ? LIMIT 1", arrayOf(accountUid)).use {
            it.moveToFirst()
        }

    private fun snapshotAccountUids(db: SQLiteDatabase): Set<String> =
        db.rawQuery("SELECT DISTINCT account_uid FROM account_snapshots", null).use { cursor ->
            buildSet { while (cursor.moveToNext()) add(cursor.getString(0)) }
        }

    private fun insertSnapshot(db: SQLiteDatabase, snapshot: AccountSnapshot): Long {
        snapshot.validate()
        return db.insertOrThrow("account_snapshots", null, snapshotValues(snapshot))
    }

    fun accountSnapshots(): List<AccountSnapshot> = readableDatabase.query(
        "account_snapshots", null, null, null, null, null, "recorded_at ASC, id ASC"
    ).use { cursor -> buildList { while (cursor.moveToNext()) add(readSnapshot(cursor)) } }

    fun accountSnapshotsFor(accountUid: String, limit: Int = 100, offset: Int = 0): Pair<List<AccountSnapshot>, Boolean> {
        require(AccountSnapshot.isValidUuid(accountUid)) { "账户标识无效" }
        require(limit in 1..200 && offset >= 0) { "查询分页参数无效" }
        val rows = readableDatabase.query(
            "account_snapshots",
            null,
            "account_uid = ?",
            arrayOf(accountUid),
            null,
            null,
            "recorded_at DESC, id DESC",
            "$offset,${limit + 1}",
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(readSnapshot(cursor)) } }
        return rows.take(limit) to (rows.size > limit)
    }

    fun assetPulse(): AssetPulse = AssetHistoryCalculator.computePulse(accountSnapshots())

    fun assetHistory(range: String, nowMs: Long = System.currentTimeMillis()): AssetHistorySeries =
        AssetHistoryCalculator.buildSeries(accountSnapshots(), range, nowMs)

    fun netWorthAt(atMs: Long): AssetHistoryPoint =
        AssetHistoryCalculator.evaluateAt(accountSnapshots(), atMs)

    private fun sumPostedDirection(
        db: SQLiteDatabase,
        direction: Direction,
        startMs: Long,
        endExclusiveMs: Long,
        filterBook: Boolean = false,
        bookUid: String? = null,
    ): Pair<Long, Int> {
        val cleanBook = normalizeBookUid(bookUid)
        val bookSql = if (filterBook) " AND COALESCE(r.book_uid, '') = ?" else ""
        val args = buildList {
            add(direction.name)
            add(startMs.toString())
            add(endExclusiveMs.toString())
            if (filterBook) add(cleanBook.orEmpty())
        }.toTypedArray()
        return db.rawQuery(
            """SELECT COALESCE(SUM(amount), 0), COUNT(*) FROM records r
               WHERE r.state = 'POSTED' AND r.direction = ? AND r.amount > 0
                 AND r.occurred_at >= ? AND r.occurred_at < ?$bookSql
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            args,
        ).use { cursor ->
            if (cursor.moveToFirst()) cursor.getLong(0) to cursor.getInt(1) else 0L to 0
        }
    }

    fun assetRunway(
        nowMs: Long = System.currentTimeMillis(),
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): AssetRunway {
        val db = readableDatabase
        val allAccounts = accounts()
        val earmarks = LedgerWishes(this).earmarks(db)
        val today = java.time.Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val currentYm = java.time.YearMonth.from(today)
        fun monthExpense(ym: java.time.YearMonth): Long {
            val start = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
            val end = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
            return sumPostedDirection(db, Direction.EXPENSE, start, end).first
        }
        val past3 = listOf(
            monthExpense(currentYm.minusMonths(3)),
            monthExpense(currentYm.minusMonths(2)),
            monthExpense(currentYm.minusMonths(1)),
        )
        val currentExp = monthExpense(currentYm)
        val currentBudget = LedgerPlans(this, bookUid = null).budgetAmountForMonth(currentYm.toString(), db)
        return CfoGrowthCalculator.computeRunway(
            accounts = allAccounts,
            earmarks = earmarks,
            past3MonthlyExpensesCents = past3,
            currentMonthExpenseCents = currentExp,
            currentMonthBudgetCents = currentBudget,
            dayOfMonth = today.dayOfMonth,
        )
    }

    fun monthlyFinancialReview(
        month: String,
        nowMs: Long = System.currentTimeMillis(),
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
        bookUid: String? = activeBookUid(),
    ): MonthlyFinancialReview {
        require(Regex("(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])").matches(month)) { "请选择有效月份" }
        val cleanBook = normalizeBookUid(bookUid)
        val db = readableDatabase
        val ym = java.time.YearMonth.parse(month)
        val startMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val endMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val prevStartMs = ym.minusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()

        val (incomeCents, incomeCount) = sumPostedDirection(db, Direction.INCOME, startMs, endMs, filterBook = true, bookUid = cleanBook)
        val (expenseCents, expenseCount) = sumPostedDirection(db, Direction.EXPENSE, startMs, endMs, filterBook = true, bookUid = cleanBook)
        val (prevExpenseCents, _) = sumPostedDirection(db, Direction.EXPENSE, prevStartMs, startMs, filterBook = true, bookUid = cleanBook)
        val budgetCents = LedgerPlans(this, cleanBook).budgetAmountForMonth(month, db)

        val rawCategories = db.rawQuery(
            """SELECT r.category, COALESCE(SUM(r.amount), 0) AS total, COUNT(*) AS cnt FROM records r
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE' AND r.amount > 0
                 AND r.occurred_at >= ? AND r.occurred_at < ?
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               GROUP BY r.category
               ORDER BY total DESC, cnt DESC, r.category ASC""",
            arrayOf(startMs.toString(), endMs.toString(), cleanBook.orEmpty()),
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    add(Triple(cursor.getString(0), cursor.getLong(1), cursor.getInt(2)))
                }
            }
        }

        val snapshots = accountSnapshots()
        val runway = assetRunway(nowMs, zone)
        val (zeroSpendDays, elapsedDays) = zeroSpendStats(month, cleanBook, nowMs, zone)
        val merchantTopObj = merchantRanking(month, Direction.EXPENSE, "amount", 1, cleanBook, nowMs, zone)
            .optJSONArray("items")
            ?.optJSONObject(0)
            ?.let { top ->
                MerchantRankItem(
                    merchantName = top.getString("merchantName"),
                    category = top.getString("category"),
                    amountCents = top.getLong("amountCents"),
                    count = top.getInt("count"),
                    avgCents = top.getLong("avgCents"),
                    sharePct = top.getDouble("sharePct"),
                    isLatteFactor = top.optBoolean("isLatteFactor", false),
                )
            }
        return CfoGrowthCalculator.computeMonthlyReview(
            month = month,
            incomeCents = incomeCents,
            expenseCents = expenseCents,
            incomeCount = incomeCount,
            expenseCount = expenseCount,
            prevMonthExpenseCents = prevExpenseCents,
            budgetCents = budgetCents,
            rawCategories = rawCategories,
            snapshots = snapshots,
            runway = runway,
            nowMs = nowMs,
            zone = zone,
            zeroSpendDays = zeroSpendDays,
            elapsedDays = elapsedDays,
            topMerchant = merchantTopObj,
        )
    }

    fun annualFinancialReview(
        year: Int,
        nowMs: Long = System.currentTimeMillis(),
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
        bookUid: String? = activeBookUid(),
    ): AnnualFinancialReview {
        require(year in 2000..2100) { "请选择有效年份" }
        val cleanBook = normalizeBookUid(bookUid)
        val db = readableDatabase
        val startMs = java.time.YearMonth.of(year, 1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val endMs = java.time.YearMonth.of(year + 1, 1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val prevStartMs = java.time.YearMonth.of(year - 1, 1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()

        val monthExpenses = LongArray(12)
        val monthIncomes = LongArray(12)
        var incomeCents = 0L
        var expenseCents = 0L
        var incomeCount = 0
        var expenseCount = 0

        db.rawQuery(
            """SELECT r.direction, r.amount, r.occurred_at FROM records r
               WHERE r.state = 'POSTED' AND r.amount > 0
                 AND r.occurred_at >= ? AND r.occurred_at < ?
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            arrayOf(startMs.toString(), endMs.toString(), cleanBook.orEmpty()),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val dir = cursor.getString(0)
                val amt = cursor.getLong(1)
                val occurredAt = cursor.getLong(2)
                val monthIdx = java.time.Instant.ofEpochMilli(occurredAt).atZone(zone).monthValue - 1
                if (dir == Direction.INCOME.name) {
                    incomeCents = Math.addExact(incomeCents, amt)
                    incomeCount++
                    monthIncomes[monthIdx] = Math.addExact(monthIncomes[monthIdx], amt)
                } else if (dir == Direction.EXPENSE.name) {
                    expenseCents = Math.addExact(expenseCents, amt)
                    expenseCount++
                    monthExpenses[monthIdx] = Math.addExact(monthExpenses[monthIdx], amt)
                }
            }
        }

        val (prevYearExpenseCents, _) = sumPostedDirection(db, Direction.EXPENSE, prevStartMs, startMs, filterBook = true, bookUid = cleanBook)
        val rawCategories = db.rawQuery(
            """SELECT r.category, COALESCE(SUM(r.amount), 0) AS total, COUNT(*) AS cnt FROM records r
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE' AND r.amount > 0
                 AND r.occurred_at >= ? AND r.occurred_at < ?
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               GROUP BY r.category
               ORDER BY total DESC, cnt DESC, r.category ASC""",
            arrayOf(startMs.toString(), endMs.toString(), cleanBook.orEmpty()),
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    add(Triple(cursor.getString(0), cursor.getLong(1), cursor.getInt(2)))
                }
            }
        }

        val monthlyPoints = (1..12).map { m ->
            AnnualMonthPoint(month = m, expenseCents = monthExpenses[m - 1], incomeCents = monthIncomes[m - 1])
        }
        val snapshots = accountSnapshots()
        val runway = assetRunway(nowMs, zone)
        return CfoGrowthCalculator.computeAnnualReview(
            year = year,
            monthlyPoints = monthlyPoints,
            incomeCents = incomeCents,
            expenseCents = expenseCents,
            incomeCount = incomeCount,
            expenseCount = expenseCount,
            prevYearExpenseCents = prevYearExpenseCents,
            rawCategories = rawCategories,
            snapshots = snapshots,
            runway = runway,
            nowMs = nowMs,
            zone = zone,
        )
    }

    fun autoCaptureStatsForRange(
        startMs: Long,
        endMs: Long,
        bookUid: String? = activeBookUid(),
        filterBook: Boolean = true,
    ): Pair<Int, Int> {
        val db = readableDatabase
        val cleanBook = normalizeBookUid(bookUid).orEmpty()
        val whereBook = if (filterBook) "AND COALESCE(r.book_uid, '') = ?" else ""
        val args = if (filterBook) {
            arrayOf(startMs.toString(), endMs.toString(), cleanBook)
        } else {
            arrayOf(startMs.toString(), endMs.toString())
        }
        return db.rawQuery(
            """SELECT
                 COALESCE(SUM(CASE WHEN (r.source = 'OCR' AND COALESCE(r.origin, '') LIKE 'payment_auto:%')
                   OR r.source IN ('SMS','NOTIFICATION') THEN 1 ELSE 0 END), 0),
                 COUNT(*)
               FROM records r
               WHERE r.state = 'POSTED'
                 AND r.occurred_at >= ? AND r.occurred_at < ?
                 $whereBook
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            args,
        ).use { cursor ->
            if (cursor.moveToFirst()) cursor.getInt(0) to cursor.getInt(1) else 0 to 0
        }
    }

    fun activeBookUid(): String? {
        val raw = normalizeBookUid(bookPrefs().getString(activeBookPrefKey(), null)) ?: return null
        return if (getBook(raw) != null) raw else null
    }

    @Synchronized
    fun setActiveBookUid(uid: String?): String? {
        val clean = normalizeBookUid(uid)
        if (clean != null) {
            requireNotNull(getBook(clean)) { "账本不存在" }
        }
        bookPrefs().edit().apply {
            if (clean == null) remove(activeBookPrefKey()) else putString(activeBookPrefKey(), clean)
        }.apply()
        appContext?.let { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(it) }
        return clean
    }

    fun books(includeDeleted: Boolean = false): List<LedgerBook> = readableDatabase.query(
        "ledger_books",
        null,
        if (includeDeleted) null else "deleted_at IS NULL",
        null,
        null,
        null,
        "sort_order ASC, created_at ASC, uid ASC",
    ).use { cursor -> buildList { while (cursor.moveToNext()) add(readBook(cursor)) } }

    fun getBook(uid: String, includeDeleted: Boolean = false): LedgerBook? {
        val clean = normalizeBookUid(uid) ?: return null
        val where = if (includeDeleted) "uid = ?" else "uid = ? AND deleted_at IS NULL"
        return readableDatabase.query(
            "ledger_books", null, where, arrayOf(clean), null, null, null,
        ).use { if (it.moveToFirst()) readBook(it) else null }
    }

    @Synchronized
    fun saveBook(rawBook: LedgerBook): LedgerBook {
        val normalized = rawBook.normalized().copy(deletedAt = null)
        normalized.validate()
        val db = writableDatabase
        db.beginTransaction()
        try {
            val existing = getBook(normalized.uid, includeDeleted = true)
            val duplicate = db.rawQuery(
                "SELECT 1 FROM ledger_books WHERE deleted_at IS NULL AND lower(name) = lower(?) AND uid <> ?",
                arrayOf(normalized.name, normalized.uid),
            ).use { it.moveToFirst() }
            require(!duplicate) { "已存在同名账本" }
            if (existing == null || existing.deletedAt != null) {
                val activeCount = db.rawQuery(
                    "SELECT COUNT(*) FROM ledger_books WHERE deleted_at IS NULL AND uid <> ?",
                    arrayOf(normalized.uid),
                ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
                require(activeCount < LedgerBook.MAX_CUSTOM_BOOKS) {
                    "自定义账本最多创建 ${LedgerBook.MAX_CUSTOM_BOOKS} 个"
                }
            }
            val saved = normalized.copy(createdAt = existing?.createdAt ?: normalized.createdAt, deletedAt = null)
            db.insertWithOnConflict("ledger_books", null, bookValues(saved), SQLiteDatabase.CONFLICT_REPLACE)
            db.setTransactionSuccessful()
            return saved
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun deleteBook(uid: String): Int = deleteBookInternal(uid)

    @Synchronized
    internal fun applySyncedBook(book: LedgerBook) {
        val normalized = book.normalized().copy(deletedAt = null)
        normalized.validate()
        writableDatabase.insertWithOnConflict("ledger_books", null, bookValues(normalized), SQLiteDatabase.CONFLICT_REPLACE)
    }

    @Synchronized
    internal fun applySyncedBookDeletion(uid: String) {
        deleteBookInternal(uid)
    }

    private fun deleteBookInternal(uid: String): Int {
        val clean = normalizeBookUid(uid) ?: return 0
        val db = writableDatabase
        db.beginTransaction()
        try {
            val moved = db.update("records", ContentValues().apply { putNull("book_uid") }, "book_uid = ?", arrayOf(clean))
            db.delete("book_monthly_budget_category_limits", "book_uid = ?", arrayOf(clean))
            db.delete("book_monthly_budgets", "book_uid = ?", arrayOf(clean))
            db.delete("shared_book_meta", "book_uid = ?", arrayOf(clean))
            db.delete("shared_sync_bases", "book_uid = ?", arrayOf(clean))
            db.delete("ledger_books", "uid = ?", arrayOf(clean))
            if (normalizeBookUid(bookPrefs().getString(activeBookPrefKey(), null)) == clean) {
                bookPrefs().edit().remove(activeBookPrefKey()).apply()
            }
            db.setTransactionSuccessful()
            return moved
        } finally {
            db.endTransaction()
        }
    }

    internal fun normalizeReimburseStatus(direction: Direction?, status: String?): String =
        if (direction == Direction.EXPENSE && status in setOf("NONE", "PENDING", "REIMBURSED")) {
            status ?: "NONE"
        } else {
            "NONE"
        }

    fun reimbursementSummary(
        bookUid: String? = null,
        filterByBook: Boolean = false,
        nowMs: Long = System.currentTimeMillis(),
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): ReimbursementSummary {
        val db = readableDatabase
        val cleanBook = normalizeBookUid(bookUid).orEmpty()
        val bookSql = if (filterByBook) " AND COALESCE(r.book_uid, '') = ?" else ""
        val bookNames = books(includeDeleted = true).associate { it.uid to it.name }

        val pendingArgs = if (filterByBook) arrayOf(cleanBook) else null
        var pendingAmount = 0L
        val items = db.rawQuery(
            """SELECT r.id, r.uid, r.merchant, r.category, r.amount, r.occurred_at, r.note,
                      r.book_uid, COALESCE(r.exclude_from_budget, 0)
               FROM records r
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE' AND r.amount > 0
                 AND COALESCE(r.reimburse_status, 'NONE') = 'PENDING'
                 $bookSql
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               ORDER BY r.occurred_at DESC, r.id DESC""",
            pendingArgs,
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val amt = cursor.getLong(4)
                    pendingAmount = Math.addExact(pendingAmount, amt)
                    val bUid = if (cursor.isNull(7)) null else normalizeBookUid(cursor.getString(7))
                    val bName = bUid?.let { bookNames[it] } ?: LedgerBook.DEFAULT_NAME
                    add(
                        ReimbursementPoolItem(
                            id = cursor.getLong(0),
                            uid = cursor.getString(1),
                            merchant = cursor.getString(2),
                            category = cursor.getString(3),
                            amountCents = amt,
                            occurredAt = cursor.getLong(5),
                            note = cursor.getString(6),
                            bookUid = bUid,
                            bookName = bName,
                            excludeFromBudget = cursor.getInt(8) == 1,
                        ),
                    )
                }
            }
        }

        val ym = java.time.YearMonth.from(java.time.Instant.ofEpochMilli(nowMs).atZone(zone))
        val monthStart = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val monthEnd = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val settledArgs = buildList {
            add(monthStart.toString())
            add(monthEnd.toString())
            if (filterByBook) add(cleanBook)
        }.toTypedArray()
        var settledCount = 0
        var settledAmount = 0L
        db.rawQuery(
            """SELECT COUNT(*), COALESCE(SUM(r.amount), 0)
               FROM records r
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE' AND r.amount > 0
                 AND COALESCE(r.reimburse_status, 'NONE') = 'REIMBURSED'
                 AND COALESCE(r.reimbursed_at, r.occurred_at) >= ?
                 AND COALESCE(r.reimbursed_at, r.occurred_at) < ?
                 $bookSql
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            settledArgs,
        ).use { cursor ->
            if (cursor.moveToFirst()) {
                settledCount = cursor.getInt(0)
                settledAmount = cursor.getLong(1)
            }
        }

        return ReimbursementSummary(
            pendingCount = items.size,
            pendingAmountCents = pendingAmount,
            settledMonthCount = settledCount,
            settledMonthAmountCents = settledAmount,
            items = items,
        )
    }

    @Synchronized
    fun settleReimbursements(
        ids: List<Long>,
        reimbursedNote: String = "",
        nowMs: Long = System.currentTimeMillis(),
    ): Int {
        val cleanIds = ids.filter { it > 0L }.distinct()
        require(cleanIds.isNotEmpty()) { "请至少选择一笔待报销账单" }
        require(cleanIds.size <= MAX_BATCH_MOVE_RECORDS) { "单次最多核销 $MAX_BATCH_MOVE_RECORDS 笔报销单" }
        val cleanNote = reimbursedNote.trim()
        require(cleanNote.length <= 120) { "核销备注最多 120 个字符" }
        val db = writableDatabase
        val affectedBooks = linkedSetOf<String?>()
        var updatedCount = 0
        db.beginTransaction()
        try {
            val placeholders = cleanIds.joinToString(",") { "?" }
            db.rawQuery(
                """SELECT r.id, r.book_uid FROM records r
                   WHERE r.id IN ($placeholders)
                     AND r.state = 'POSTED' AND r.direction = 'EXPENSE'
                     AND COALESCE(r.reimburse_status, 'NONE') = 'PENDING'
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
                cleanIds.map(Long::toString).toTypedArray(),
            ).use { c ->
                while (c.moveToNext()) {
                    affectedBooks.add(if (c.isNull(1)) null else normalizeBookUid(c.getString(1)))
                }
            }
            val values = ContentValues().apply {
                put("reimburse_status", "REIMBURSED")
                put("reimbursed_at", nowMs)
                if (cleanNote.isEmpty()) putNull("reimbursed_note") else put("reimbursed_note", cleanNote)
            }
            updatedCount = db.update(
                "records",
                values,
                "id IN ($placeholders) AND state='POSTED' AND direction='EXPENSE' AND COALESCE(reimburse_status,'NONE')='PENDING' AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id)",
                cleanIds.map(Long::toString).toTypedArray(),
            )
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        if (updatedCount > 0) {
            appContext?.let { ctx ->
                runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(ctx) }
                runCatching {
                    for (b in affectedBooks) {
                        BudgetAlertNotifier.reconcileBook(ctx, this, b)
                    }
                }
            }
        }
        return updatedCount
    }

    fun isSharedBook(uid: String?): Boolean {
        val clean = normalizeBookUid(uid) ?: return false
        return readableDatabase.rawQuery(
            "SELECT 1 FROM shared_book_meta WHERE book_uid = ?",
            arrayOf(clean),
        ).use { it.moveToFirst() }
    }

    fun sharedBookMeta(uid: String?): SharedBookMeta? {
        val clean = normalizeBookUid(uid) ?: return null
        return readableDatabase.query(
            "shared_book_meta",
            null,
            "book_uid = ?",
            arrayOf(clean),
            null,
            null,
            null,
        ).use { c -> if (c.moveToFirst()) readSharedBookMeta(c) else null }
    }

    fun sharedBookMetas(): List<SharedBookMeta> = readableDatabase.query(
        "shared_book_meta",
        null,
        null,
        null,
        null,
        null,
        "synced_at DESC, book_uid ASC",
    ).use { c -> buildList { while (c.moveToNext()) add(readSharedBookMeta(c)) } }

    @Synchronized
    fun saveSharedBookMeta(meta: SharedBookMeta) {
        writableDatabase.insertWithOnConflict(
            "shared_book_meta",
            null,
            ContentValues().apply {
                put("book_uid", meta.bookUid)
                if (meta.inviteCode == null) putNull("invite_code") else put("invite_code", meta.inviteCode)
                put("owner_user_id", meta.ownerUserId)
                put("is_owner", if (meta.isOwner) 1 else 0)
                put("member_count", meta.memberCount)
                put("members_json", meta.membersJson)
                put("last_revision", meta.lastRevision)
                put("synced_at", meta.syncedAt)
            },
            SQLiteDatabase.CONFLICT_REPLACE,
        )
    }

    @Synchronized
    fun removeSharedBookMeta(bookUid: String) {
        val clean = normalizeBookUid(bookUid) ?: return
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("shared_book_meta", "book_uid = ?", arrayOf(clean))
            db.delete("shared_sync_bases", "book_uid = ?", arrayOf(clean))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private fun sharedSyncBases(db: SQLiteDatabase, bookUid: String): Map<String, Pair<Long, String>> =
        db.query(
            "shared_sync_bases",
            arrayOf("item_kind", "item_key", "revision", "content_hash"),
            "book_uid = ?",
            arrayOf(bookUid),
            null,
            null,
            null,
        ).use { c ->
            buildMap {
                while (c.moveToNext()) {
                    put("${c.getString(0)}:${c.getString(1)}", c.getLong(2) to c.getString(3))
                }
            }
        }

    private fun putSharedSyncBase(db: SQLiteDatabase, bookUid: String, kind: String, key: String, revision: Long, hash: String) {
        db.insertWithOnConflict(
            "shared_sync_bases",
            null,
            ContentValues().apply {
                put("book_uid", bookUid)
                put("item_kind", kind)
                put("item_key", key)
                put("revision", revision)
                put("content_hash", hash)
            },
            SQLiteDatabase.CONFLICT_REPLACE,
        )
    }

    @Synchronized
    fun sharedBookSyncPayload(channels: ChannelSettings): JSONArray {
        val payload = JSONArray()
        val db = readableDatabase
        for (meta in sharedBookMetas()) {
            val bases = sharedSyncBases(db, meta.bookUid)
            val bills = query("book_uid = ? AND state = ?", arrayOf(meta.bookUid, RecordState.POSTED.name))
            val encodedRows = JSONObject(LedgerBackup.encode(bills, channels)).getJSONArray("records")
            val currentItems = linkedMapOf<String, Triple<String, String, JSONObject>>()
            bills.forEachIndexed { idx, rec ->
                val data = JSONObject().put("record", encodedRows.getJSONObject(idx))
                currentItems["bill:${rec.uid}"] = Triple("bill", rec.uid, data)
            }
            for ((budgetKey, budgetJson) in CloudPlans.monthlyBudgetsForBook(db, meta.bookUid)) {
                currentItems["budget:$budgetKey"] = Triple("budget", budgetKey, budgetJson)
            }

            val changes = JSONArray()
            for ((composite, entry) in currentItems) {
                val (kind, key, data) = entry
                val hash = sha256(canonical(data).toByteArray(Charsets.UTF_8))
                if (hash != (bases[composite]?.second ?: "-")) {
                    changes.put(
                        JSONObject()
                            .put("kind", kind)
                            .put("key", key)
                            .put("deleted", false)
                            .put("data", data),
                    )
                }
            }
            for ((composite, base) in bases) {
                if (composite !in currentItems && base.second != "-") {
                    changes.put(
                        JSONObject()
                            .put("kind", composite.substringBefore(':'))
                            .put("key", composite.substringAfter(':'))
                            .put("deleted", true)
                            .put("data", JSONObject.NULL),
                    )
                }
            }

            val bookEntry = JSONObject()
                .put("bookUid", meta.bookUid)
                .put("sinceRevision", meta.lastRevision)
                .put("changes", changes)
            if (meta.isOwner) {
                getBook(meta.bookUid)?.let { localBook ->
                    bookEntry.put(
                        "bookMeta",
                        JSONObject()
                            .put("name", localBook.name)
                            .put("icon", localBook.icon)
                            .put("totalBudgetCents", localBook.totalBudgetCents ?: JSONObject.NULL),
                    )
                }
            }
            payload.put(bookEntry)
        }
        return payload
    }

    @Synchronized
    fun applySharedBookSync(response: JSONObject, channels: ChannelSettings): Boolean {
        val booksArray = response.optJSONArray("books") ?: JSONArray()
        val prevMetas = sharedBookMetas().associateBy { it.bookUid }
        val activeUids = linkedSetOf<String>()
        val now = System.currentTimeMillis()
        var changed = false

        val db = writableDatabase
        db.beginTransaction()
        try {
            for (i in 0 until booksArray.length()) {
                val b = booksArray.getJSONObject(i)
                val bookUid = normalizeBookUid(b.getString("bookUid")) ?: continue
                activeUids.add(bookUid)

                val existingBook = db.query("ledger_books", null, "uid = ?", arrayOf(bookUid), null, null, null).use { c ->
                    if (c.moveToFirst()) readBook(c) else null
                }
                val serverName = b.getString("name").trim()
                val serverIcon = b.optString("icon", LedgerBook.DEFAULT_ICON)
                val serverTotalBudget = if (b.isNull("totalBudgetCents")) null else b.getLong("totalBudgetCents")
                val nextBook = LedgerBook(
                    uid = bookUid,
                    name = serverName,
                    icon = serverIcon,
                    sortOrder = existingBook?.sortOrder ?: ((books().maxOfOrNull { it.sortOrder } ?: 0) + 1).coerceAtMost(999),
                    createdAt = existingBook?.createdAt ?: now,
                    updatedAt = maxOf(now, existingBook?.updatedAt ?: 0L),
                    totalBudgetCents = serverTotalBudget,
                    deletedAt = null,
                ).normalized()
                nextBook.validate()
                if (existingBook == null || existingBook.deletedAt != null ||
                    existingBook.name != nextBook.name || existingBook.icon != nextBook.icon ||
                    existingBook.totalBudgetCents != nextBook.totalBudgetCents
                ) {
                    db.insertWithOnConflict("ledger_books", null, bookValues(nextBook), SQLiteDatabase.CONFLICT_REPLACE)
                    changed = true
                }

                val isOwner = b.optBoolean("isOwner", false)
                val inviteCode = if (b.isNull("inviteCode")) null else b.optString("inviteCode").takeIf { it.isNotBlank() }
                val memberCount = b.optInt("memberCount", 1).coerceIn(1, 5)
                val membersJson = (b.optJSONArray("members") ?: JSONArray()).toString()
                val remoteRev = b.optLong("revision", 0L)
                val prevMeta = prevMetas[bookUid]
                if (prevMeta == null || prevMeta.inviteCode != inviteCode || prevMeta.isOwner != isOwner ||
                    prevMeta.memberCount != memberCount || prevMeta.membersJson != membersJson ||
                    prevMeta.lastRevision != remoteRev
                ) {
                    db.insertWithOnConflict(
                        "shared_book_meta",
                        null,
                        ContentValues().apply {
                            put("book_uid", bookUid)
                            if (inviteCode == null) putNull("invite_code") else put("invite_code", inviteCode)
                            put("owner_user_id", if (isOwner) "self" else (prevMeta?.ownerUserId ?: "owner"))
                            put("is_owner", if (isOwner) 1 else 0)
                            put("member_count", memberCount)
                            put("members_json", membersJson)
                            put("last_revision", remoteRev)
                            put("synced_at", now)
                        },
                        SQLiteDatabase.CONFLICT_REPLACE,
                    )
                    changed = true
                }

                val items = b.optJSONArray("items") ?: JSONArray()
                for (j in 0 until items.length()) {
                    val item = items.getJSONObject(j)
                    val kind = item.getString("kind")
                    val key = item.getString("key")
                    val itemRev = item.optLong("revision", remoteRev)
                    val deleted = item.optBoolean("deleted", false)
                    val authorName = if (item.isNull("authorName")) null else item.optString("authorName").takeIf { it.isNotBlank() }

                    if (deleted) {
                        if (kind == "bill") {
                            val localRow = db.rawQuery(
                                "SELECT id, book_uid FROM records WHERE uid = ?",
                                arrayOf(key),
                            ).use { c -> if (c.moveToFirst()) c.getLong(0) to c.getString(1) else null }
                            if (localRow != null && normalizeBookUid(localRow.second) == bookUid) {
                                val id = localRow.first
                                val previousKey = iconKey(db, id)
                                db.delete("record_deletions", "record_id=?", arrayOf(id.toString()))
                                db.delete("record_identities", "record_id=?", arrayOf(id.toString()))
                                db.delete("merchant_icons", "record_id = ?", arrayOf(id.toString()))
                                db.delete("capture_images", "record_id = ?", arrayOf(id.toString()))
                                captureHistory(id).forEach { screenshots.release(historyOwner(id, it.sequence)) }
                                db.delete("capture_history", "record_id = ?", arrayOf(id.toString()))
                                db.delete("records", "id = ?", arrayOf(id.toString()))
                                screenshots.release(imageOwner(id))
                                pruneIcon(db, previousKey)
                                changed = true
                            }
                        } else if (kind == "budget") {
                            val monthKey = key.substringAfter(':', "")
                            if (monthKey.isNotEmpty()) {
                                val del1 = db.delete("book_monthly_budget_category_limits", "book_uid = ? AND month = ?", arrayOf(bookUid, monthKey))
                                val del2 = db.delete("book_monthly_budgets", "book_uid = ? AND month = ?", arrayOf(bookUid, monthKey))
                                if (del1 > 0 || del2 > 0) changed = true
                            }
                        }
                        putSharedSyncBase(db, bookUid, kind, key, itemRev, "-")
                        continue
                    }

                    val data = item.optJSONObject("data") ?: continue
                    if (kind == "bill") {
                        val recObj = data.getJSONObject("record")
                        val root = JSONObject()
                            .put("format", "simple-ledger")
                            .put("version", 3)
                            .put("channels", JSONObject().put("ocr", false))
                            .put("records", JSONArray().put(recObj))
                            .put("accounts", JSONArray())
                            .put("customCategories", JSONObject().put("expense", JSONArray()).put("income", JSONArray()))
                            .put("histories", JSONObject().put(key, JSONArray()))
                        val decoded = LedgerBackup.decodeMetadata(root).records.single()
                        val normalized = decoded.copy(
                            bookUid = bookUid,
                            authorName = authorName ?: decoded.authorName,
                        )
                        val oldId = db.rawQuery("SELECT id FROM records WHERE uid = ?", arrayOf(normalized.uid)).use { c ->
                            if (c.moveToFirst()) c.getLong(0) else null
                        }
                        val rowId = if (oldId != null) {
                            db.update("records", values(normalized.copy(id = oldId, duplicateId = null)), "id = ?", arrayOf(oldId.toString()))
                            db.delete("record_deletions", "record_id = ?", arrayOf(oldId.toString()))
                            oldId
                        } else {
                            db.insertOrThrow("records", null, values(normalized.copy(id = 0L, duplicateId = null)))
                        }
                        val safeIdentities = identities(normalized).filter { identity ->
                            val owner = db.rawQuery(
                                "SELECT record_id FROM record_identities WHERE scope = ? AND value = ?",
                                arrayOf(identity.scope, identity.value),
                            ).use { c -> if (c.moveToFirst()) c.getLong(0) else null }
                            owner == null || owner == rowId
                        }
                        persistIdentities(db, rowId, safeIdentities)
                        if (oldId == null) {
                            linkMerchantIcon(db, rowId, normalized.bill.merchant, null)
                        }
                        val stored = get(rowId) ?: normalized
                        val localRecObj = JSONObject(LedgerBackup.encode(listOf(stored), channels))
                            .getJSONArray("records")
                            .getJSONObject(0)
                        val hash = sha256(canonical(JSONObject().put("record", localRecObj)).toByteArray(Charsets.UTF_8))
                        putSharedSyncBase(db, bookUid, "bill", key, itemRev, hash)
                        changed = true
                    } else if (kind == "budget") {
                        CloudPlans.apply(db, CloudItem(CloudPlans.MONTHLY_BUDGET, key, data))
                        val storedBudget = CloudPlans.monthlyBudgetsForBook(db, bookUid)[key]
                        val hash = storedBudget?.let { sha256(canonical(it).toByteArray(Charsets.UTF_8)) } ?: "-"
                        putSharedSyncBase(db, bookUid, "budget", key, itemRev, hash)
                        changed = true
                    }
                }
            }

            for (staleUid in prevMetas.keys) {
                if (staleUid !in activeUids) {
                    db.delete("shared_book_meta", "book_uid = ?", arrayOf(staleUid))
                    db.delete("shared_sync_bases", "book_uid = ?", arrayOf(staleUid))
                    changed = true
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        return changed
    }

    private fun readSharedBookMeta(c: Cursor): SharedBookMeta {
        val inviteIdx = c.getColumnIndexOrThrow("invite_code")
        return SharedBookMeta(
            bookUid = c.getString(c.getColumnIndexOrThrow("book_uid")),
            inviteCode = if (c.isNull(inviteIdx)) null else c.getString(inviteIdx),
            ownerUserId = c.getString(c.getColumnIndexOrThrow("owner_user_id")),
            isOwner = c.getInt(c.getColumnIndexOrThrow("is_owner")) == 1,
            memberCount = c.getInt(c.getColumnIndexOrThrow("member_count")),
            membersJson = c.getString(c.getColumnIndexOrThrow("members_json")),
            lastRevision = c.getLong(c.getColumnIndexOrThrow("last_revision")),
            syncedAt = c.getLong(c.getColumnIndexOrThrow("synced_at")),
        )
    }

    fun bookMonthExpenses(startMs: Long, endExclusiveMs: Long): Map<String, Pair<Long, Int>> =
        readableDatabase.rawQuery(
            """SELECT COALESCE(r.book_uid, ''),
                      COALESCE(SUM(CASE WHEN r.direction = 'EXPENSE' AND r.amount > 0 THEN r.amount ELSE 0 END), 0),
                      COUNT(*)
               FROM records r
               WHERE r.state = 'POSTED' AND r.occurred_at >= ? AND r.occurred_at < ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               GROUP BY COALESCE(r.book_uid, '')""",
            arrayOf(startMs.toString(), endExclusiveMs.toString()),
        ).use { cursor ->
            buildMap {
                while (cursor.moveToNext()) {
                    put(cursor.getString(0), cursor.getLong(1) to cursor.getInt(2))
                }
            }
        }

    fun bookAllTimeStats(): Map<String, BookAllTimeStats> =
        readableDatabase.rawQuery(
            """SELECT COALESCE(r.book_uid, ''),
                      COALESCE(SUM(CASE WHEN r.direction = 'EXPENSE' AND r.amount > 0 THEN r.amount ELSE 0 END), 0),
                      COALESCE(SUM(CASE WHEN r.direction = 'INCOME' AND r.amount > 0 THEN r.amount ELSE 0 END), 0),
                      COUNT(*),
                      MIN(r.occurred_at),
                      MAX(r.occurred_at)
               FROM records r
               WHERE r.state = 'POSTED'
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               GROUP BY COALESCE(r.book_uid, '')""",
            null,
        ).use { cursor ->
            buildMap {
                while (cursor.moveToNext()) {
                    put(
                        cursor.getString(0),
                        BookAllTimeStats(
                            expenseCents = cursor.getLong(1),
                            incomeCents = cursor.getLong(2),
                            recordCount = cursor.getInt(3),
                            firstOccurredAt = if (cursor.isNull(4)) null else cursor.getLong(4),
                            lastOccurredAt = if (cursor.isNull(5)) null else cursor.getLong(5),
                        ),
                    )
                }
            }
        }

    fun bookSummaryReport(
        bookUid: String,
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): BookSummaryReport {
        val cleanUid = requireNotNull(normalizeBookUid(bookUid)) { "请选择自定义账本" }
        val book = requireNotNull(getBook(cleanUid)) { "账本不存在" }
        val db = readableDatabase
        var expenseCents = 0L
        var incomeCents = 0L
        var expenseCount = 0
        var incomeCount = 0
        var firstOccurredAt: Long? = null
        var lastOccurredAt: Long? = null

        db.rawQuery(
            """SELECT
                  COALESCE(SUM(CASE WHEN r.direction = 'EXPENSE' AND r.amount > 0 THEN r.amount ELSE 0 END), 0),
                  COALESCE(SUM(CASE WHEN r.direction = 'INCOME' AND r.amount > 0 THEN r.amount ELSE 0 END), 0),
                  COALESCE(SUM(CASE WHEN r.direction = 'EXPENSE' AND r.amount > 0 THEN 1 ELSE 0 END), 0),
                  COALESCE(SUM(CASE WHEN r.direction = 'INCOME' AND r.amount > 0 THEN 1 ELSE 0 END), 0),
                  MIN(r.occurred_at),
                  MAX(r.occurred_at)
               FROM records r
               WHERE r.state = 'POSTED'
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            arrayOf(cleanUid),
        ).use { cursor ->
            if (cursor.moveToFirst()) {
                expenseCents = cursor.getLong(0)
                incomeCents = cursor.getLong(1)
                expenseCount = cursor.getInt(2)
                incomeCount = cursor.getInt(3)
                firstOccurredAt = if (cursor.isNull(4)) null else cursor.getLong(4)
                lastOccurredAt = if (cursor.isNull(5)) null else cursor.getLong(5)
            }
        }

        val rawCategories = db.rawQuery(
            """SELECT r.category, COALESCE(SUM(r.amount), 0) AS total, COUNT(*) AS cnt
               FROM records r
               WHERE r.state = 'POSTED' AND r.direction = 'EXPENSE' AND r.amount > 0
                 AND COALESCE(r.book_uid, '') = ?
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               GROUP BY r.category
               ORDER BY total DESC, cnt DESC, r.category ASC""",
            arrayOf(cleanUid),
        ).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    add(Triple(cursor.getString(0), cursor.getLong(1), cursor.getInt(2)))
                }
            }
        }

        val topCategories = rawCategories
            .filter { it.second > 0L }
            .take(5)
            .map { (catName, amt, cnt) ->
                val share = if (expenseCents > 0L) {
                    kotlin.math.round((amt.toDouble() * 1000.0) / expenseCents.toDouble()) / 10.0
                } else {
                    0.0
                }
                MonthlyCategoryShare(name = catName, amountCents = amt, sharePct = share, count = cnt)
            }

        val spanDays = if (firstOccurredAt != null && lastOccurredAt != null) {
            val startDate = java.time.Instant.ofEpochMilli(firstOccurredAt).atZone(zone).toLocalDate()
            val endDate = java.time.Instant.ofEpochMilli(lastOccurredAt).atZone(zone).toLocalDate()
            maxOf(1, java.time.temporal.ChronoUnit.DAYS.between(startDate, endDate).toInt() + 1)
        } else {
            0
        }

        val budgetUsedPct = book.totalBudgetCents?.takeIf { it > 0L }?.let { total ->
            kotlin.math.round((expenseCents.toDouble() * 1000.0) / total.toDouble()) / 10.0
        }

        return BookSummaryReport(
            book = book,
            expenseCents = expenseCents,
            incomeCents = incomeCents,
            expenseCount = expenseCount,
            incomeCount = incomeCount,
            firstOccurredAt = firstOccurredAt,
            lastOccurredAt = lastOccurredAt,
            spanDays = spanDays,
            budgetUsedPct = budgetUsedPct,
            topCategories = topCategories,
        )
    }

    fun recordsForBook(bookUid: String? = activeBookUid()): List<LedgerRecord> {
        val clean = normalizeBookUid(bookUid)
        return query("COALESCE(book_uid, '') = ?", arrayOf(clean.orEmpty()))
    }

    fun hasCustomBookRecords(): Boolean = readableDatabase.rawQuery(
        """SELECT EXISTS(
            SELECT 1 FROM records r
            WHERE COALESCE(r.book_uid, '') <> ''
              AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
        )""",
        null,
    ).use { cursor ->
        cursor.moveToFirst() && cursor.getInt(0) == 1
    }

    fun postedRecordCountsForExport(activeUid: String? = activeBookUid()): Pair<Int, Int> {
        val clean = normalizeBookUid(activeUid).orEmpty()
        return readableDatabase.rawQuery(
            """SELECT
                 COALESCE(SUM(CASE WHEN COALESCE(r.book_uid, '') = ? THEN 1 ELSE 0 END), 0),
                 COUNT(*)
               FROM records r
               WHERE r.state = 'POSTED'
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            arrayOf(clean),
        ).use { cursor ->
            if (cursor.moveToFirst()) cursor.getInt(0) to cursor.getInt(1) else 0 to 0
        }
    }

    @Synchronized
    fun moveRecordsToBook(ids: List<Long>, targetBookUid: String?): Int {
        val cleanIds = ids.filter { it > 0L }.distinct()
        require(cleanIds.isNotEmpty()) { "请至少选择一笔账单" }
        require(cleanIds.size <= MAX_BATCH_MOVE_RECORDS) {
            "单次最多批量迁移 $MAX_BATCH_MOVE_RECORDS 笔账单"
        }
        val db = writableDatabase
        var affectedOldBooks = emptySet<String?>()
        val plan: BatchMovePlan
        db.beginTransaction()
        try {
            val validBooks = books().mapTo(mutableSetOf()) { it.uid.lowercase() }
            val placeholders = cleanIds.joinToString(",") { "?" }
            val existingByRecordId = linkedMapOf<Long, String?>()
            db.rawQuery(
                """SELECT r.id, r.book_uid FROM records r
                   WHERE r.id IN ($placeholders)
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
                cleanIds.map(Long::toString).toTypedArray(),
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    val recId = cursor.getLong(0)
                    val recBook = if (cursor.isNull(1)) null else normalizeBookUid(cursor.getString(1))
                    existingByRecordId[recId] = recBook
                }
            }
            plan = planBatchBookMove(cleanIds, targetBookUid, existingByRecordId, validBooks)
            if (plan.recordIdsToUpdate.isNotEmpty()) {
                affectedOldBooks = plan.recordIdsToUpdate.mapTo(mutableSetOf()) { existingByRecordId[it] }
                val updatePlaceholders = plan.recordIdsToUpdate.joinToString(",") { "?" }
                val values = ContentValues().apply {
                    if (plan.targetBookUid == null) putNull("book_uid") else put("book_uid", plan.targetBookUid)
                }
                db.update(
                    "records",
                    values,
                    "id IN ($updatePlaceholders)",
                    plan.recordIdsToUpdate.map(Long::toString).toTypedArray(),
                )
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        if (plan.recordIdsToUpdate.isNotEmpty()) {
            appContext?.let { ctx ->
                net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(ctx)
                runCatching {
                    for (oldBook in affectedOldBooks) {
                        BudgetAlertNotifier.reconcileBook(ctx, this, oldBook)
                    }
                    BudgetAlertNotifier.reconcileBook(ctx, this, plan.targetBookUid)
                }
            }
        }
        return plan.recordIdsToUpdate.size
    }

    @Synchronized
    fun batchUpdateRecords(
        ids: List<Long>,
        category: String? = null,
        addTag: String? = null,
        reimburseAction: String? = null,
    ): Int {
        val cleanIds = ids.filter { it > 0L }.distinct()
        require(cleanIds.isNotEmpty()) { "请至少选择一笔账单" }
        require(cleanIds.size <= MAX_BATCH_MOVE_RECORDS) { "单次最多批量处理 $MAX_BATCH_MOVE_RECORDS 笔账单" }

        val cleanCategory = category?.trim()?.takeIf(String::isNotEmpty)
        val cleanTag = if (addTag.isNullOrBlank()) null else {
            BillTags.normalizeTagName(addTag)
                ?: throw IllegalArgumentException("标签格式无效（最多 20 字，不含空格或符号）")
        }
        val cleanReimburseAction = reimburseAction?.trim()?.uppercase(java.util.Locale.ROOT)?.takeIf(String::isNotEmpty)
        require(cleanReimburseAction == null || cleanReimburseAction in setOf("MARK_PENDING", "CLEAR")) {
            "批量报销操作无效"
        }
        require(cleanCategory != null || cleanTag != null || cleanReimburseAction != null) {
            "请指定要批量更新的内容"
        }

        val expenseCategories = wechatExpenseCategories().toSet()
        val incomeCategories = (setOf("工资", "奖金", "礼物", "退款", "其他收入") +
            customCategories().filter { it.direction == Direction.INCOME }.map { it.name })
        if (cleanCategory != null) {
            require(cleanCategory in expenseCategories || cleanCategory in incomeCategories) { "请选择有效的收支分类" }
        }

        val db = writableDatabase
        val affectedBooks = linkedSetOf<String?>()
        var updatedCount = 0
        db.beginTransaction()
        try {
            val placeholders = cleanIds.joinToString(",") { "?" }
            db.rawQuery(
                """SELECT r.id, r.direction, r.category, r.note, r.state, COALESCE(r.reimburse_status,'NONE'), r.book_uid
                   FROM records r
                   WHERE r.id IN ($placeholders)
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
                cleanIds.map(Long::toString).toTypedArray(),
            ).use { c ->
                while (c.moveToNext()) {
                    val recId = c.getLong(0)
                    val dir = if (c.isNull(1)) "" else c.getString(1)
                    val oldCat = c.getString(2)
                    val oldNote = if (c.isNull(3)) "" else c.getString(3)
                    val recState = c.getString(4)
                    val oldReimburse = c.getString(5)
                    val recBook = if (c.isNull(6)) null else normalizeBookUid(c.getString(6))

                    val values = ContentValues()
                    var rowChanged = false

                    if (cleanCategory != null) {
                        val validForDir = (dir == Direction.EXPENSE.name && cleanCategory in expenseCategories) ||
                            (dir == Direction.INCOME.name && cleanCategory in incomeCategories)
                        if (validForDir && oldCat != cleanCategory) {
                            values.put("category", cleanCategory)
                            rowChanged = true
                        }
                    }
                    if (cleanTag != null) {
                        val nextNote = BillTags.appendImportedTags(oldNote, listOf(cleanTag), maxLength = 500)
                        if (nextNote != oldNote) {
                            values.put("note", nextNote)
                            rowChanged = true
                        }
                    }
                    if (cleanReimburseAction != null && dir == Direction.EXPENSE.name) {
                        if (cleanReimburseAction == "MARK_PENDING" && recState == RecordState.POSTED.name && oldReimburse == "NONE") {
                            values.put("reimburse_status", "PENDING")
                            values.put("exclude_from_budget", 1)
                            values.putNull("reimbursed_at")
                            values.putNull("reimbursed_note")
                            rowChanged = true
                        } else if (cleanReimburseAction == "CLEAR" && oldReimburse != "NONE") {
                            values.put("reimburse_status", "NONE")
                            values.put("exclude_from_budget", 0)
                            values.putNull("reimbursed_at")
                            values.putNull("reimbursed_note")
                            rowChanged = true
                        }
                    }
                    if (rowChanged) {
                        updatedCount += db.update("records", values, "id = ?", arrayOf(recId.toString()))
                        affectedBooks.add(recBook)
                    }
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        if (updatedCount > 0) {
            appContext?.let { ctx ->
                runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(ctx) }
                runCatching {
                    for (book in affectedBooks) {
                        BudgetAlertNotifier.reconcileBook(ctx, this, book)
                    }
                }
            }
        }
        return updatedCount
    }

    @Synchronized
    fun saveRecordSplitMembers(id: Long, splitMembers: List<String>): LedgerRecord {
        val clean = normalizeSplitMembers(splitMembers)
        val record = requireNotNull(get(id)) { "账单不存在" }
        val db = writableDatabase
        db.update(
            "records",
            ContentValues().apply { put("split_members", clean.joinToString(",")) },
            "id = ? AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = records.id)",
            arrayOf(record.id.toString()),
        )
        return requireNotNull(get(record.id))
    }

    fun sharedBookSettlement(
        bookUid: String?,
        month: String? = null,
        fallbackSelfName: String? = null,
        zone: java.time.ZoneId = java.time.ZoneId.systemDefault(),
    ): JSONObject {
        val cleanBook = normalizeBookUid(bookUid) ?: throw IllegalArgumentException("请选择共享账本")
        val book = requireNotNull(getBook(cleanBook)) { "账本不存在" }
        val meta = requireNotNull(sharedBookMeta(cleanBook)) { "仅共享账本支持多人 AA 分摊结算" }
        val membersArray = runCatching { JSONArray(meta.membersJson) }.getOrElse { JSONArray() }
        val members = buildList {
            for (i in 0 until membersArray.length()) {
                val m = membersArray.optJSONObject(i)?.optString("username")?.trim().orEmpty()
                if (m.isNotEmpty() && m !in this) add(m)
            }
            val fallback = fallbackSelfName?.trim().orEmpty()
            if (isEmpty() && fallback.isNotEmpty()) add(fallback)
        }
        val cleanMonth = month?.trim()?.takeIf(String::isNotEmpty)
        val bounds = if (cleanMonth != null) {
            require(Regex("\\d{4}-\\d{2}").matches(cleanMonth)) { "月份格式须为 yyyy-MM" }
            periodBounds(cleanMonth, zone)
        } else null

        val sql = buildString {
            append(
                """SELECT r.uid, r.amount, r.author_name, COALESCE(r.split_members,'')
                   FROM records r
                   WHERE r.state='POSTED' AND r.direction='EXPENSE' AND r.amount>0
                     AND COALESCE(r.book_uid,'')=?
                     AND COALESCE(r.reimburse_status,'NONE')<>'REIMBURSED'
                     AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)""",
            )
            if (bounds != null) append(" AND r.occurred_at>=? AND r.occurred_at<?")
            append(" ORDER BY r.occurred_at ASC, r.id ASC")
        }
        val args = if (bounds != null) {
            arrayOf(cleanBook, bounds.first.toString(), bounds.second.toString())
        } else {
            arrayOf(cleanBook)
        }
        val defaultPayer = fallbackSelfName?.trim()?.takeIf(String::isNotEmpty) ?: members.firstOrNull() ?: "我"
        val entries = mutableListOf<SharedBookSettlement.ExpenseEntry>()
        readableDatabase.rawQuery(sql, args).use { cursor ->
            while (cursor.moveToNext()) {
                val uid = cursor.getString(0)
                val amt = cursor.getLong(1)
                val payer = (if (cursor.isNull(2)) "" else cursor.getString(2)).trim().ifEmpty { defaultPayer }
                val splits = normalizeSplitMembers(cursor.getString(3).split(','))
                entries.add(SharedBookSettlement.ExpenseEntry(uid = uid, amountCents = amt, payer = payer, splitMembers = splits))
            }
        }
        val plan = SharedBookSettlement.calculate(members, entries)
        return JSONObject()
            .put("ok", true)
            .put("bookUid", cleanBook)
            .put("bookName", book.name)
            .put("month", cleanMonth ?: JSONObject.NULL)
            .put("members", JSONArray(plan.members))
            .put("totalExpenseCents", plan.totalExpenseCents)
            .put("billCount", plan.billCount)
            .put("balances", JSONArray().apply {
                plan.balances.forEach { b ->
                    put(
                        JSONObject()
                            .put("member", b.member)
                            .put("paidCents", b.paidCents)
                            .put("shouldPayCents", b.shouldPayCents)
                            .put("netCents", b.netCents),
                    )
                }
            })
            .put("transfers", JSONArray().apply {
                plan.transfers.forEach { t ->
                    put(
                        JSONObject()
                            .put("fromMember", t.fromMember)
                            .put("toMember", t.toMember)
                            .put("amountCents", t.amountCents),
                    )
                }
            })
    }

    private fun bookValues(book: LedgerBook) = ContentValues().apply {
        put("uid", book.uid)
        put("name", book.name)
        put("icon", book.icon)
        put("sort_order", book.sortOrder)
        put("created_at", book.createdAt)
        put("updated_at", book.updatedAt)
        if (book.deletedAt == null) putNull("deleted_at") else put("deleted_at", book.deletedAt)
        if (book.totalBudgetCents == null) putNull("total_budget_cents") else put("total_budget_cents", book.totalBudgetCents)
    }

    private fun readBook(cursor: Cursor): LedgerBook {
        val deletedIdx = cursor.getColumnIndexOrThrow("deleted_at")
        val budgetIdx = cursor.getColumnIndex("total_budget_cents")
        return LedgerBook(
            uid = cursor.getString(cursor.getColumnIndexOrThrow("uid")),
            name = cursor.getString(cursor.getColumnIndexOrThrow("name")),
            icon = cursor.getString(cursor.getColumnIndexOrThrow("icon")),
            sortOrder = cursor.getInt(cursor.getColumnIndexOrThrow("sort_order")),
            createdAt = cursor.getLong(cursor.getColumnIndexOrThrow("created_at")),
            updatedAt = cursor.getLong(cursor.getColumnIndexOrThrow("updated_at")),
            deletedAt = if (cursor.isNull(deletedIdx)) null else cursor.getLong(deletedIdx),
            totalBudgetCents = if (budgetIdx >= 0 && !cursor.isNull(budgetIdx)) cursor.getLong(budgetIdx) else null,
        )
    }

    fun checkupReminder(): CheckupReminderConfig = readableDatabase.rawQuery(
        "SELECT frequency, day_of_month, hour, minute, next_trigger_at, updated_at FROM asset_checkup_reminder WHERE id = 1",
        null,
    ).use { cursor ->
        if (!cursor.moveToFirst()) {
            CheckupReminderConfig()
        } else {
            CheckupReminderConfig(
                frequency = CheckupFrequency.valueOf(cursor.getString(0)),
                dayOfMonth = cursor.getInt(1),
                hour = cursor.getInt(2),
                minute = cursor.getInt(3),
                nextTriggerAt = cursor.getLong(4),
                updatedAt = cursor.getLong(5),
            )
        }
    }

    @Synchronized
    fun saveCheckupReminder(
        frequency: CheckupFrequency,
        dayOfMonth: Int = 15,
        hour: Int = 20,
        minute: Int = 0,
        now: java.time.ZonedDateTime = java.time.ZonedDateTime.now(),
    ): CheckupReminderConfig {
        val nowMs = now.toInstant().toEpochMilli().coerceAtLeast(1L)
        val draft = CheckupReminderConfig(
            frequency = frequency,
            dayOfMonth = dayOfMonth,
            hour = hour,
            minute = minute,
            nextTriggerAt = 0L,
            updatedAt = nowMs,
        )
        draft.validate()
        val nextTrigger = CheckupReminderScheduler.nextTriggerAt(draft, now, anchorMs = 0L)
        val saved = draft.copy(nextTriggerAt = nextTrigger)
        writableDatabase.insertWithOnConflict(
            "asset_checkup_reminder",
            null,
            ContentValues().apply {
                put("id", 1)
                put("frequency", saved.frequency.name)
                put("day_of_month", saved.dayOfMonth)
                put("hour", saved.hour)
                put("minute", saved.minute)
                put("next_trigger_at", saved.nextTriggerAt)
                put("updated_at", saved.updatedAt)
            },
            SQLiteDatabase.CONFLICT_REPLACE,
        )
        return saved
    }

    @Synchronized
    internal fun updateCheckupReminderNextTrigger(nextTriggerAt: Long, updatedAt: Long = System.currentTimeMillis()) {
        require(nextTriggerAt >= 0L)
        val current = checkupReminder()
        writableDatabase.insertWithOnConflict(
            "asset_checkup_reminder",
            null,
            ContentValues().apply {
                put("id", 1)
                put("frequency", current.frequency.name)
                put("day_of_month", current.dayOfMonth)
                put("hour", current.hour)
                put("minute", current.minute)
                put("next_trigger_at", nextTriggerAt)
                put("updated_at", updatedAt.coerceAtLeast(0L))
            },
            SQLiteDatabase.CONFLICT_REPLACE,
        )
    }

    @Synchronized
    internal fun recomputeCheckupReminderForClockChange(now: java.time.ZonedDateTime = java.time.ZonedDateTime.now()) {
        val current = checkupReminder()
        if (current.frequency == CheckupFrequency.OFF) return
        val recomputed = CheckupReminderScheduler.nextTriggerAt(current, now, anchorMs = 0L)
        updateCheckupReminderNextTrigger(recomputed, now.toInstant().toEpochMilli().coerceAtLeast(1L))
    }

    fun customCategories(): List<CustomCategory> = readableDatabase.query("custom_categories", null,
        null, null, null, null, "direction ASC, rowid ASC").use { cursor -> buildList {
        while (cursor.moveToNext()) add(CustomCategory(cursor.getString(cursor.getColumnIndexOrThrow("name")),
            Direction.valueOf(cursor.getString(cursor.getColumnIndexOrThrow("direction")))))
    } }

    @Synchronized
    fun addCategory(category: CustomCategory): Boolean {
        category.validate()
        return writableDatabase.insertWithOnConflict("custom_categories", null, categoryValues(category),
            SQLiteDatabase.CONFLICT_IGNORE) != -1L
    }

    @Synchronized fun deleteCategory(category: CustomCategory) {
        category.validate()
        // Past bills keep their original category text after removal from the picker.
        writableDatabase.delete("custom_categories", "direction = ? AND name = ?",
            arrayOf(category.direction.name, category.name))
    }

    @Synchronized
    fun merge(records: List<LedgerRecord>, accounts: List<LedgerAccount> = emptyList(),
              categories: List<CustomCategory> = emptyList(), createAccountBaselines: Boolean = true): Int {
        val db = writableDatabase
        db.beginTransaction()
        try {
            var imported = 0
            records.forEach { record ->
                // UUIDs identify records in repeated backups. Do not overwrite subsequent local edits.
                val exists = db.rawQuery("SELECT 1 FROM records WHERE uid = ?", arrayOf(record.uid)).use { it.moveToFirst() }
                if (!exists) {
                    val id = db.insertOrThrow("records", null, values(record.copy(id = 0, duplicateId = null)))
                    persistIdentities(db,id,identities(record))
                    linkMerchantIcon(db, id, record.bill.merchant, null)
                    imported++
                }
            }
            accounts.forEach { account ->
                account.validate()
                val exists = db.rawQuery("SELECT 1 FROM accounts WHERE uid = ?", arrayOf(account.uid)).use { it.moveToFirst() }
                if (!exists) db.insertOrThrow("accounts", null, accountValues(account.copy(id = 0)))
            }
            if (createAccountBaselines) ensureAccountBaselines(db, System.currentTimeMillis())
            categories.forEach { category ->
                category.validate()
                db.insertWithOnConflict("custom_categories", null, categoryValues(category), SQLiteDatabase.CONFLICT_IGNORE)
            }
            db.setTransactionSuccessful()
            return imported
        } finally { db.endTransaction() }
    }

    /** Cloud updates preserve local row IDs used by the current UI and recognition links. */
    @Synchronized fun applySyncedRecord(record: LedgerRecord, history: List<RestoredCaptureHistory>, icon: ByteArray?,
                                        image: (RestoredCaptureHistory)->ByteArray?) {
        LedgerBackup.validateHistory(record,history)
        val db=writableDatabase
        db.beginTransaction()
        try {
            val oldId=db.rawQuery("SELECT id FROM records WHERE uid=?",arrayOf(record.uid)).use { if(it.moveToFirst())it.getLong(0) else null }
            val id=oldId ?: db.insertOrThrow("records",null,values(record.copy(id=0,duplicateId=null)))
            if(oldId!=null) {
                db.update("records",values(record.copy(id=id,duplicateId=null)),"id=?",arrayOf(id.toString()))
                db.delete("record_deletions","record_id=?",arrayOf(id.toString()))
                captureHistory(id).forEach { screenshots.release(historyOwner(id,it.sequence)) }
                db.delete("capture_history","record_id=?",arrayOf(id.toString()))
            }
            persistIdentities(db,id,identities(record))
            linkMerchantIcon(db,id,record.bill.merchant,icon)
            restoreHistory(id,history,image)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    @Synchronized fun applySyncedDuplicate(uid:String, duplicateUid:String?) {
        val duplicateId=duplicateUid?.let { activeRecordIdsByUid()[it] }
        writableDatabase.update("records",ContentValues().apply { put("duplicate_id",duplicateId) },"uid=?",arrayOf(uid))
    }

    internal fun snapshotValues(snapshot: AccountSnapshot) = ContentValues().apply {
        put("uid", snapshot.uid)
        put("account_uid", snapshot.accountUid)
        put("account_name", snapshot.accountName)
        put("account_kind", snapshot.accountKind)
        put("account_type", snapshot.accountType.name)
        if (snapshot.previousCents == null) putNull("previous_cents") else put("previous_cents", snapshot.previousCents)
        put("amount_cents", snapshot.amountCents)
        put("description", snapshot.description)
        put("event_type", snapshot.eventType)
        if (snapshot.batchUid == null) putNull("batch_uid") else put("batch_uid", snapshot.batchUid)
        put("recorded_at", snapshot.recordedAt)
    }

    private fun readSnapshot(cursor: Cursor): AccountSnapshot {
        val prevIdx = cursor.getColumnIndexOrThrow("previous_cents")
        val batchIdx = cursor.getColumnIndexOrThrow("batch_uid")
        return AccountSnapshot(
            id = cursor.getLong(cursor.getColumnIndexOrThrow("id")),
            uid = cursor.getString(cursor.getColumnIndexOrThrow("uid")),
            accountUid = cursor.getString(cursor.getColumnIndexOrThrow("account_uid")),
            accountName = cursor.getString(cursor.getColumnIndexOrThrow("account_name")),
            accountKind = cursor.getString(cursor.getColumnIndexOrThrow("account_kind")),
            accountType = AccountType.valueOf(cursor.getString(cursor.getColumnIndexOrThrow("account_type"))),
            previousCents = if (cursor.isNull(prevIdx)) null else cursor.getLong(prevIdx),
            amountCents = cursor.getLong(cursor.getColumnIndexOrThrow("amount_cents")),
            description = cursor.getString(cursor.getColumnIndexOrThrow("description")),
            eventType = cursor.getString(cursor.getColumnIndexOrThrow("event_type")),
            batchUid = if (cursor.isNull(batchIdx)) null else cursor.getString(batchIdx),
            recordedAt = cursor.getLong(cursor.getColumnIndexOrThrow("recorded_at")),
        )
    }

    private fun accountValues(account: LedgerAccount) = ContentValues().apply {
        put("uid", account.uid); put("name", account.name); put("description", account.description)
        put("amount", account.amountCents); put("kind", account.kind); put("type", account.type.name)
        put("bucket", account.bucket.name)
    }

    private fun categoryValues(category: CustomCategory) = ContentValues().apply {
        put("name", category.name); put("direction", category.direction.name)
    }

    private fun readAccount(cursor: Cursor): LedgerAccount {
        val kind = cursor.getString(cursor.getColumnIndexOrThrow("kind"))
        val type = AccountType.valueOf(cursor.getString(cursor.getColumnIndexOrThrow("type")))
        val bucketIdx = cursor.getColumnIndex("bucket")
        val bucket = if (bucketIdx >= 0 && !cursor.isNull(bucketIdx)) {
            AccountBucket.valueOf(cursor.getString(bucketIdx))
        } else {
            LedgerAccount.defaultBucket(kind, type)
        }
        return LedgerAccount(
            id = cursor.getLong(cursor.getColumnIndexOrThrow("id")),
            uid = cursor.getString(cursor.getColumnIndexOrThrow("uid")),
            name = cursor.getString(cursor.getColumnIndexOrThrow("name")),
            description = cursor.getString(cursor.getColumnIndexOrThrow("description")),
            amountCents = cursor.getLong(cursor.getColumnIndexOrThrow("amount")),
            kind = kind,
            type = type,
            bucket = bucket,
        )
    }

    private fun query(where: String?, args: Array<String>?): List<LedgerRecord> = readableDatabase.query(
        "records", null, "NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id)"+(where?.let { " AND ($it)" }?:""), args, null, null, "occurred_at DESC, id DESC").use { cursor ->
        buildList { while (cursor.moveToNext()) add(read(cursor)) }
    }

    private fun values(r: LedgerRecord) = ContentValues().apply {
        val cleanStatus = normalizeReimburseStatus(r.bill.direction, r.reimburseStatus)
        val cleanExclude = if (r.bill.direction == Direction.EXPENSE && r.excludeFromBudget) 1 else 0
        put("uid", r.uid); put("source", r.capture.source.name); put("origin", r.capture.origin)
        put("raw_text", r.capture.text); put("received_at", r.capture.receivedAt)
        put("amount", r.bill.amountCents); put("direction", r.bill.direction?.name)
        put("merchant", r.bill.merchant); put("category", r.bill.category)
        put("occurred_at", r.bill.occurredAt); put("transaction_id", r.bill.transactionId)
        put("reliable", if (r.bill.reliable) 1 else 0); put("time_explicit", if (r.bill.timeExplicit) 1 else 0)
        put("state", r.state.name); put("reason", r.reason); put("duplicate_id", r.duplicateId)
        put("note", r.note)
        put("source_type",r.sourceType); put("source_ref_id",r.sourceRefId); put("idempotency_key",r.idempotencyKey)
        put("book_uid", normalizeBookUid(r.bookUid))
        put("reimburse_status", cleanStatus)
        put("exclude_from_budget", cleanExclude)
        if (r.reimbursedAt == null || cleanStatus != "REIMBURSED") putNull("reimbursed_at") else put("reimbursed_at", r.reimbursedAt)
        if (r.reimbursedNote.isNullOrBlank() || cleanStatus == "NONE") putNull("reimbursed_note") else put("reimbursed_note", r.reimbursedNote)
        if (r.authorName.isNullOrBlank()) putNull("author_name") else put("author_name", r.authorName)
        put("split_members", normalizeSplitMembers(r.splitMembers).joinToString(","))
        put("transaction_identities",TransactionIdentities.encode(identities(r)))
        put("refund_provider", r.bill.refund?.provider);put("refund_original", r.bill.refund?.originalAmountCents)
        put("refund_amount", r.bill.refund?.refundedCents);put("refund_mode",r.bill.refund?.mode);put("refund_id",r.bill.refund?.refundId)
    }

    private fun read(c: Cursor): LedgerRecord {
        fun text(key: String) = c.getString(c.getColumnIndexOrThrow(key))
        fun number(key: String) = c.getLong(c.getColumnIndexOrThrow(key))
        fun optionalNumber(key: String): Long? = c.getColumnIndexOrThrow(key).let { if (c.isNull(it)) null else c.getLong(it) }
        fun optionalText(key: String): String? = c.getColumnIndexOrThrow(key).let { if (c.isNull(it)) null else c.getString(it) }
        fun optColNumber(key: String): Long? = c.getColumnIndex(key).let { if (it >= 0 && !c.isNull(it)) c.getLong(it) else null }
        fun optColText(key: String): String? = c.getColumnIndex(key).let { if (it >= 0 && !c.isNull(it)) c.getString(it) else null }
        val direction = optionalText("direction")?.let(Direction::valueOf)
        return LedgerRecord(number("id"), text("uid"), Capture(Source.valueOf(text("source")),
            text("origin"), text("raw_text"), number("received_at")),
            ParsedBill(optionalNumber("amount"), direction,
                text("merchant"), text("category"), number("occurred_at"), optionalText("transaction_id"),
                number("reliable") == 1L, text("reason"), number("time_explicit") == 1L,
                optionalText("refund_provider")?.let { RefundInfo(it,number("refund_original"),number("refund_amount"),text("refund_mode"),optionalText("refund_id")) }),
            RecordState.valueOf(text("state")), text("reason"), optionalNumber("duplicate_id"), text("note"),
            TransactionIdentities.decode(text("transaction_identities")), optionalText("source_type"),
            optionalText("source_ref_id"), optionalText("idempotency_key"), optionalText("book_uid"),
            reimburseStatus = normalizeReimburseStatus(direction, optColText("reimburse_status")),
            excludeFromBudget = (optColNumber("exclude_from_budget") ?: 0L) == 1L,
            reimbursedAt = optColNumber("reimbursed_at"),
            reimbursedNote = optColText("reimbursed_note"),
            authorName = optColText("author_name"),
            splitMembers = optColText("split_members")?.split(',')?.let(::normalizeSplitMembers).orEmpty())
    }
}
