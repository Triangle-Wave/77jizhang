package net.ankio.ledger.core

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.LocalDate
import java.time.YearMonth
import java.util.Locale

/** Pure domain engine for Memory Lane ("时光手账与票据拍立得画廊") filtering, pagination, echo matching, and privacy masking. */
object MemoryLaneEngine {
    const val DEFAULT_HIGHLIGHT_THRESHOLD_CENTS: Long = 50_000L
    const val DEFAULT_PAGE_LIMIT: Int = 20
    const val MAX_PAGE_LIMIT: Int = 50

    private val INLINE_TAG_REGEX = Regex("#([^\\s#,，;；/、#]{1,20})")
    private val LEGACY_TAG_REGEX = Regex("(?:^|[；;]\\s*)标签：([^；;\\r\\n]+)")

    enum class Filter {
        ALL,
        PHOTO,
        WISH,
        HIGHLIGHT,
        ;

        companion object {
            fun parse(raw: String?): Filter = when (raw?.trim()?.uppercase(Locale.ROOT)) {
                "PHOTO" -> PHOTO
                "WISH" -> WISH
                "HIGHLIGHT" -> HIGHLIGHT
                else -> ALL
            }
        }
    }

    enum class Kind {
        WISH,
        BILL_PHOTO,
        HIGHLIGHT,
        TAG_STAMP,
        BOOK_BILL,
    }

    data class Cursor(
        val occurredAt: Long,
        val sortKey: Long,
    )

    data class MemoryEntry(
        val kind: Kind,
        val recordId: Long?,
        val recordUid: String?,
        val wishId: Long?,
        val occurredAt: Long,
        val title: String,
        val category: String,
        val direction: Direction,
        val amountCents: Long,
        val story: String,
        val tags: List<String>,
        val hasPhoto: Boolean,
        val hasScreenshot: Boolean,
        val wishPhotoKey: String?,
        val wishSavedDays: Int?,
        val isWishFulfilled: Boolean,
        val isHighlight: Boolean,
        val bookUid: String?,
        val bookName: String,
    ) {
        val sortKey: Long
            get() = computeSortKey(recordId, wishId)
    }

    data class PageResult(
        val items: List<MemoryEntry>,
        val nextCursor: Cursor?,
        val hasMore: Boolean,
    )

    data class EchoCandidate(
        val recordId: Long?,
        val wishId: Long?,
        val date: LocalDate,
        val occurredAt: Long,
        val title: String,
        val category: String,
        val direction: Direction,
        val amountCents: Long,
        val hasPhoto: Boolean,
        val hasStoryOrTag: Boolean,
        val isWishFulfilled: Boolean,
        val bookUid: String?,
        val bookName: String,
    )

    data class EchoMatch(
        val candidate: EchoCandidate,
        val periodKind: String,
        val relativeLabel: String,
        val displayAmount: String,
        val copyText: String,
    )

    fun computeSortKey(recordId: Long?, wishId: Long?): Long =
        if (recordId != null && recordId > 0L) recordId * 2L + 1L else (wishId ?: 0L) * 2L

    fun extractTags(note: String?): List<String> = BillTags.extract(note)

    /** Strips inline #tags and legacy tag suffix to leave a gentle human journal remark. */
    fun cleanStoryNote(note: String?): String {
        if (note.isNullOrBlank()) return ""
        val withoutInline = INLINE_TAG_REGEX.replace(note, " ")
        val withoutLegacy = LEGACY_TAG_REGEX.replace(withoutInline, " ")
        return withoutLegacy
            .replace(Regex("[ \\t]{2,}"), " ")
            .replace(Regex("\\s*\\r?\\n\\s*"), " ")
            .trim()
    }

    /** Replaces the human story sentence while retaining existing #tags within the note length limit. */
    fun mergeStoryAndTags(story: String, existingNote: String?, maxLength: Int = 500): String {
        val cleanStory = cleanStoryNote(story).take(maxLength).trim()
        val tags = extractTags(existingNote)
        val extraStoryTags = extractTags(story)
        val combinedTags = (extraStoryTags + tags).distinctBy { it.lowercase(Locale.ROOT) }
        if (combinedTags.isEmpty()) return cleanStory
        return BillTags.appendImportedTags(cleanStory, combinedTags, maxLength = maxLength)
    }

    fun formatCompactYuan(amountCents: Long, maskAmounts: Boolean): String {
        if (maskAmounts) return "¥****"
        val abs = kotlin.math.abs(amountCents)
        val prefix = if (amountCents < 0L) "−" else ""
        val symbols = DecimalFormatSymbols(Locale.US)
        val fmt = if (abs % 100L == 0L) {
            DecimalFormat("#,##0", symbols).format(abs / 100L)
        } else {
            DecimalFormat("#,##0.00", symbols).format(abs / 100.0)
        }
        return "${prefix}¥$fmt"
    }

    fun formatFullYuan(amountCents: Long, maskAmounts: Boolean): String {
        if (maskAmounts) return "¥****"
        val abs = kotlin.math.abs(amountCents)
        val prefix = if (amountCents < 0L) "−" else ""
        val symbols = DecimalFormatSymbols(Locale.US)
        val fmt = DecimalFormat("#,##0.00", symbols).format(abs / 100.0)
        return "${prefix}¥$fmt"
    }

    fun normalizeBookScope(bookScope: String?): String {
        val raw = bookScope?.trim().orEmpty()
        if (raw.isEmpty() || raw.equals("ALL", ignoreCase = true)) return "ALL"
        if (raw.equals("DEFAULT", ignoreCase = true)) return "DEFAULT"
        return raw.lowercase(Locale.ROOT)
    }

    fun matchesBookScope(entryBookUid: String?, bookScope: String): Boolean {
        val normalizedScope = normalizeBookScope(bookScope)
        val cleanEntryUid = entryBookUid?.trim()?.takeIf { it.isNotEmpty() }?.lowercase(Locale.ROOT)
        return when (normalizedScope) {
            "ALL" -> true
            "DEFAULT" -> cleanEntryUid == null
            else -> cleanEntryUid == normalizedScope
        }
    }

    fun filterAndPaginate(
        entries: List<MemoryEntry>,
        filter: Filter,
        bookScope: String,
        cursor: Cursor?,
        limit: Int,
        includeAllBookBills: Boolean = false,
    ): PageResult {
        val cappedLimit = limit.coerceIn(1, MAX_PAGE_LIMIT)
        val normalizedScope = normalizeBookScope(bookScope)
        val isSingleCustomBook = normalizedScope != "ALL" && normalizedScope != "DEFAULT"

        val sorted = entries
            .asSequence()
            .filter { matchesBookScope(it.bookUid, normalizedScope) }
            .filter { entry ->
                val qualifiesBase = entry.isWishFulfilled ||
                    entry.hasPhoto ||
                    entry.isHighlight ||
                    entry.tags.isNotEmpty() ||
                    (includeAllBookBills && isSingleCustomBook)
                if (!qualifiesBase) return@filter false
                when (filter) {
                    Filter.ALL -> true
                    Filter.PHOTO -> entry.hasPhoto
                    Filter.WISH -> entry.isWishFulfilled
                    Filter.HIGHLIGHT -> entry.isHighlight || entry.amountCents >= DEFAULT_HIGHLIGHT_THRESHOLD_CENTS
                }
            }
            .sortedWith(
                Comparator<MemoryEntry> { a, b ->
                    val cmpTime = b.occurredAt.compareTo(a.occurredAt)
                    if (cmpTime != 0) cmpTime else b.sortKey.compareTo(a.sortKey)
                },
            )
            .filter { entry ->
                if (cursor == null) true
                else {
                    entry.occurredAt < cursor.occurredAt ||
                        (entry.occurredAt == cursor.occurredAt && entry.sortKey < cursor.sortKey)
                }
            }
            .take(cappedLimit + 1)
            .toList()

        val hasMore = sorted.size > cappedLimit
        val page = if (hasMore) sorted.take(cappedLimit) else sorted
        val nextCursor = if (hasMore && page.isNotEmpty()) {
            val last = page.last()
            Cursor(last.occurredAt, last.sortKey)
        } else {
            null
        }
        return PageResult(page, nextCursor, hasMore)
    }

    /** Picks the most heartwarming historical echo on the same calendar day ("那年今日" > "上月今日"). */
    fun selectMemoryEcho(
        targetDate: LocalDate,
        candidates: List<EchoCandidate>,
        bookScope: String = "ALL",
        maskAmounts: Boolean = false,
    ): EchoMatch? {
        val scoped = candidates.filter { matchesBookScope(it.bookUid, bookScope) }
        if (scoped.isEmpty()) return null

        val rankComparator = Comparator<EchoCandidate> { a, b ->
            compareValuesBy(
                b,
                a,
                { it.isWishFulfilled },
                { it.hasPhoto },
                { it.hasStoryOrTag },
                { it.amountCents },
                { it.date.year },
                { it.occurredAt },
            )
        }

        // Priority 1: Same month & day in earlier years ("那年今日")
        val sameDayPastYears = scoped.filter { candidate ->
            candidate.date.year < targetDate.year && (
                (candidate.date.monthValue == targetDate.monthValue && candidate.date.dayOfMonth == targetDate.dayOfMonth) ||
                    (targetDate.monthValue == 2 && targetDate.dayOfMonth == 28 && !targetDate.isLeapYear &&
                        candidate.date.monthValue == 2 && candidate.date.dayOfMonth == 29)
                )
        }
        if (sameDayPastYears.isNotEmpty()) {
            val best = sameDayPastYears.minWith(rankComparator)
            val yearsAgo = (targetDate.year - best.date.year).coerceAtLeast(1)
            val label = if (yearsAgo == 1) "去年的今天" else "${yearsAgo}年前的今天"
            val amt = formatCompactYuan(best.amountCents, maskAmounts)
            val place = best.title.ifBlank { best.category.ifBlank { "一笔日常记忆" } }
            return EchoMatch(
                candidate = best,
                periodKind = "YEAR_AGO",
                relativeLabel = label,
                displayAmount = amt,
                copyText = "${label}在『${place}』记下 $amt",
            )
        }

        // Priority 2: Exact day one month earlier ("上月今日"), guarding month-length mismatches (e.g., Mar 31 -> Feb)
        val prevMonth = YearMonth.from(targetDate).minusMonths(1)
        if (targetDate.dayOfMonth <= prevMonth.lengthOfMonth()) {
            val oneMonthAgoDate = targetDate.minusMonths(1)
            val prevMonthCandidates = scoped.filter { it.date == oneMonthAgoDate }
            if (prevMonthCandidates.isNotEmpty()) {
                val best = prevMonthCandidates.minWith(rankComparator)
                val label = "上月的今天"
                val amt = formatCompactYuan(best.amountCents, maskAmounts)
                val place = best.title.ifBlank { best.category.ifBlank { "一笔日常记忆" } }
                return EchoMatch(
                    candidate = best,
                    periodKind = "MONTH_AGO",
                    relativeLabel = label,
                    displayAmount = amt,
                    copyText = "${label}在『${place}』记下 $amt",
                )
            }
        }

        return null
    }
}
