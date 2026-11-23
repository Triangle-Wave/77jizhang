package net.ankio.ledger.data

import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.UUID

class LedgerMultiBookTest {
    @Test
    fun ledgerBookValidationEnforcesConstraints() {
        val valid = LedgerBook(
            uid = UUID.randomUUID().toString(),
            name = "旅行账本",
            icon = "travel",
            sortOrder = 1,
            createdAt = 1_763_000_000_000L,
            updatedAt = 1_763_000_000_000L,
        )
        valid.validate()

        val upperNormalized = LedgerBook(
            uid = valid.uid.uppercase(),
            name = "  副业账本  ",
            icon = " work ",
            sortOrder = 2,
            createdAt = 1_763_000_000_000L,
            updatedAt = 1_763_000_000_000L,
        ).normalized()
        upperNormalized.validate()
        assertEquals("副业账本", upperNormalized.name)
        assertEquals("work", upperNormalized.icon)
        assertEquals(valid.uid, upperNormalized.uid)

        val reservedName = runCatching { valid.copy(name = LedgerBook.DEFAULT_NAME).validate() }
        assertTrue(reservedName.exceptionOrNull() is IllegalArgumentException)

        val emptyName = runCatching { valid.copy(name = "").validate() }
        assertTrue(emptyName.exceptionOrNull() is IllegalArgumentException)

        val badIcon = runCatching { valid.copy(icon = "unknown-icon").validate() }
        assertTrue(badIcon.exceptionOrNull() is IllegalArgumentException)

        val badUid = runCatching { valid.copy(uid = "not-a-uuid").validate() }
        assertTrue(badUid.exceptionOrNull() is IllegalArgumentException)

        assertEquals(20, LedgerBook.MAX_CUSTOM_BOOKS)
        assertEquals(10, LedgerBook.ICONS.size)
    }

    @Test
    fun ledgerRecordPreservesOptionalBookUidInCopiesAndCsvExport() {
        val bookUid = UUID.randomUUID().toString()
        val now = 1_763_000_000_000L
        val defaultRecord = LedgerRecord(
            uid = UUID.randomUUID().toString(),
            capture = Capture(Source.MANUAL, "manual", "", now),
            bill = ParsedBill(2_800L, Direction.EXPENSE, "午饭", "餐饮", now, null, true, "", true),
            state = RecordState.POSTED,
        )
        assertNull(defaultRecord.bookUid)

        val customRecord = defaultRecord.copy(
            uid = UUID.randomUUID().toString(),
            note = "装修支出",
            bookUid = bookUid,
        )
        assertEquals(bookUid, customRecord.bookUid)

        val out = ByteArrayOutputStream()
        val count = LedgerCsvExport.write(
            listOf(customRecord),
            LedgerCsvExport.Format.GENERAL,
            out,
            mapOf(bookUid to "家庭装修"),
        )
        assertEquals(1, count)
        val csv = out.toByteArray().toString(Charsets.UTF_8)
        assertTrue(csv.contains("装修支出"))
        assertTrue(csv.contains("家庭装修"))
    }

    @Test
    fun planBatchBookMoveValidatesBoundsDeletedRecordsAndChangedMembership() {
        val bookA = UUID.randomUUID().toString()
        val bookB = UUID.randomUUID().toString()
        val existing = mapOf(
            1L to null,
            2L to bookA,
            3L to bookB,
        )
        val validBooks = setOf(bookA, bookB)

        // Move records 1 (default), 2 (bookA -> unchanged), and 3 (bookB -> bookA) into bookA, ignoring non-positive/duplicate IDs
        val planToCustom = LedgerStore.planBatchBookMove(
            requestedIds = listOf(0L, -5L, 1L, 2L, 3L, 1L),
            targetBookUid = "  ${bookA.uppercase()}  ",
            existingBookByRecordId = existing,
            validCustomBookUids = validBooks,
        )
        assertEquals(bookA, planToCustom.targetBookUid)
        assertEquals(listOf(1L, 3L), planToCustom.recordIdsToUpdate)

        // Move records back to default book (targetBookUid == null): updates only 2L and 3L
        val planToDefault = LedgerStore.planBatchBookMove(
            requestedIds = listOf(1L, 2L, 3L),
            targetBookUid = null,
            existingBookByRecordId = existing,
            validCustomBookUids = validBooks,
        )
        assertNull(planToDefault.targetBookUid)
        assertEquals(listOf(2L, 3L), planToDefault.recordIdsToUpdate)

        // Missing or soft-deleted record ID must throw
        val missingRecord = runCatching {
            LedgerStore.planBatchBookMove(listOf(1L, 999L), bookA, existing, validBooks)
        }
        assertTrue(missingRecord.exceptionOrNull() is IllegalArgumentException)

        // Nonexistent target custom book must throw
        val badTarget = runCatching {
            LedgerStore.planBatchBookMove(listOf(1L), UUID.randomUUID().toString(), existing, validBooks)
        }
        assertTrue(badTarget.exceptionOrNull() is IllegalArgumentException)

        // Over 200 distinct positive IDs must throw
        val tooManyIds = (1L..201L).toList()
        val overLimit = runCatching {
            LedgerStore.planBatchBookMove(
                tooManyIds,
                null,
                tooManyIds.associateWith { null },
                validBooks,
            )
        }
        assertTrue(overLimit.exceptionOrNull() is IllegalArgumentException)
    }

    @Test
    fun ledgerBookTotalBudgetValidationEnforcesBounds() {
        val base = LedgerBook(
            uid = UUID.randomUUID().toString(),
            name = "日本旅行",
            icon = "travel",
            sortOrder = 1,
            createdAt = 1_763_000_000_000L,
            updatedAt = 1_763_000_000_000L,
            totalBudgetCents = null,
        )
        base.validate()
        base.copy(totalBudgetCents = 1L).validate()
        base.copy(totalBudgetCents = 800_000L).validate()
        base.copy(totalBudgetCents = Money.MAX_CENTS).validate()

        for (bad in listOf(0L, -100L, Money.MAX_CENTS + 1L)) {
            val res = runCatching { base.copy(totalBudgetCents = bad).validate() }
            assertTrue("Expected failure for totalBudgetCents=$bad", res.exceptionOrNull() is IllegalArgumentException)
        }
    }
}
