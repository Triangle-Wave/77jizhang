package net.ankio.ledger.ui

import android.view.HapticFeedbackConstants
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LedgerHapticsMappingTest {
    @Test fun mapsSupportedKindsAndRejectsUnknownInputs() {
        assertEquals(HapticFeedbackConstants.CLOCK_TICK, LedgerWebBridge.hapticFeedbackConstant("tick"))
        assertEquals(HapticFeedbackConstants.TEXT_HANDLE_MOVE, LedgerWebBridge.hapticFeedbackConstant("step"))
        assertEquals(HapticFeedbackConstants.KEYBOARD_TAP, LedgerWebBridge.hapticFeedbackConstant("light"))
        assertEquals(HapticFeedbackConstants.CONTEXT_CLICK, LedgerWebBridge.hapticFeedbackConstant("context"))
        assertEquals(HapticFeedbackConstants.CONFIRM, LedgerWebBridge.hapticFeedbackConstant("confirm"))
        assertEquals(HapticFeedbackConstants.CONFIRM, LedgerWebBridge.hapticFeedbackConstant("success"))
        assertEquals(HapticFeedbackConstants.REJECT, LedgerWebBridge.hapticFeedbackConstant("reject"))
        assertEquals(HapticFeedbackConstants.CONFIRM, LedgerWebBridge.hapticFeedbackConstant("  CONFIRM "))

        assertNull(LedgerWebBridge.hapticFeedbackConstant(""))
        assertNull(LedgerWebBridge.hapticFeedbackConstant("   "))
        assertNull(LedgerWebBridge.hapticFeedbackConstant("heavy_vibrate"))
    }

    @Test fun providesValidVibratorFallbackSpecsForEverySupportedKind() {
        val oneShotKinds = listOf("tick", "step", "light", "context")
        for (kind in oneShotKinds) {
            val spec = LedgerWebBridge.hapticVibrationSpec(kind)
            assertNotNull("Expected fallback spec for $kind", spec)
            assertTrue("$kind should use a short one-shot pulse", spec!!.isOneShot)
            assertTrue("$kind duration should be in 8..30ms", spec.timingsMs[0] in 8L..30L)
            assertTrue("$kind amplitude should be in 1..255", spec.amplitudes[0] in 1..255)
        }

        val confirm = LedgerWebBridge.hapticVibrationSpec("confirm")!!
        val success = LedgerWebBridge.hapticVibrationSpec("  SUCCESS ")!!
        assertFalse(confirm.isOneShot)
        assertTrue(confirm.timingsMs.contentEquals(success.timingsMs))
        assertTrue(confirm.amplitudes.contentEquals(success.amplitudes))

        val reject = LedgerWebBridge.hapticVibrationSpec("reject")!!
        assertFalse(reject.isOneShot)
        assertEquals(reject.timingsMs.size, reject.amplitudes.size)
        assertTrue(reject.amplitudes.all { it in 0..255 })

        assertNull(LedgerWebBridge.hapticVibrationSpec(""))
        assertNull(LedgerWebBridge.hapticVibrationSpec("heavy_vibrate"))
    }
}
