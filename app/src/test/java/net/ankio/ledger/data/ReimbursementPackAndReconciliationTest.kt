package net.ankio.ledger.data

import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.RefundInfo
import net.ankio.ledger.core.Source
import net.ankio.ledger.ui.LedgerWebBridge
import net.ankio.ledger.ui.widget.BudgetAppWidgetProvider
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.ZipInputStream

class ReimbursementPackAndReconciliationTest {
    private val t0 = 1_770_000_000_000L
    private val dayMs = 86_400_000L

    private fun sampleRecord(
        id: Long,
        amountCents: Long,
        direction: Direction = Direction.EXPENSE,
        merchant: String = "测试商户",
        occurredAt: Long = t0 + dayMs,
        reimburseStatus: String = "PENDING",
        state: RecordState = RecordState.POSTED,
        note: String = "#差旅",
        transactionId: String? = "4200002100001234",
        refund: RefundInfo? = null,
        reimburseSubmittedAt: Long? = null,
        reimburseSubmitNote: String? = null,
        reimburseSettlementUid: String? = null,
        reimburseOffsetBatchUid: String? = null,
        reimburseInvoiceKey: String? = null,
        reimburseInvoiceName: String? = null,
    ) = LedgerRecord(
        id = id,
        uid = "00000000-0000-4000-8000-${id.toString().padStart(12, '0')}",
        capture = Capture(Source.OCR, "com.eg.android.AlipayGphone", "raw", occurredAt),
        bill = ParsedBill(
            amountCents = amountCents,
            direction = direction,
            merchant = merchant,
            category = if (direction == Direction.INCOME) "工资" else "差旅",
            occurredAt = occurredAt,
            transactionId = transactionId,
            timeExplicit = true,
            reason = "",
            reliable = true,
            refund = refund,
        ),
        state = state,
        note = note,
        reimburseStatus = reimburseStatus,
        bookUid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        reimburseSubmittedAt = reimburseSubmittedAt,
        reimburseSubmitNote = reimburseSubmitNote,
        reimburseSettlementUid = reimburseSettlementUid,
        reimburseOffsetBatchUid = reimburseOffsetBatchUid,
        reimburseInvoiceKey = reimburseInvoiceKey,
        reimburseInvoiceName = reimburseInvoiceName,
    )

    @Test
    fun reimbursementPackExportsUtf8BomCsvFormulaSafeAndTypedImages() {
        val pngMagic = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2)
        val jpgMagic = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(), 3, 4)
        val webpMagic = "RIFF1234WEBPabcd".toByteArray(Charsets.US_ASCII)

        val records = listOf(
            sampleRecord(1L, 12850L, merchant = "星巴克/高新店", note = "=CMD() #咖啡", transactionId = "4200009999000123"),
            sampleRecord(2L, 34000L, merchant = "高铁票:杭州", occurredAt = t0 + 2 * dayMs, refund = RefundInfo("alipay", 40000L, 6000L)),
            sampleRecord(3L, 8800L, merchant = "酒店住宿", occurredAt = t0 + 3 * dayMs),
            sampleRecord(4L, 5000L, merchant = "无图小票", occurredAt = t0 + 4 * dayMs),
        )
        val images = mapOf(
            1L to pngMagic,
            2L to jpgMagic,
            3L to webpMagic,
        )

        val out = ByteArrayOutputStream()
        val result = ReimbursementPackExporter.write(
            records = records,
            bookNames = mapOf("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" to "北京出差"),
            screenshotLoader = { id -> images[id] },
            output = out,
        )

        assertEquals(4, result.recordCount)
        assertEquals(60650L, result.totalAmountCents)
        assertEquals(3, result.screenshotCount)

        val entries = linkedMapOf<String, ByteArray>()
        ZipInputStream(ByteArrayInputStream(out.toByteArray())).use { zip ->
            var entry = zip.nextEntry
            while (entry != null) {
                entries[entry.name] = zip.readBytes()
                zip.closeEntry()
                entry = zip.nextEntry
            }
        }

        val csvBytes = entries["报销明细汇总表.csv"]
        assertNotNull(csvBytes)
        assertArrayEquals(byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte()), csvBytes!!.take(3).toByteArray())
        val csvText = String(csvBytes, Charsets.UTF_8)
        assertTrue(csvText.contains("北京出差"))
        assertTrue(csvText.contains("'=CMD() #咖啡"))
        assertTrue(csvText.contains("'4200009999000123"))
        assertTrue(csvText.contains("\"合计\",\"\",\"\",\"\",\"\",\"\",\"606.50\",\"\",\"\",\"\",\"\",\"共 4 笔（含凭证截图 3 张）\",\"\""))

        val screenshotNames = entries.keys.filter { it.startsWith("凭证截图/") }
        assertEquals(3, screenshotNames.size)
        assertTrue(screenshotNames.all { it.count { c -> c == '/' } == 1 })
        assertTrue(screenshotNames.any { it.endsWith("_星巴克_高新店_128.50元.png") })
        assertTrue(screenshotNames.any { it.endsWith("_高铁票_杭州_340.00元.jpg") })
        assertTrue(screenshotNames.any { it.endsWith("_酒店住宿_88.00元.webp") })
    }

    @Test
    fun checkupReconciliationComputesSurplusAndGapIgnoringReimbursedAndDrafts() {
        val prev = t0
        val curr = t0 + 5 * dayMs
        val records = listOf(
            sampleRecord(10L, 500000L, Direction.INCOME, occurredAt = t0 + dayMs, reimburseStatus = "NONE"),
            sampleRecord(11L, 120000L, Direction.EXPENSE, occurredAt = t0 + 2 * dayMs, reimburseStatus = "NONE"),
            // Already reimbursed expense must not count against personal surplus gap
            sampleRecord(12L, 80000L, Direction.EXPENSE, occurredAt = t0 + 2 * dayMs, reimburseStatus = "REIMBURSED"),
            // Draft REVIEW bill must be excluded
            sampleRecord(13L, 99999L, Direction.EXPENSE, occurredAt = t0 + 3 * dayMs, state = RecordState.REVIEW),
            // Out-of-window record before prevAtMs must be excluded
            sampleRecord(14L, 77777L, Direction.EXPENSE, occurredAt = t0 - dayMs, reimburseStatus = "NONE"),
        )

        val insight = AssetHistoryCalculator.reconcileRecords(
            prevAtMs = prev,
            currentAtMs = curr,
            beforeNetCents = 1_000_000L,
            afterNetCents = 1_350_000L,
            records = records,
        )

        assertNotNull(insight)
        assertEquals(5, insight!!.daysSpan)
        assertEquals(500_000L, insight.incomeCents)
        assertEquals(120_000L, insight.expenseCents)
        assertEquals(380_000L, insight.ledgerSurplusCents)
        assertEquals(350_000L, insight.actualNetDeltaCents)
        assertEquals(-30_000L, insight.unexplainedGapCents)

        assertNull(AssetHistoryCalculator.reconcileRecords(curr, prev, 0L, 0L, records))
    }

    @Test
    fun commandTokenExtractorParsesVipReferralAndSharedBookTokens() {
        assertEquals(
            "77VIP-ABCD-EFGH-JKLM",
            LedgerWebBridge.extractCommandToken("亲，您的77记账卡密是：77vip-abcd-efgh-jklm 请打开App兑换"),
        )
        assertEquals(
            "77VIP-ABCD-EFGH-JKLM",
            LedgerWebBridge.extractCommandToken("自动发货口令 77VIPABCDEFGHJKLM 祝您使用愉快"),
        )
        assertEquals(
            "77INV-AB23CD",
            LedgerWebBridge.extractCommandToken("邀请你加入 77inv-ab23cd 领取VIP天数"),
        )
        assertEquals(
            "77BOOK-234567",
            LedgerWebBridge.extractCommandToken("复制这段 77BOOK234567 加入大理出游账本"),
        )
        assertEquals("", LedgerWebBridge.extractCommandToken("普通快递单号 SF1234567890"))
    }

    @Test
    fun widgetStatePrioritizesPausedThenZombieThenNormalSummary() {
        val paused = BudgetAppWidgetProvider.computeState(
            bookName = "日常账本",
            monthValue = 11,
            daysInMonth = 30,
            dayOfMonth = 23,
            budgetCents = 300_000L,
            monthExpenseCents = 100_000L,
            todayExpenseCents = 5_000L,
            todayExpenseCount = 2,
            capturePaused = true,
            captureZombie = true,
        )
        assertEquals("自动记账已暂停·点此恢复", paused.todaySummaryText)

        val zombie = BudgetAppWidgetProvider.computeState(
            bookName = "日常账本",
            monthValue = 11,
            daysInMonth = 30,
            dayOfMonth = 23,
            budgetCents = 300_000L,
            monthExpenseCents = 100_000L,
            todayExpenseCents = 5_000L,
            todayExpenseCount = 2,
            capturePaused = false,
            captureZombie = true,
        )
        assertEquals("识别服务休眠·点此唤醒", zombie.todaySummaryText)

        val normal = BudgetAppWidgetProvider.computeState(
            bookName = "日常账本",
            monthValue = 11,
            daysInMonth = 30,
            dayOfMonth = 23,
            budgetCents = 300_000L,
            monthExpenseCents = 100_000L,
            todayExpenseCents = 5_000L,
            todayExpenseCount = 2,
            capturePaused = false,
            captureZombie = false,
        )
        assertEquals("今日支出 ￥50.00（2 笔）", normal.todaySummaryText)
    }

    @Test
    fun reimbursementSummaryDefaultsPreserveCompatibilityWhileCarryingSettledFields() {
        val pending = ReimbursementPoolItem(
            id = 1L,
            uid = "u1",
            merchant = "滴滴出行",
            category = "交通",
            amountCents = 4200L,
            occurredAt = t0,
            note = "#差旅",
            bookUid = null,
            bookName = "日常账本",
            excludeFromBudget = true,
        )
        assertNull(pending.reimbursedAt)
        assertNull(pending.reimbursedNote)
        assertNull(pending.transactionId)

        val settled = ReimbursementPoolItem(
            id = 2L,
            uid = "u2",
            merchant = "高铁票",
            category = "交通",
            amountCents = 34000L,
            occurredAt = t0,
            note = "",
            bookUid = null,
            bookName = "日常账本",
            excludeFromBudget = true,
            reimbursedAt = t0 + dayMs,
            reimbursedNote = "11月差旅报销到账",
            transactionId = "4200001234",
        )
        val summary = ReimbursementSummary(
            pendingCount = 1,
            pendingAmountCents = 4200L,
            settledMonthCount = 1,
            settledMonthAmountCents = 34000L,
            items = listOf(pending),
            settledTotalCount = 2,
            settledTotalAmountCents = 50000L,
            settledItems = listOf(settled),
            submittedCount = 1,
            submittedAmountCents = 4200L,
        )
        assertEquals(2, summary.settledTotalCount)
        assertEquals(50000L, summary.settledTotalAmountCents)
        assertEquals(1, summary.submittedCount)
        assertEquals(4200L, summary.submittedAmountCents)
        assertEquals("11月差旅报销到账", summary.settledItems.single().reimbursedNote)
        assertEquals("4200001234", summary.settledItems.single().transactionId)
    }

    @Test
    fun `pack exporter pairs screenshots with pdf and jpg invoices`() {
        val hotel = sampleRecord(
            id = 11L,
            amountCents = 48000L,
            merchant = "深圳酒店",
            occurredAt = t0 + 2 * dayMs,
            note = "#深圳差旅",
            reimburseSubmittedAt = t0 + 3 * dayMs,
            reimburseSubmitNote = "OA-2026-11",
            reimburseInvoiceKey = "a".repeat(64) + ".pdf",
            reimburseInvoiceName = "酒店水单.pdf",
        )
        val taxi = sampleRecord(
            id = 12L,
            amountCents = 6500L,
            merchant = "滴滴出行",
            occurredAt = t0 + 3 * dayMs,
            note = "#深圳差旅",
            reimburseInvoiceKey = "b".repeat(64) + ".jpg",
            reimburseInvoiceName = "行程单.jpg",
        )
        val out = java.io.ByteArrayOutputStream()
        val fakePng = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
        val fakePdf = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n".toByteArray(Charsets.UTF_8)
        val fakeJpg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte())

        val result = ReimbursementPackExporter.write(
            records = listOf(hotel, taxi),
            bookNames = mapOf("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" to "日常账本"),
            screenshotLoader = { id -> if (id == 11L) fakePng else null },
            output = out,
            invoiceLoader = { id ->
                when (id) {
                    11L -> ReimbursementPackExporter.InvoiceAttachment(fakePdf, "酒店水单.pdf")
                    12L -> ReimbursementPackExporter.InvoiceAttachment(fakeJpg, "行程单.jpg")
                    else -> null
                }
            },
        )

        assertEquals(2, result.recordCount)
        assertEquals(54500L, result.totalAmountCents)
        assertEquals(1, result.screenshotCount)
        assertEquals(2, result.invoiceCount)

        val entries = linkedMapOf<String, ByteArray>()
        java.util.zip.ZipInputStream(java.io.ByteArrayInputStream(out.toByteArray())).use { zip ->
            var entry = zip.nextEntry
            while (entry != null) {
                entries[entry.name] = zip.readBytes()
                entry = zip.nextEntry
            }
        }
        val names = entries.keys
        org.junit.Assert.assertTrue(names.any { it.startsWith("凭证截图/01_") && it.endsWith(".png") })
        org.junit.Assert.assertTrue(names.any { it.startsWith("电子发票/01_") && it.endsWith("_发票.pdf") })
        org.junit.Assert.assertTrue(names.any { it.startsWith("电子发票/02_") && it.endsWith("_发票.jpg") })
        val csv = entries["报销明细汇总表.csv"]!!.toString(Charsets.UTF_8)
        org.junit.Assert.assertTrue(csv.contains("电子发票/01_"))
        org.junit.Assert.assertTrue(csv.contains("_发票.pdf"))
        org.junit.Assert.assertTrue(csv.contains("电子发票 2 份"))
    }

    @Test
    fun `reconcile records ignores reimburse offset income and counts personal shortfall expense`() {
        val advance = sampleRecord(
            id = 21L,
            amountCents = 48000L,
            direction = Direction.EXPENSE,
            merchant = "招待餐饮",
            occurredAt = t0 + dayMs,
            reimburseStatus = "REIMBURSED",
            note = "#深圳差旅",
        )
        val shortfallPersonal = sampleRecord(
            id = 22L,
            amountCents = 8000L,
            direction = Direction.EXPENSE,
            merchant = "招待餐饮(超标自费)",
            occurredAt = t0 + 2 * dayMs,
            reimburseStatus = "NONE",
            note = "差额自费",
        )
        val offsetBankIncome = sampleRecord(
            id = 23L,
            amountCents = 40000L,
            direction = Direction.INCOME,
            merchant = "公司报销入账",
            occurredAt = t0 + 4 * dayMs,
            reimburseStatus = "NONE",
            reimburseOffsetBatchUid = "batch-uid-001",
        )

        val reconciliation = AssetHistoryCalculator.reconcileRecords(
            prevAtMs = t0,
            currentAtMs = t0 + 5 * dayMs,
            beforeNetCents = 100000L,
            afterNetCents = 92000L,
            records = listOf(advance, shortfallPersonal, offsetBankIncome),
        )!!

        assertEquals(0L, reconciliation.incomeCents)
        assertEquals(8000L, reconciliation.expenseCents)
        assertEquals(-8000L, reconciliation.ledgerSurplusCents)
        assertEquals(0L, reconciliation.unexplainedGapCents)
    }

    @Test
    fun `reimbursement invoices key format uses sha256 and expected extension`() {
        val pdfBytes = "%PDF-1.7\ntest".toByteArray(Charsets.UTF_8)
        val jpgBytes = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte())
        org.junit.Assert.assertTrue(ReimbursementInvoices.isPdfBytes(pdfBytes))
        org.junit.Assert.assertTrue(ReimbursementInvoices.isJpegBytes(jpgBytes))
        val pdfKey = ReimbursementInvoices.keyFor(pdfBytes, isPdf = true)
        val jpgKey = ReimbursementInvoices.keyFor(jpgBytes, isPdf = false)
        org.junit.Assert.assertTrue(Regex("^[a-f0-9]{64}\\.pdf$").matches(pdfKey))
        org.junit.Assert.assertTrue(Regex("^[a-f0-9]{64}\\.jpg$").matches(jpgKey))
    }
}
