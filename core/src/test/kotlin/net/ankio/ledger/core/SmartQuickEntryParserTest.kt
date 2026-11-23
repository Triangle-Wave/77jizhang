package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SmartQuickEntryParserTest {
    @Test
    fun parsesPlainChineseExpenseWithTagsAndReimburse() {
        val parsed = SmartQuickEntryParser.parse("滴滴打车到机场 68.5元 #出差 待报销")
        assertEquals("滴滴打车到机场", parsed.merchant)
        assertEquals(6850L, parsed.amountCents)
        assertEquals(Direction.EXPENSE, parsed.direction)
        assertNull(parsed.originalCurrency)
        assertTrue(parsed.reimbursePending)
        assertEquals(listOf("出差"), parsed.tags)
        assertEquals("交通", parsed.categoryHint)
        assertEquals("#出差", parsed.composedNote)
    }

    @Test
    fun parsesGluedCnyAmountWithoutBreakingMerchantNumbers() {
        val glued = SmartQuickEntryParser.parse("早饭生煎12.5")
        assertEquals("早饭生煎", glued.merchant)
        assertEquals(1250L, glued.amountCents)
        assertEquals("餐饮", glued.categoryHint)

        val numericMerchant = SmartQuickEntryParser.parse("711便利店 18.5")
        assertEquals("711便利店", numericMerchant.merchant)
        assertEquals(1850L, numericMerchant.amountCents)
        assertEquals("日用", numericMerchant.categoryHint)
    }

    @Test
    fun convertsForeignCurrencyWithDefaultAndCustomRates() {
        val usd = SmartQuickEntryParser.parse("ChatGPT Plus 20 USD #AI")
        assertEquals("ChatGPT Plus", usd.merchant)
        assertEquals(14480L, usd.amountCents)
        assertEquals("USD", usd.originalCurrency)
        assertEquals("20", usd.originalAmountText)
        assertEquals(7.24, usd.appliedRate ?: 0.0, 0.0001)
        assertEquals("娱乐", usd.categoryHint)
        assertEquals("原币 20 USD @ 7.24 #AI", usd.composedNote)

        val customRates = FxRateTable(mapOf("JPY" to 0.05))
        val jpy = SmartQuickEntryParser.parse("东京一兰拉面 1200日元", customRates)
        assertEquals("东京一兰拉面", jpy.merchant)
        assertEquals(6000L, jpy.amountCents)
        assertEquals("JPY", jpy.originalCurrency)
        assertEquals("餐饮", jpy.categoryHint)

        val prefixSymbol = SmartQuickEntryParser.parse("HK$45.5 港铁")
        assertEquals("港铁", prefixSymbol.merchant)
        assertEquals(4232L, prefixSymbol.amountCents)
        assertEquals("HKD", prefixSymbol.originalCurrency)
    }

    @Test
    fun parsesIncomeAndRejectsInvalidZeroAmount() {
        val inc = SmartQuickEntryParser.parse("收入 稿费 800 待报销 #副业")
        assertEquals(Direction.INCOME, inc.direction)
        assertEquals(80000L, inc.amountCents)
        assertFalse(inc.reimbursePending)
        assertEquals("兼职", inc.categoryHint)
        assertEquals("#副业", inc.composedNote)

        val failed = runCatching { SmartQuickEntryParser.parse("无金额纯备注") }
        assertTrue(failed.isFailure)

        val zero = runCatching { SmartQuickEntryParser.parse("免费 0") }
        assertTrue(zero.isFailure)
    }
}
