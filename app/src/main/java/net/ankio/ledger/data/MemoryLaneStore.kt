package net.ankio.ledger.data

import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.MemoryLaneEngine
import net.ankio.ledger.core.RecordState
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.Locale

/** On-demand read/query coordinator and note helper for Memory Lane ("时光手账与票据拍立得画廊"). */
internal object MemoryLaneStore {
    private val DATE_ISO_PATTERN = Regex("^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$")

    internal data class GalleryRequest(
        val filter: MemoryLaneEngine.Filter,
        val bookScope: String,
        val includeAllBookBills: Boolean,
        val cursor: MemoryLaneEngine.Cursor?,
        val limit: Int,
        val maskAmounts: Boolean,
    )

    internal data class EchoRequest(
        val dateIso: String,
        val bookScope: String,
        val maskAmounts: Boolean,
    )

    internal fun parseGalleryRequest(rawJson: String): GalleryRequest {
        val obj = if (rawJson.isBlank()) JSONObject() else JSONObject(rawJson)
        val filter = MemoryLaneEngine.Filter.parse(obj.optString("filter", "ALL"))
        val bookScope = MemoryLaneEngine.normalizeBookScope(obj.optString("bookScope", "ALL"))
        val includeAllBookBills = obj.optBoolean("includeAllBookBills", false)
        val hasCursor = obj.has("cursorOccurredAt") && !obj.isNull("cursorOccurredAt") &&
            obj.has("cursorSortKey") && !obj.isNull("cursorSortKey")
        val cursor = if (hasCursor) {
            MemoryLaneEngine.Cursor(
                occurredAt = obj.getLong("cursorOccurredAt"),
                sortKey = obj.getLong("cursorSortKey"),
            )
        } else {
            null
        }
        val limit = obj.optInt("limit", MemoryLaneEngine.DEFAULT_PAGE_LIMIT)
            .coerceIn(1, MemoryLaneEngine.MAX_PAGE_LIMIT)
        val maskAmounts = obj.optBoolean("maskAmounts", false)
        return GalleryRequest(
            filter = filter,
            bookScope = bookScope,
            includeAllBookBills = includeAllBookBills,
            cursor = cursor,
            limit = limit,
            maskAmounts = maskAmounts,
        )
    }

    internal fun parseEchoRequest(rawInput: String): EchoRequest {
        val trimmed = rawInput.trim()
        return if (trimmed.startsWith("{")) {
            val obj = JSONObject(trimmed)
            val dateIso = obj.optString("dateIso", "").trim()
            validateIsoDate(dateIso)
            EchoRequest(
                dateIso = dateIso,
                bookScope = MemoryLaneEngine.normalizeBookScope(obj.optString("bookScope", "ALL")),
                maskAmounts = obj.optBoolean("maskAmounts", false),
            )
        } else {
            validateIsoDate(trimmed)
            EchoRequest(dateIso = trimmed, bookScope = "ALL", maskAmounts = false)
        }
    }

    internal fun validateIsoDate(raw: String): LocalDate {
        val trimmed = raw.trim()
        require(DATE_ISO_PATTERN.matches(trimmed)) { "日期格式无效" }
        return LocalDate.parse(trimmed)
    }

    internal fun computeEchoCandidateDates(targetDate: LocalDate, earliestYear: Int): List<LocalDate> =
        buildList {
            for (y in earliestYear until targetDate.year) {
                val monthLen = YearMonth.of(y, targetDate.monthValue).lengthOfMonth()
                if (targetDate.dayOfMonth <= monthLen) {
                    add(LocalDate.of(y, targetDate.monthValue, targetDate.dayOfMonth))
                }
                if (targetDate.monthValue == 2 && targetDate.dayOfMonth == 28 && !targetDate.isLeapYear && monthLen == 29) {
                    add(LocalDate.of(y, 2, 29))
                }
            }
            val prevMonth = YearMonth.from(targetDate).minusMonths(1)
            if (targetDate.dayOfMonth <= prevMonth.lengthOfMonth()) {
                add(targetDate.minusMonths(1))
            }
        }.distinct()

    internal fun extractScreenshotRecordIds(databaseName: String, availableOwners: Set<String>): Set<Long> {
        val prefix = "ledger:$databaseName:"
        val ids = HashSet<Long>()
        for (owner in availableOwners) {
            if (!owner.startsWith(prefix)) continue
            val tail = owner.substring(prefix.length)
            val id = tail.toLongOrNull()
            if (id != null && id > 0L) ids.add(id)
        }
        return ids
    }

    internal fun screenshotRecordIds(store: LedgerStore, screenshots: ScreenshotStore): Set<Long> =
        extractScreenshotRecordIds(store.databaseName, screenshots.availableOwners())

    internal fun wishThumbUrl(photoKey: String): String =
        "https://appassets.androidplatform.net/wish-photo/$photoKey"

    internal fun wishFullUrl(photoKey: String): String =
        "https://appassets.androidplatform.net/wish-photo/$photoKey?full=1"

    internal fun recordThumbUrl(recordId: Long): String =
        "https://appassets.androidplatform.net/record-capture/$recordId.jpg?thumb=1"

    internal fun recordFullUrl(recordId: Long): String =
        "https://appassets.androidplatform.net/record-capture/$recordId.jpg"

    private data class FulfilledWishRow(
        val id: Long,
        val name: String,
        val icon: String,
        val createdAt: Long,
        val fulfilledAt: Long,
        val amountCents: Long,
        val photoKey: String?,
        val hasLocalPhoto: Boolean,
        val fulfillmentBillUid: String?,
        val savedDays: Int,
    )

    fun queryGallery(
        store: LedgerStore,
        screenshots: ScreenshotStore,
        wishPhotos: WishPhotos,
        categoryIcons: CategoryIcons?,
        rawJson: String,
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val req = parseGalleryRequest(rawJson)
        val db = store.readableDatabase
        val dbName = store.databaseName
        val booksList = store.books(includeDeleted = false)
        val allBookNames = store.books(includeDeleted = true).associate { it.uid.lowercase(Locale.ROOT) to it.name }
        val activeBookUid = store.activeBookUid()
        val screenshotIds = screenshotRecordIds(store, screenshots)

        val fulfilledWishes = loadFulfilledWishes(db, wishPhotos, dbName, zone)
        val wishByBillUid = HashMap<String, FulfilledWishRow>()
        for (w in fulfilledWishes) {
            if (!w.fulfillmentBillUid.isNullOrBlank()) {
                wishByBillUid[w.fulfillmentBillUid] = w
            }
        }

        val entries = ArrayList<MemoryLaneEngine.MemoryEntry>()
        val matchedWishIds = HashSet<Long>()

        val whereParts = mutableListOf(
            "r.state = 'POSTED'",
            "COALESCE(r.reimburse_offset_batch_uid, '') = ''",
            "NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)",
            AaModels.NOT_SETTLEMENT_SQL,
        )
        val args = mutableListOf<String>()
        when (req.bookScope) {
            "ALL" -> Unit
            "DEFAULT" -> whereParts.add("COALESCE(r.book_uid, '') = ''")
            else -> {
                whereParts.add("LOWER(COALESCE(r.book_uid, '')) = ?")
                args.add(req.bookScope)
            }
        }

        val sql = """SELECT r.id, r.uid, r.merchant, r.category, r.amount, r.direction,
                            r.occurred_at, r.note, r.book_uid
                     FROM records r
                     WHERE ${whereParts.joinToString(" AND ")}
                     ORDER BY r.occurred_at DESC, r.id DESC"""

        db.rawQuery(sql, args.toTypedArray()).use { c ->
            while (c.moveToNext()) {
                val recordId = c.getLong(0)
                val recordUid = c.getString(1)
                val merchant = c.getString(2).orEmpty()
                val category = c.getString(3).orEmpty()
                val amountCents = if (c.isNull(4)) 0L else c.getLong(4)
                val dirName = if (c.isNull(5)) Direction.EXPENSE.name else c.getString(5)
                val direction = runCatching { Direction.valueOf(dirName) }.getOrDefault(Direction.EXPENSE)
                val occurredAt = c.getLong(6)
                val note = c.getString(7).orEmpty()
                val bookUid = if (c.isNull(8)) null else store.normalizeBookUid(c.getString(8))
                val bookName = bookUid?.let { allBookNames[it] } ?: LedgerBook.DEFAULT_NAME

                val linkedWish = wishByBillUid[recordUid]
                if (linkedWish != null) matchedWishIds.add(linkedWish.id)

                val hasScreenshot = recordId in screenshotIds
                val hasWishPhoto = linkedWish != null && linkedWish.photoKey != null && linkedWish.hasLocalPhoto
                val hasPhoto = hasScreenshot || hasWishPhoto
                val tags = MemoryLaneEngine.extractTags(note)
                val story = MemoryLaneEngine.cleanStoryNote(note)
                val isHighlight = amountCents >= MemoryLaneEngine.DEFAULT_HIGHLIGHT_THRESHOLD_CENTS
                val isWish = linkedWish != null
                val qualifiesBase = isWish || hasPhoto || isHighlight || tags.isNotEmpty() ||
                    (req.includeAllBookBills && bookUid != null && req.bookScope !in setOf("ALL", "DEFAULT"))
                if (!qualifiesBase) continue

                val kind = when {
                    isWish -> MemoryLaneEngine.Kind.WISH
                    hasPhoto -> MemoryLaneEngine.Kind.BILL_PHOTO
                    isHighlight -> MemoryLaneEngine.Kind.HIGHLIGHT
                    tags.isNotEmpty() -> MemoryLaneEngine.Kind.TAG_STAMP
                    else -> MemoryLaneEngine.Kind.BOOK_BILL
                }

                entries.add(
                    MemoryLaneEngine.MemoryEntry(
                        kind = kind,
                        recordId = recordId,
                        recordUid = recordUid,
                        wishId = linkedWish?.id,
                        occurredAt = occurredAt,
                        title = merchant.ifBlank { linkedWish?.name ?: category.ifBlank { "日常消费" } },
                        category = category.ifBlank { "其他" },
                        direction = direction,
                        amountCents = amountCents,
                        story = story,
                        tags = tags,
                        hasPhoto = hasPhoto,
                        hasScreenshot = hasScreenshot,
                        wishPhotoKey = if (hasWishPhoto) linkedWish?.photoKey else null,
                        wishSavedDays = linkedWish?.savedDays,
                        isWishFulfilled = isWish,
                        isHighlight = isHighlight,
                        bookUid = bookUid,
                        bookName = bookName,
                    ),
                )
            }
        }

        // Add standalone fulfilled wishes (or those without a matched bill row) in default book scope
        if (req.bookScope == "ALL" || req.bookScope == "DEFAULT") {
            for (wish in fulfilledWishes) {
                if (wish.id in matchedWishIds) continue
                entries.add(
                    MemoryLaneEngine.MemoryEntry(
                        kind = MemoryLaneEngine.Kind.WISH,
                        recordId = null,
                        recordUid = null,
                        wishId = wish.id,
                        occurredAt = wish.fulfilledAt,
                        title = wish.name,
                        category = "心愿达成",
                        direction = Direction.EXPENSE,
                        amountCents = wish.amountCents,
                        story = "心愿罐存满 ${wish.savedDays} 天，终于如愿以偿",
                        tags = listOf("心愿达成"),
                        hasPhoto = wish.hasLocalPhoto && wish.photoKey != null,
                        hasScreenshot = false,
                        wishPhotoKey = if (wish.hasLocalPhoto) wish.photoKey else null,
                        wishSavedDays = wish.savedDays,
                        isWishFulfilled = true,
                        isHighlight = wish.amountCents >= MemoryLaneEngine.DEFAULT_HIGHLIGHT_THRESHOLD_CENTS,
                        bookUid = null,
                        bookName = LedgerBook.DEFAULT_NAME,
                    ),
                )
            }
        }

        val page = MemoryLaneEngine.filterAndPaginate(
            entries = entries,
            filter = req.filter,
            bookScope = req.bookScope,
            cursor = req.cursor,
            limit = req.limit,
            includeAllBookBills = req.includeAllBookBills,
        )

        val zeroDaysCache = HashMap<String, Pair<Int, Int>>()
        val itemsJson = JSONArray()
        for (item in page.items) {
            val ym = Instant.ofEpochMilli(item.occurredAt).atZone(zone).let {
                "${it.year}-${it.monthValue.toString().padStart(2, '0')}"
            }
            val zeroKey = "${ym}:${item.bookUid.orEmpty()}"
            val zeroStats = zeroDaysCache.getOrPut(zeroKey) {
                store.zeroSpendStats(ym, item.bookUid, zone = zone)
            }

            val wishKey = item.wishPhotoKey
            val thumbUrl = when {
                wishKey != null -> wishThumbUrl(wishKey)
                item.hasScreenshot && item.recordId != null -> recordThumbUrl(item.recordId!!)
                else -> null
            }
            val fullImageUrl = when {
                wishKey != null -> wishFullUrl(wishKey)
                item.hasScreenshot && item.recordId != null -> recordFullUrl(item.recordId!!)
                else -> null
            }
            val originalScreenshotUrl = if (item.hasScreenshot && item.recordId != null) {
                recordFullUrl(item.recordId!!)
            } else {
                null
            }

            val billIconId = item.recordUid?.let { uid -> categoryIcons?.billIcon(dbName, uid) }
            val stableId = if (item.recordId != null) "rec:${item.recordId}" else "wish:${item.wishId}"

            itemsJson.put(
                JSONObject()
                    .put("id", stableId)
                    .put("kind", item.kind.name)
                    .put("recordId", item.recordId ?: JSONObject.NULL)
                    .put("wishId", item.wishId ?: JSONObject.NULL)
                    .put("occurredAt", item.occurredAt)
                    .put("sortKey", item.sortKey)
                    .put("title", item.title)
                    .put("category", item.category)
                    .put("direction", item.direction.name)
                    .put("amountCents", if (req.maskAmounts) JSONObject.NULL else item.amountCents)
                    .put("displayAmount", MemoryLaneEngine.formatCompactYuan(item.amountCents, req.maskAmounts))
                    .put("fullAmount", MemoryLaneEngine.formatFullYuan(item.amountCents, req.maskAmounts))
                    .put("masked", req.maskAmounts)
                    .put("story", item.story)
                    .put("tags", JSONArray(item.tags))
                    .put("hasPhoto", item.hasPhoto)
                    .put("hasScreenshot", item.hasScreenshot)
                    .put("thumbUrl", thumbUrl ?: JSONObject.NULL)
                    .put("fullImageUrl", fullImageUrl ?: JSONObject.NULL)
                    .put("originalScreenshotUrl", originalScreenshotUrl ?: JSONObject.NULL)
                    .put("billIconId", billIconId ?: JSONObject.NULL)
                    .put("wishSavedDays", item.wishSavedDays ?: JSONObject.NULL)
                    .put("isWishFulfilled", item.isWishFulfilled)
                    .put("isHighlight", item.isHighlight)
                    .put("bookUid", item.bookUid ?: JSONObject.NULL)
                    .put("bookName", item.bookName)
                    .put("monthZeroSpendDays", zeroStats.first),
            )
        }

        val booksArray = JSONArray().apply {
            put(
                JSONObject()
                    .put("uid", "DEFAULT")
                    .put("name", LedgerBook.DEFAULT_NAME)
                    .put("icon", "daily")
                    .put("isDefault", true),
            )
            for (b in booksList) {
                put(
                    JSONObject()
                        .put("uid", b.uid)
                        .put("name", b.name)
                        .put("icon", b.icon)
                        .put("isDefault", false),
                )
            }
        }

        val nextCursorJson = page.nextCursor?.let {
            JSONObject().put("occurredAt", it.occurredAt).put("sortKey", it.sortKey)
        } ?: JSONObject.NULL

        return JSONObject()
            .put("ok", true)
            .put("items", itemsJson)
            .put("hasMore", page.hasMore)
            .put("nextCursor", nextCursorJson)
            .put("books", booksArray)
            .put("activeBookUid", activeBookUid ?: JSONObject.NULL)
            .put("masked", req.maskAmounts)
    }

    fun queryEcho(
        store: LedgerStore,
        screenshots: ScreenshotStore,
        wishPhotos: WishPhotos,
        categoryIcons: CategoryIcons?,
        rawInput: String,
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject {
        val req = parseEchoRequest(rawInput)
        val targetDate = LocalDate.parse(req.dateIso)
        val db = store.readableDatabase
        val dbName = store.databaseName
        val allBookNames = store.books(includeDeleted = true).associate { it.uid.lowercase(Locale.ROOT) to it.name }

        val minRecordAt = db.rawQuery(
            "SELECT MIN(occurred_at) FROM records WHERE state='POSTED' AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=records.id)",
            null,
        ).use { c -> if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else null }

        val minWishAt = db.rawQuery(
            "SELECT MIN(fulfilled_at) FROM wishes WHERE status='FULFILLED' AND fulfilled_at IS NOT NULL",
            null,
        ).use { c -> if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else null }

        val earliestMs = listOfNotNull(minRecordAt, minWishAt).minOrNull()
        if (earliestMs == null) {
            return JSONObject().put("ok", true).put("found", false)
        }
        val earliestYear = Instant.ofEpochMilli(earliestMs).atZone(zone).year
        val candidateDates = computeEchoCandidateDates(targetDate, earliestYear)

        if (candidateDates.isEmpty()) {
            return JSONObject().put("ok", true).put("found", false)
        }

        val dayWindows = candidateDates.map { d ->
            val start = d.atStartOfDay(zone).toInstant().toEpochMilli()
            val end = d.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
            Triple(d, start, end)
        }

        val windowSql = dayWindows.joinToString(" OR ") { "(r.occurred_at >= ? AND r.occurred_at < ?)" }
        val args = mutableListOf<String>()
        for ((_, s, e) in dayWindows) {
            args.add(s.toString())
            args.add(e.toString())
        }
        val bookSql = when (req.bookScope) {
            "ALL" -> ""
            "DEFAULT" -> " AND COALESCE(r.book_uid, '') = ''"
            else -> {
                args.add(req.bookScope)
                " AND LOWER(COALESCE(r.book_uid, '')) = ?"
            }
        }

        val rawBills = mutableListOf<Triple<Long, String, MemoryLaneEngine.EchoCandidate>>()
        val recordIds = HashSet<Long>()
        val recSql = """SELECT r.id, r.uid, r.merchant, r.category, r.amount, r.direction, r.occurred_at, r.note, r.book_uid
                        FROM records r
                        WHERE r.state = 'POSTED'
                          AND COALESCE(r.reimburse_offset_batch_uid, '') = ''
                          AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
                          AND ${AaModels.NOT_SETTLEMENT_SQL}
                          AND ($windowSql)
                          $bookSql
                        ORDER BY r.occurred_at DESC, r.id DESC"""

        db.rawQuery(recSql, args.toTypedArray()).use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val uid = c.getString(1)
                val merchant = c.getString(2).orEmpty()
                val category = c.getString(3).orEmpty()
                val amount = if (c.isNull(4)) 0L else c.getLong(4)
                val dir = runCatching { Direction.valueOf(c.getString(5) ?: Direction.EXPENSE.name) }
                    .getOrDefault(Direction.EXPENSE)
                val occurredAt = c.getLong(6)
                val note = c.getString(7).orEmpty()
                val bookUid = if (c.isNull(8)) null else store.normalizeBookUid(c.getString(8))
                val bookName = bookUid?.let { allBookNames[it] } ?: LedgerBook.DEFAULT_NAME
                val localDate = Instant.ofEpochMilli(occurredAt).atZone(zone).toLocalDate()
                recordIds.add(id)
                rawBills.add(
                    Triple(
                        id,
                        uid,
                        MemoryLaneEngine.EchoCandidate(
                            recordId = id,
                            wishId = null,
                            date = localDate,
                            occurredAt = occurredAt,
                            title = merchant.ifBlank { category.ifBlank { "日常记账" } },
                            category = category.ifBlank { "其他" },
                            direction = dir,
                            amountCents = amount,
                            hasPhoto = false,
                            hasStoryOrTag = note.isNotBlank(),
                            isWishFulfilled = false,
                            bookUid = bookUid,
                            bookName = bookName,
                        ),
                    ),
                )
            }
        }

        val availableOwners = store.availableScreenshotOwners(recordIds)
        val shotIds = store.screenshotIds(availableOwners, recordIds)
        val candidates = ArrayList<MemoryLaneEngine.EchoCandidate>(rawBills.size)
        val uidToBill = HashMap<String, MemoryLaneEngine.EchoCandidate>()
        for ((id, uid, base) in rawBills) {
            val withShot = base.copy(hasPhoto = id in shotIds)
            candidates.add(withShot)
            uidToBill[uid] = withShot
        }

        if (req.bookScope == "ALL" || req.bookScope == "DEFAULT") {
            val wishWindowSql = dayWindows.joinToString(" OR ") { "(w.fulfilled_at >= ? AND w.fulfilled_at < ?)" }
            val wishArgs = mutableListOf<String>()
            for ((_, s, e) in dayWindows) {
                wishArgs.add(s.toString())
                wishArgs.add(e.toString())
            }
            db.rawQuery(
                """SELECT w.id, w.name, w.fulfilled_at, COALESCE(w.actual_spend_cents, w.saved_cents), w.memorial_photo_key, w.fulfillment_bill_uid
                   FROM wishes w
                   WHERE w.status = 'FULFILLED' AND w.fulfilled_at IS NOT NULL AND ($wishWindowSql)""",
                wishArgs.toTypedArray(),
            ).use { c ->
                while (c.moveToNext()) {
                    val wishId = c.getLong(0)
                    val wishName = c.getString(1).orEmpty()
                    val fulfilledAt = c.getLong(2)
                    val spend = c.getLong(3)
                    val photoKey = if (c.isNull(4)) null else c.getString(4)
                    val billUid = if (c.isNull(5)) null else c.getString(5)
                    val hasWishPhoto = photoKey != null && wishPhotos.exists(dbName, photoKey)
                    val linked = billUid?.let { uidToBill[it] }
                    if (linked != null) {
                        val idx = candidates.indexOfFirst { it.recordId == linked.recordId }
                        if (idx >= 0) {
                            candidates[idx] = linked.copy(
                                wishId = wishId,
                                hasPhoto = linked.hasPhoto || hasWishPhoto,
                                isWishFulfilled = true,
                            )
                        }
                    } else {
                        val localDate = Instant.ofEpochMilli(fulfilledAt).atZone(zone).toLocalDate()
                        candidates.add(
                            MemoryLaneEngine.EchoCandidate(
                                recordId = null,
                                wishId = wishId,
                                date = localDate,
                                occurredAt = fulfilledAt,
                                title = wishName.ifBlank { "心愿达成" },
                                category = "心愿达成",
                                direction = Direction.EXPENSE,
                                amountCents = spend,
                                hasPhoto = hasWishPhoto,
                                hasStoryOrTag = true,
                                isWishFulfilled = true,
                                bookUid = null,
                                bookName = LedgerBook.DEFAULT_NAME,
                            ),
                        )
                    }
                }
            }
        }

        val match = MemoryLaneEngine.selectMemoryEcho(
            targetDate = targetDate,
            candidates = candidates,
            bookScope = req.bookScope,
            maskAmounts = req.maskAmounts,
        ) ?: return JSONObject().put("ok", true).put("found", false)

        val best = match.candidate
        val uidForIcon = best.recordId?.let { rid ->
            rawBills.firstOrNull { it.first == rid }?.second
        }
        val billIconId = uidForIcon?.let { uid -> categoryIcons?.billIcon(dbName, uid) }
        return JSONObject()
            .put("ok", true)
            .put("found", true)
            .put("periodKind", match.periodKind)
            .put("relativeLabel", match.relativeLabel)
            .put("copyText", match.copyText)
            .put("displayAmount", match.displayAmount)
            .put("masked", req.maskAmounts)
            .put("recordId", best.recordId ?: JSONObject.NULL)
            .put("wishId", best.wishId ?: JSONObject.NULL)
            .put("title", best.title)
            .put("category", best.category)
            .put("direction", best.direction.name)
            .put("occurredAt", best.occurredAt)
            .put("billIconId", billIconId ?: JSONObject.NULL)
    }

    fun updateStoryNote(store: LedgerStore, rawJson: String): JSONObject {
        val obj = JSONObject(rawJson)
        val recordId = obj.optLong("recordId", 0L)
        require(recordId > 0L) { "该纪念卡暂不支持编辑账单手账话" }
        val story = obj.optString("story", "").trim()
        require(story.length <= 500) { "手账话最多 500 字" }

        val saved = synchronized(store) {
            val existing = requireNotNull(store.get(recordId)) { "账单已不存在" }
            require(existing.state == RecordState.POSTED) { "请先确认入账后再编辑手账话" }
            val merged = MemoryLaneEngine.mergeStoryAndTags(story, existing.note)
            store.saveEdited(existing.copy(note = merged))
        }
        return JSONObject()
            .put("ok", true)
            .put("recordId", saved.id)
            .put("story", MemoryLaneEngine.cleanStoryNote(saved.note))
            .put("tags", JSONArray(MemoryLaneEngine.extractTags(saved.note)))
            .put("note", saved.note)
    }

    private fun loadFulfilledWishes(
        db: android.database.sqlite.SQLiteDatabase,
        wishPhotos: WishPhotos,
        dbName: String,
        zone: ZoneId,
    ): List<FulfilledWishRow> {
        val rows = ArrayList<FulfilledWishRow>()
        db.rawQuery(
            """SELECT id, name, icon, created_at, fulfilled_at,
                      COALESCE(actual_spend_cents, saved_cents), memorial_photo_key, fulfillment_bill_uid
               FROM wishes
               WHERE status = 'FULFILLED' AND fulfilled_at IS NOT NULL
               ORDER BY fulfilled_at DESC, id DESC""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val name = c.getString(1).orEmpty()
                val icon = c.getString(2).orEmpty()
                val createdAt = c.getLong(3)
                val fulfilledAt = c.getLong(4)
                val amount = c.getLong(5)
                val photoKey = if (c.isNull(6)) null else c.getString(6)
                val billUid = if (c.isNull(7)) null else c.getString(7)
                val hasLocal = photoKey != null && wishPhotos.exists(dbName, photoKey)
                val savedDays = if (createdAt <= 0L) 1 else {
                    val startDate = Instant.ofEpochMilli(createdAt).atZone(zone).toLocalDate()
                    val endDate = Instant.ofEpochMilli(fulfilledAt).atZone(zone).toLocalDate()
                    ChronoUnit.DAYS.between(startDate, endDate).toInt().coerceAtLeast(1)
                }
                rows.add(
                    FulfilledWishRow(
                        id = id,
                        name = name,
                        icon = icon,
                        createdAt = createdAt,
                        fulfilledAt = fulfilledAt,
                        amountCents = amount,
                        photoKey = photoKey,
                        hasLocalPhoto = hasLocal,
                        fulfillmentBillUid = billUid,
                        savedDays = savedDays,
                    ),
                )
            }
        }
        return rows
    }
}
