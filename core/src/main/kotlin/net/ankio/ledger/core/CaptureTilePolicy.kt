package net.ankio.ledger.core

/** 快捷磁贴点击后的动作；每种动作对应一条确定的执行路径。 */
enum class CaptureTileAction {
    /** 特权后端已在运行，直接采集。 */
    CAPTURE_PRIVILEGE,
    /** 特权已授权但运行时未启动，先启动再采集。 */
    START_PRIVILEGE,
    /** 无障碍后端已连接，直接采集。 */
    CAPTURE_ACCESSIBILITY,
    /** 识屏通道未开启，采集会被静默跳过，需提示用户开启。 */
    NEEDS_CHANNEL,
    /** 两个后端都不可用，需引导授权。 */
    NEEDS_PERMISSION,
}

/**
 * 快捷磁贴的触发判定。
 * 识屏通道关闭时 CaptureSession 会静默返回，因此该条件必须最先判定，避免磁贴点了没有反应。
 */
object CaptureTilePolicy {
    fun decide(channelEnabled: Boolean, backend: CaptureBackend?, privilegeRunning: Boolean): CaptureTileAction = when {
        !channelEnabled -> CaptureTileAction.NEEDS_CHANNEL
        backend == CaptureBackend.PRIVILEGE && privilegeRunning -> CaptureTileAction.CAPTURE_PRIVILEGE
        backend == CaptureBackend.PRIVILEGE -> CaptureTileAction.START_PRIVILEGE
        backend == CaptureBackend.ACCESSIBILITY -> CaptureTileAction.CAPTURE_ACCESSIBILITY
        else -> CaptureTileAction.NEEDS_PERMISSION
    }

    /**
     * 采集前是否需要收起快捷面板。
     * 点磁贴的瞬间面板必然展开：顶层窗口是 systemui，或因面板遮挡而读不到（null）。
     * 收起动作在面板已收起时是安全的空操作，因此两种情况都收起。
     */
    fun needsShadeDismissal(topPackage: String?): Boolean =
        topPackage == null || topPackage == SYSTEM_UI

    const val SYSTEM_UI = "com.android.systemui"
}
