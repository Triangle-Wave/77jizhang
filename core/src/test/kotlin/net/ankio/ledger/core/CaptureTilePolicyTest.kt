package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptureTilePolicyTest {
    @Test fun disabledChannelAsksToEnableBeforeAnythingElse() {
        assertEquals(CaptureTileAction.NEEDS_CHANNEL,
            CaptureTilePolicy.decide(channelEnabled = false, backend = CaptureBackend.PRIVILEGE, privilegeRunning = true))
        assertEquals(CaptureTileAction.NEEDS_CHANNEL,
            CaptureTilePolicy.decide(channelEnabled = false, backend = CaptureBackend.ACCESSIBILITY, privilegeRunning = false))
        assertEquals(CaptureTileAction.NEEDS_CHANNEL,
            CaptureTilePolicy.decide(channelEnabled = false, backend = null, privilegeRunning = false))
    }

    @Test fun runningPrivilegeCapturesDirectly() {
        assertEquals(CaptureTileAction.CAPTURE_PRIVILEGE,
            CaptureTilePolicy.decide(channelEnabled = true, backend = CaptureBackend.PRIVILEGE, privilegeRunning = true))
    }

    @Test fun idlePrivilegeStartsRuntimeFirst() {
        assertEquals(CaptureTileAction.START_PRIVILEGE,
            CaptureTilePolicy.decide(channelEnabled = true, backend = CaptureBackend.PRIVILEGE, privilegeRunning = false))
    }

    @Test fun accessibilityBackendCapturesDirectly() {
        assertEquals(CaptureTileAction.CAPTURE_ACCESSIBILITY,
            CaptureTilePolicy.decide(channelEnabled = true, backend = CaptureBackend.ACCESSIBILITY, privilegeRunning = false))
    }

    @Test fun noBackendAsksForPermission() {
        assertEquals(CaptureTileAction.NEEDS_PERMISSION,
            CaptureTilePolicy.decide(channelEnabled = true, backend = null, privilegeRunning = false))
        assertEquals(CaptureTileAction.NEEDS_PERMISSION,
            CaptureTilePolicy.decide(channelEnabled = true, backend = CaptureBackend.AUTO, privilegeRunning = true))
    }

    @Test fun systemPanelNeedsDismissal() {
        assertTrue(CaptureTilePolicy.needsShadeDismissal(CaptureTilePolicy.SYSTEM_UI))
    }

    @Test fun unreadableTopWindowAlsoTriesDismissal() {
        // 面板遮挡时 rootOwner 可能读不到窗口；收起动作在面板已收起时是安全的空操作。
        assertTrue(CaptureTilePolicy.needsShadeDismissal(null))
    }

    @Test fun realAppPageNeedsNoDismissal() {
        assertFalse(CaptureTilePolicy.needsShadeDismissal("com.tencent.mm"))
        assertFalse(CaptureTilePolicy.needsShadeDismissal("com.eg.android.AlipayGphone"))
    }
}
