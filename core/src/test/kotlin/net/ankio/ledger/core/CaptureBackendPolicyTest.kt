package net.ankio.ledger.core

import org.junit.Assert.*
import org.junit.Test

class CaptureBackendPolicyTest {
    @Test fun autoPrefersPrivilegeWhenBothReady() {
        assertEquals(CaptureBackend.PRIVILEGE,CaptureBackendPolicy.resolve(CaptureBackend.AUTO,true,true))
    }
    @Test fun autoFallsBackToAccessibilityWhenPrivilegeUnavailable() {
        assertEquals(CaptureBackend.ACCESSIBILITY,CaptureBackendPolicy.resolve(CaptureBackend.AUTO,false,true))
    }
    @Test fun autoReturnsNullWhenNeitherReady() {
        assertNull(CaptureBackendPolicy.resolve(CaptureBackend.AUTO,false,false))
    }
    @Test fun privilegePreferenceDoesNotFallBack() {
        assertNull(CaptureBackendPolicy.resolve(CaptureBackend.PRIVILEGE,false,true))
        assertEquals(CaptureBackend.PRIVILEGE,CaptureBackendPolicy.resolve(CaptureBackend.PRIVILEGE,true,false))
    }
    @Test fun accessibilityPreferenceReturnsNullWhenUnavailable() {
        assertNull(CaptureBackendPolicy.resolve(CaptureBackend.ACCESSIBILITY,true,false))
        assertEquals(CaptureBackend.ACCESSIBILITY,CaptureBackendPolicy.resolve(CaptureBackend.ACCESSIBILITY,false,true))
    }
}
