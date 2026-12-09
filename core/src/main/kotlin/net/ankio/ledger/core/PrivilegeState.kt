package net.ankio.ledger.core

/** 特权后端状态；每个状态对应一个用户可执行的下一步动作。 */
enum class PrivilegeState {
    NOT_INSTALLED, NOT_RUNNING, UNSUPPORTED, NO_PERMISSION, READY, CONNECTING, FAILED;

    val ready: Boolean get() = this == READY
    val needsInstall: Boolean get() = this == NOT_INSTALLED
    val needsStart: Boolean get() = this == NOT_RUNNING
    val needsPermission: Boolean get() = this == NO_PERMISSION
}
