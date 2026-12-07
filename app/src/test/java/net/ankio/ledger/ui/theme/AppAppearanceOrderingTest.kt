package net.ankio.ledger.ui.theme

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppAppearanceOrderingTest {

    @Test
    fun classicIsHiddenAsThemeZeroAndRemainingThemesAutoOrderFromOne() {
        assertTrue(AppAppearance.isHidden("classic"))
        assertTrue(AppAppearance.isHidden("theme-0"))
        assertFalse(AppAppearance.isHidden("theme-2"))
        assertFalse(AppAppearance.isHidden("theme-3"))

        assertEquals(0, AppAppearance.themeOrder("classic"))
        assertEquals(0, AppAppearance.themeOrder("theme-0"))

        assertEquals("theme-2", AppAppearance.resolveThemeId(null))
        assertEquals("theme-2", AppAppearance.resolveThemeId("classic"))
        assertEquals("theme-2", AppAppearance.resolveThemeId("theme-0"))
        assertEquals("theme-2", AppAppearance.resolveThemeId("nonexistent-theme"))
        assertEquals("theme-3", AppAppearance.resolveThemeId("theme-3"))

        assertFalse(AppAppearance.isSelectable("classic"))
        assertFalse(AppAppearance.isSelectable("theme-0"))
        assertTrue(AppAppearance.isSelectable("theme-2"))
        assertTrue(AppAppearance.isSelectable("theme-3"))

        val visible = AppAppearance.visibleThemeIds()
        assertEquals(2, visible.size)
        assertTrue(visible.none { it == "classic" || it == "theme-0" })
        assertEquals(visible.size, visible.toSet().size)

        assertEquals("theme-2", visible[0])
        assertEquals("theme-3", visible[1])

        visible.forEachIndexed { index, id ->
            assertEquals(
                "Expected contiguous 1-based order for $id",
                index + 1,
                AppAppearance.themeOrder(id),
            )
        }
        assertEquals(1, AppAppearance.themeOrder("theme-2"))
        assertEquals(2, AppAppearance.themeOrder("theme-3"))
    }

    @Test
    fun newcomerTrialExpiryRevertsNonVipOnlyAndRespectsVipUpgrade() {
        val now = 1_760_000_000_000L
        // Active newcomer trial stays on trial theme before expiry.
        assertEquals(
            "theme-3",
            AppAppearance.resolveStoredThemeId(
                storedId = "theme-3",
                trialThemeId = "theme-3",
                trialExpiresAtMs = now + 3_600_000L,
                isVipActive = false,
                nowMs = now,
            ),
        )
        // Expired trial for non-VIP gracefully reverts to default free theme-2.
        assertEquals(
            AppAppearance.DEFAULT_THEME_ID,
            AppAppearance.resolveStoredThemeId(
                storedId = "theme-3",
                trialThemeId = "theme-3",
                trialExpiresAtMs = now - 1_000L,
                isVipActive = false,
                nowMs = now,
            ),
        )
        // If user upgraded to VIP before/after trial expiry, keep chosen theme.
        assertEquals(
            "theme-3",
            AppAppearance.resolveStoredThemeId(
                storedId = "theme-3",
                trialThemeId = "theme-3",
                trialExpiresAtMs = now - 1_000L,
                isVipActive = true,
                nowMs = now,
            ),
        )
        // Non-trial stored theme is unaffected by another trial record.
        assertEquals(
            "theme-2",
            AppAppearance.resolveStoredThemeId(
                storedId = "theme-2",
                trialThemeId = "theme-3",
                trialExpiresAtMs = now - 1_000L,
                isVipActive = false,
                nowMs = now,
            ),
        )
    }
}
