package net.ankio.ledger.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class MemoryLaneStoreTest {

    @Test
    fun extractScreenshotRecordIdsFiltersExactBookAndIgnoresHistory() {
        val owners = setOf(
            "ledger:ledger.db:101",
            "ledger:ledger.db:202",
            "ledger:ledger.db:202:history:2",
            "ledger:ledger-cloud-11111111-1111-4111-8111-111111111111.db:303",
            "task:99",
        )
        val mainIds = MemoryLaneStore.extractScreenshotRecordIds("ledger.db", owners)
        assertEquals(setOf(101L, 202L), mainIds)

        val cloudIds = MemoryLaneStore.extractScreenshotRecordIds(
            "ledger-cloud-11111111-1111-4111-8111-111111111111.db",
            owners,
        )
        assertEquals(setOf(303L), cloudIds)
    }

    @Test
    fun imageUrlsUseLocalVirtualDomainNeverBase64() {
        val key = "a".repeat(64) + ".jpg"
        val wishThumb = MemoryLaneStore.wishThumbUrl(key)
        val wishFull = MemoryLaneStore.wishFullUrl(key)
        val recThumb = MemoryLaneStore.recordThumbUrl(42L)
        val recFull = MemoryLaneStore.recordFullUrl(42L)

        for (url in listOf(wishThumb, wishFull, recThumb, recFull)) {
            assertTrue(url.startsWith("https://appassets.androidplatform.net/"))
            assertFalse(url.startsWith("data:image/"))
        }
        assertTrue(wishFull.endsWith("?full=1"))
        assertTrue(recThumb.endsWith("?thumb=1"))
        assertFalse(recFull.contains("?"))
    }

    @Test
    fun validateIsoDateAndEchoCandidateDatesHandleLeapYearsAndMonthEnds() {
        val nov24 = MemoryLaneStore.validateIsoDate("2026-11-24")
        assertEquals(LocalDate.of(2026, 11, 24), nov24)
        assertEquals(
            listOf(
                LocalDate.of(2024, 11, 24),
                LocalDate.of(2025, 11, 24),
                LocalDate.of(2026, 10, 24),
            ),
            MemoryLaneStore.computeEchoCandidateDates(nov24, 2024),
        )

        val mar31 = MemoryLaneStore.validateIsoDate("2026-03-31")
        assertEquals(
            listOf(LocalDate.of(2025, 3, 31)),
            MemoryLaneStore.computeEchoCandidateDates(mar31, 2025),
        )

        val feb28 = MemoryLaneStore.validateIsoDate("2026-02-28")
        assertEquals(
            listOf(
                LocalDate.of(2024, 2, 28),
                LocalDate.of(2024, 2, 29),
                LocalDate.of(2025, 2, 28),
                LocalDate.of(2026, 1, 28),
            ),
            MemoryLaneStore.computeEchoCandidateDates(feb28, 2024),
        )

        assertTrue(runCatching { MemoryLaneStore.validateIsoDate("2026-02-30") }.isFailure)
        assertTrue(runCatching { MemoryLaneStore.validateIsoDate("not-a-date") }.isFailure)
    }
}
