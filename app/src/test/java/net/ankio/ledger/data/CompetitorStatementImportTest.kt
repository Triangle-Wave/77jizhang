package net.ankio.ledger.data

import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.Direction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CompetitorStatementImportTest {
    @Test fun importsYimuCsvSkipsTransfersMapsCategoriesAndTags() {
        val csv = """
            日期,收支类型,金额,类别,二级类别,账户,标签,备注,商家
            2026-11-10 12:30:00,支出,38.50,三餐,午餐,微信,工作日 咖啡,牛肉面,老字号面馆
            2026-11-11 09:00:00,转账,500.00,转账,,招商银行,,转入余额宝,
            2026-11-12 18:00:00,收入,12000.00,薪资,,招商银行,发薪,十一月工资,公司
        """.trimIndent()

        val doc = LedgerCsvImport.read(
            csv.byteInputStream(),
            customCategories = listOf(CustomCategory("夜宵", Direction.EXPENSE)),
            merchantRules = emptyMap(),
        )
        assertEquals("一木记账账单", doc.format)
        assertEquals(1, doc.skippedNeutral)
        assertTrue(doc.errors.isEmpty())
        assertEquals(2, doc.records.size)

        val first = doc.records[0]
        assertEquals(Direction.EXPENSE, first.bill.direction)
        assertEquals(3850L, first.bill.amountCents)
        assertEquals("餐饮", first.bill.category)
        assertEquals("老字号面馆", first.bill.merchant)
        assertEquals(listOf("工作日", "咖啡"), BillTags.extract(first.note))

        val second = doc.records[1]
        assertEquals(Direction.INCOME, second.bill.direction)
        assertEquals(1200000L, second.bill.amountCents)
        assertEquals("工资", second.bill.category)
        assertEquals(listOf("发薪"), BillTags.extract(second.note))

        // Re-importing the exact same statement produces stable identical UIDs for deduplication
        val docAgain = LedgerCsvImport.read(csv.byteInputStream())
        assertEquals(doc.records.map { it.uid }, docAgain.records.map { it.uid })
    }

    @Test fun importsShayuAndSuishoujiStatementsCleanly() {
        val shayuCsv = """
            日期,收支类型,类别,金额,备注
            2026-11-01,支出,打车,24.80,加班回家
            2026-11-02,收入,兼职,300.00,周末外包
        """.trimIndent()
        val shayuDoc = LedgerCsvImport.read(shayuCsv.byteInputStream())
        assertEquals("鲨鱼记账账单", shayuDoc.format)
        assertEquals(2, shayuDoc.records.size)
        assertEquals("交通", shayuDoc.records[0].bill.category)
        assertFalse(shayuDoc.records[0].bill.timeExplicit)
        assertEquals("工资", shayuDoc.records[1].bill.category)

        val ssjCsv = """
            交易类型,日期,分类,子分类,账户1,账户2,金额,商家,备注
            支出,2026/11/05 19:20,娱乐,电影,,支付宝,88.00,万达影城,IMAX
            信用卡还款,2026/11/06 10:00,还款,,招商银行,信用卡,2000.00,,自动还款
        """.trimIndent()
        val ssjDoc = LedgerCsvImport.read(ssjCsv.byteInputStream())
        assertEquals("随手记账单", ssjDoc.format)
        assertEquals(1, ssjDoc.skippedNeutral)
        assertEquals(1, ssjDoc.records.size)
        assertEquals("娱乐", ssjDoc.records[0].bill.category)
        assertEquals("万达影城", ssjDoc.records[0].bill.merchant)
        assertTrue(ssjDoc.records[0].bill.timeExplicit)
    }

    @Test fun inspectsAndParsesUnrecognizedTablesViaColumnMapping() {
        val rows = listOf(
            listOf("记账系统导出说明", "", "", ""),
            listOf("记账日期", "收支金额", "消费场所", "备忘说明"),
            listOf("2026年11月8日", "-42.50", "山姆会员店", "周末采购"),
            listOf("2026年11月9日", "+200.00", "闲鱼买家", "出二手键盘"),
        )
        val table = CompetitorStatementImport.inspectUnrecognized(rows)
        assertNotNull(table)
        assertEquals(1, table!!.headerRowIndex)
        assertEquals(0, table.suggested.timeCol)
        assertEquals(1, table.suggested.amountCol)
        assertEquals(CompetitorStatementImport.DirectionMode.SIGNED_AMOUNT, table.suggested.directionMode)

        val doc = CompetitorStatementImport.parseWithMapping(rows, table.suggested)
        assertEquals("自定义列映射导入", doc.format)
        assertTrue(doc.errors.isEmpty())
        assertEquals(2, doc.records.size)
        assertEquals(Direction.EXPENSE, doc.records[0].bill.direction)
        assertEquals(4250L, doc.records[0].bill.amountCents)
        assertEquals("山姆会员店", doc.records[0].bill.merchant)
        assertEquals(Direction.INCOME, doc.records[1].bill.direction)
        assertEquals(20000L, doc.records[1].bill.amountCents)
    }
}
