package net.ankio.ledger.cloud

import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Test

class CloudSyncEmailAuthTest {
    @Test
    fun normalizeEmailAcceptsValidRealEmailsAndNormalizesCase() {
        assertEquals("demo.user@example.com", CloudSync.normalizeEmail("  DEMO.USER@EXAMPLE.COM  "))
        assertEquals("alice.bob+tag@sub.example.com", CloudSync.normalizeEmail("Alice.Bob+tag@Sub.Example.COM"))
    }

    @Test
    fun normalizeEmailRejectsLegacySyntheticAndInvalidInputs() {
        val badInputs = listOf(
            "",
            "u_016_56881c56",
            "alice@users.huiming.app",
            "alice@sub.users.huiming.app",
            "alice@localhost",
            ".alice@qq.com",
            "alice.@qq.com",
            "al..ice@qq.com",
            "alice @qq.com",
            "alice@qq.com\nBcc:evil@example.com",
        )
        for (input in badInputs) {
            try {
                CloudSync.normalizeEmail(input)
                fail("Expected rejection for: $input")
            } catch (_: IllegalArgumentException) {
                // expected
            }
        }
    }

    @Test
    fun displayAccountNameShowsFullEmailForRealAccountsAndPrefixForLegacy() {
        assertEquals("demo.user@example.com", CloudSync.displayAccountName("demo.user@example.com"))
        assertEquals("u_016_56881c56", CloudSync.displayAccountName("u_016_56881c56@users.huiming.app"))
        assertEquals("", CloudSync.displayAccountName(null))
    }
}
