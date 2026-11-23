package net.ankio.ledger.data

import net.ankio.ledger.core.*
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.nio.charset.Charset
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class LedgerOfficialImportTest {
    @Test
    fun parsesWechatXlsxWithSparseCellsEmbeddedRefundAndNeutralSkips() {
        val sharedStrings = listOf(
            "微信支付账单明细",
            "交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "支付方式", "当前状态", "交易单号", "商户单号", "备注",
            "2026-11-18 12:30:05", "商户消费", "瑞幸咖啡", "生椰拿铁", "支出", "¥28.50", "零钱", "支付成功", "4200009001202611180001", "MCH001", "/",
            "2026-11-18 15:20:00", "商户消费", "合成商城", "冬季外套", "支出", "¥100.00", "工商银行", "已退款(￥30.00)", "4200009001202611180002", "MCH002", "尺码偏大",
            "2026-11-18 16:00:00", "商户消费", "合成测试店", "已退货商品", "支出", "¥50.00", "零钱", "已全额退款", "4200009001202611180003", "MCH003", "/",
            "2026-11-19 08:10:00", "零钱提现", "零钱提现到银行卡", "/", "/", "¥500.00", "零钱", "已到账", "4200009001202611190004", "/", "/",
            "2026-11-19 09:00:00", "微信红包", "好友测试", "/", "收入", "¥66.00", "/", "已存入零钱", "4200009001202611190005", "/", "生日快乐",
        )
        val xlsxBytes = buildSyntheticXlsx(
            sharedStrings = sharedStrings,
            rows = listOf(
                // Preamble + sparse cell coordinates (col D skipped then J filled)
                listOf(0 to 0),
                listOf(0 to 1, 1 to 2, 2 to 3, 3 to 4, 4 to 5, 5 to 6, 6 to 7, 7 to 8, 8 to 9, 9 to 10, 10 to 11),
                listOf(0 to 12, 1 to 13, 2 to 14, 3 to 15, 4 to 16, 5 to 17, 6 to 18, 7 to 19, 8 to 20, 9 to 21, 10 to 22),
                listOf(0 to 23, 1 to 24, 2 to 25, 3 to 26, 4 to 27, 5 to 28, 6 to 29, 7 to 30, 8 to 31, 9 to 32, 10 to 33),
                listOf(0 to 34, 1 to 35, 2 to 36, 3 to 37, 4 to 38, 5 to 39, 6 to 40, 7 to 41, 8 to 42, 9 to 43, 10 to 44),
                listOf(0 to 45, 1 to 46, 2 to 47, 3 to 48, 4 to 49, 5 to 50, 6 to 51, 7 to 52, 8 to 53, 9 to 54, 10 to 55),
                // Sparse row: blank 商品 (col 3 omitted) & blank 备注 (col 10 omitted), verifies column alignment
                listOf(0 to 56, 1 to 57, 2 to 58, 4 to 60, 5 to 61, 7 to 63, 8 to 64, 10 to 66),
            ),
            inlineSparseRow = true,
        )

        val doc = LedgerCsvImport.read(
            ByteArrayInputStream(xlsxBytes),
            listOf(CustomCategory("生椰专享", Direction.EXPENSE)),
        )
        assertEquals("微信支付官方账单", doc.format)
        assertTrue(doc.errors.isEmpty())
        assertEquals(2, doc.skippedNeutral) // full refund + withdrawal
        assertEquals(3, doc.records.size)

        val coffee = doc.records[0]
        assertEquals(Direction.EXPENSE, coffee.bill.direction)
        assertEquals(2850L, coffee.bill.amountCents)
        assertEquals("瑞幸咖啡", coffee.bill.merchant)
        assertEquals("餐饮", coffee.bill.category)
        assertEquals("微信支付", coffee.capture.origin)
        assertEquals("4200009001202611180001", coffee.bill.transactionId)
        assertEquals(listOf(TransactionIdentity("wechat", "4200009001202611180001")), coffee.identities)
        assertEquals("生椰拿铁", coffee.note)

        val jacket = doc.records[1]
        assertEquals(7000L, jacket.bill.amountCents)
        assertEquals(RefundInfo("wechat", 10000L, 3000L, "cumulative", null), jacket.bill.refund)
        assertEquals("购物", jacket.bill.category)
        assertEquals("冬季外套；尺码偏大", jacket.note)

        val redPacket = doc.records[2]
        assertEquals(Direction.INCOME, redPacket.bill.direction)
        assertEquals(6600L, redPacket.bill.amountCents)
        assertEquals("好友测试", redPacket.bill.merchant)
        assertEquals("礼物", redPacket.bill.category)
        assertEquals("生日快乐", redPacket.note)
    }

    @Test
    fun parsesAlipayGb18030CsvReconcilesSameFilePartialRefundAndSkipsCrossPeriodRefund() {
        val csv = """
            ------------------------------------------------------------------------------------
            支付宝交易流水明细
            账号:[synthetic@example.invalid]
            ------------------------------------------------------------------------------------
            交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注
            "2026-11-19 14:00:00"   ,"退款","合成书店","store@example.invalid","退款-技术书籍","不计收支",20.00,"余额","退款成功","202611192200140001_refund"   ,"ORD1001","部分退款"
            "2026-11-19 10:15:00"   ,"退款","跨期商户","old@example.invalid","退款-上月订单","收入",35.00,"余额","退款成功","202611192200140099_refund"   ,"OLD9999","/"
            "2026-11-18 19:20:30"   ,"教育培训","合成书店","store@example.invalid","技术书籍","支出",88.00,"花呗","交易成功","202611182200140001"   ,"ORD1001","/"
            "2026-11-18 09:00:00"   ,"收入","合成公司","hr@example.invalid","11月工资","收入",12000.00,"余额宝","交易成功","202611182200140002"   ,"PAY1002","发薪"
            "2026-11-18 08:00:00"   ,"转账","余额宝转入","/","余额宝自动转入","不计收支",500.00,"银行卡","交易成功","202611182200140003"   ,"/","/"
            ------------------------------------------------------------------------------------
            共5笔交易，仅作汇总说明
        """.trimIndent()
        val gb18030Bytes = csv.toByteArray(Charset.forName("GB18030"))
        val doc = LedgerCsvImport.read(ByteArrayInputStream(gb18030Bytes))

        assertEquals("支付宝官方账单", doc.format)
        assertTrue(doc.errors.isEmpty())
        assertEquals(3, doc.skippedNeutral) // same-file refund + cross-period refund + neutral transfer
        assertEquals(2, doc.records.size)

        val book = doc.records[0]
        assertEquals(Direction.EXPENSE, book.bill.direction)
        assertEquals(6800L, book.bill.amountCents)
        assertEquals(RefundInfo("alipay", 8800L, 2000L, "cumulative", null), book.bill.refund)
        assertEquals("教育", book.bill.category)
        assertEquals("支付宝", book.capture.origin)
        assertEquals(listOf(TransactionIdentity("alipay", "202611182200140001")), book.identities)

        val salary = doc.records[1]
        assertEquals(Direction.INCOME, salary.bill.direction)
        assertEquals(1200000L, salary.bill.amountCents)
        assertEquals("工资", salary.bill.category)
    }

    @Test
    fun deduplicatesOfficialRecordsAgainstExistingPostedCaptureByPaymentIdentity() {
        val existing = LedgerRecord(
            id = 10,
            uid = "11111111-1111-4111-8111-111111111111",
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 瑞幸咖啡 28.50 交易单号 4200009001202611180001", 1_763_440_205_000L),
            bill = ParsedBill(2500L, Direction.EXPENSE, "瑞幸", "饮品", 1_763_440_205_000L, "4200009001202611180001", true, "", true),
            state = RecordState.POSTED,
        )
        val csv = """
            交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注
            2026-11-18 12:30:05,商户消费,瑞幸咖啡,生椰拿铁,支出,¥28.50,零钱,支付成功,4200009001202611180001,MCH001,/
            2026-11-18 13:00:00,商户消费,合成便利店,矿泉水,支出,¥3.00,零钱,支付成功,4200009001202611180099,MCH099,/
        """.trimIndent()
        val doc = LedgerCsvImport.read(ByteArrayInputStream(csv.toByteArray(Charsets.UTF_8)))
        val selected = LedgerCsvImport.selectNewRecords(listOf(existing), doc.records)
        assertEquals(1, selected.size)
        assertEquals("合成便利店", selected[0].bill.merchant)
    }

    @Test
    fun rejectsPlainZipAndEncryptedZipWithClearGuidance() {
        val plainZip = ByteArrayOutputStream().apply {
            ZipOutputStream(this).use { zip ->
                zip.putNextEntry(ZipEntry("bill.csv"))
                zip.write("a,b\n1,2\n".toByteArray())
                zip.closeEntry()
            }
        }.toByteArray()
        val plainError = runCatching { LedgerCsvImport.read(ByteArrayInputStream(plainZip)) }.exceptionOrNull()
        assertTrue(plainError is IllegalArgumentException)
        assertTrue(plainError!!.message!!.contains("先解压"))

        val encryptedZip = byteArrayOf(0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x01, 0x00, 0x08, 0x00)
        val encError = runCatching { LedgerCsvImport.read(ByteArrayInputStream(encryptedZip)) }.exceptionOrNull()
        assertTrue(encError is IllegalArgumentException)
        assertTrue(encError!!.message!!.contains("先解压"))
    }

    @Test
    fun preservesLegacyGeneralAndQianjiCsvImport() {
        val record = LedgerRecord(
            uid = "22222222-2222-4222-8222-222222222222",
            capture = Capture(Source.MANUAL, "manual", "", 1_768_435_200_000L),
            bill = ParsedBill(4500L, Direction.EXPENSE, "合成餐馆", "餐饮", 1_768_435_200_000L, "TXN1234", true, "", true),
            state = RecordState.POSTED,
            note = "午餐",
        )
        val out = ByteArrayOutputStream()
        LedgerCsvExport.write(listOf(record), LedgerCsvExport.Format.GENERAL, out)
        val generalDoc = LedgerCsvImport.read(ByteArrayInputStream(out.toByteArray()))
        assertEquals("77记账通用 CSV", generalDoc.format)
        assertEquals(1, generalDoc.records.size)
        assertEquals(4500L, generalDoc.records[0].bill.amountCents)

        val qianjiOut = ByteArrayOutputStream()
        LedgerCsvExport.write(listOf(record), LedgerCsvExport.Format.QIANJI, qianjiOut)
        val qianjiDoc = LedgerCsvImport.read(ByteArrayInputStream(qianjiOut.toByteArray()))
        assertEquals("钱迹 V10 模板", qianjiDoc.format)
        assertEquals(1, qianjiDoc.records.size)
        assertEquals("合成餐馆", qianjiDoc.records[0].bill.merchant)
    }

    @Test
    fun merchantRulesOverrideExpenseCategoryAndIgnoreUnknownOrIncome() {
        val sharedStrings = listOf(
            "微信支付账单明细",
            "交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "支付方式", "当前状态", "交易单号", "商户单号", "备注",
            "2026-11-18 12:30:05", "商户消费", "瑞幸咖啡", "拿铁", "支出", "¥28.50", "零钱", "支付成功", "4200009001202611180011", "MCH011", "/",
            "2026-11-18 13:10:00", "商户消费", "神秘小店", "杂货", "支出", "¥19.00", "零钱", "支付成功", "4200009001202611180012", "MCH012", "/",
            "2026-11-18 14:00:00", "微信红包", "好友小明", "/", "收入", "¥88.00", "/", "已存入零钱", "4200009001202611180013", "/", "/",
        )
        val xlsxBytes = buildSyntheticXlsx(
            sharedStrings = sharedStrings,
            rows = listOf(
                listOf(0 to 0),
                listOf(0 to 1, 1 to 2, 2 to 3, 3 to 4, 4 to 5, 5 to 6, 6 to 7, 7 to 8, 8 to 9, 9 to 10, 10 to 11),
                listOf(0 to 12, 1 to 13, 2 to 14, 3 to 15, 4 to 16, 5 to 17, 6 to 18, 7 to 19, 8 to 20, 9 to 21, 10 to 22),
                listOf(0 to 23, 1 to 24, 2 to 25, 3 to 26, 4 to 27, 5 to 28, 6 to 29, 7 to 30, 8 to 31, 9 to 32, 10 to 33),
                listOf(0 to 34, 1 to 35, 2 to 36, 3 to 37, 4 to 38, 5 to 39, 6 to 40, 7 to 41, 8 to 42, 9 to 43, 10 to 44),
            ),
        )
        val rules = buildMap {
            MerchantNames.key("瑞幸咖啡")?.let { put(it, "生椰专享") }
            MerchantNames.key("神秘小店")?.let { put(it, "不存在的失效分类") }
            MerchantNames.key("好友小明")?.let { put(it, "生椰专享") }
        }
        val doc = LedgerCsvImport.read(
            ByteArrayInputStream(xlsxBytes),
            listOf(CustomCategory("生椰专享", Direction.EXPENSE)),
            merchantRules = rules,
        )
        assertEquals(3, doc.records.size)
        assertEquals("生椰专享", doc.records[0].bill.category)
        assertEquals("购物", doc.records[1].bill.category)
        assertNotEquals("生椰专享", doc.records[2].bill.category)
    }

    private fun buildSyntheticXlsx(
        sharedStrings: List<String>,
        rows: List<List<Pair<Int, Int>>>,
        inlineSparseRow: Boolean = false,
    ): ByteArray {
        val sstXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""")
            append("""<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.size}" uniqueCount="${sharedStrings.size}">""")
            for (text in sharedStrings) {
                append("<si><t>${escapeXml(text)}</t><rPh sb=\"0\" eb=\"1\"><t>ignored</t></rPh></si>")
            }
            append("</sst>")
        }
        val sheetXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""")
            append("""<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>""")
            rows.forEachIndexed { rowIdx, cells ->
                val rNum = rowIdx + 1
                append("<row r=\"$rNum\">")
                for ((colIdx, strIdx) in cells) {
                    val colName = ('A'.code + colIdx).toChar()
                    if (inlineSparseRow && rowIdx == rows.lastIndex && colIdx == 10) {
                        append("<c r=\"$colName$rNum\" t=\"inlineStr\"><is><t>${escapeXml(sharedStrings[strIdx])}</t></is></c>")
                    } else {
                        append("<c r=\"$colName$rNum\" t=\"s\"><v>$strIdx</v></c>")
                    }
                }
                append("</row>")
            }
            append("</sheetData></worksheet>")
        }
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zip ->
            for ((name, content) in listOf(
                "xl/sharedStrings.xml" to sstXml.toByteArray(Charsets.UTF_8),
                "xl/worksheets/sheet1.xml" to sheetXml.toByteArray(Charsets.UTF_8),
            )) {
                val entry = ZipEntry(name).apply {
                    crc = CRC32().apply { update(content) }.value
                    size = content.size.toLong()
                }
                zip.putNextEntry(entry)
                zip.write(content)
                zip.closeEntry()
            }
        }
        return out.toByteArray()
    }

    private fun escapeXml(s: String): String = s
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
}
