package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class MemoryLaneEngineTest {

    private fun entry(
        id: Long,
        occurredAt: Long,
        title: String = "咖啡店$id",
        amountCents: Long = 3_500L,
        hasPhoto: Boolean = false,
        hasScreenshot: Boolean = false,
        isWishFulfilled: Boolean = false,
        wishId: Long? = null,
        isHighlight: Boolean = false,
        tags: List<String> = emptyList(),
        bookUid: String? = null,
        bookName: String = "日常生活",
    ): MemoryLaneEngine.MemoryEntry {
        val kind = when {
            isWishFulfilled -> MemoryLaneEngine.Kind.WISH
            hasPhoto -> MemoryLaneEngine.Kind.BILL_PHOTO
            isHighlight -> MemoryLaneEngine.Kind.HIGHLIGHT
            tags.isNotEmpty() -> MemoryLaneEngine.Kind.TAG_STAMP
            else -> MemoryLaneEngine.Kind.BOOK_BILL
        }
        return MemoryLaneEngine.MemoryEntry(
            kind = kind,
            recordId = if (wishId != null && id == 0L) null else id,
            recordUid = if (id > 0L) "uid-$id" else null,
            wishId = wishId,
            occurredAt = occurredAt,
            title = title,
            category = "餐饮",
            direction = Direction.EXPENSE,
            amountCents = amountCents,
            story = "测试备注$id",
            tags = tags,
            hasPhoto = hasPhoto,
            hasScreenshot = hasScreenshot,
            wishPhotoKey = null,
            wishSavedDays = if (isWishFulfilled) 180 else null,
            isWishFulfilled = isWishFulfilled,
            isHighlight = isHighlight,
            bookUid = bookUid,
            bookName = bookName,
        )
    }

    @Test
    fun paginationAndFiltersProduceDisjointOrderedPages() {
        val entries = listOf(
            entry(id = 1, occurredAt = 1_000L, hasPhoto = true, hasScreenshot = true),
            entry(id = 2, occurredAt = 2_000L, tags = listOf("仪式感")),
            entry(id = 3, occurredAt = 2_000L, amountCents = 128_000L, isHighlight = true, tags = listOf("旅行")),
            entry(id = 4, occurredAt = 3_000L, isWishFulfilled = true, wishId = 9L, hasPhoto = true, amountCents = 485_000L),
            entry(id = 5, occurredAt = 4_000L, amountCents = 1_200L), // Unqualified plain daily entry (should be skipped in ALL)
        )

        val page1 = MemoryLaneEngine.filterAndPaginate(
            entries = entries,
            filter = MemoryLaneEngine.Filter.ALL,
            bookScope = "ALL",
            cursor = null,
            limit = 2,
        )
        assertTrue(page1.hasMore)
        assertNotNull(page1.nextCursor)
        assertEquals(listOf(4L, 3L), page1.items.mapNotNull { it.recordId })

        val page2 = MemoryLaneEngine.filterAndPaginate(
            entries = entries,
            filter = MemoryLaneEngine.Filter.ALL,
            bookScope = "ALL",
            cursor = page1.nextCursor,
            limit = 2,
        )
        assertFalse(page2.hasMore)
        assertNull(page2.nextCursor)
        assertEquals(listOf(2L, 1L), page2.items.mapNotNull { it.recordId })

        val photoOnly = MemoryLaneEngine.filterAndPaginate(entries, MemoryLaneEngine.Filter.PHOTO, "ALL", null, 10)
        assertEquals(listOf(4L, 1L), photoOnly.items.mapNotNull { it.recordId })

        val wishOnly = MemoryLaneEngine.filterAndPaginate(entries, MemoryLaneEngine.Filter.WISH, "ALL", null, 10)
        assertEquals(listOf(4L), wishOnly.items.mapNotNull { it.recordId })

        val highlightOnly = MemoryLaneEngine.filterAndPaginate(entries, MemoryLaneEngine.Filter.HIGHLIGHT, "ALL", null, 10)
        assertEquals(listOf(4L, 3L), highlightOnly.items.mapNotNull { it.recordId })
    }

    @Test
    fun bookScopingIsolatesDefaultAndTravelBooks() {
        val travelUid = "11111111-1111-4111-8111-111111111111"
        val entries = listOf(
            entry(id = 10, occurredAt = 5_000L, hasPhoto = true, bookUid = null, bookName = "日常生活"),
            entry(id = 11, occurredAt = 6_000L, hasPhoto = true, bookUid = travelUid, bookName = "京都秋游"),
            entry(id = 12, occurredAt = 7_000L, amountCents = 4_200L, bookUid = travelUid, bookName = "京都秋游"),
        )

        val defaultOnly = MemoryLaneEngine.filterAndPaginate(entries, MemoryLaneEngine.Filter.ALL, "DEFAULT", null, 10)
        assertEquals(listOf(10L), defaultOnly.items.mapNotNull { it.recordId })

        val travelMemoriesOnly = MemoryLaneEngine.filterAndPaginate(
            entries = entries,
            filter = MemoryLaneEngine.Filter.ALL,
            bookScope = travelUid,
            cursor = null,
            limit = 10,
            includeAllBookBills = false,
        )
        assertEquals(listOf(11L), travelMemoriesOnly.items.mapNotNull { it.recordId })

        val travelJournalAllBills = MemoryLaneEngine.filterAndPaginate(
            entries = entries,
            filter = MemoryLaneEngine.Filter.ALL,
            bookScope = travelUid,
            cursor = null,
            limit = 10,
            includeAllBookBills = true,
        )
        assertEquals(listOf(12L, 11L), travelJournalAllBills.items.mapNotNull { it.recordId })
    }

    @Test
    fun privacyMaskingAndStoryTagMergingRespectConstraints() {
        assertEquals("¥****", MemoryLaneEngine.formatCompactYuan(7_800L, maskAmounts = true))
        assertEquals("¥****", MemoryLaneEngine.formatFullYuan(485_000L, maskAmounts = true))
        assertEquals("¥78", MemoryLaneEngine.formatCompactYuan(7_800L, maskAmounts = false))
        assertEquals("¥4,850.00", MemoryLaneEngine.formatFullYuan(485_000L, maskAmounts = false))

        val originalNote = "初冬买相机 #心愿达成 #数码影像"
        assertEquals("初冬买相机", MemoryLaneEngine.cleanStoryNote(originalNote))
        val updated = MemoryLaneEngine.mergeStoryAndTags("存满180天把微单带回家", originalNote)
        assertEquals("存满180天把微单带回家 #心愿达成 #数码影像", updated)
    }

    @Test
    fun memoryEchoPrefersYearAgoOverMonthAgoAndHandlesMonthEndAndEmpty() {
        val target = LocalDate.of(2026, 11, 24)
        val candidates = listOf(
            MemoryLaneEngine.EchoCandidate(
                recordId = 1L,
                wishId = null,
                date = LocalDate.of(2026, 10, 24),
                occurredAt = 100L,
                title = "海边咖啡",
                category = "餐饮",
                direction = Direction.EXPENSE,
                amountCents = 4_800L,
                hasPhoto = false,
                hasStoryOrTag = true,
                isWishFulfilled = false,
                bookUid = null,
                bookName = "日常生活",
            ),
            MemoryLaneEngine.EchoCandidate(
                recordId = 2L,
                wishId = null,
                date = LocalDate.of(2025, 11, 24),
                occurredAt = 90L,
                title = "京都拉面小路",
                category = "餐饮",
                direction = Direction.EXPENSE,
                amountCents = 7_800L,
                hasPhoto = true,
                hasStoryOrTag = true,
                isWishFulfilled = false,
                bookUid = null,
                bookName = "日常生活",
            ),
        )

        val yearEcho = MemoryLaneEngine.selectMemoryEcho(target, candidates, bookScope = "ALL", maskAmounts = false)
        assertNotNull(yearEcho)
        assertEquals("YEAR_AGO", yearEcho!!.periodKind)
        assertEquals("去年的今天在『京都拉面小路』记下 ¥78", yearEcho.copyText)

        val maskedEcho = MemoryLaneEngine.selectMemoryEcho(target, candidates, bookScope = "ALL", maskAmounts = true)
        assertNotNull(maskedEcho)
        assertEquals("去年的今天在『京都拉面小路』记下 ¥****", maskedEcho!!.copyText)

        val monthOnlyEcho = MemoryLaneEngine.selectMemoryEcho(target, listOf(candidates[0]), bookScope = "ALL", maskAmounts = false)
        assertNotNull(monthOnlyEcho)
        assertEquals("MONTH_AGO", monthOnlyEcho!!.periodKind)
        assertEquals("上月的今天在『海边咖啡』记下 ¥48", monthOnlyEcho.copyText)

        // March 31 should safely avoid invalid Feb 31 match and return null when no year-ago exists
        val mar31NoMatch = MemoryLaneEngine.selectMemoryEcho(
            LocalDate.of(2026, 3, 31),
            listOf(candidates[0].copy(date = LocalDate.of(2026, 2, 28))),
        )
        assertNull(mar31NoMatch)
    }
}
