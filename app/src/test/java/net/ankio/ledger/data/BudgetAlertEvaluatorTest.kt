package net.ankio.ledger.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BudgetAlertEvaluatorTest {

    private fun baseInput(
        budgetCents: Long? = 500_000L, // ¥5,000.00
        warnAt80: Boolean = true,
        monthExpenseCents: Long = 420_000L, // ¥4,200.00 (84%)
        notified80: Boolean = false,
        notified100: Boolean = false,
        notificationsAllowed: Boolean = true,
        allowTriggerNotification: Boolean = true,
        bookUid: String? = null,
        bookName: String = "日常账本",
    ) = BudgetAlertInput(
        dbName = "ledger.db",
        bookUid = bookUid,
        bookName = bookName,
        month = "2026-11",
        monthNumber = 11,
        budgetCents = budgetCents,
        warnAt80 = warnAt80,
        monthExpenseCents = monthExpenseCents,
        notified80 = notified80,
        notified100 = notified100,
        notificationsAllowed = notificationsAllowed,
        allowTriggerNotification = allowTriggerNotification,
    )

    @Test
    fun triggers80PercentWarningOnceAndDeduplicatesSubsequentSaves() {
        val first = BudgetAlertEvaluator.evaluate(baseInput())
        assertEquals("ledger.db:default:2026-11:80", first.key80)
        assertEquals("ledger.db:default:2026-11:100", first.key100)
        assertTrue(first.shouldNotify)
        assertEquals(80, first.level)
        assertTrue(first.nextNotified80)
        assertFalse(first.nextNotified100)
        assertEquals("「日常账本」11月预算已用 84%，剩余可花 ¥800.00", first.message)
        assertEquals("budget-center", first.openScreen)

        val second = BudgetAlertEvaluator.evaluate(
            baseInput(
                monthExpenseCents = 450_000L,
                notified80 = first.nextNotified80,
                notified100 = first.nextNotified100,
            ),
        )
        assertFalse(second.shouldNotify)
        assertNull(second.level)
        assertTrue(second.nextNotified80)
        assertFalse(second.nextNotified100)
    }

    @Test
    fun suppresses80PercentWarningWhenWarnAt80IsDisabled() {
        val res = BudgetAlertEvaluator.evaluate(baseInput(warnAt80 = false))
        assertFalse(res.shouldNotify)
        assertFalse(res.nextNotified80)
        assertFalse(res.nextNotified100)
    }

    @Test
    fun triggers100PercentOverspendOnceAndDeduplicates() {
        val res = BudgetAlertEvaluator.evaluate(
            baseInput(
                budgetCents = 300_000L,
                monthExpenseCents = 312_000L, // overspent by ¥120.00
                notified80 = true,
                notified100 = false,
            ),
        )
        assertTrue(res.shouldNotify)
        assertEquals(100, res.level)
        assertTrue(res.nextNotified80)
        assertTrue(res.nextNotified100)
        assertEquals("「日常账本」11月预算已超支 ¥120.00", res.message)

        val duplicate = BudgetAlertEvaluator.evaluate(
            baseInput(
                budgetCents = 300_000L,
                monthExpenseCents = 350_000L,
                notified80 = res.nextNotified80,
                notified100 = res.nextNotified100,
            ),
        )
        assertFalse(duplicate.shouldNotify)
        assertTrue(duplicate.nextNotified80)
        assertTrue(duplicate.nextNotified100)
    }

    @Test
    fun clearsHighWatermarksWhenBudgetIncreasesOrBillsDropBelowThresholds() {
        // Drop from >=100% back to 85% (e.g. budget raised or bill deleted): clears :100, keeps :80
        val dropBelow100 = BudgetAlertEvaluator.evaluate(
            baseInput(
                budgetCents = 500_000L,
                monthExpenseCents = 425_000L,
                notified80 = true,
                notified100 = true,
                allowTriggerNotification = false,
            ),
        )
        assertFalse(dropBelow100.shouldNotify)
        assertTrue(dropBelow100.nextNotified80)
        assertFalse(dropBelow100.nextNotified100)

        // Drop below 80% (e.g. budget raised to ¥6,000 -> 4,250 / 6,000 = 70.8%): clears both :80 and :100!
        val dropBelow80 = BudgetAlertEvaluator.evaluate(
            baseInput(
                budgetCents = 600_000L,
                monthExpenseCents = 425_000L,
                notified80 = dropBelow100.nextNotified80,
                notified100 = dropBelow100.nextNotified100,
                allowTriggerNotification = false,
            ),
        )
        assertFalse(dropBelow80.shouldNotify)
        assertFalse(dropBelow80.nextNotified80)
        assertFalse(dropBelow80.nextNotified100)

        // Subsequent new expense crossing 80% again (4,920 / 6,000 = 82%) notifies cleanly!
        val retrigger80 = BudgetAlertEvaluator.evaluate(
            baseInput(
                budgetCents = 600_000L,
                monthExpenseCents = 492_000L,
                notified80 = dropBelow80.nextNotified80,
                notified100 = dropBelow80.nextNotified100,
                allowTriggerNotification = true,
            ),
        )
        assertTrue(retrigger80.shouldNotify)
        assertEquals(80, retrigger80.level)
        assertEquals("「日常账本」11月预算已用 82%，剩余可花 ¥1,080.00", retrigger80.message)
    }

    @Test
    fun doesNotConsumeWatermarkWhenSystemNotificationsAreDisabled() {
        val customUid = "11111111-2222-4333-8444-555555555555"
        val blocked = BudgetAlertEvaluator.evaluate(
            baseInput(
                bookUid = customUid,
                bookName = "装修账本",
                notificationsAllowed = false,
            ),
        )
        assertEquals("ledger.db:$customUid:2026-11:80", blocked.key80)
        assertFalse(blocked.shouldNotify)
        assertFalse(blocked.nextNotified80)
    }

    @Test
    fun evaluatesCategoryLimit80And100WithSelfHealingWatermarks() {
        val warn = BudgetAlertEvaluator.evaluateCategory(
            CategoryLimitAlertInput(
                dbName = "ledger.db",
                bookUid = null,
                bookName = "日常账本",
                month = "2026-11",
                monthNumber = 11,
                category = "餐饮",
                limitCents = 100_000L,
                spentCents = 85_000L,
                warnAt80 = true,
                notified80 = false,
                notified100 = false,
                notificationsAllowed = true,
                allowTriggerNotification = true,
            ),
        )
        assertEquals("ledger.db:default:2026-11:cat:餐饮:80", warn.key80)
        assertTrue(warn.shouldNotify)
        assertEquals(80, warn.level)
        assertEquals("分类预算提醒", warn.title)
        assertEquals("「日常账本」11月「餐饮」限额已用 85%，剩余 ¥150.00", warn.message)
        assertEquals("budget-center", warn.openScreen)

        val suppressed = BudgetAlertEvaluator.evaluateCategory(
            CategoryLimitAlertInput(
                dbName = "ledger.db",
                bookUid = null,
                bookName = "日常账本",
                month = "2026-11",
                monthNumber = 11,
                category = "餐饮",
                limitCents = 100_000L,
                spentCents = 85_000L,
                warnAt80 = false,
                notified80 = false,
                notified100 = false,
                notificationsAllowed = true,
                allowTriggerNotification = true,
            ),
        )
        assertFalse(suppressed.shouldNotify)
        assertFalse(suppressed.nextNotified80)

        val over = BudgetAlertEvaluator.evaluateCategory(
            CategoryLimitAlertInput(
                dbName = "ledger.db",
                bookUid = null,
                bookName = "日常账本",
                month = "2026-11",
                monthNumber = 11,
                category = "餐饮",
                limitCents = 100_000L,
                spentCents = 123_400L,
                warnAt80 = true,
                notified80 = true,
                notified100 = false,
                notificationsAllowed = true,
                allowTriggerNotification = true,
            ),
        )
        assertTrue(over.shouldNotify)
        assertEquals(100, over.level)
        assertEquals("「日常账本」11月「餐饮」已超限额 ¥234.00", over.message)

        val healed = BudgetAlertEvaluator.evaluateCategory(
            CategoryLimitAlertInput(
                dbName = "ledger.db",
                bookUid = null,
                bookName = "日常账本",
                month = "2026-11",
                monthNumber = 11,
                category = "餐饮",
                limitCents = 200_000L,
                spentCents = 123_400L,
                warnAt80 = true,
                notified80 = true,
                notified100 = true,
                notificationsAllowed = true,
                allowTriggerNotification = false,
            ),
        )
        assertFalse(healed.nextNotified80)
        assertFalse(healed.nextNotified100)
    }
}
