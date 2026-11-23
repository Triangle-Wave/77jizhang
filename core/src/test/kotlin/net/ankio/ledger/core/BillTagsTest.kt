package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BillTagsTest {
    @Test fun extractsInlineAndLegacyQianjiTagsWithCaseInsensitiveDedup() {
        val tags = BillTags.extract("早上买拿铁 #咖啡 #通勤 #COFFEE；标签：露营,咖啡, 聚餐")
        assertEquals(listOf("咖啡", "通勤", "COFFEE", "露营", "聚餐"), tags)
    }

    @Test fun enforcesMaxTagLimitAndValidation() {
        assertNull(BillTags.normalizeTagName(""))
        assertNull(BillTags.normalizeTagName("a b"))
        assertNull(BillTags.normalizeTagName("a,b"))
        assertNull(BillTags.normalizeTagName("123456789012345678901"))
        assertEquals("双11", BillTags.normalizeTagName(" #双11 "))

        val twelve = (1..12).joinToString(" ") { "#t$it" }
        assertEquals(10, BillTags.extract(twelve).size)
    }

    @Test fun togglesTagsIdempotentlyAndRespectsMaxLength() {
        val added = BillTags.toggle("朋友聚会", "聚餐")
        assertEquals("朋友聚会 #聚餐", added)
        assertTrue(BillTags.contains(added, "聚餐"))

        val second = BillTags.toggle(added, "#双11")
        assertEquals("朋友聚会 #聚餐 #双11", second)

        val removed = BillTags.toggle(second, "聚餐")
        assertEquals("朋友聚会 #双11", removed)
        assertFalse(BillTags.contains(removed, "聚餐"))

        var threw = false
        try {
            BillTags.toggle("x".repeat(498), "超长标签")
        } catch (_: IllegalArgumentException) {
            threw = true
        }
        assertTrue(threw)
    }

    @Test fun appendsImportedTagsWithoutOverflowing() {
        val note = BillTags.appendImportedTags("山姆采购 #囤货", listOf("囤货", "家庭", "日用品"), maxLength = 15)
        assertEquals("山姆采购 #囤货 #家庭", note)
    }
}
