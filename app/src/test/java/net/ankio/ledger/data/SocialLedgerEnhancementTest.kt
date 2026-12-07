package net.ankio.ledger.data

import net.ankio.ledger.core.GiftDirection
import net.ankio.ledger.core.SocialLedgerCalculator
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SocialLedgerEnhancementTest {
    @Test
    fun relationGroupNormalizationRestrictsToAllowedGroups() {
        assertEquals("亲戚", PersonalFinanceStore.normalizeGiftRelationGroup(" 亲戚 "))
        assertEquals("朋友", PersonalFinanceStore.normalizeGiftRelationGroup("朋友"))
        assertEquals("同事", PersonalFinanceStore.normalizeGiftRelationGroup("同事"))
        assertEquals("同学", PersonalFinanceStore.normalizeGiftRelationGroup("同学"))
        assertEquals("", PersonalFinanceStore.normalizeGiftRelationGroup(""))
        assertEquals("", PersonalFinanceStore.normalizeGiftRelationGroup("陌生人"))
        assertEquals("", PersonalFinanceStore.normalizeGiftRelationGroup(null))
    }

    @Test
    fun giftCsvNeutralizesFormulasFormatsAmountsAndPreservesUtf8Bom() {
        val dangerous = listOf(
            "=HYPERLINK(\"https://example.invalid\")",
            "+1+2",
            "-1+2",
            "@SUM(1)",
            "   =1+2",
            "\t=1+2",
            "\r=1+2",
            "\n=1+2",
        )
        for (raw in dangerous) {
            assertEquals("'$raw", PersonalFinanceStore.safeGiftCsvCell(raw))
        }

        val rows = listOf(
            PersonalFinanceStore.GiftCsvRow(
                occurredDate = "2026-06-18",
                contactName = "陈伟, \"老同学\"",
                relationGroup = "同学",
                direction = GiftDirection.SENT,
                eventType = "结婚",
                ceremonyTag = "新婚答谢",
                amountCents = 80_000L,
                note = "=CMD()\n祝百年好合",
            ),
            PersonalFinanceStore.GiftCsvRow(
                occurredDate = "2026-07-01",
                contactName = "林晚",
                relationGroup = "",
                direction = GiftDirection.RECEIVED,
                eventType = "满月周岁",
                ceremonyTag = "",
                amountCents = 60_050L,
                note = "收礼回礼",
            ),
        )
        val bytes = PersonalFinanceStore.renderGiftCsv(rows)
        assertArrayEquals(
            byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte()),
            bytes.take(3).toByteArray(),
        )
        val text = String(bytes.drop(3).toByteArray(), Charsets.UTF_8)
        assertTrue(text.startsWith("日期,亲友姓名,关系分组,往来方向,礼金事由,专场标签,金额(元),备注"))
        assertTrue(text.contains("\"陈伟, \"\"老同学\"\"\""))
        assertTrue(text.contains(",同学,随礼,结婚,新婚答谢,800.00,\"'=CMD()"))
        assertTrue(text.contains(",未分组,收礼,满月周岁,,600.50,收礼回礼"))
    }

    @Test
    fun giftContactSummaryComputesSentReceivedAndNetOrder() {
        val entries = listOf(
            SocialLedgerCalculator.GiftEntryRow("表哥", GiftDirection.SENT, 100_000L, "2025-05-01"),
            SocialLedgerCalculator.GiftEntryRow("表哥", GiftDirection.RECEIVED, 60_000L, "2026-03-10"),
            SocialLedgerCalculator.GiftEntryRow("同桌阿杰", GiftDirection.RECEIVED, 80_000L, "2026-04-01"),
        )
        val summaries = SocialLedgerCalculator.summarizeGiftsByContact(entries)
        assertEquals(2, summaries.size)
        assertEquals("同桌阿杰", summaries[0].contactName)
        assertEquals(-80_000L, summaries[0].netBalanceCents)
        assertEquals("表哥", summaries[1].contactName)
        assertEquals(40_000L, summaries[1].netBalanceCents)
        assertEquals("2026-03-10", summaries[1].lastDate)
    }
}
