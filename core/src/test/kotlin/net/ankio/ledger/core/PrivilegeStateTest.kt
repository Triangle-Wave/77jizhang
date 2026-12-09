package net.ankio.ledger.core

import org.junit.Assert.*
import org.junit.Test

class PrivilegeStateTest {
    @Test fun onlyReadyGrantsCapturePrivilege() {
        PrivilegeState.entries.forEach {
            assertEquals(it.name, it == PrivilegeState.READY, it.ready)
        }
        assertTrue(PrivilegeState.READY.ready)
        assertFalse(PrivilegeState.CONNECTING.ready)
        assertFalse(PrivilegeState.FAILED.ready)
        assertFalse(PrivilegeState.NOT_INSTALLED.ready)
        assertFalse(PrivilegeState.NOT_RUNNING.ready)
        assertFalse(PrivilegeState.UNSUPPORTED.ready)
        assertFalse(PrivilegeState.NO_PERMISSION.ready)
    }

    @Test fun actionFlagsMapToExactlyOneState() {
        PrivilegeState.entries.forEach {
            assertEquals(it.name, it == PrivilegeState.NOT_INSTALLED, it.needsInstall)
            assertEquals(it.name, it == PrivilegeState.NOT_RUNNING, it.needsStart)
            assertEquals(it.name, it == PrivilegeState.NO_PERMISSION, it.needsPermission)
        }
    }
}
