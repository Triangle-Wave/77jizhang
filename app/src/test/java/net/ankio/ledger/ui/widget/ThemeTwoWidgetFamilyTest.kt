package net.ankio.ledger.ui.widget

import net.ankio.ledger.core.Direction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeTwoWidgetFamilyTest {

    @Test
    fun compactWidgetComputesDailyAllowanceCupLevelAndLowBalanceWarning() {
        val healthy = CompactRecordAppWidgetProvider.computeState(
            bookName = "日常账本",
            todayExpenseCents = 5_950L,
            todayExpenseCount = 2,
            dailyRemainingCents = 12_650L,
            dailyCupCapacityCents = 18_600L,
            isPrivacyMasked = false,
        )
        assertTrue(healthy.hasDailyBudget)
        assertEquals("今日安心花", healthy.displayTitle)
        assertEquals(12_650L, healthy.displayAmountCents)
        assertEquals(68, healthy.remainingPercent)
        assertFalse(healthy.isLowAllowance)
        assertEquals("已花 ¥59.5 · 2笔", healthy.displaySubText)
        assertTrue(healthy.cupLevelRatio in 0.40f..0.46f)

        val low = CompactRecordAppWidgetProvider.computeState(
            bookName = "日常账本",
            todayExpenseCents = 16_120L,
            todayExpenseCount = 5,
            dailyRemainingCents = 2_480L,
            dailyCupCapacityCents = 15_500L,
            isPrivacyMasked = true,
        )
        assertTrue(low.isLowAllowance)
        assertTrue(low.isPrivacyMasked)
        assertEquals(16, low.remainingPercent)
        assertTrue(low.cupLevelRatio <= 0.25f)
    }

    @Test
    fun budgetWidgetBuilds30DayHeatmapWithMintPeachCoralAndFutureBuckets() {
        val dailyMap = buildMap<Int, Long> {
            // 30 days in Nov, today = 24
            // Budget = 300_000 (10_000/day, high >= 13_500)
            // 9 zero days (mint), 11 moderate days (peach), 4 high days (coral), 6 future days (25..30)
            for (d in 1..24) {
                when (d) {
                    1, 5, 8, 11, 14, 17, 19, 22, 23 -> Unit // zero expense -> mint
                    4, 10, 15, 20 -> put(d, 15_000L) // high -> coral
                    else -> put(d, 4_500L) // moderate -> peach
                }
            }
        }
        val state = BudgetAppWidgetProvider.computeState(
            bookName = "日常账本",
            monthValue = 11,
            daysInMonth = 30,
            dayOfMonth = 24,
            budgetCents = 300_000L,
            monthExpenseCents = 109_500L,
            todayExpenseCents = 4_500L,
            todayExpenseCount = 1,
            dailyExpenseByDay = dailyMap,
            isPrivacyMasked = false,
        )
        assertEquals(6, state.daysLeft)
        assertEquals(30, state.heatmapDays.size)
        assertEquals(9, state.zeroSpendDays)
        assertEquals(9, state.heatmapDays.count { it == HeatmapDayKind.ZERO })
        assertEquals(11, state.heatmapDays.count { it == HeatmapDayKind.MODERATE })
        assertEquals(4, state.heatmapDays.count { it == HeatmapDayKind.HIGH })
        assertEquals(6, state.heatmapDays.count { it == HeatmapDayKind.FUTURE })
        assertEquals(HeatmapDayKind.MODERATE, state.heatmapDays[23]) // day 24
        assertEquals(HeatmapDayKind.FUTURE, state.heatmapDays[24]) // day 25
    }

    @Test
    fun quickTapDebounceGuardBlocksRapidRepeatTapsAndAllowsDifferentTemplatesOrLaterTap() {
        val history = HashMap<Long, Long>()
        assertFalse(QuickTapDebounceGuard.shouldAllowTap(history, 0L, 10_000L))
        assertTrue(QuickTapDebounceGuard.shouldAllowTap(history, 1L, 10_000L, windowMs = 1_200L))
        assertFalse(QuickTapDebounceGuard.shouldAllowTap(history, 1L, 10_500L, windowMs = 1_200L))
        assertFalse(QuickTapDebounceGuard.shouldAllowTap(history, 1L, 11_199L, windowMs = 1_200L))
        assertTrue(QuickTapDebounceGuard.shouldAllowTap(history, 2L, 10_500L, windowMs = 1_200L))
        assertTrue(QuickTapDebounceGuard.shouldAllowTap(history, 1L, 11_200L, windowMs = 1_200L))
    }

    @Test
    fun quickTapSlotBuilderPadsMissingTemplatesAndMapsStickersAccurately() {
        val slots = QuickTapAppWidgetProvider.buildSlotsFromTemplates(
            listOf(
                QuickTapSlot(
                    templateId = 7L,
                    rawTitle = "地铁通勤",
                    shortTitle = WidgetSharedSupport.shortenCapsuleTitle("地铁通勤", "地铁"),
                    merchant = "地铁",
                    amountCents = 400L,
                    direction = Direction.EXPENSE,
                    category = "交通",
                    subCategory = "公共交通",
                    note = "",
                    reimbursePending = false,
                    iconId = WidgetSharedSupport.resolveStickerAssetId("交通", Direction.EXPENSE, "地铁通勤", "地铁"),
                    priceText = WidgetSharedSupport.formatCompactCapsulePrice(400L),
                    isConfiguredTemplate = true,
                ),
            ),
        )
        assertEquals(3, slots.size)
        assertTrue(slots[0].isConfiguredTemplate)
        assertEquals("地铁", slots[0].shortTitle)
        assertEquals("¥4", slots[0].priceText)
        assertEquals("metro", slots[0].iconId)
        assertFalse(slots[1].isConfiguredTemplate)
        assertEquals("点此速记", slots[1].priceText)
        assertEquals("coffee", slots[1].iconId)
        assertFalse(slots[2].isConfiguredTemplate)
        assertEquals("dining", slots[2].iconId)
    }

    @Test
    fun amountFormattingAndStickerResolutionRespectThreeTierHierarchy() {
        val parts = WidgetSharedSupport.splitYuanParts(268_005L)
        assertEquals("¥", parts.symbol)
        assertEquals("2,680", parts.integerPart)
        assertEquals(".05", parts.decimalPart)

        assertEquals("¥4", WidgetSharedSupport.formatCompactCapsulePrice(400L))
        assertEquals("¥9.9", WidgetSharedSupport.formatCompactCapsulePrice(990L))
        assertEquals("¥18.05", WidgetSharedSupport.formatCompactCapsulePrice(1_805L))

        assertEquals("coffee", WidgetSharedSupport.resolveStickerAssetId("餐饮", Direction.EXPENSE, "瑞幸美式", "瑞幸咖啡"))
        assertEquals("milk-tea", WidgetSharedSupport.resolveStickerAssetId("餐饮", Direction.EXPENSE, "奶茶", "霸王茶姬"))
        assertEquals("salary", WidgetSharedSupport.resolveStickerAssetId("工资", Direction.INCOME))
    }

    @Test
    fun safeCanvasSizeStrictlyBoundsBitmapBytesUnderIpcThreshold() {
        val normal2x2 = ThemeTwoWidgetRenderer.computeSafeCanvasSize(170, 170, 2.75f)
        assertTrue(normal2x2.first.toLong() * normal2x2.second * 4L <= ThemeTwoWidgetRenderer.MAX_BITMAP_BYTES)

        val wide4x2 = ThemeTwoWidgetRenderer.computeSafeCanvasSize(353, 170, 3.0f)
        assertTrue(wide4x2.first.toLong() * wide4x2.second * 4L <= ThemeTwoWidgetRenderer.MAX_BITMAP_BYTES)
        assertTrue(wide4x2.first > wide4x2.second)

        val extreme = ThemeTwoWidgetRenderer.computeSafeCanvasSize(900, 700, 4.0f)
        assertTrue(extreme.first.toLong() * extreme.second * 4L <= ThemeTwoWidgetRenderer.MAX_BITMAP_BYTES)
        assertTrue(extreme.first >= 64 && extreme.second >= 48)
    }

    @Test
    fun widgetDimensionResolverUsesPortraitMaxHeightAndSizeFCandidates() {
        val portraitSizeF = ThemeTwoWidgetRenderer.resolveDimensionFromBounds(
            isPortrait = true,
            minWidth = 356,
            maxWidth = 510,
            minHeight = 110,
            maxHeight = 178,
            sizeCandidates = listOf(510f to 110f, 356f to 178f),
            defaultW = 356,
            defaultH = 176,
            clampMinW = 220,
            clampMaxW = 500,
            clampMinH = 110,
            clampMaxH = 300,
        )
        assertEquals(356 to 178, portraitSizeF)

        val portraitFallback = ThemeTwoWidgetRenderer.resolveDimensionFromBounds(
            isPortrait = true,
            minWidth = 171,
            maxWidth = 240,
            minHeight = 110,
            maxHeight = 178,
            sizeCandidates = emptyList(),
            defaultW = 171,
            defaultH = 176,
            clampMinW = 110,
            clampMaxW = 280,
            clampMinH = 110,
            clampMaxH = 280,
        )
        assertEquals(171 to 178, portraitFallback)

        val landscapeFallback = ThemeTwoWidgetRenderer.resolveDimensionFromBounds(
            isPortrait = false,
            minWidth = 356,
            maxWidth = 480,
            minHeight = 84,
            maxHeight = 120,
            sizeCandidates = emptyList(),
            defaultW = 356,
            defaultH = 84,
            clampMinW = 220,
            clampMaxW = 500,
            clampMinH = 56,
            clampMaxH = 140,
        )
        assertEquals(480 to 84, landscapeFallback)
    }

    @Test
    fun coreWidgetSkinsRespectExplicitSelectionAndSeaGlassAlias() {
        assertEquals(WidgetSkin.NORDIC_TITANIUM, WidgetSkin.fromId("sea_glass"))
        assertEquals(WidgetSkin.NORDIC_TITANIUM, WidgetSkin.fromId("nordic_titanium"))
        assertEquals(WidgetSkin.CLASSIC_PEACH, WidgetSkin.selectedOrPackDefault("classic_peach", "theme-3"))
        assertEquals(WidgetSkin.MINT_SODA, WidgetSkin.selectedOrPackDefault("mint_soda", "theme-2"))
        assertEquals(WidgetSkin.NORDIC_TITANIUM, WidgetSkin.selectedOrPackDefault("sea_glass", "theme-2"))
    }

    @Test
    fun widgetSkinVipEntitlementFallsBackToClassicPeachWhenNotVip() {
        assertFalse(WidgetSkin.CLASSIC_PEACH.vipOnly)
        assertTrue(WidgetSkin.MINT_SODA.vipOnly)
        assertTrue(WidgetSkin.TARO_VELVET.vipOnly)
        assertTrue(WidgetSkin.GILT_HONEY.vipOnly)

        assertEquals(WidgetSkin.CLASSIC_PEACH, WidgetSkin.fromId("unknown_skin"))
        assertEquals(WidgetSkin.MINT_SODA, WidgetSkin.fromId("  MINT_SODA "))

        for (skin in WidgetSkin.entries) {
            val nonVipEffective = WidgetSharedSupport.resolveEffectiveSkin(skin, isVipActive = false)
            assertEquals(WidgetSkin.CLASSIC_PEACH, nonVipEffective)

            val vipEffective = WidgetSharedSupport.resolveEffectiveSkin(skin, isVipActive = true)
            assertEquals(skin, vipEffective)
        }
    }
}
