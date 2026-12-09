package net.ankio.ledger.core

enum class CaptureBackend { AUTO, PRIVILEGE, ACCESSIBILITY }

/** 后端选择纯逻辑；偏好不被静默覆盖。 */
object CaptureBackendPolicy {
    fun resolve(preference: CaptureBackend, privilegeReady: Boolean, accessibilityReady: Boolean): CaptureBackend? = when (preference) {
        CaptureBackend.PRIVILEGE -> if (privilegeReady) CaptureBackend.PRIVILEGE else null
        CaptureBackend.ACCESSIBILITY -> if (accessibilityReady) CaptureBackend.ACCESSIBILITY else null
        CaptureBackend.AUTO -> when {
            privilegeReady -> CaptureBackend.PRIVILEGE
            accessibilityReady -> CaptureBackend.ACCESSIBILITY
            else -> null
        }
    }
}
