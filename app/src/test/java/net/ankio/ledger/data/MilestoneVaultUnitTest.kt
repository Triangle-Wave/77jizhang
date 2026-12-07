package net.ankio.ledger.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.UUID

class MilestoneVaultUnitTest {
    @Test
    fun definitionsCoverTwentyFourBalancedNonAnxietyBadges() {
        val defs = MilestoneVaultStore.DEFINITIONS
        assertEquals(24, defs.size)
        assertEquals((1..24).toList(), defs.map { it.order })

        val byGroup = defs.groupBy { it.groupKey }
        assertEquals(setOf("companionship", "discipline", "wealth", "community"), byGroup.keys)
        for ((groupKey, items) in byGroup) {
            assertEquals("Each chapter must contain 6 badges ($groupKey)", 6, items.size)
        }

        assertEquals(
            setOf(
                MilestoneVaultStore.CODE_THOUSAND_BILLS,
                MilestoneVaultStore.CODE_TWELVE_MONTHS,
                MilestoneVaultStore.CODE_COOLING_MASTER,
                MilestoneVaultStore.CODE_BUDGET_THREE_MONTHS,
                MilestoneVaultStore.CODE_RUNWAY_ONE_YEAR,
                MilestoneVaultStore.CODE_THREE_WISHES,
            ),
            MilestoneVaultStore.TIER_TWO_CODES,
        )

        // Verify 3x8 cabinet has zero orthogonal neighbor tone collisions
        val cols = 3
        for (idx in defs.indices) {
            val col = idx % cols
            if (col + 1 < cols && idx + 1 < defs.size) {
                assertNotEquals(
                    "Horizontal neighbor tone collision at order ${defs[idx].order}",
                    defs[idx].tone,
                    defs[idx + 1].tone,
                )
            }
            if (idx + cols < defs.size) {
                assertNotEquals(
                    "Vertical neighbor tone collision between ${defs[idx].code} and ${defs[idx + cols].code}",
                    defs[idx].tone,
                    defs[idx + cols].tone,
                )
            }
        }

        for (def in defs) {
            val combined = "${def.title} ${def.conditionText} ${def.gentleMessage} ${def.defaultSummary}"
            assertFalse("No streak/punishment copy allowed: ${def.code}", combined.contains("断签"))
            assertFalse("No reset penalty copy allowed: ${def.code}", combined.contains("清零"))
        }
    }

    @Test
    fun unlockedMilestoneValidationEnforcesAllCodesBoundsAndUuid() {
        for (def in MilestoneVaultStore.DEFINITIONS) {
            val valid = MilestoneVaultStore.UnlockedMilestone(
                code = def.code,
                uid = UUID.randomUUID().toString().lowercase(),
                unlockedAt = 1_763_000_000_000L,
                snapshotSummary = def.defaultSummary,
            )
            valid.validate()
        }

        val sample = MilestoneVaultStore.UnlockedMilestone(
            code = MilestoneVaultStore.CODE_FIRST_RECORD,
            uid = UUID.randomUUID().toString().lowercase(),
            unlockedAt = 1_763_000_000_000L,
            snapshotSummary = "记下第 1 笔真实日常账单",
        )
        assertTrue(runCatching { sample.copy(code = "UNKNOWN").validate() }.exceptionOrNull() is IllegalArgumentException)
        assertTrue(runCatching { sample.copy(uid = sample.uid.uppercase()).validate() }.exceptionOrNull() is IllegalArgumentException)
        assertTrue(runCatching { sample.copy(unlockedAt = 0L).validate() }.exceptionOrNull() is IllegalArgumentException)
        assertTrue(runCatching { sample.copy(unlockedAt = MilestoneVaultStore.MAX_UNLOCKED_AT + 1L).validate() }.exceptionOrNull() is IllegalArgumentException)
        assertTrue(runCatching { sample.copy(snapshotSummary = "a".repeat(MilestoneVaultStore.MAX_SUMMARY_LENGTH + 1)).validate() }.exceptionOrNull() is IllegalArgumentException)
    }

    @Test
    fun desensitizeSummaryStripsConcreteCurrencyAmountsAndPrivateNamesForSafeSharing() {
        val coolingSafe = MilestoneVaultStore.desensitizeSummary(
            MilestoneVaultStore.CODE_COOLING_SAVER,
            "累计冷静拔草 3 次 · 省下 ¥628.50",
        )
        assertFalse(coolingSafe.contains("¥"))
        assertFalse(coolingSafe.contains("628"))
        assertTrue(coolingSafe.contains("冷静拔草 3 次"))

        val masterSafe = MilestoneVaultStore.desensitizeSummary(
            MilestoneVaultStore.CODE_COOLING_MASTER,
            "累计冷静拔草 8 次 · 省下 ¥2,180",
        )
        assertFalse(masterSafe.contains("¥"))
        assertFalse(masterSafe.contains("2,180"))
        assertTrue(masterSafe.contains("炼成消费定力防线"))

        val reimburseSafe = MilestoneVaultStore.desensitizeSummary(
            MilestoneVaultStore.CODE_REIMBURSE_CLEARED,
            "完成垫付报销核销 · 回款 ¥1,260.00",
        )
        assertFalse(reimburseSafe.contains("¥"))
        assertFalse(reimburseSafe.contains("1,260"))
        assertTrue(reimburseSafe.contains("垫资颗粒归仓"))

        val gearSafe = MilestoneVaultStore.desensitizeSummary(
            MilestoneVaultStore.CODE_LONG_TERM_GEAR,
            "长期装备「私人定制耳机」已陪伴 120 天",
        )
        assertFalse(gearSafe.contains("私人定制耳机"))
        assertTrue(gearSafe.contains("120 天"))

        val genericSafe = MilestoneVaultStore.desensitizeSummary(
            MilestoneVaultStore.CODE_BUDGET_SURPLUS,
            "2026-10 预算结余 ¥1,280.00（结余率 24.5%）",
        )
        assertFalse(genericSafe.contains("¥"))
        assertFalse(genericSafe.contains("1,280"))
        assertTrue(genericSafe.contains("24.5%"))
    }

    @Test
    fun wishBackupWhitelistIncludesUserMilestones() {
        assertEquals("user_milestones.json", WishBackup.USER_MILESTONES)
        assertTrue(WishBackup.USER_MILESTONES in WishBackup.names)
    }
}
