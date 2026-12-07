package net.ankio.ledger.capture

import android.view.WindowManager
import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.Direction
import net.ankio.ledger.data.LedgerBook
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class InteractiveCapsuleModelTest {
    @Test
    fun windowFlagsStayNonFocusableAndWatchOutsideTouchesWhenExpanded() {
        val collapsedInteractive = InteractiveCapsuleModel.collapsedWindowFlags(interactive = true)
        assertTrue((collapsedInteractive and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0)
        assertEquals(0, collapsedInteractive and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)

        val collapsedPassive = InteractiveCapsuleModel.collapsedWindowFlags(interactive = false)
        assertTrue((collapsedPassive and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0)
        assertTrue((collapsedPassive and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE) != 0)

        val expanded = InteractiveCapsuleModel.expandedWindowFlags()
        assertTrue((expanded and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0)
        assertTrue((expanded and WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL) != 0)
        assertTrue((expanded and WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH) != 0)
        assertEquals(0, expanded and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)
    }

    @Test
    fun reimburseToggleLinksStatusBudgetExclusionAndHashtagSafely() {
        val enabled = InteractiveCapsuleModel.computeReimburseToggle(
            direction = Direction.EXPENSE,
            currentStatus = "NONE",
            currentNote = "打车回家",
        )
        assertEquals(Triple("PENDING", true, "打车回家 #待报销"), enabled)

        val disabled = InteractiveCapsuleModel.computeReimburseToggle(
            direction = Direction.EXPENSE,
            currentStatus = "PENDING",
            currentNote = enabled!!.third,
        )
        assertEquals(Triple("NONE", false, "打车回家"), disabled)

        val keepOtherTags = InteractiveCapsuleModel.computeReimburseToggle(
            direction = Direction.EXPENSE,
            currentStatus = "NONE",
            currentNote = "出差午餐 #差旅",
        )
        assertEquals(Triple("PENDING", true, "出差午餐 #差旅 #待报销"), keepOtherTags)
        val turnedOff = InteractiveCapsuleModel.computeReimburseToggle(
            direction = Direction.EXPENSE,
            currentStatus = "PENDING",
            currentNote = keepOtherTags!!.third,
        )
        assertEquals(Triple("NONE", false, "出差午餐 #差旅"), turnedOff)
        assertTrue(BillTags.contains(turnedOff!!.third, "差旅"))
        assertFalse(BillTags.contains(turnedOff.third, InteractiveCapsuleModel.REIMBURSE_TAG))

        assertNull(InteractiveCapsuleModel.computeReimburseToggle(Direction.INCOME, "NONE", ""))
        assertNull(InteractiveCapsuleModel.computeReimburseToggle(Direction.EXPENSE, "REIMBURSED", "#待报销"))
    }

    @Test
    fun orderCategoriesPrioritizesCurrentThenRecentThenCoreAndPreservesCustom() {
        val all = listOf("餐饮", "交通", "购物", "娱乐", "居住", "医疗", "教育", "服饰", "日用", "通讯", "人情", "其他", "宠物")
        val ordered = InteractiveCapsuleModel.orderCategories(
            currentCategory = "医疗",
            direction = Direction.EXPENSE,
            allCategories = all,
            recentCategories = listOf("宠物", "餐饮"),
        )
        assertEquals("医疗", ordered[0])
        assertEquals("宠物", ordered[1])
        assertEquals("餐饮", ordered[2])
        assertEquals(all.toSet(), ordered.toSet())
        assertEquals(all.size, ordered.size)

        val incomeAll = listOf("工资", "奖金", "礼物", "退款", "其他收入", "副业")
        val incomeOrdered = InteractiveCapsuleModel.orderCategories(
            currentCategory = "退款",
            direction = Direction.INCOME,
            allCategories = incomeAll,
            recentCategories = listOf("副业"),
        )
        assertEquals("退款", incomeOrdered[0])
        assertEquals("副业", incomeOrdered[1])
        assertEquals(incomeAll.toSet(), incomeOrdered.toSet())
    }

    @Test
    fun bookOptionsHideRowForSingleBookAndIncludeDefaultFirstWhenCustomBooksExist() {
        assertTrue(InteractiveCapsuleModel.buildBookOptions(emptyList()).isEmpty())

        val travel = LedgerBook(uid = "11111111-1111-4111-8111-111111111111", name = "旅游账本", icon = "travel")
        val home = LedgerBook(uid = "22222222-2222-4222-8222-222222222222", name = "家庭账本", icon = "home")
        val options = InteractiveCapsuleModel.buildBookOptions(listOf(travel, home))
        assertEquals(
            listOf(
                BookOption(null, LedgerBook.DEFAULT_NAME),
                BookOption("11111111-1111-4111-8111-111111111111", "旅游账本"),
                BookOption("22222222-2222-4222-8222-222222222222", "家庭账本"),
            ),
            options,
        )
    }

    @Test
    fun formatsIntegerCentsWithDirectionSignAndDetectsPostedFeedback() {
        assertEquals("-¥26.00", InteractiveCapsuleModel.formatSignedAmount(2600L, Direction.EXPENSE))
        assertEquals("+¥100.05", InteractiveCapsuleModel.formatSignedAmount(10005L, Direction.INCOME))
        assertEquals("¥0.01", InteractiveCapsuleModel.formatSignedAmount(1L, null))

        assertTrue(InteractiveCapsuleModel.isPostedBillFeedback("已记账 ¥26.00"))
        assertTrue(InteractiveCapsuleModel.isPostedBillFeedback("已记收入 ¥100.00"))
        assertFalse(InteractiveCapsuleModel.isPostedBillFeedback("已全额退款，不予记账"))
        assertFalse(InteractiveCapsuleModel.isPostedBillFeedback("正在识别…"))
        assertFalse(InteractiveCapsuleModel.isPostedBillFeedback("已跳过重复识别"))
    }

    @Test
    fun themeTwoPaletteAvoidsAllBannedMudYellowAndDarkBrickHexes() {
        val bannedHexes = setOf(
            "fcf8ef", "f7f2e9", "f6f2e9", "f6f0eb", "f8f3eb", "f4ede2", "f6eee3", "f6efe4",
            "f3eadc", "f0e8d8", "efdec5", "f3dfc0", "e2d2bc", "f7eedb", "c8a786", "efe6da",
            "efe5d6", "f4e3cc", "ead9c4", "dfc9b0", "e8dccb", "e2d3be", "dccab7", "d8c6b0",
            "e6d8c5", "eadfce", "f5e8d6", "f2e8d9", "f6ecde", "fbf5ec", "faf6ef", "fcf5ea",
            "fffaf0", "a63f26", "b94d33", "8e331d", "b54f34", "a74128",
        )
        for (color in InteractiveCapsulePalette.themeTwo.allColors()) {
            val rgbHex = "%06x".format(color and 0x00FFFFFF)
            assertFalse("Color #$rgbHex violates Theme-2 redline", rgbHex in bannedHexes)
        }
    }

    @Test
    fun normalizesCapsuleModeDurationAndOriginLabels() {
        assertEquals(InteractiveCapsuleModel.MODE_MINIMAL, InteractiveCapsuleModel.normalizeMode("minimal"))
        assertEquals(InteractiveCapsuleModel.MODE_ISLAND, InteractiveCapsuleModel.normalizeMode("unknown"))

        assertEquals(InteractiveCapsuleModel.FAST_DURATION_MS, InteractiveCapsuleModel.normalizeDurationMs(3_600L))
        assertEquals(InteractiveCapsuleModel.DEFAULT_DURATION_MS, InteractiveCapsuleModel.normalizeDurationMs(5_100L))
        assertEquals(InteractiveCapsuleModel.CALM_DURATION_MS, InteractiveCapsuleModel.normalizeDurationMs(8_500L))

        assertEquals("微信支付", InteractiveCapsuleModel.resolveOriginLabel("payment_auto:com.tencent.mm"))
        assertEquals("支付宝", InteractiveCapsuleModel.resolveOriginLabel("payment_auto:com.eg.android.AlipayGphone"))
        assertEquals("美团", InteractiveCapsuleModel.resolveOriginLabel("payment_auto:com.sankuai.meituan"))
        assertEquals("摇一摇补录", InteractiveCapsuleModel.resolveOriginLabel("shake:unknown"))
        assertEquals("自动记账", InteractiveCapsuleModel.resolveOriginLabel(""))
    }
}
