package net.ankio.ledger.data

import net.ankio.ledger.core.*
import net.lingala.zip4j.io.outputstream.ZipOutputStream
import net.lingala.zip4j.model.ZipParameters
import net.lingala.zip4j.model.enums.AesKeyStrength
import net.lingala.zip4j.model.enums.CompressionMethod
import net.lingala.zip4j.model.enums.EncryptionMethod
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.nio.charset.Charset
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.TimeZone
import java.util.UUID
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream as JdkZipOutputStream

class OfficialReconciliationAndEncryptedZipTest {
    private val zone = ZoneId.of("Asia/Shanghai")

    private fun ts(year: Int, month: Int, day: Int, hour: Int, min: Int, sec: Int = 0): Long =
        ZonedDateTime.of(year, month, day, hour, min, sec, 0, zone).toInstant().toEpochMilli()

    /**
     * 验证账单 CSV 时间按显式 zone 解析：UTC 默认时区下若实现回退到 systemDefault，
     * 09:10 会被解析为 09:10 UTC（Shanghai 的 17:10），与本地 09:14+08:00 相差近 8 小时。
     * 该断言与下面的对账断言共同锁定「解析时区 = 本地时区」这一产品意图。
     */
    private fun assertOfficialDateParsedInExplicitZone(csv: String) {
        val parsed = OfficialStatementImport.tryReadBundleFromCsvBytes(
            csv.toByteArray(),
            emptyList(),
            zoneId = zone,
        )!!
        val fuzzyItem = parsed.activeItems.first { it.txId == "4200001002" }
        assertEquals(ts(2026, 11, 18, 9, 10), fuzzyItem.record.bill.occurredAt)
    }

    @Test
    fun decryptsAesWechatXlsxZipInMemoryAndWipesPassword() {
        val xlsxBytes = buildSyntheticWechatXlsx()
        val zipBytes = buildEncryptedZip(
            entryName = "微信支付账单(20261101-20261130).xlsx",
            entryBytes = xlsxBytes,
            password = "123456".toCharArray(),
            method = EncryptionMethod.AES,
            charset = Charsets.UTF_8,
        )

        val inspected = OfficialArchiveExtractor.inspect(zipBytes, "wechat_202611.zip")
        assertTrue(inspected is OfficialArchiveExtractor.InspectResult.EncryptedZip)
        assertEquals(
            "微信支付账单(20261101-20261130).xlsx",
            (inspected as OfficialArchiveExtractor.InspectResult.EncryptedZip).entryHint,
        )

        val wrong = OfficialArchiveExtractor.unlock(zipBytes, "000000".toCharArray())
        assertTrue(wrong is OfficialArchiveExtractor.UnlockResult.WrongPassword)

        val passwordChars = "123456".toCharArray()
        val unlocked = OfficialArchiveExtractor.unlock(zipBytes, passwordChars)
        assertTrue(passwordChars.all { it == '\u0000' })
        assertTrue(unlocked is OfficialArchiveExtractor.UnlockResult.Success)
        val entries = (unlocked as OfficialArchiveExtractor.UnlockResult.Success).entries
        assertEquals(1, entries.size)
        val outcome = LedgerCsvImport.resolveExtractedEntries(entries, emptyList(), emptyMap())
        assertTrue(outcome is LedgerCsvImport.ArchiveImportOutcome.OfficialStatement)
        val bundle = (outcome as LedgerCsvImport.ArchiveImportOutcome.OfficialStatement).bundle
        assertEquals("wechat", bundle.provider)
        assertEquals(2, bundle.activeItems.size)
        assertEquals(1, bundle.fullRefundItems.size)
    }

    @Test
    fun decryptsZipCryptoGb18030AlipayCsvAndRejectsPathTraversalOrBomb() {
        val gb18030 = Charset.forName("GB18030")
        val csvText = """
            ------------------------------------------------------------------------------------
            支付宝交易流水明细
            ------------------------------------------------------------------------------------
            交易时间,交易分类,交易对方,商品说明,收/支,金额,交易状态,交易订单号,商家订单号,备注
            2026-11-12 09:15:00,交通出行,合成地铁,单程票,支出,5.00,交易成功,2026111222001001,MCH1001,/
        """.trimIndent()
        val zipBytes = buildEncryptedZip(
            entryName = "支付宝交易明细(合成).csv",
            entryBytes = csvText.toByteArray(gb18030),
            password = "654321".toCharArray(),
            method = EncryptionMethod.ZIP_STANDARD,
            charset = gb18030,
        )

        val inspected = OfficialArchiveExtractor.inspect(zipBytes, "alipay.zip")
        assertTrue(inspected is OfficialArchiveExtractor.InspectResult.EncryptedZip)

        val wrong = OfficialArchiveExtractor.unlock(zipBytes, "111111".toCharArray())
        assertTrue(wrong is OfficialArchiveExtractor.UnlockResult.WrongPassword)

        val ok = OfficialArchiveExtractor.unlock(zipBytes, "654321".toCharArray())
        assertTrue(ok is OfficialArchiveExtractor.UnlockResult.Success)
        val outcome = LedgerCsvImport.resolveExtractedEntries(
            (ok as OfficialArchiveExtractor.UnlockResult.Success).entries,
            emptyList(),
            emptyMap(),
        )
        assertTrue(outcome is LedgerCsvImport.ArchiveImportOutcome.OfficialStatement)
        val bundle = (outcome as LedgerCsvImport.ArchiveImportOutcome.OfficialStatement).bundle
        assertEquals("alipay", bundle.provider)
        assertEquals(1, bundle.activeItems.size)
        assertEquals(500L, bundle.activeItems[0].netCents)

        // Plain outer ZIP containing official CSV works directly without password prompt
        val plainOuterZip = ByteArrayOutputStream().apply {
            JdkZipOutputStream(this).use { z ->
                z.putNextEntry(ZipEntry("alipay_export.csv"))
                z.write(csvText.toByteArray(gb18030))
                z.closeEntry()
            }
        }.toByteArray()
        val plainOutcome = LedgerCsvImport.inspectImportStream(
            ByteArrayInputStream(plainOuterZip),
            "plain.zip",
            emptyList(),
            emptyMap(),
        )
        assertTrue(plainOutcome is LedgerCsvImport.ArchiveImportOutcome.OfficialStatement)

        // Path traversal entry must be rejected
        val traversalZip = ByteArrayOutputStream().apply {
            JdkZipOutputStream(this).use { z ->
                z.putNextEntry(ZipEntry("../../etc/passwd.csv"))
                z.write("a,b\n1,2\n".toByteArray())
                z.closeEntry()
            }
        }.toByteArray()
        val traversalErr = runCatching { OfficialArchiveExtractor.inspect(traversalZip) }.exceptionOrNull()
        assertTrue(traversalErr is IllegalArgumentException)

        // High inflation ratio (>100x over 1 MiB) bomb must be halted
        val hugeZeros = ByteArray(1_600_000) { 'A'.code.toByte() }
        val bombZip = buildEncryptedZip(
            entryName = "bomb.csv",
            entryBytes = hugeZeros,
            password = "123456".toCharArray(),
            method = EncryptionMethod.AES,
            charset = Charsets.UTF_8,
        )
        assertTrue(bombZip.size < 10_000)
        val bombResult = OfficialArchiveExtractor.unlock(bombZip, "123456".toCharArray())
        assertTrue(bombResult is OfficialArchiveExtractor.UnlockResult.Invalid)
        assertTrue((bombResult as OfficialArchiveExtractor.UnlockResult.Invalid).message.contains("膨胀比"))
    }

    @Test
    fun threeColumnDiffHandlesExclusiveOneToOneManualMatchingAndTxIdBinding() {
        val csv = """
            交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注
            2026-11-18 08:30:00,商户消费,瑞幸咖啡,拿铁,支出,¥28.50,零钱,支付成功,4200001001,M1,/
            2026-11-18 09:10:00,商户消费,合成早餐铺,包子豆浆,支出,¥12.00,零钱,支付成功,4200001002,M2,/
            2026-11-18 12:00:00,商户消费,合成地铁,乘车,支出,¥15.00,零钱,支付成功,4200001003,M3,/
            2026-11-18 18:30:00,商户消费,合成地铁,乘车,支出,¥15.00,零钱,支付成功,4200001004,M4,/
            2026-11-18 20:00:00,商户消费,深夜便利店,饮料,支出,¥9.90,零钱,支付成功,4200001005,M5,/
        """.trimIndent()
        // 账单 CSV 的时间字符串必须按账单时区解析，不受 JVM 默认时区影响。
        // 以 UTC 默认时区模拟 Linux CI runner：若解析回退到 systemDefault，12:00 与手记 20:30+08:00
        // 只差 30 分钟（MANUAL_ALIGN_MS 边界），会被 Pass2 误对齐并抢占该手记记录。
        val originalDefaultTz = TimeZone.getDefault()
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("UTC"))
            assertOfficialDateParsedInExplicitZone(csv)
        } finally {
            TimeZone.setDefault(originalDefaultTz)
        }

        val bundle = OfficialStatementImport.tryReadBundleFromCsvBytes(
            csv.toByteArray(),
            emptyList(),
            zoneId = zone,
        )!!

        val exactLocal = LedgerRecord(
            id = 1L,
            uid = "u-1",
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 瑞幸", ts(2026, 11, 18, 8, 30)),
            bill = ParsedBill(2850L, Direction.EXPENSE, "我的咖啡馆", "加班饮品", ts(2026, 11, 18, 8, 30), "4200001001", true, "", true),
            state = RecordState.POSTED,
            note = "#报销 保留自定义备注",
            identities = listOf(TransactionIdentity("wechat", "4200001001")),
        )
        val fuzzyAutoLocal = LedgerRecord(
            id = 2L,
            uid = "u-2",
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 合成早餐铺", ts(2026, 11, 18, 9, 14)),
            bill = ParsedBill(1200L, Direction.EXPENSE, "早餐铺", "餐饮", ts(2026, 11, 18, 9, 14), null, true, "", true),
            state = RecordState.POSTED,
        )
        // User manually logged ONE 15.00 metro bill 2 hours after the 18:30 ride (still same day)
        val sameDayManualMetro = LedgerRecord(
            id = 3L,
            uid = "u-3",
            capture = Capture(Source.MANUAL, "manual", "", ts(2026, 11, 18, 20, 30)),
            bill = ParsedBill(1500L, Direction.EXPENSE, "今天坐地铁", "日常通勤", ts(2026, 11, 18, 20, 30), null, true, "", true),
            state = RecordState.POSTED,
            note = "手记通勤",
        )

        val plan = StatementReconciler.analyze(
            bundle = bundle,
            existingRecords = listOf(exactLocal, fuzzyAutoLocal, sameDayManualMetro),
            books = emptyList(),
            defaultBookUid = null,
            zoneId = zone,
        )

        assertEquals(2, plan.aligned.size)
        assertTrue(plan.aligned.any { it.officialTxId == "4200001001" && it.matchReason == "单号精确对齐" })
        assertTrue(plan.aligned.any { it.officialTxId == "4200001002" && it.matchReason == "时间金额对齐" })
        assertTrue(plan.refunds.isEmpty())

        // 3 missing items: 2x 15.00 metro + 1x 9.90 convenience store
        assertEquals(3, plan.missing.size)
        val metro1 = plan.missing.first { it.txId == "4200001003" }
        val metro2 = plan.missing.first { it.txId == "4200001004" }
        val store = plan.missing.first { it.txId == "4200001005" }

        // 1-to-1 exclusive: metro2 (closest to 20:30) takes the suspected manual match and defaults unchecked;
        // metro1 (12:00) stays pure missing and defaults checked!
        assertNull(metro1.suspectedLocal)
        assertTrue(metro1.defaultChecked)
        assertNotNull(metro2.suspectedLocal)
        assertEquals(3L, metro2.suspectedLocal!!.localRecordId)
        assertFalse(metro2.defaultChecked)
        assertTrue(metro2.suspectedLocal!!.canBindTxId)

        assertNull(store.suspectedLocal)
        assertTrue(store.defaultChecked)

        // Binding official txId preserves manual merchant, category, and note 100%, then moves metro2 to aligned
        val boundRecord = StatementReconciler.buildBoundIdentityRecord(sameDayManualMetro, "wechat", "4200001004")
        assertEquals("今天坐地铁", boundRecord.bill.merchant)
        assertEquals("日常通勤", boundRecord.bill.category)
        assertEquals("手记通勤", boundRecord.note)
        assertEquals("4200001004", boundRecord.bill.transactionId)
        assertTrue(TransactionIdentity("wechat", "4200001004") in boundRecord.identities)

        val replan = StatementReconciler.analyze(
            bundle = bundle,
            existingRecords = listOf(exactLocal, fuzzyAutoLocal, boundRecord),
            books = emptyList(),
            defaultBookUid = null,
            zoneId = zone,
        )
        assertEquals(3, replan.aligned.size)
        assertEquals(2, replan.missing.size)
        assertTrue(replan.missing.all { it.defaultChecked })
    }

    @Test
    fun refundsHandlePartialFullCrossPeriodAndIgnoreUnpaidClosedOrders() {
        val csv = """
            交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注
            2026-11-10 14:00:00,商户消费,合成商城,冬季外套,支出,¥100.00,零钱,已退款(￥30.00),4200002001,M2001,/
            2026-11-11 10:00:00,商户消费,合成书店,退货书籍,支出,¥50.00,零钱,已全额退款,4200002002,M2002,/
            2026-11-12 10:00:00,商户消费,从未记过退款店,袜子,支出,¥20.00,零钱,已全额退款,4200002003,M2003,/
            2026-11-13 10:00:00,商户消费,取消未付店,耳机,支出,¥199.00,零钱,交易关闭,4200002004,M2004,/
            2026-11-19 16:00:00,商户消费退款,跨月商户,十月退货,收入,¥40.00,零钱,已存入零钱,4200002099_ref,M1099,/
        """.trimIndent()
        val bundle = OfficialStatementImport.tryReadBundleFromCsvBytes(csv.toByteArray(), emptyList(), zoneId = zone)!!

        val partialOriginal = LedgerRecord(
            id = 11L,
            uid = "u-11",
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 合成商城", ts(2026, 11, 10, 14, 0)),
            bill = ParsedBill(10000L, Direction.EXPENSE, "我的冬季衣橱", "服饰", ts(2026, 11, 10, 14, 0), "4200002001", true, "", true),
            state = RecordState.POSTED,
            note = "#双十一 保留标签",
            reimburseStatus = "PENDING",
            excludeFromBudget = true,
            bookUid = "book-a",
            identities = listOf(TransactionIdentity("wechat", "4200002001")),
        )
        val fullOriginal = LedgerRecord(
            id = 12L,
            uid = "u-12",
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 合成书店", ts(2026, 11, 11, 10, 0)),
            bill = ParsedBill(5000L, Direction.EXPENSE, "书店自定义", "教育", ts(2026, 11, 11, 10, 0), "4200002002", true, "", true),
            state = RecordState.POSTED,
            note = "重要书单备注",
            identities = listOf(TransactionIdentity("wechat", "4200002002")),
        )
        val unpaidLookalike = LedgerRecord(
            id = 14L,
            uid = "u-14",
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 取消未付店", ts(2026, 11, 13, 10, 0)),
            bill = ParsedBill(19900L, Direction.EXPENSE, "取消未付店", "购物", ts(2026, 11, 13, 10, 0), "4200002004", true, "", true),
            state = RecordState.POSTED,
            identities = listOf(TransactionIdentity("wechat", "4200002004")),
        )
        val octOriginal = LedgerRecord(
            id = 15L,
            uid = "u-15",
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 跨月商户 商户单号 M1099", ts(2026, 10, 28, 12, 0)),
            bill = ParsedBill(12000L, Direction.EXPENSE, "跨月商户", "购物", ts(2026, 10, 28, 12, 0), "4200001099", true, "", true),
            state = RecordState.POSTED,
            identities = listOf(TransactionIdentity("wechat", "4200001099")),
        )

        val plan = StatementReconciler.analyze(
            bundle = bundle,
            existingRecords = listOf(partialOriginal, fullOriginal, unpaidLookalike, octOriginal),
            books = listOf(LedgerBook(uid = "book-a", name = "双十一专项")),
            defaultBookUid = null,
            screenshotRecordIds = setOf(11L),
            zoneId = zone,
        )

        assertEquals(1, plan.skippedUnrecordedFullRefunds) // 4200002003 skipped silently
        assertTrue(plan.missing.isEmpty())
        assertEquals(3, plan.refunds.size)

        val partialCand = plan.refunds.first { it.localRecordId == 11L }
        assertEquals(10000L, partialCand.originalCents)
        assertEquals(3000L, partialCand.newRefundedCents)
        assertEquals(7000L, partialCand.newNetCents)
        assertFalse(partialCand.isFullRefund)
        assertTrue(partialCand.hasScreenshot)

        val (updatedPartial, partialHist) = StatementReconciler.buildRefundUpdatedRecord(partialOriginal, partialCand, 2)!!
        assertEquals(7000L, updatedPartial.bill.amountCents)
        assertEquals("我的冬季衣橱", updatedPartial.bill.merchant)
        assertEquals("服饰", updatedPartial.bill.category)
        assertEquals("#双十一 保留标签", updatedPartial.note)
        assertEquals("PENDING", updatedPartial.reimburseStatus)
        assertEquals("book-a", updatedPartial.bookUid)
        assertTrue(validRefundSummary(updatedPartial.bill))
        assertEquals("partial_refund", partialHist.kind)

        val fullCand = plan.refunds.first { it.localRecordId == 12L }
        assertTrue(fullCand.isFullRefund)
        assertEquals(0L, fullCand.newNetCents)
        val (updatedFull, fullHist) = StatementReconciler.buildRefundUpdatedRecord(fullOriginal, fullCand, 2)!!
        assertEquals(0L, updatedFull.bill.amountCents)
        assertEquals("书店自定义", updatedFull.bill.merchant)
        assertEquals("重要书单备注", updatedFull.note)
        assertTrue(validRefundSummary(updatedFull.bill))
        assertEquals("full_refund", fullHist.kind)

        val crossCand = plan.refunds.first { it.localRecordId == 15L }
        assertTrue(crossCand.isCrossPeriod)
        assertEquals(4000L, crossCand.newRefundedCents)
        assertEquals(8000L, crossCand.newNetCents)

        // Ensure unpaid "交易关闭" record 14L was NOT turned into a refund candidate!
        assertTrue(plan.refunds.none { it.localRecordId == 14L })

        // Verify cross-period refund already present in captureHistory does NOT double-subtract
        val replanWithHistory = StatementReconciler.analyze(
            bundle = bundle,
            existingRecords = listOf(partialOriginal, fullOriginal, octOriginal),
            books = emptyList(),
            defaultBookUid = null,
            historyLookup = { id ->
                if (id == 15L) {
                    listOf(
                        RecordCaptureHistory(
                            sequence = 2,
                            at = ts(2026, 11, 19, 16, 1),
                            kind = "partial_refund",
                            amountCents = 8000L,
                            refundedCents = 4000L,
                            rawText = "ocr",
                            hasScreenshot = false,
                            refundMode = "cumulative",
                            refundAmountCents = 4000L,
                        ),
                    )
                } else emptyList()
            },
            zoneId = zone,
        )
        assertTrue(replanWithHistory.refunds.none { it.localRecordId == 15L })
        assertTrue(replanWithHistory.aligned.any { it.localRecordId == 15L && it.matchReason == "跨期退款已同步" })
    }

    @Test
    fun crossBookDeduplicationAndMerchantRuleBookRouting() {
        val travelUid = UUID.randomUUID().toString()
        val travelBook = LedgerBook(uid = travelUid, name = "差旅账本", icon = "travel")
        val csv = """
            交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注
            2026-11-20 10:00:00,商户消费,酒店前台,房费,支出,¥320.00,零钱,支付成功,4200003001,M3001,/
            2026-11-20 12:00:00,商户消费,滴滴出行,快车,支出,¥45.00,零钱,支付成功,4200003002,M3002,/
            2026-11-20 15:00:00,商户消费,街角奶茶,果茶,支出,¥18.00,零钱,支付成功,4200003003,M3003,/
        """.trimIndent()
        val bundle = OfficialStatementImport.tryReadBundleFromCsvBytes(csv.toByteArray(), emptyList(), zoneId = zone)!!

        val alreadyInTravelBook = LedgerRecord(
            id = 21L,
            uid = "u-21",
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 酒店前台", ts(2026, 11, 20, 10, 0)),
            bill = ParsedBill(32000L, Direction.EXPENSE, "酒店前台", "居住", ts(2026, 11, 20, 10, 0), "4200003001", true, "", true),
            state = RecordState.POSTED,
            bookUid = travelUid,
            identities = listOf(TransactionIdentity("wechat", "4200003001")),
        )

        val plan = StatementReconciler.analyze(
            bundle = bundle,
            existingRecords = listOf(alreadyInTravelBook),
            books = listOf(travelBook),
            defaultBookUid = null,
            ruleResolver = { merchant, _, _ ->
                if (merchant == "滴滴出行") {
                    StatementReconciler.RulePreview(
                        resolvedMerchant = "滴滴快车",
                        category = "差旅交通",
                        targetBookUid = travelUid,
                        autoTag = "出差",
                        autoReimburse = true,
                    )
                } else {
                    StatementReconciler.RulePreview(merchant, null, null)
                }
            },
            zoneId = zone,
        )

        assertEquals(1, plan.aligned.size)
        assertEquals("差旅账本", plan.aligned[0].localBookName)
        assertEquals(2, plan.missing.size)

        val didi = plan.missing.first { it.txId == "4200003002" }
        assertEquals("滴滴快车", didi.record.bill.merchant)
        assertEquals("差旅交通", didi.suggestedCategory)
        assertEquals(travelUid, didi.ruleTargetBookUid)
        assertEquals("出差", didi.autoTag)
        assertTrue(didi.autoReimburse)

        val inserted = StatementReconciler.buildInsertedRecords(
            plan = plan,
            selectedUids = plan.missing.map { it.itemUid }.toSet(),
            categoryOverrides = mapOf(plan.missing.first { it.txId == "4200003003" }.itemUid to "餐饮"),
            selectedDefaultBookUid = null,
            allowedExpenseCategories = LedgerPlans.builtInExpenseCategories + "差旅交通",
            allowedIncomeCategories = StatementReconciler.builtInIncomeCategories.toSet(),
        )
        assertEquals(2, inserted.size)
        val didiRec = inserted.first { it.bill.transactionId == "4200003002" }
        assertEquals(travelUid, didiRec.bookUid)
        assertTrue(didiRec.note.contains("#出差"))
        assertEquals("PENDING", didiRec.reimburseStatus)
        assertTrue(didiRec.excludeFromBudget)

        val teaRec = inserted.first { it.bill.transactionId == "4200003003" }
        assertNull(teaRec.bookUid)
        assertEquals("餐饮", teaRec.bill.category)
        assertEquals("NONE", teaRec.reimburseStatus)
    }

    @Test
    fun parsesRealWorldWechatXlsxNumericSerialDatesAndFloatAmounts() {
        val sharedStrings = listOf(
            "微信支付账单明细",
            "交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "支付方式", "当前状态", "交易单号", "商户单号", "备注",
            "商户消费", "瑞幸咖啡", "生椰拿铁", "支出", "零钱", "支付成功", "4200009001202611240001", "MCH2026112401", "/",
            "微信红包", "合成好友", "/", "收入", "已存入零钱", "4200009001202611240002",
            "零钱提现", "提现到储蓄卡", "已到账", "4200009001202611240003",
        )
        val stylesXml = """
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
            <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
              <numFmts count="2">
                <numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/>
                <numFmt numFmtId="165" formatCode="¥#,##0.00"/>
              </numFmts>
              <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
              <cellXfs count="4">
                <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
                <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
                <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"/>
                <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
              </cellXfs>
            </styleSheet>
        """.trimIndent()
        val sstXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""")
            append("""<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.size}" uniqueCount="${sharedStrings.size}">""")
            sharedStrings.forEach { append("<si><t>$it</t></si>") }
            append("</sst>")
        }
        // 46350.79336805556 == 2026-11-24 19:02:27 in Excel 1900 date system
        val sheetXml = """
            <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
            <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
              <row r="1"><c r="A1" t="s"><v>0</v></c></row>
              <row r="18">
                <c r="A18" t="s"><v>1</v></c><c r="B18" t="s"><v>2</v></c><c r="C18" t="s"><v>3</v></c>
                <c r="D18" t="s"><v>4</v></c><c r="E18" t="s"><v>5</v></c><c r="F18" t="s"><v>6</v></c>
                <c r="G18" t="s"><v>7</v></c><c r="H18" t="s"><v>8</v></c><c r="I18" t="s"><v>9</v></c>
                <c r="J18" t="s"><v>10</v></c><c r="K18" t="s"><v>11</v></c>
              </row>
              <row r="19">
                <c r="A19" s="1"><v>46350.79336805556</v></c><c r="B19" t="s" s="2"><v>12</v></c>
                <c r="C19" t="s" s="2"><v>13</v></c><c r="D19" t="s" s="2"><v>14</v></c>
                <c r="E19" t="s" s="2"><v>15</v></c><c r="F19" s="3"><v>8.8000000000000007</v></c>
                <c r="G19" t="s" s="2"><v>16</v></c><c r="H19" t="s" s="2"><v>17</v></c>
                <c r="I19" t="s" s="2"><v>18</v></c><c r="J19" t="s" s="2"><v>19</v></c>
                <c r="K19" t="s" s="2"><v>20</v></c>
              </row>
              <row r="20">
                <c r="A20" s="1"><v>46350.5</v></c><c r="B20" t="s" s="2"><v>21</v></c>
                <c r="C20" t="s" s="2"><v>22</v></c><c r="D20" t="s" s="2"><v>23</v></c>
                <c r="E20" t="s" s="2"><v>24</v></c><c r="F20" s="3"><v>1E-2</v></c>
                <c r="G20" t="s" s="2"><v>23</v></c><c r="H20" t="s" s="2"><v>25</v></c>
                <c r="I20" t="s" s="2"><v>26</v></c><c r="J20" t="s" s="2"><v>23</v></c>
                <c r="K20" t="s" s="2"><v>20</v></c>
              </row>
              <row r="21">
                <c r="A21" s="1"><v>46350.25</v></c><c r="B21" t="s" s="2"><v>27</v></c>
                <c r="C21" t="s" s="2"><v>28</v></c><c r="D21" t="s" s="2"><v>20</v></c>
                <c r="E21" t="s" s="2"><v>20</v></c><c r="F21" s="3"><v>100</v></c>
                <c r="G21" t="s" s="2"><v>16</v></c><c r="H21" t="s" s="2"><v>29</v></c>
                <c r="I21" t="s" s="2"><v>30</v></c><c r="J21" t="s" s="2"><v>20</v></c>
                <c r="K21" t="s" s="2"><v>20</v></c>
              </row>
            </sheetData></worksheet>
        """.trimIndent()
        val xlsxBytes = ByteArrayOutputStream().apply {
            JdkZipOutputStream(this).use { zip ->
                listOf(
                    "xl/styles.xml" to stylesXml.toByteArray(Charsets.UTF_8),
                    "xl/sharedStrings.xml" to sstXml.toByteArray(Charsets.UTF_8),
                    "xl/worksheets/sheet1.xml" to sheetXml.toByteArray(Charsets.UTF_8),
                ).forEach { (name, content) ->
                    val entry = ZipEntry(name).apply {
                        crc = CRC32().apply { update(content) }.value
                        size = content.size.toLong()
                    }
                    zip.putNextEntry(entry)
                    zip.write(content)
                    zip.closeEntry()
                }
            }
        }.toByteArray()

        val outcome = LedgerCsvImport.inspectImportStream(
            ByteArrayInputStream(xlsxBytes),
            "微信支付账单流水文件(20261101-20261125).xlsx",
            emptyList(),
            emptyMap(),
        )
        assertTrue(outcome is LedgerCsvImport.ArchiveImportOutcome.OfficialStatement)
        val bundle = (outcome as LedgerCsvImport.ArchiveImportOutcome.OfficialStatement).bundle
        assertTrue(bundle.errors.isEmpty())
        assertEquals(3, bundle.totalRows)
        assertEquals(1, bundle.skippedNeutral)
        assertEquals(2, bundle.activeItems.size)
        assertNotNull(bundle.minOccurredAt)
        assertNotNull(bundle.maxOccurredAt)

        val coffee = bundle.activeItems.first { it.txId == "4200009001202611240001" }
        assertEquals(880L, coffee.netCents)
        val formattedTime = java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.ROOT)
            .format(java.util.Date(coffee.record.bill.occurredAt))
        assertEquals("2026-11-24 19:02:27", formattedTime)

        val packet = bundle.activeItems.first { it.txId == "4200009001202611240002" }
        assertEquals(1L, packet.netCents)
    }

    @Test
    fun importProviderAlignsByUidAndCrossChannelTxIdAndGuardsUnsupportedBind() {
        val editedUid = UUID.randomUUID().toString()
        val localEdited = LedgerRecord(
            id = 51L,
            uid = editedUid,
            capture = Capture(Source.MANUAL, "csv:qianji", "", ts(2026, 11, 15, 9, 0)),
            bill = ParsedBill(8800L, Direction.EXPENSE, "用户改名后的餐厅", "餐饮", ts(2026, 11, 15, 13, 30), null, true, "", true),
            state = RecordState.POSTED,
        )
        val localWechatOcr = LedgerRecord(
            id = 52L,
            uid = UUID.randomUUID().toString(),
            capture = Capture(Source.OCR, "com.tencent.mm", "微信支付 便利店", ts(2026, 11, 16, 10, 0)),
            bill = ParsedBill(1950L, Direction.EXPENSE, "楼下小店", "日用", ts(2026, 11, 16, 10, 0), "4200009001202611160001", true, "", true),
            state = RecordState.POSTED,
            identities = listOf(TransactionIdentity("wechat", "4200009001202611160001")),
        )
        val localSameDayManual = LedgerRecord(
            id = 53L,
            uid = UUID.randomUUID().toString(),
            capture = Capture(Source.MANUAL, "manual", "", ts(2026, 11, 17, 20, 0)),
            bill = ParsedBill(3200L, Direction.EXPENSE, "手记打车", "交通", ts(2026, 11, 17, 20, 0), null, true, "", true),
            state = RecordState.POSTED,
        )

        val incomingSameUid = LedgerRecord(
            uid = editedUid,
            capture = Capture(Source.MANUAL, "csv:qianji", "", ts(2026, 11, 15, 9, 0)),
            bill = ParsedBill(9200L, Direction.EXPENSE, "原始商户名", "餐饮", ts(2026, 11, 15, 9, 0), null, true, "", true),
            state = RecordState.POSTED,
        )
        val incomingCrossTx = LedgerRecord(
            uid = UUID.randomUUID().toString(),
            capture = Capture(Source.MANUAL, "csv:qianji", "", ts(2026, 11, 16, 10, 2)),
            bill = ParsedBill(1950L, Direction.EXPENSE, "导入商户", "日用", ts(2026, 11, 16, 10, 2), "4200009001202611160001", true, "", true),
            state = RecordState.POSTED,
        )
        val incomingBankTx = LedgerRecord(
            uid = UUID.randomUUID().toString(),
            capture = Capture(Source.MANUAL, "csv:custom", "", ts(2026, 11, 17, 18, 0)),
            bill = ParsedBill(3200L, Direction.EXPENSE, "银行卡消费", "交通", ts(2026, 11, 17, 18, 0), "BANK-ORD-9988", true, "", true),
            state = RecordState.POSTED,
        )
        val doc = LedgerCsvImport.Document(
            format = "钱迹 V10 模板",
            records = listOf(incomingSameUid, incomingCrossTx, incomingBankTx),
            errors = emptyList(),
            totalRows = 3,
        )
        val bundle = OfficialStatementImport.StatementBundle.fromDocument(doc)
        val plan = StatementReconciler.analyze(
            bundle = bundle,
            existingRecords = listOf(localEdited, localWechatOcr, localSameDayManual),
            books = emptyList(),
            defaultBookUid = null,
            zoneId = zone,
        )
        assertEquals(2, plan.aligned.size)
        assertEquals(1, plan.missing.size)
        val bankSuspect = plan.missing.single().suspectedLocal
        assertNotNull(bankSuspect)
        assertFalse(bankSuspect!!.canBindTxId)
        assertEquals("wechat", StatementReconciler.resolveBindProvider("import", "4200009001202611160001"))
        assertNull(StatementReconciler.resolveBindProvider("import", "BANK-ORD-9988"))
    }

    @Test
    fun rejectsLegacyXlsAndPdfAndStripsCrossCategorySubcategoryOverrides() {
        val ole2Xls = byteArrayOf(
            0xD0.toByte(), 0xCF.toByte(), 0x11.toByte(), 0xE0.toByte(),
            0xA1.toByte(), 0xB1.toByte(), 0x1A.toByte(), 0xE1.toByte(),
            0x00, 0x01,
        )
        val xlsErr = runCatching { OfficialArchiveExtractor.inspect(ole2Xls, "随手记导出.xls") }.exceptionOrNull()
        assertTrue(xlsErr is IllegalArgumentException)
        assertTrue(xlsErr!!.message!!.contains(".xls"))

        val pdfBytes = "%PDF-1.7\n1 0 obj\n".toByteArray(Charsets.US_ASCII)
        val pdfErr = runCatching { OfficialArchiveExtractor.inspect(pdfBytes, "微信支付交易证明.pdf") }.exceptionOrNull()
        assertTrue(pdfErr is IllegalArgumentException)
        assertTrue(pdfErr!!.message!!.contains("PDF"))

        val csv = """
            交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注
            2026-11-20 12:00:00,商户消费,滴滴快车,快车,支出,¥35.00,零钱,支付成功,4200009001202611200001,M901,/
        """.trimIndent()
        val bundle = OfficialStatementImport.tryReadBundleFromCsvBytes(csv.toByteArray(), emptyList(), zoneId = zone)!!
        val plan = StatementReconciler.analyze(
            bundle = bundle,
            existingRecords = emptyList(),
            books = emptyList(),
            defaultBookUid = null,
            ruleResolver = { m, _, _ -> StatementReconciler.RulePreview(m, "交通", null, subCategory = "网约车") },
            zoneId = zone,
        )
        val itemUid = plan.missing.single().itemUid
        val inserted = StatementReconciler.buildInsertedRecords(
            plan = plan,
            selectedUids = setOf(itemUid),
            categoryOverrides = mapOf(itemUid to "购物"),
            selectedDefaultBookUid = null,
            allowedExpenseCategories = setOf("餐饮", "交通", "购物"),
            allowedIncomeCategories = setOf("其他收入"),
            subCategoryOverrides = mapOf(itemUid to "咖啡饮品"),
            validSubcategoriesByDirection = mapOf(
                Direction.EXPENSE to mapOf(
                    "餐饮" to listOf("咖啡饮品", "外卖"),
                    "交通" to listOf("网约车"),
                    "购物" to listOf("数码配件"),
                ),
            ),
        )
        assertEquals("购物", inserted.single().bill.category)
        assertEquals("", inserted.single().subCategory)
    }

    private fun buildEncryptedZip(
        entryName: String,
        entryBytes: ByteArray,
        password: CharArray,
        method: EncryptionMethod,
        charset: Charset,
    ): ByteArray {
        val out = ByteArrayOutputStream()
        ZipOutputStream(out, password, charset).use { zos ->
            val params = ZipParameters().apply {
                compressionMethod = CompressionMethod.DEFLATE
                isEncryptFiles = true
                encryptionMethod = method
                if (method == EncryptionMethod.AES) {
                    aesKeyStrength = AesKeyStrength.KEY_STRENGTH_256
                }
                fileNameInZip = entryName
            }
            zos.putNextEntry(params)
            zos.write(entryBytes)
            zos.closeEntry()
        }
        return out.toByteArray()
    }

    private fun buildSyntheticWechatXlsx(): ByteArray {
        val sharedStrings = listOf(
            "微信支付账单明细",
            "交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "支付方式", "当前状态", "交易单号", "商户单号", "备注",
            "2026-11-18 12:30:05", "商户消费", "瑞幸咖啡", "生椰拿铁", "支出", "¥28.50", "零钱", "支付成功", "4200009001202611180001", "MCH001", "/",
            "2026-11-18 15:20:00", "商户消费", "合成商城", "冬季外套", "支出", "¥100.00", "零钱", "已退款(￥30.00)", "4200009001202611180002", "MCH002", "/",
            "2026-11-18 16:00:00", "商户消费", "合成测试店", "已退货商品", "支出", "¥50.00", "零钱", "已全额退款", "4200009001202611180003", "MCH003", "/",
        )
        val rows = listOf(
            listOf(0 to 0),
            (0..10).map { it to (it + 1) },
            (0..10).map { it to (it + 12) },
            (0..10).map { it to (it + 23) },
            (0..10).map { it to (it + 34) },
        )
        val sstXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""")
            append("""<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.size}" uniqueCount="${sharedStrings.size}">""")
            sharedStrings.forEach { append("<si><t>$it</t></si>") }
            append("</sst>")
        }
        val sheetXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""")
            append("""<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>""")
            rows.forEachIndexed { rIdx, cells ->
                val rNum = rIdx + 1
                append("<row r=\"$rNum\">")
                cells.forEach { (cIdx, sIdx) ->
                    val col = ('A'.code + cIdx).toChar()
                    append("<c r=\"$col$rNum\" t=\"s\"><v>$sIdx</v></c>")
                }
                append("</row>")
            }
            append("</sheetData></worksheet>")
        }
        val out = ByteArrayOutputStream()
        JdkZipOutputStream(out).use { zip ->
            listOf(
                "xl/sharedStrings.xml" to sstXml.toByteArray(Charsets.UTF_8),
                "xl/worksheets/sheet1.xml" to sheetXml.toByteArray(Charsets.UTF_8),
            ).forEach { (name, content) ->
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
}
