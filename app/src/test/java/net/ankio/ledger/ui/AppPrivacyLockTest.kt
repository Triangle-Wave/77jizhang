package net.ankio.ledger.ui

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppPrivacyLockTest {
    @Test fun evaluatesLockDecisionsAcrossTimeoutsAndTransientPickers() {
        assertFalse(
            AppPrivacyLock.shouldLockOnResume(
                lockEnabled = false,
                currentlyLocked = false,
                lastBackgroundAtMs = 1_000L,
                nowMs = 10_000_000L,
                timeout = AppPrivacyLock.LockTimeout.IMMEDIATE,
                transientBypassUntilMs = 0L,
            ),
        )

        // Immediate timeout locks as soon as the app returns from background
        assertTrue(
            AppPrivacyLock.shouldLockOnResume(
                lockEnabled = true,
                currentlyLocked = false,
                lastBackgroundAtMs = 1_000L,
                nowMs = 1_500L,
                timeout = AppPrivacyLock.LockTimeout.IMMEDIATE,
                transientBypassUntilMs = 0L,
            ),
        )

        // 1-minute timeout does not lock after 30s, locks after 60s
        assertFalse(
            AppPrivacyLock.shouldLockOnResume(
                lockEnabled = true,
                currentlyLocked = false,
                lastBackgroundAtMs = 10_000L,
                nowMs = 40_000L,
                timeout = AppPrivacyLock.LockTimeout.AFTER_1M,
                transientBypassUntilMs = 0L,
            ),
        )
        assertTrue(
            AppPrivacyLock.shouldLockOnResume(
                lockEnabled = true,
                currentlyLocked = false,
                lastBackgroundAtMs = 10_000L,
                nowMs = 70_000L,
                timeout = AppPrivacyLock.LockTimeout.AFTER_1M,
                transientBypassUntilMs = 0L,
            ),
        )

        // Active system document/image picker window temporarily bypasses relock
        assertFalse(
            AppPrivacyLock.shouldLockOnResume(
                lockEnabled = true,
                currentlyLocked = false,
                lastBackgroundAtMs = 10_000L,
                nowMs = 90_000L,
                timeout = AppPrivacyLock.LockTimeout.IMMEDIATE,
                transientBypassUntilMs = 130_000L,
            ),
        )

        // Already locked state remains locked regardless of transient bypass
        assertTrue(
            AppPrivacyLock.shouldLockOnResume(
                lockEnabled = true,
                currentlyLocked = true,
                lastBackgroundAtMs = 10_000L,
                nowMs = 20_000L,
                timeout = AppPrivacyLock.LockTimeout.AFTER_5M,
                transientBypassUntilMs = 130_000L,
            ),
        )
    }
}
