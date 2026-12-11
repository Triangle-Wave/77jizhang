package net.ankio.ledger.capture

import android.graphics.Bitmap
import net.ankio.ledger.core.PaymentPage
import org.json.JSONObject

/** 截图被系统保护拦截；由采集主流程按 PrivacyBlocked 语义处理。 */
internal class CaptureScreenshotBlocked(val userMessage: String) : Exception(userMessage)

/** 采集能力后端。实现者只提供读取能力，不承担业务判定。所有方法自行吞掉后端异常。 */
interface CaptureEngine {
    /** 后端标识：privilege / accessibility */
    val backendId: String

    /** 窗口列表；不可用返回 CaptureProbeResult(null, "query_error")，不抛异常 */
    suspend fun windows(timeout: Long = 180): CaptureProbeResult<List<CaptureWindow>>

    /**
     * 读取页面内容：窗口选择 → root 获取 → 有界 BFS 收集文本与 editable。
     * 复用 CapturePageReader.readPageTree；stage 埋点写入 probeDetails。
     */
    suspend fun readPage(
        expectedPackage: String?,
        expectedWindow: Int?,
        timeout: Long = 180,
        automatic: Boolean = true,
        onLateResult: (() -> Unit)? = null,
    ): CaptureProbeResult<PaymentPage>

    /** 仅探测窗口 root 身份（windowId/packageName），不读取任何节点内容 */
    suspend fun rootOwner(windowId: Int?): CaptureProbeResult<CaptureRoot>

    /** 请求一帧截图；windowId 非空时尽量只取该窗口 */
    suspend fun screenshot(windowId: Int?): Bitmap

    /** 服务层附加标志，仅诊断用；没有返回 0 */
    fun serviceFlags(): Int

    /** 订阅的包名过滤，仅诊断用；null 表示不过滤 */
    fun subscribedPackages(): Set<String>?

    /** 最近一次 readPage 的 stage 埋点快照，诊断用 */
    fun probeDetails(): JSONObject

    /** 记录窗口对应的 Activity 归属，供 readPage 的 owner 预检使用 */
    fun noteActivity(windowId: Int, activity: String, packageName: String)

    /** 窗口移除时清除缓存的 Activity 归属 */
    fun forgetActivity(windowId: Int)

    /** 全局动作；不支持返回 false */
    fun runGlobalAction(action: Int): Boolean

    /**
     * 收起状态栏快捷面板，让采集看到真实前台页面。
     * 只折叠系统面板，不注入点击或按键；不支持时返回 false。
     */
    suspend fun collapseStatusBar(): Boolean = false
}
