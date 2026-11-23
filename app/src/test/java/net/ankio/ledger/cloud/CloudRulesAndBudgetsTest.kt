package net.ankio.ledger.cloud

import net.ankio.ledger.data.WishBackup
import org.junit.Assert.*
import org.junit.Test
import java.util.UUID

class CloudRulesAndBudgetsTest {

    @Test
    fun merchantRuleKeyAndFieldValidation() {
        val rawKey = "starbucks_official_merchant_hash_" + "a".repeat(32)
        val hashed = CloudPlans.ruleKey(rawKey)
        assertEquals(32, hashed.length)
        assertTrue(Regex("^[0-9a-f]{32}$").matches(hashed))

        val valid = CloudPlans.validateMerchantRuleFields(
            key = hashed,
            merchantKey = rawKey,
            merchantName = "星巴克咖啡",
            category = "餐饮",
            updatedAt = 1_760_000_000_000L,
        )
        assertEquals(rawKey, valid.merchantKey)
        assertEquals("星巴克咖啡", valid.merchantName)
        assertEquals("餐饮", valid.category)

        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMerchantRuleFields("short", rawKey, "星巴克", "餐饮", 1_760_000_000_000L)
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMerchantRuleFields(hashed, rawKey, "星巴克", " 餐饮", 1_760_000_000_000L)
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMerchantRuleFields(hashed, rawKey, "x".repeat(81), "餐饮", 1_760_000_000_000L)
        }
    }

    @Test
    fun monthlyBudgetKeyAndFieldValidation() {
        val defaultKey = CloudPlans.budgetKey(null, "2026-11")
        assertEquals("default:2026-11", defaultKey)
        assertEquals("" to "2026-11", CloudPlans.parseMonthlyBudgetKey(defaultKey))

        val decodedDefault = CloudPlans.validateMonthlyBudgetFields(
            key = defaultKey,
            bookUid = "",
            month = "2026-11",
            amountCents = 350_000L,
            carryForward = true,
            warnAt80 = false,
            limits = mapOf("餐饮" to 120_000L, "交通" to 30_000L),
        )
        assertEquals("", decodedDefault.bookUid)
        assertEquals("2026-11", decodedDefault.month)
        assertEquals(350_000L, decodedDefault.amountCents)
        assertTrue(decodedDefault.carryForward)
        assertFalse(decodedDefault.warnAt80)
        assertEquals(mapOf("餐饮" to 120_000L, "交通" to 30_000L), decodedDefault.limits)

        val bookUid = UUID.randomUUID().toString()
        val bookKey = CloudPlans.budgetKey(bookUid, "2026-12")
        val decodedBook = CloudPlans.validateMonthlyBudgetFields(
            key = bookKey,
            bookUid = bookUid,
            month = "2026-12",
            amountCents = 800_000L,
            carryForward = false,
            warnAt80 = true,
            limits = mapOf("日用" to 200_000L),
        )
        assertEquals(bookUid, decodedBook.bookUid)
        assertEquals("2026-12", decodedBook.month)

        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMonthlyBudgetFields(defaultKey, "", "2026-11", 0L, true, true, emptyMap())
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMonthlyBudgetFields("default:2026-13", "", "2026-13", 100L, true, true, emptyMap())
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMonthlyBudgetFields(defaultKey, bookUid, "2026-11", 100L, true, true, emptyMap())
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMonthlyBudgetFields(defaultKey, "", "2026-11", 100L, true, true, mapOf("餐饮" to 0L))
        }
    }

    @Test
    fun wishBackupDocumentNamesAllowRulesAndBudgetsWhilePreservingLegacyZips() {
        val legacyOnly = WishBackup.requiredNames
        assertTrue(WishBackup.validPlanDocumentNames(legacyOnly))

        val fullV2AndV3 = WishBackup.names
        assertTrue(WishBackup.MERCHANT_RULES in fullV2AndV3)
        assertTrue(WishBackup.MONTHLY_BUDGETS in fullV2AndV3)
        assertTrue(WishBackup.validPlanDocumentNames(fullV2AndV3))

        assertFalse(WishBackup.validPlanDocumentNames(fullV2AndV3 - WishBackup.WISHES))
        assertFalse(WishBackup.validPlanDocumentNames(fullV2AndV3 + "stray_file.json"))
    }
}
