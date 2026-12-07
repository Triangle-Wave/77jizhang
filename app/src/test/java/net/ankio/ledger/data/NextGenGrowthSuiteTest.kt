package net.ankio.ledger.data

import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.FxRateTable
import net.ankio.ledger.core.SmartQuickEntryParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NextGenGrowthSuiteTest {
    @Test
    fun payeeNormalizationTrimsAndCollapsesWhitespace() {
        assertEquals(
            "上海霸王茶姬餐饮有限公司",
            PayeeAliasAndTrialReport.normalizePayee("  上海霸王茶姬餐饮有限公司  "),
        )
        assertEquals(
            "瑞幸 咖啡",
            PayeeAliasAndTrialReport.normalizePayee("瑞幸   咖啡"),
        )
        assertTrue(PayeeAliasAndTrialReport.normalizePayee("a".repeat(120)).length == 80)
    }

    @Test
    fun smartQuickEntryCoversAllSupportedCurrenciesAndHints() {
        val rates = FxRateTable(mapOf("USD" to 7.20, "EUR" to 8.00))
        val eur = SmartQuickEntryParser.parse("欧区服务器 €12.5 #VPS 待报销", rates)
        assertEquals("欧区服务器", eur.merchant)
        assertEquals(10_000L, eur.amountCents)
        assertEquals("EUR", eur.originalCurrency)
        assertEquals("12.5", eur.originalAmountText)
        assertEquals("原币 12.5 EUR @ 8 #VPS", eur.composedNote)
        assertTrue(eur.reimbursePending)

        val salary = SmartQuickEntryParser.parse("收入 11月工资 15000")
        assertEquals(Direction.INCOME, salary.direction)
        assertEquals(1_500_000L, salary.amountCents)
        assertEquals("工资", salary.categoryHint)
        assertFalse(salary.reimbursePending)
        assertNotNull(salary.merchant)

        val spokenBatch = SmartQuickEntryParser.parseBatch("昨天晚饭火锅二百三十八块五，地铁四块")
        assertEquals(2, spokenBatch.size)
        assertEquals(23_850L, spokenBatch[0].amountCents)
        assertEquals("晚饭火锅", spokenBatch[0].merchant)
        assertNotNull(spokenBatch[0].occurredAt)
        assertEquals(400L, spokenBatch[1].amountCents)
        assertEquals(spokenBatch[0].occurredAt?.let { it > 0L }, true)
    }
}
