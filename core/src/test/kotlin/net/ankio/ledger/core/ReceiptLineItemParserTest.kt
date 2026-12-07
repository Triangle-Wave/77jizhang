package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ReceiptLineItemParserTest {
    @Test
    fun parsesSupermarketTwoLineAndSingleLineThermalReceiptAndStripsSummary() {
        // Deliberately emit OCR boxes out of reading order to verify geometric row clustering.
        val lines = listOf(
            LocalOcrLine("山姆会员商店深圳店", left = 120, top = 40, right = 600, bottom = 84),
            LocalOcrLine("小票号: 202611240089", left = 60, top = 100, right = 420, bottom = 132),
            LocalOcrLine("品名", left = 60, top = 160, right = 140, bottom = 192),
            LocalOcrLine("单价", left = 460, top = 160, right = 540, bottom = 192),
            LocalOcrLine("小计", left = 640, top = 160, right = 720, bottom = 192),

            // Row 1 (single-row item with split currency token)
            LocalOcrLine("68.00", left = 642, top = 222, right = 735, bottom = 256),
            LocalOcrLine("Member's Mark 瑞士卷 12枚", left = 60, top = 220, right = 440, bottom = 258),
            LocalOcrLine("¥", left = 620, top = 224, right = 640, bottom = 254),

            // Row 2 (two-line thermal item: title + barcode on row A, qty * unit subtotal on row B)
            LocalOcrLine("6901234567890 维达超韧抽纸 3提", left = 60, top = 280, right = 540, bottom = 316),
            LocalOcrLine("2 * 29.90", left = 360, top = 326, right = 520, bottom = 360),
            LocalOcrLine("59.80", left = 640, top = 326, right = 735, bottom = 360),

            // Row 3 (weighing scale fractional weight * unit = subtotal)
            LocalOcrLine("澳洲谷饲牛肉卷", left = 60, top = 385, right = 340, bottom = 420),
            LocalOcrLine("1.250 * 48.00", left = 360, top = 385, right = 560, bottom = 420),
            LocalOcrLine("60.00", left = 640, top = 385, right = 735, bottom = 420),

            // Extra fee + discount + totals
            LocalOcrLine("环保购物袋", left = 60, top = 448, right = 240, bottom = 480),
            LocalOcrLine("0.50", left = 660, top = 448, right = 735, bottom = 480),
            LocalOcrLine("会员立减", left = 60, top = 502, right = 210, bottom = 536),
            LocalOcrLine("-20.00", left = 628, top = 502, right = 735, bottom = 536),
            LocalOcrLine("小计 187.80", left = 60, top = 540, right = 735, bottom = 558),
            LocalOcrLine("实付: 168.30", left = 60, top = 560, right = 735, bottom = 598),
            LocalOcrLine("微信支付", left = 60, top = 612, right = 200, bottom = 646),
            LocalOcrLine("168.30", left = 620, top = 612, right = 735, bottom = 646),
            LocalOcrLine("找零 0.00", left = 60, top = 660, right = 220, bottom = 690),
            LocalOcrLine("谢谢惠顾", left = 300, top = 720, right = 460, bottom = 752),
        )

        val doc = ReceiptLineItemParser.parse(
            lines = lines,
            width = 800,
            height = 800,
            parentAmountCents = 16_830L,
            availableCategories = listOf("餐饮", "日用", "购物", "其他"),
            fallbackCategory = "日用",
        )

        assertEquals(3, doc.items.size)
        assertEquals("Member's Mark 瑞士卷 12枚", doc.items[0].name)
        assertEquals(6_800L, doc.items[0].amountCents)
        assertEquals("餐饮", doc.items[0].suggestedCategory)

        assertEquals("维达超韧抽纸 3提", doc.items[1].name)
        assertEquals(5_980L, doc.items[1].amountCents)
        assertEquals(2, doc.items[1].quantity)
        assertTrue(doc.items[1].altAmountsCents.contains(2_990L))
        assertEquals("日用", doc.items[1].suggestedCategory)

        assertEquals("澳洲谷饲牛肉卷", doc.items[2].name)
        assertEquals(6_000L, doc.items[2].amountCents)
        assertEquals("餐饮", doc.items[2].suggestedCategory)

        assertEquals(50L, doc.extraFeeCents)
        assertEquals(2_000L, doc.discountCents)
        assertEquals(18_780L, doc.rawItemsTotalCents)
    }

    @Test
    fun parsesEcommerceOrderScreenshotWithWrappedTitleAltPricesFeesAndDiscounts() {
        val lines = listOf(
            LocalOcrLine("17:06", left = 30, top = 12, right = 110, bottom = 36),
            LocalOcrLine("5G", left = 960, top = 12, right = 1020, bottom = 36),

            // Item 1: Hema wrapped title + strikethrough orig vs explicit paid price
            LocalOcrLine("【盒马】日日鲜巴氏杀菌", left = 220, top = 200, right = 720, bottom = 240),
            LocalOcrLine("¥24.90", left = 890, top = 200, right = 1030, bottom = 240),
            LocalOcrLine("鲜牛奶 950ml", left = 220, top = 246, right = 480, bottom = 282),
            LocalOcrLine("实付 ¥19.90", left = 830, top = 286, right = 1030, bottom = 324),

            // Item 2: Taobao unit price + ×2 below (no explicit subtotal; parent total disambiguates)
            LocalOcrLine("Anker安克100W氮化镓充电器", left = 220, top = 380, right = 780, bottom = 420),
            LocalOcrLine("¥149.00", left = 880, top = 380, right = 1030, bottom = 420),
            LocalOcrLine("×2", left = 970, top = 432, right = 1030, bottom = 466),

            // Item 3: Pet item with custom category matching
            LocalOcrLine("混合豆腐猫砂 6L", left = 220, top = 510, right = 540, bottom = 550),
            LocalOcrLine("¥39.90", left = 890, top = 510, right = 1030, bottom = 550),

            // Order fees, discount, and order total
            LocalOcrLine("配送费", left = 40, top = 620, right = 160, bottom = 656),
            LocalOcrLine("¥6.00", left = 910, top = 620, right = 1030, bottom = 656),
            LocalOcrLine("打包费", left = 40, top = 670, right = 160, bottom = 706),
            LocalOcrLine("¥2.00", left = 910, top = 670, right = 1030, bottom = 706),
            LocalOcrLine("跨店满减", left = 40, top = 720, right = 200, bottom = 756),
            LocalOcrLine("-¥50.00", left = 880, top = 720, right = 1030, bottom = 756),
            LocalOcrLine("实付款", left = 40, top = 790, right = 180, bottom = 832),
            LocalOcrLine("¥315.80", left = 860, top = 790, right = 1030, bottom = 832),
        )

        val doc = ReceiptLineItemParser.parse(
            lines = lines,
            width = 1080,
            height = 1920,
            parentAmountCents = 31_580L,
            availableCategories = listOf("餐饮", "日用", "购物", "宠物", "其他"),
            fallbackCategory = "日用",
        )

        assertEquals(3, doc.items.size)
        assertEquals("日日鲜巴氏杀菌 鲜牛奶 950ml", doc.items[0].name)
        assertEquals(1_990L, doc.items[0].amountCents)
        assertEquals(listOf(2_490L), doc.items[0].altAmountsCents)
        assertEquals("餐饮", doc.items[0].suggestedCategory)

        assertEquals("Anker安克100W氮化镓充电器", doc.items[1].name)
        assertEquals(29_800L, doc.items[1].amountCents) // unit 149.00 * 2 matches parent 315.80!
        assertEquals(listOf(14_900L), doc.items[1].altAmountsCents)
        assertEquals(2, doc.items[1].quantity)
        assertEquals("购物", doc.items[1].suggestedCategory)

        assertEquals("混合豆腐猫砂 6L", doc.items[2].name)
        assertEquals(3_990L, doc.items[2].amountCents)
        assertEquals("宠物", doc.items[2].suggestedCategory)

        assertEquals(800L, doc.extraFeeCents)
        assertEquals(5_000L, doc.discountCents)
    }

    @Test
    fun tileWindowsAndDeduplicationHandleLongReceiptsAndMultiPageScreenshots() {
        assertEquals(listOf(TileWindow(0, 1200)), ReceiptLineItemParser.computeTileWindows(1200))

        val windows = ReceiptLineItemParser.computeTileWindows(height = 4500)
        assertTrue(windows.size in 3..4)
        assertEquals(0, windows.first().top)
        assertEquals(4500, windows.last().bottom)
        for (i in windows.indices) {
            val w = windows[i]
            assertTrue(w.bottom - w.top in 400..1800)
            if (i > 0) {
                assertTrue(windows[i - 1].bottom > w.top) // overlap preserved
            }
        }

        // Duplicate OCR boxes inside tile overlap seam are merged cleanly
        val seamLines = listOf(
            LocalOcrLine("明治醇壹鲜牛奶", left = 40, top = 1480, right = 340, bottom = 1518),
            LocalOcrLine("¥19.90", left = 720, top = 1480, right = 860, bottom = 1518),
            LocalOcrLine("明治醇壹鲜牛奶", left = 42, top = 1483, right = 338, bottom = 1517),
            LocalOcrLine("¥19.90", left = 718, top = 1482, right = 862, bottom = 1518),
            LocalOcrLine("奥利奥饼干", left = 40, top = 1560, right = 260, bottom = 1598),
            LocalOcrLine("¥12.50", left = 720, top = 1560, right = 860, bottom = 1598),
        )
        val deduped = ReceiptLineItemParser.deduplicateTiledLines(seamLines)
        assertEquals(4, deduped.size)

        // Multi-page screenshots drop overlapping boundary items
        val page1 = ReceiptPageLines(
            lines = listOf(
                LocalOcrLine("三文鱼刺身 300g", left = 40, top = 100, right = 360, bottom = 140),
                LocalOcrLine("¥79.00", left = 700, top = 100, right = 860, bottom = 140),
                LocalOcrLine("清风抽纸 20包", left = 40, top = 200, right = 340, bottom = 240),
                LocalOcrLine("¥39.90", left = 700, top = 200, right = 860, bottom = 240),
            ),
            width = 900,
            height = 1200,
        )
        val page2 = ReceiptPageLines(
            lines = listOf(
                LocalOcrLine("清风抽纸 20包", left = 40, top = 80, right = 340, bottom = 120),
                LocalOcrLine("¥39.90", left = 700, top = 80, right = 860, bottom = 120),
                LocalOcrLine("猫砂 10kg", left = 40, top = 180, right = 240, bottom = 220),
                LocalOcrLine("¥49.00", left = 700, top = 180, right = 860, bottom = 220),
            ),
            width = 900,
            height = 1200,
        )
        val multiDoc = ReceiptLineItemParser.parsePages(
            pages = listOf(page1, page2),
            parentAmountCents = 16_790L,
            availableCategories = listOf("餐饮", "日用", "宠物"),
            fallbackCategory = "日用",
        )
        assertEquals(3, multiDoc.items.size)
        assertEquals(listOf("三文鱼刺身 300g", "清风抽纸 20包", "猫砂 10kg"), multiDoc.items.map { it.name })
    }

    @Test
    fun proportionalApportionmentConservesExactCentsAndHonorsStandalone() {
        val items = listOf(
            SelectedReceiptItem("瑞士卷", 6_800L, 1, "餐饮"),
            SelectedReceiptItem("鲜牛奶", 2_200L, 1, "餐饮"),
            SelectedReceiptItem("黑椒牛肉", 5_500L, 1, "餐饮"),
            SelectedReceiptItem("柠檬茶", 1_500L, 1, "餐饮"),
            SelectedReceiptItem("维达抽纸", 5_980L, 2, "日用"),
            SelectedReceiptItem("猫砂", 4_900L, 1, "日用"),
            SelectedReceiptItem("公牛插排", 8_900L, 1, "购物", standalone = true, reimbursePending = true),
            SelectedReceiptItem("购物袋", 50L, 1, "其他"),
        )
        val parentAmount = 29_601L // Awkward prime-ish total to exercise Largest Remainder

        val res = BillSplitApportioner.apportion(
            parentAmountCents = parentAmount,
            primaryCategory = "餐饮",
            items = items,
            mode = SplitApportionMode.PROPORTIONAL,
        )
        assertTrue(res.ok)
        assertEquals(4, res.lines.size)
        assertEquals("餐饮", res.lines[0].category) // Primary category placed first
        assertEquals("瑞士卷、鲜牛奶、黑椒牛肉等4件", res.lines[0].note)
        assertEquals("日用", res.lines[1].category)
        assertEquals("维达抽纸×2、猫砂", res.lines[1].note)
        assertTrue(res.lines[2].standalone)
        assertTrue(res.lines[2].reimbursePending)
        assertEquals("公牛插排", res.lines[2].note)
        assertEquals(parentAmount, res.lines.sumOf { it.amountCents })
        assertTrue(res.lines.all { it.amountCents >= 1L })

        // Verify direct compatibility with BillSplitPlanner.validate
        val validated = BillSplitPlanner.validate(
            parentAmountCents = parentAmount,
            parentMerchant = "山姆会员商店",
            lines = res.lines.map {
                BillSplitPlanner.SplitDraftLine(
                    category = it.category,
                    amountCents = it.amountCents,
                    note = it.note,
                    reimbursePending = it.reimbursePending,
                )
            },
        )
        assertEquals(parentAmount, validated.sumOf { it.amountCents })
    }

    @Test
    fun residualToPrimaryPreservesFaceValueGeneratesRemainderAndGuardsOverflow() {
        // Case 1: Partial screenshot of only non-primary items -> auto-creates primary bucket
        val partialItems = listOf(
            SelectedReceiptItem("清风抽纸", 3_990L, 1, "日用"),
            SelectedReceiptItem("氮化镓充电器", 12_900L, 1, "购物"),
        )
        val partialRes = BillSplitApportioner.apportion(
            parentAmountCents = 30_000L,
            primaryCategory = "餐饮",
            items = partialItems,
            mode = SplitApportionMode.RESIDUAL_TO_PRIMARY,
        )
        assertTrue(partialRes.ok)
        assertEquals(3, partialRes.lines.size)
        assertEquals("餐饮", partialRes.lines[0].category)
        assertEquals(13_110L, partialRes.lines[0].amountCents)
        assertEquals("其余商品及整单差额", partialRes.lines[0].note)
        assertEquals(3_990L, partialRes.lines[1].amountCents)
        assertEquals(12_900L, partialRes.lines[2].amountCents)
        assertEquals(30_000L, partialRes.lines.sumOf { it.amountCents })

        // Case 2: Non-primary items exceed parent paid amount -> clean user error
        val overflowRes = BillSplitApportioner.apportion(
            parentAmountCents = 15_000L,
            primaryCategory = "餐饮",
            items = listOf(
                SelectedReceiptItem("牛奶", 2_000L, 1, "餐饮"),
                SelectedReceiptItem("充电器", 15_000L, 1, "购物"),
            ),
            mode = SplitApportionMode.RESIDUAL_TO_PRIMARY,
        )
        assertFalse(overflowRes.ok)
        assertTrue(overflowRes.error!!.contains("按比例分摊"))

        // Case 3: More than MAX_LINES (12) standalone items rejected cleanly
        val tooMany = (1..13).map { SelectedReceiptItem("单品$it", 1_000L, 1, "日用", standalone = true) }
        val limitRes = BillSplitApportioner.apportion(
            parentAmountCents = 13_000L,
            primaryCategory = "餐饮",
            items = tooMany,
            mode = SplitApportionMode.PROPORTIONAL,
        )
        assertFalse(limitRes.ok)
        assertTrue(limitRes.error!!.contains("12"))
    }
}
