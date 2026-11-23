package net.ankio.ledger.ui

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.provider.Settings
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.*
import android.widget.FrameLayout
import android.widget.Toast
import android.window.OnBackInvokedDispatcher
import androidx.core.text.htmlEncode
import kotlinx.coroutines.*
import net.ankio.ledger.ocr.MerchantIconEncoding
import net.ankio.ledger.BuildConfig
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.capture.ImageImportState
import net.ankio.ledger.capture.CaptureRuntime
import net.ankio.ledger.capture.ScreenCaptureService
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.data.*
import net.ankio.ledger.ledger
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.theme.NativePanelId
import org.json.JSONObject
import java.io.ByteArrayInputStream

/** Web UI is served locally in debug and bundled in release; ledger operations always stay native. */
class MainActivity : Activity() {
    val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    lateinit var webView: WebView
        private set
    lateinit var pageHost: FrameLayout
        private set
    private var pendingWishPhoto: Pair<String,String>? = null
    private var pendingCategoryIconPhoto: Pair<String, String>? = null
    private var screenshotPickerBook: String? = null
    internal var modelPage: EmbeddedModelPage? = null
    private var csvPreviewSheet: MintDialog? = null
    private var csvMappingSheet: MintDialog? = null
    private var updateCheckSheet: MintDialog? = null
    private var checkingAppUpdate = false
    private var lastAutoBackupCheckMs = 0L
    internal val privacyLock by lazy { AppPrivacyLock(this) }
    private var pendingCsvExportScope: LedgerCsvExport.Scope = LedgerCsvExport.Scope.CURRENT
    private var debugLoadError: MintDialog? = null
    private var ready = false
    private var homeChrome = true
    private var topInsetDp = 0f
    private var holdingEntryViewport = false
    private var entryFaceHeight = -1
    private var pendingCaptureRepair=false
    private var pendingRecordId:Long?=null
    private var pendingOpenScreen:String?=null
    private var pendingChannel: ChannelSettings.Channel? = null
    private var savingsPermissionRequest: Int? = null
    internal val permissionSetup by lazy { PermissionSetupController(this) }
    @Volatile private var savedPageState: String? = null
    @Volatile private var previewBytes: ByteArray? = null
    private val localOrigin = "https://appassets.androidplatform.net"
    private val pageUrl = if (BuildConfig.DEBUG) "http://127.0.0.1:18765/web/index.html" else "$localOrigin/web/index.html"

    private fun isDebugResource(uri: Uri?) = BuildConfig.DEBUG &&
        uri?.scheme == "http" && uri.host == "127.0.0.1" && uri.port == 18765 &&
        uri.path?.startsWith("/web/") == true

    private fun isDebugPage(uri: Uri?) = isDebugResource(uri) && uri?.path == "/web/index.html"

    private fun showDebugLoadError(view: WebView, reason: String) {
        ready = false
        view.visibility = android.view.View.INVISIBLE
        if (debugLoadError != null) return
        val sheet = MintDialog(this, NativePanelId.DEBUG_CONNECTION, "页面连接失败")
        debugLoadError = sheet
        sheet.content.addView(sheet.text(reason, 14, sheet.muted))
        sheet.fixedActions(sheet.button("重试", true).apply {
            setOnClickListener {
                debugLoadError = null
                sheet.dismiss()
                view.loadUrl(pageUrl)
            }
        })
        sheet.dialog.setCancelable(false)
        sheet.dialog.setOnDismissListener {
            if (debugLoadError === sheet) {
                debugLoadError = null
                finish()
            }
        }
        sheet.show()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val appearance = AppAppearance.current(this)
        setTheme(appearance.windowStyle)
        super.onCreate(savedInstanceState)
        screenshotPickerBook = savedInstanceState?.getString("screenshotPickerBook")
        savedInstanceState?.getString("pendingCsvExportScope")?.let { raw ->
            pendingCsvExportScope = runCatching { LedgerCsvExport.Scope.fromKey(raw) }
                .getOrDefault(LedgerCsvExport.Scope.CURRENT)
        }
        pendingCaptureRepair=intent.action==net.ankio.ledger.capture.CaptureHealth.REPAIR
        pendingRecordId=savedInstanceState?.getLong("pendingRecordId",0)?.takeIf { it>0 }
            ?:intent.takeIf { it.action==OPEN_RECORD }?.getLongExtra("recordId",0)?.takeIf { it>0 }
        pendingOpenScreen = savedInstanceState?.getString("pendingOpenScreen")
            ?: intent.getStringExtra(SavingsReminders.OPEN_SCREEN)?.takeIf { it.isNotBlank() }
        intent.removeExtra(SavingsReminders.OPEN_SCREEN)
        window.setDecorFitsSystemWindows(false)
        savedPageState = savedInstanceState?.getString("pageState")
        pendingChannel = savedInstanceState?.getString("pendingChannel")?.let { key -> ChannelSettings.Channel.entries.firstOrNull { it.key == key } }
        savedInstanceState?.getString("permissionSetup")?.let { json -> runCatching { permissionSetup.restoreState(JSONObject(json)) } }
        previewBytes = ledger.importer.previewBytes
        val outer = FrameLayout(this).apply { setBackgroundColor(appearance.canvas) }
        pageHost = outer
        webView = WebView(this).apply {
            setBackgroundColor(appearance.canvas)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.blockNetworkLoads = !BuildConfig.DEBUG
            settings.textZoom = (resources.configuration.fontScale * 100).toInt().coerceAtLeast(100)
            addJavascriptInterface(LedgerWebBridge(this@MainActivity), "LedgerNative")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean =
                    !isDebugPage(request?.url)
                override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                    val uri = request?.url
                    if (isDebugResource(uri)) return null
                    if (uri?.scheme != "https" || uri.host != "appassets.androidplatform.net") return missing()
                    return try {
                        if (uri.path == "/capture.png") {
                            val bytes = previewBytes ?: return missing()
                            WebResourceResponse("image/png", null, ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/screenshot-review/") == true || uri.path?.startsWith("/asset-image-review/") == true) {
                            if (!usesScreenshotReview()) return missing()
                            val match = Regex("^/(screenshot-review|asset-image-review)/([1-9][0-9]*)/([1-9][0-9]*)\\.jpg$")
                                .matchEntire(uri.path!!) ?: return missing()
                            val batch = match.groupValues[2].toLongOrNull() ?: return missing()
                            val id = match.groupValues[3].toLongOrNull() ?: return missing()
                            val bytes = (if (match.groupValues[1] == "asset-image-review") ledger.assetImageBatch.image(batch, id)
                                else ledger.screenshotBatch.image(batch, id)) ?: return missing()
                            WebResourceResponse("image/jpeg", null, 200, "OK", mapOf("Cache-Control" to "no-store"),
                                ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/wish-photo/") == true) {
                            val match = Regex("^/wish-photo/([a-f0-9]{64}\\.jpg)$").matchEntire(uri.path!!) ?: return missing()
                            val bytes = ledger.cloud.wishPhoto(ledger.store.databaseName,match.groupValues[1],thumb=true)
                            WebResourceResponse("image/jpeg",null,200,"OK",mapOf("Cache-Control" to "no-store"),ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/category-icon/") == true) {
                            if (AppAppearance.current(this@MainActivity).id != "theme-2") return missing()
                            val digest = Regex("^/category-icon/([a-f0-9]{64})\\.png$").matchEntire(uri.path!!)
                                ?.groupValues?.get(1) ?: return missing()
                            val bytes = ledger.categoryIcons.readPhoto(ledger.store.databaseName, digest) ?: return missing()
                            WebResourceResponse("image/png", null, 200, "OK", mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/task-capture/") == true) {
                            val id = Regex("^/task-capture/([1-9][0-9]*)\\.jpg$").matchEntire(uri.path!!)
                                ?.groupValues?.get(1)?.toLongOrNull() ?: return missing()
                            val bytes = ledger.tasks.image(id) ?: return missing()
                            WebResourceResponse("image/jpeg",null,ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/merchant-icon/") == true) {
                            val key = Regex("^/merchant-icon/([a-f0-9]{64})\\.img$").matchEntire(uri.path!!)
                                ?.groupValues?.get(1) ?: return missing()
                            val bytes = ledger.store.merchantIconAsset(key) ?: return missing()
                            val mime = MerchantIconEncoding.mime(bytes) ?: return missing()
                            WebResourceResponse(mime, null, ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/record-history/") == true) {
                            val match = Regex("^/record-history/([1-9][0-9]*)/([1-9][0-9]*)\\.jpg$").matchEntire(uri.path!!)
                                ?: return missing()
                            val id = match.groupValues[1].toLongOrNull() ?: return missing()
                            val sequence = match.groupValues[2].toIntOrNull() ?: return missing()
                            val bytes = ledger.store.historyScreenshot(id, sequence) ?: return missing()
                            WebResourceResponse("image/jpeg", null, ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/record-capture/") == true) {
                            val id = Regex("^/record-capture/([1-9][0-9]*)\\.jpg$").matchEntire(uri.path!!)
                                ?.groupValues?.get(1)?.toLongOrNull() ?: return missing()
                            val bytes = ledger.store.screenshot(id) ?: return missing()
                            WebResourceResponse("image/jpeg", null, ByteArrayInputStream(bytes))
                        } else {
                            val path = uri.path?.removePrefix("/") ?: return missing()
                            if (path.contains("..") || !path.startsWith("web/")) return missing()
                            val mime = when {
                                path.endsWith(".html") -> "text/html"
                                path.endsWith(".css") -> "text/css"
                                path.endsWith(".js") -> "application/javascript"
                                path.endsWith(".woff2") -> "font/woff2"
                                path.endsWith(".png") -> "image/png"
                                path.endsWith(".webp") -> "image/webp"
                                path.endsWith(".svg") -> "image/svg+xml"
                                else -> "application/octet-stream"
                            }
                            WebResourceResponse(mime, if (mime.startsWith("text/") || mime.contains("javascript")) "UTF-8" else null, assets.open(path))
                        }
                    } catch (_: Exception) { missing() }
                }
                override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                    if (BuildConfig.DEBUG) ready = false
                    super.onPageStarted(view, url, favicon)
                }
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                    if (request.isForMainFrame && isDebugPage(request.url)) {
                        showDebugLoadError(view, error.description.toString())
                    } else super.onReceivedError(view, request, error)
                }
                override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                    if (request.isForMainFrame && isDebugPage(request.url)) {
                        showDebugLoadError(view, "HTTP " + errorResponse.statusCode + " " + errorResponse.reasonPhrase)
                    } else super.onReceivedHttpError(view, request, errorResponse)
                }
                override fun onPageFinished(view: WebView?, url: String?) {
                    if (BuildConfig.DEBUG && (debugLoadError != null || !isDebugPage(url?.let(Uri::parse)))) return
                    if (BuildConfig.DEBUG) webView.visibility = android.view.View.VISIBLE
                    ready = true
                    dispatch("statusInset", topInsetDp.toString())
                    dispatch("fontScale", resources.configuration.fontScale.toString())
                    savedPageState?.let { state -> dispatch("restoreState", state) }
                    savedPageState = null
                    refresh()
                    renderImportState(ledger.importer.state.value)
                    renderScreenshotReview()
                    renderScreenshotReview(assetImport = true)
                    permissionSetup.resume()
                    resumeCaptureRepair()
                    openPendingRecord()
                    openPendingScreen()
                }
            }
        }
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)
        outer.addView(webView, FrameLayout.LayoutParams(-1, -1))
        outer.setOnApplyWindowInsetsListener { view, insets ->
            val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            view.setPadding(safe.left, if (homeChrome) 0 else safe.top, safe.right, safe.bottom)
            val top = safe.top / resources.displayMetrics.density
            if (topInsetDp != top) { topInsetDp = top; dispatch("statusInset", top.toString()) }
            val keyboard=if(modelPage==null)(insets.getInsets(WindowInsets.Type.ime()).bottom-safe.bottom).coerceAtLeast(0) else 0
            val webParams=webView.layoutParams as FrameLayout.LayoutParams
            // During the + morph the home and its dock keep their physical coordinates.
            // Lay out only the form for the IME; hand normal resizing back at rest.
            val margin = if (holdingEntryViewport) 0 else keyboard
            if(webParams.bottomMargin!=margin) { webParams.bottomMargin=margin;webView.layoutParams=webParams }
            if (holdingEntryViewport) {
                val height = view.height - view.paddingTop - view.paddingBottom - keyboard
                if (height != entryFaceHeight) {
                    entryFaceHeight = height
                    dispatch("manualPaperHeight", (height / resources.displayMetrics.density).toString())
                }
            }
            insets
        }
        setContentView(outer)
        privacyLock.attachOverlay(this, outer)
        setHomeChrome(true)
        outer.requestApplyInsets()
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { handleBack() }
        webView.loadUrl(pageUrl)
        if (savedInstanceState == null) {
            handleIncomingShareIntent(intent)
        }
        uiScope.launch { ledger.revision.collect { refresh(); renderScreenshotReview(); renderScreenshotReview(assetImport = true) } }
        uiScope.launch {
            ledger.cloud.state.collect { state ->
                if(ready && !isDestroyed) webView.evaluateJavascript("window.CloudAccount&&window.CloudAccount.update($state)",null)
            }
        }
        uiScope.launch {
            ledger.importer.state.collect { state -> renderImportState(state) }
        }
        if (usesScreenshotReview()) observeScreenshotReview()
    }

    private var observingScreenshotReview = false
    internal fun usesScreenshotReview() = AppAppearance.current(this).id == "theme-2"
    private fun observeScreenshotReview() {
        if (observingScreenshotReview) return
        observingScreenshotReview = true
        uiScope.launch { ledger.screenshotBatch.updates.collect { renderScreenshotReview() } }
        uiScope.launch { ledger.assetImageBatch.updates.collect { renderScreenshotReview(assetImport = true) } }
    }

    private fun renderScreenshotReview(assetImport: Boolean = false) {
        if (ready && !isDestroyed && usesScreenshotReview()) {
            val snapshot = if (assetImport) ledger.assetImageBatch.snapshot() else ledger.screenshotBatch.snapshot()
            dispatch("screenshotBatch", snapshot.toString())
        }
    }

    private fun renderImportState(state: ImageImportState) {
        if (!ready) return
        when (state) {
            ImageImportState.Working -> {
                dispatch("importStatus", JSONObject().put("working",true).put("taskId",ledger.importer.activeTask).toString())
                previewBytes = ledger.importer.previewBytes
                if (previewBytes != null) dispatch("preview", JSONObject().put("url", "$localOrigin/capture.png?v=${System.nanoTime()}").toString())
            }
            is ImageImportState.Finished -> {
                ledger.importer.state.value = ImageImportState.Idle
                refresh()
                when (val result = state.result) {
                    is IngestResult.Saved -> {
                        val persisted=ledger.store.get(result.record.id)
                        if(persisted==null) {
                            dispatch("importStatus", "{\"working\":false}")
                            message("账单已移除")
                            return
                        }
                        previewBytes = ledger.importer.previewBytes
                        if (previewBytes != null) dispatch("preview", JSONObject().put("url", "$localOrigin/capture.png?v=${System.nanoTime()}").toString())
                        dispatch("openRecord", persisted.id.toString())
                        val amount=persisted.bill.amountCents
                        if(persisted.state==RecordState.POSTED && amount!=null) {
                            ledger.captureHealth.successful(persisted.id,"image")
                            message("已记账 ¥${net.ankio.ledger.core.Money.format(amount)}")
                        } else message("金额待核对")
                    }
                    IngestResult.DuplicateSkipped -> { dispatch("importStatus", "{\"working\":false}"); message("识别完成，请查看账本") }
                    IngestResult.Ignored -> { dispatch("importStatus", "{\"working\":false}"); message("没有识别到账单文字，可换图或手动记账") }
                    is IngestResult.Skipped -> { dispatch("importStatus", "{\"working\":false}");message(result.message) }
                }
            }
            is ImageImportState.Failed -> {
                ledger.importer.state.value = ImageImportState.Idle
                dispatch("importError", JSONObject.quote(state.message))
                message(state.message)
            }
            ImageImportState.Idle -> Unit
        }
    }

    private fun missing() = WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    fun refresh() {
        // Capture continues in the background; rebuild the WebView only when it is visible.
        // onResume always requests a fresh snapshot, so no ledger updates are lost.
        if (!captureRestoreResumed) return
        if (previewBytes !== ledger.importer.previewBytes) {
            previewBytes = ledger.importer.previewBytes
            if (previewBytes != null && ledger.importer.state.value == ImageImportState.Working) dispatch("preview", JSONObject().put("url", "$localOrigin/capture.png?v=${System.nanoTime()}").toString())
        }
        if (ready && !isDestroyed) dispatch("refresh", "null")
    }
    fun rememberPage(json: String) { savedPageState = json }

    @Suppress("DEPRECATION")
    fun setHomeChrome(home: Boolean) {
        val appearance = AppAppearance.current(this)
        homeChrome = home
        pageHost.setBackgroundColor(appearance.canvas)
        window.statusBarColor = if (home) Color.TRANSPARENT else appearance.systemBar
        window.navigationBarColor = if (home) appearance.canvas else appearance.systemBar
        val systemBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(if (appearance.darkSystemIcons) systemBars else 0, systemBars)
        pageHost.requestApplyInsets()
    }

    internal fun reloadAppearance(state: String) {
        rememberPage(state)
        val appearance = AppAppearance.current(this)
        setTheme(appearance.windowStyle)
        webView.setBackgroundColor(appearance.canvas)
        setHomeChrome(homeChrome)
        if (usesScreenshotReview()) observeScreenshotReview()
        webView.reload()
    }
    fun holdEntryViewport(hold: Boolean) {
        holdingEntryViewport = hold
        entryFaceHeight = -1
        pageHost.requestApplyInsets()
    }
    private fun dispatch(event: String, json: String) {
        if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerUI&&window.LedgerUI.event(${JSONObject.quote(event)},$json)", null)
    }
    internal fun planActionResult(requestId:String,result:JSONObject) {
        if(ready && !isDestroyed) webView.evaluateJavascript("window.PlanSavings&&window.PlanSavings.actionResult(${JSONObject.quote(requestId)},$result)",null)
    }
    internal fun requestVipOverview(requestId:String) {
        uiScope.launch {
            val result=try { ledger.cloud.vipOverview().put("ok",true) }
            catch(cancelled:kotlinx.coroutines.CancellationException) { throw cancelled }
            catch(failure:Exception) {
                JSONObject().put("ok",false).put("error",failure.message ?: "无法读取会员信息")
            }
            result.put("requestId",requestId)
            if(ready && !isDestroyed)webView.evaluateJavascript("window.LedgerVip&&window.LedgerVip.receive($result)",null)
        }
    }
    internal fun redeemVipCode(requestId:String,code:String) {
        uiScope.launch {
            val result=try { ledger.cloud.redeemVipCode(code).put("ok",true) }
            catch(cancelled:kotlinx.coroutines.CancellationException) { throw cancelled }
            catch(failure:Exception) {
                JSONObject().put("ok",false).put("error",failure.message ?: "兑换失败，请稍后重试")
            }
            result.put("requestId",requestId)
            if(ready && !isDestroyed)webView.evaluateJavascript("window.LedgerVip&&window.LedgerVip.redeemResult($result)",null)
        }
    }
    internal fun claimVipTrial(requestId: String) {
        uiScope.launch {
            val result = try { ledger.cloud.claimVipTrial().put("ok", true) }
            catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("error", failure.message ?: "领取体验失败，请稍后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerVip&&window.LedgerVip.trialResult($result)", null)
        }
    }
    internal fun listSupportTickets(requestId: String) {
        uiScope.launch {
            val result = try { ledger.cloud.listSupportTickets().put("ok", true).put("action", "list") }
            catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "list").put("error", failure.message ?: "无法加载反馈列表")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerSupport&&window.LedgerSupport.onResult($result)", null)
        }
    }
    internal fun getSupportTicket(requestId: String, ticketId: String) {
        uiScope.launch {
            val result = try { ledger.cloud.getSupportTicket(ticketId).put("ok", true).put("action", "get") }
            catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "get").put("error", failure.message ?: "无法加载工单详情")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerSupport&&window.LedgerSupport.onResult($result)", null)
        }
    }
    internal fun createSupportTicket(
        requestId: String,
        category: String,
        subject: String,
        body: String,
        diagnostics: JSONObject?,
    ) {
        uiScope.launch {
            val result = try {
                ledger.cloud.createSupportTicket(category, subject, body, diagnostics)
                    .put("ok", true)
                    .put("action", "create")
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "create").put("error", failure.message ?: "提交反馈失败，请稍后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerSupport&&window.LedgerSupport.onResult($result)", null)
        }
    }
    internal fun replySupportTicket(requestId: String, ticketId: String, body: String) {
        uiScope.launch {
            val result = try {
                ledger.cloud.replySupportTicket(ticketId, body)
                    .put("ok", true)
                    .put("action", "reply")
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "reply").put("error", failure.message ?: "发送补充说明失败")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerSupport&&window.LedgerSupport.onResult($result)", null)
        }
    }
    internal fun closeSupportTicket(requestId: String, ticketId: String) {
        uiScope.launch {
            val result = try {
                ledger.cloud.closeSupportTicket(ticketId)
                    .put("ok", true)
                    .put("action", "close")
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "close").put("error", failure.message ?: "结单失败，请稍后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerSupport&&window.LedgerSupport.onResult($result)", null)
        }
    }
    internal fun sharedBookAction(requestId: String, action: String, input: JSONObject) {
        uiScope.launch {
            val result = try {
                val res = when (action) {
                    "enable" -> ledger.cloud.enableSharedBook(input.getString("bookUid"))
                    "rotate" -> ledger.cloud.rotateSharedBookInvite(input.getString("bookUid"))
                    "join" -> ledger.cloud.joinSharedBook(input.getString("inviteCode"))
                    "leave" -> ledger.cloud.leaveSharedBook(input.getString("bookUid"))
                    "sync" -> ledger.cloud.syncSharedBooksNow()
                    else -> throw IllegalArgumentException("未知共享操作")
                }
                JSONObject(res.toString()).put("ok", true).put("action", action)
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", action).put("error", failure.message ?: "共享协作操作失败，请重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerBooks&&window.LedgerBooks.onSharedResult($result)", null)
        }
    }
    internal fun requestReferralOverview(requestId: String) {
        uiScope.launch {
            val result = try {
                JSONObject(ledger.cloud.referralOverview().toString()).put("ok", true).put("action", "overview")
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "overview").put("error", failure.message ?: "无法读取邀请码信息")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerEnhancements&&window.LedgerEnhancements.onReferralResult($result)", null)
        }
    }
    internal fun redeemReferralCode(requestId: String, code: String) {
        uiScope.launch {
            val result = try {
                JSONObject(ledger.cloud.redeemReferralCode(code).toString()).put("action", "redeem")
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "redeem").put("error", failure.message ?: "好友互赠领取失败，请重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerEnhancements&&window.LedgerEnhancements.onReferralResult($result)", null)
        }
    }
    internal fun requestProfileBillCount(requestId:String) {
        uiScope.launch {
            val result=try { ledger.cloud.profileBillCount().put("ok",true) }
            catch(cancelled:kotlinx.coroutines.CancellationException) { throw cancelled }
            catch(failure:Exception) { JSONObject().put("ok",false).put("error",failure.message ?: "无法读取云端账单笔数") }
            result.put("requestId",requestId)
            if(ready && !isDestroyed)webView.evaluateJavascript("window.AccountProfile&&window.AccountProfile.receive($result)",null)
        }
    }
    internal fun requestRecoveryCodeStatus(requestId: String) {
        uiScope.launch {
            val result = try { ledger.cloud.recoveryCodeStatus().put("ok", true).put("action", "status") }
            catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "status").put("error", failure.message ?: "无法读取恢复码状态")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerRecovery&&window.LedgerRecovery.onResult($result)", null)
        }
    }
    internal fun generateRecoveryCode(requestId: String) {
        uiScope.launch {
            val result = try { ledger.cloud.generateRecoveryCode().put("ok", true).put("action", "generate") }
            catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "generate").put("error", failure.message ?: "生成恢复码失败")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerRecovery&&window.LedgerRecovery.onResult($result)", null)
        }
    }
    internal fun resetPasswordWithRecovery(requestId: String, username: String, recoveryCode: String, newPassword: String) {
        uiScope.launch {
            val result = try {
                ledger.cloud.resetPasswordWithRecoveryCode(username, recoveryCode, newPassword)
                    .put("ok", true).put("action", "reset")
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "reset").put("error", failure.message ?: "重设密码失败，请核对后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerRecovery&&window.LedgerRecovery.onResult($result)", null)
        }
    }
    internal fun showSetup(state:JSONObject) { if(ready)dispatch("permissionSetup",state.toString()) }
    internal fun requestSavingsNotification(requestId: Int) {
        if (ledger.savingsReminders.allowed() || Build.VERSION.SDK_INT < 33 ||
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            dispatchSavingsPermission(requestId)
        } else {
            savingsPermissionRequest = requestId
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), SAVINGS_NOTIFICATION_REQUEST)
        }
    }

    private fun dispatchSavingsPermission(requestId: Int) {
        val allowed = ledger.savingsReminders.allowed()
        if (ready && !isDestroyed) webView.evaluateJavascript("window.PlanSavings.permissionResult($requestId,$allowed)", null)
    }

    internal fun requestCheckupNotificationPermission() {
        if (ledger.savingsReminders.allowed()) return
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), CHECKUP_NOTIFICATION_REQUEST)
        }
    }

    internal fun openAppNotificationSettings() {
        try {
            val notifIntent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            }
            startActivity(notifIntent)
        } catch (_: Exception) {
            try {
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
            } catch (_: Exception) {
                message("无法打开系统通知设置，请在系统设置中开启通知")
            }
        }
    }
    internal fun setupRequestPermission(channel:ChannelSettings.Channel) { requestChannelPermission(channel);pendingChannel=null }
    internal fun setupEnableChannel(channel:ChannelSettings.Channel) { enableChannel(channel) }
    fun message(value: String) { if (ready) dispatch("message", JSONObject.quote(value)) else Toast.makeText(this, value, Toast.LENGTH_LONG).show() }
    private fun handleBack() {
        modelPage?.let { it.back(); return }
        if (!ready) { finish(); return }
        webView.evaluateJavascript("window.LedgerUI.back()") { handled -> if (handled != "true") finish() }
    }
    @Deprecated("Native activity back navigation")
    override fun onBackPressed() = handleBack()
    private var captureRestoreEpoch=0
    private var captureRestoreResumed=false
    private fun restoreEnabledCapture(epoch:Int) {
        ledger.captureHealth.suspendForMissingPermission()
        if(!captureRestoreResumed || epoch!=captureRestoreEpoch || !ledger.captureHealth.runtimeRequested() || CaptureRuntime.running)return
        if(ledger.captureHealth.runtimeRequested()) {
            runCatching { CaptureRuntime.refreshHealth() }
                .onFailure { ledger.channels.status("识别服务尚未启动，请检查后台设置后重试") }
        }
    }
    override fun onResume() {
        super.onResume()
        privacyLock.onResume()
        ledger.cloud.schedule()
        ledger.cloud.observeForeground(true)
        ledger.scope.launch(Dispatchers.IO) { ledger.cloud.maybeRefreshOpsConfigSilently() }
        ledger.scope.launch { ledger.savingsReminders.reconcile() }
        val autoNow = System.currentTimeMillis()
        if (autoNow - lastAutoBackupCheckMs > 60_000L) {
            lastAutoBackupCheckMs = autoNow
            ledger.scope.launch(Dispatchers.IO) {
                AutoBackupManager.maybeRunScheduledBackup(ledger, autoNow)
            }
        }
        // Restore a previously enabled listener after an update/process stop. No new consent.
        captureRestoreResumed=true;restoreEnabledCapture(++captureRestoreEpoch)
        if(ledger.executionLog.active())ledger.executionLog.event("system","permissions","activity_resumed",net.ankio.ledger.data.RecognitionDiagnostics.permissions(ledger))
        pendingChannel?.let { channel ->
            pendingChannel = null
            if (channel == ChannelSettings.Channel.OCR) showBackgroundSetup(true)
            else if (ledger.channels.permitted(channel)) enableChannel(channel)
            else { ledger.channels.set(channel, false); ledger.changed(); message("尚未获得授权，功能未开启") }
        }
        if (::webView.isInitialized) { webView.onResume(); refresh();permissionSetup.resume();resumeCaptureRepair();openPendingScreen() }
    }
    override fun onNewIntent(intent:Intent) {
        super.onNewIntent(intent);setIntent(intent)
        if(intent.action==net.ankio.ledger.capture.CaptureHealth.REPAIR) { pendingCaptureRepair=true;resumeCaptureRepair() }
        if(intent.action==OPEN_RECORD) { pendingRecordId=intent.getLongExtra("recordId",0).takeIf { it>0 };openPendingRecord() }
        intent.getStringExtra(SavingsReminders.OPEN_SCREEN)?.takeIf { it.isNotBlank() }?.let { screen ->
            intent.removeExtra(SavingsReminders.OPEN_SCREEN)
            pendingOpenScreen = screen
            openPendingScreen()
        }
        handleIncomingShareIntent(intent)
    }
    private fun openPendingScreen() {
        if (!ready) return
        val screen = pendingOpenScreen ?: return
        pendingOpenScreen = null
        intent.removeExtra(SavingsReminders.OPEN_SCREEN)
        refresh()
        dispatch("openScreen", JSONObject.quote(screen))
    }
    private fun openPendingRecord() {
        if(!ready)return
        val id=pendingRecordId?:return
        pendingRecordId=null
        // A one-shot result link must not reopen after a rotation or process recreation.
        intent.removeExtra("recordId")
        refresh();dispatch("openRecord",id.toString())
    }
    private fun resumeCaptureRepair() {
        if(!ready || !pendingCaptureRepair)return
        pendingCaptureRepair=false;repairCapture()
    }
    internal fun repairCapture() {
        if(!ledger.channels.captureEnabled()) {
            if(ledger.captureHealth.repairShake())permissionSetup.start(ChannelSettings.Channel.OCR)
            else dispatch("navigate",JSONObject.quote("settings"))
            return
        }
        restoreEnabledCapture(captureRestoreEpoch)
        if(ledger.channels.enabled(ChannelSettings.Channel.OCR))permissionSetup.start(ChannelSettings.Channel.OCR)
        else permissionSetup.startAutomatic()
    }
    override fun onPause() {
        privacyLock.onPause()
        ledger.cloud.observeForeground(false)
        captureRestoreResumed=false;++captureRestoreEpoch
        if (::webView.isInitialized) {
            webView.evaluateJavascript("JSON.stringify(window.LedgerUI&&window.LedgerUI.getState())") { value ->
                if (value != "null") savedPageState = runCatching { org.json.JSONArray("[$value]").getString(0) }.getOrNull()
            }
            webView.onPause()
        }
        super.onPause()
    }
    override fun onSaveInstanceState(outState: Bundle) {
        pendingRecordId?.let { outState.putLong("pendingRecordId",it) }
        pendingOpenScreen?.let { outState.putString("pendingOpenScreen", it) }
        savedPageState?.let { outState.putString("pageState", it) }
        pendingChannel?.let { outState.putString("pendingChannel", it.key) }
        screenshotPickerBook?.let { outState.putString("screenshotPickerBook", it) }
        outState.putString("pendingCsvExportScope", pendingCsvExportScope.key)
        permissionSetup.saveState()?.let { outState.putString("permissionSetup",it.toString()) }
        super.onSaveInstanceState(outState)
    }
    override fun onDestroy() {
        debugLoadError?.dialog?.setOnDismissListener(null)
        debugLoadError?.dismiss()
        debugLoadError=null
        updateCheckSheet?.dismiss();updateCheckSheet=null
        csvMappingSheet?.dismiss();csvMappingSheet=null
        csvPreviewSheet?.dismiss();csvPreviewSheet=null;modelPage?.dismiss(false); uiScope.cancel(); webView.removeJavascriptInterface("LedgerNative"); webView.destroy(); super.onDestroy()
    }

    fun importImage() {
        if (ledger.importer.state.value == ImageImportState.Working) { message("正在识别，请稍候"); return }
        val review = usesScreenshotReview()
        if (review) screenshotPickerBook = ledger.store.databaseName
        pickImages(if (review) SCREENSHOT_REVIEW_REQUEST else IMAGE_REQUEST, review)
    }
    internal fun importAssetImages() {
        if (!usesScreenshotReview()) return
        screenshotPickerBook = ledger.store.databaseName
        pickImages(ASSET_IMAGE_REVIEW_REQUEST, true)
    }
    private fun pickImages(request: Int, multiple: Boolean) {
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
            if (multiple) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }, request)
    }
    internal fun pickWishPhoto(book:String,requestId:String) {
        pendingWishPhoto=book to requestId
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type="image/*"; addCategory(Intent.CATEGORY_OPENABLE)
        }, WISH_PHOTO_REQUEST)
    }
    internal fun pickCategoryIconPhoto(book: String, requestId: String) {
        pendingCategoryIconPhoto = book to requestId
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
        }, CATEGORY_ICON_PHOTO_REQUEST)
    }
    fun exportBackup() {
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            type="application/zip"; addCategory(Intent.CATEGORY_OPENABLE); putExtra(Intent.EXTRA_TITLE,"77记账完整备份-${java.time.LocalDate.now()}.zip")
        }, EXPORT_REQUEST)
    }
    fun exportBills(format:String, scopeKey:String = "current") {
        val selected=LedgerCsvExport.Format.fromKey(format)
        val scope=LedgerCsvExport.Scope.fromKey(scopeKey)
        pendingCsvExportScope=scope
        val activeUid=ledger.store.activeBookUid()
        val scopeTitle = when (scope) {
            LedgerCsvExport.Scope.ALL -> "全部账本"
            LedgerCsvExport.Scope.REIMBURSE_PENDING -> "待报销清单"
            LedgerCsvExport.Scope.CURRENT -> {
                val activeName = activeUid?.let(ledger.store::getBook)?.name ?: LedgerBook.DEFAULT_NAME
                activeName.replace(Regex("[\\\\/:*?\"<>|\\s]+"), "_")
            }
        }
        val kindTitle=if(selected==LedgerCsvExport.Format.QIANJI)"钱迹模板-$scopeTitle" else scopeTitle
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            type="text/csv";addCategory(Intent.CATEGORY_OPENABLE)
            putExtra(Intent.EXTRA_TITLE,"77记账-$kindTitle-${java.time.LocalDate.now()}.csv")
        },if(selected==LedgerCsvExport.Format.QIANJI)CSV_QIANJI_REQUEST else CSV_GENERAL_REQUEST)
    }
    fun importBills() {
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type="*/*";putExtra(Intent.EXTRA_MIME_TYPES,arrayOf(
                "text/csv",
                "text/comma-separated-values",
                "text/plain",
                "application/csv",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "application/vnd.ms-excel",
                "application/octet-stream",
            ))
            addCategory(Intent.CATEGORY_OPENABLE)
        }, CSV_IMPORT_REQUEST)
    }

    private fun previewBills(document:LedgerCsvImport.Document,preview:LedgerCsvImport.Preview) {
        if(isDestroyed || isFinishing)return
        csvPreviewSheet?.dismiss()
        val sheet=MintDialog(this,NativePanelId.CSV_IMPORT,"导入账单预览",preview.format)
        csvPreviewSheet=sheet
        sheet.dialog.setOnDismissListener { if(csvPreviewSheet===sheet)csvPreviewSheet=null }
        sheet.content.addView(sheet.text("共 ${preview.total} 笔 · 可导入 ${preview.ready} 笔",20,sheet.ink,true))
        val skipText=buildList {
            add("重复 ${preview.duplicates} 笔")
            if(preview.skippedNeutral>0)add("不计收支/退款跳过 ${preview.skippedNeutral} 笔")
            add("无效 ${preview.errors.size} 笔")
        }.joinToString(" · ")
        sheet.content.addView(sheet.text(skipText,14,sheet.muted).apply { setPadding(0,sheet.dp(8),0,sheet.dp(8)) })
        for(record in preview.samples)sheet.content.addView(sheet.text("${java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.ROOT).format(java.util.Date(record.bill.occurredAt))}  ${record.bill.merchant.take(20)}  ${if(record.bill.direction==net.ankio.ledger.core.Direction.INCOME)"收入" else "支出"} ¥${net.ankio.ledger.core.Money.format(record.bill.amountCents!!)}",13,sheet.ink))
        if(preview.errors.isNotEmpty()) {
            sheet.label("以下无效行将跳过")
            preview.errors.take(4).forEach { sheet.content.addView(sheet.text("第 ${it.row} 行：${it.message}",13,sheet.muted)) }
            if(preview.errors.size>4)sheet.content.addView(sheet.text("另有 ${preview.errors.size-4} 行无效",13,sheet.muted))
        }
        sheet.content.addView(sheet.text("支持微信/支付宝官方账单、77记账通用 CSV、钱迹 V10、一木/鲨鱼/随手记及自定义列映射；重复账单自动跳过，已有账单不覆盖。资产余额保持独立。",12,sheet.muted).apply { setPadding(0,sheet.dp(16),0,0) })
        if(preview.ready>0)sheet.action("确认导入 ${preview.ready} 笔",true) {
            sheet.dismiss()
            uiScope.launch {
                dispatch("fileOperation",JSONObject.quote("正在导入账单"))
                try {
                    val result=withContext(Dispatchers.IO) { ensureActive();LedgerCsvImport.apply(ledger.store,document,ledger.targetCaptureBookUid()) }
                    ledger.changed();message("已导入 ${result.imported} 笔，跳过 ${result.duplicates+result.skippedNeutral+result.invalid} 笔")
                } catch(cancelled:CancellationException) { throw cancelled }
                catch(_:Exception) { message("导入失败，账单未修改") }
                finally { dispatch("fileOperation","null") }
            }
        }
        sheet.action(if(preview.ready>0)"取消" else "关闭") { sheet.dismiss() }
        sheet.show()
    }
    private fun importBillsFromUri(uri: Uri) {
        uiScope.launch {
            dispatch("fileOperation", JSONObject.quote("正在检查账单文件"))
            try {
                val readResult = withContext(Dispatchers.IO) {
                    val store = ledger.store
                    val interactive = (contentResolver.openInputStream(uri) ?: error("无法读取文件")).use {
                        LedgerCsvImport.readInteractive(it, store.customCategories(), store.merchantCategoryMap())
                    }
                    when (interactive) {
                        is LedgerCsvImport.InteractiveReadResult.Ready ->
                            interactive to LedgerCsvImport.preview(store, interactive.document)
                        is LedgerCsvImport.InteractiveReadResult.NeedsMapping ->
                            interactive to null
                    }
                }
                when (val interactive = readResult.first) {
                    is LedgerCsvImport.InteractiveReadResult.Ready ->
                        previewBills(interactive.document, readResult.second!!)
                    is LedgerCsvImport.InteractiveReadResult.NeedsMapping ->
                        showColumnMappingDialog(interactive.unmapped)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                message(error.message?.take(70) ?: "文件无法读取，请检查格式")
            } finally {
                dispatch("fileOperation", "null")
            }
        }
    }

    private fun showColumnMappingDialog(unmapped: CompetitorStatementImport.UnmappedTable) {
        if (isDestroyed || isFinishing) return
        csvMappingSheet?.dismiss()
        val sheet = MintDialog(this, NativePanelId.CSV_IMPORT, "自定义账单列映射", "未匹配预设模板，请核对关键列后预览导入")
        csvMappingSheet = sheet
        sheet.dialog.setOnDismissListener { if (csvMappingSheet === sheet) csvMappingSheet = null }

        var timeCol = unmapped.suggested.timeCol
        var amountCol = unmapped.suggested.amountCol
        var directionMode = unmapped.suggested.directionMode
        var directionCol = unmapped.suggested.directionCol
        var categoryCol = unmapped.suggested.categoryCol
        var merchantCol = unmapped.suggested.merchantCol
        var noteCol = unmapped.suggested.noteCol
        var tagCol = unmapped.suggested.tagCol

        val headers = unmapped.headers
        val sample = unmapped.sampleRows.firstOrNull().orEmpty()
        fun colLabel(idx: Int, optional: Boolean = false): String {
            if (idx !in headers.indices) return if (optional) "不使用" else "未选择"
            val sampleVal = sample.getOrNull(idx)?.take(14).orEmpty()
            return if (sampleVal.isNotEmpty()) "${headers[idx]}（如：$sampleVal）" else headers[idx]
        }

        val summaryView = sheet.text("", 13, sheet.muted).apply {
            setPadding(0, sheet.dp(4), 0, sheet.dp(8))
        }
        sheet.label("数据样例（第 ${unmapped.headerRowIndex + 1} 行为表头）")
        sheet.content.addView(summaryView)

        val timeBtn = sheet.button("", false)
        val amountBtn = sheet.button("", false)
        val modeBtn = sheet.button("", false)
        val directionColLabel = sheet.text("收支类型列 *", 13, sheet.muted, true).apply {
            setPadding(0, sheet.dp(10), 0, sheet.dp(4))
        }
        val directionBtn = sheet.button("", false)
        val categoryBtn = sheet.button("", false)
        val merchantBtn = sheet.button("", false)
        val noteBtn = sheet.button("", false)
        val tagBtn = sheet.button("", false)

        fun refreshLabels() {
            timeBtn.text = "时间列 *：${colLabel(timeCol)}"
            amountBtn.text = "金额列 *：${colLabel(amountCol)}"
            modeBtn.text = "收支判定：${directionMode.label}"
            val needDirCol = directionMode == CompetitorStatementImport.DirectionMode.COLUMN
            directionColLabel.visibility = if (needDirCol) android.view.View.VISIBLE else android.view.View.GONE
            directionBtn.visibility = if (needDirCol) android.view.View.VISIBLE else android.view.View.GONE
            directionBtn.text = "收支类型列 *：${colLabel(directionCol)}"
            categoryBtn.text = "分类列：${colLabel(categoryCol, optional = true)}"
            merchantBtn.text = "商户列：${colLabel(merchantCol, optional = true)}"
            noteBtn.text = "备注列：${colLabel(noteCol, optional = true)}"
            tagBtn.text = "标签列：${colLabel(tagCol, optional = true)}"
            val sampleTime = sample.getOrNull(timeCol)?.take(18).orEmpty().ifEmpty { "—" }
            val sampleAmt = sample.getOrNull(amountCol)?.take(12).orEmpty().ifEmpty { "—" }
            val sampleCat = if (categoryCol in sample.indices) sample[categoryCol].take(10) else "智能归类"
            summaryView.text = "样例首行预览：$sampleTime · $sampleCat · $sampleAmt"
        }

        fun pickColumn(title: String, optional: Boolean, onPicked: (Int) -> Unit) {
            val labels = buildList {
                if (optional) add("不使用")
                headers.forEachIndexed { idx, name ->
                    val ex = sample.getOrNull(idx)?.take(14).orEmpty()
                    add(if (ex.isNotEmpty()) "${idx + 1}. $name（$ex）" else "${idx + 1}. $name")
                }
            }.toTypedArray()
            AppAppearance.current(this).backupConfirmation(this)
                .setTitle(title)
                .setItems(labels) { _, which ->
                    val resolved = if (optional) (if (which == 0) -1 else which - 1) else which
                    onPicked(resolved)
                    refreshLabels()
                }
                .show()
        }

        timeBtn.setOnClickListener { pickColumn("选择交易时间列", false) { timeCol = it } }
        amountBtn.setOnClickListener { pickColumn("选择金额列", false) { amountCol = it } }
        modeBtn.setOnClickListener {
            val modes = CompetitorStatementImport.DirectionMode.entries
            AppAppearance.current(this).backupConfirmation(this)
                .setTitle("选择收支识别方式")
                .setItems(modes.map { it.label }.toTypedArray()) { _, which ->
                    directionMode = modes[which]
                    if (directionMode == CompetitorStatementImport.DirectionMode.COLUMN && directionCol !in headers.indices) {
                        directionCol = headers.indices.firstOrNull { it != timeCol && it != amountCol } ?: 0
                    }
                    refreshLabels()
                }
                .show()
        }
        directionBtn.setOnClickListener { pickColumn("选择收支类型列", false) { directionCol = it } }
        categoryBtn.setOnClickListener { pickColumn("选择分类列（可选）", true) { categoryCol = it } }
        merchantBtn.setOnClickListener { pickColumn("选择商户列（可选）", true) { merchantCol = it } }
        noteBtn.setOnClickListener { pickColumn("选择备注列（可选）", true) { noteCol = it } }
        tagBtn.setOnClickListener { pickColumn("选择标签列（可选）", true) { tagCol = it } }

        listOf(timeBtn, amountBtn, modeBtn).forEach {
            sheet.content.addView(it, android.widget.LinearLayout.LayoutParams(-1, -2).apply { topMargin = sheet.dp(8) })
        }
        sheet.content.addView(directionColLabel)
        sheet.content.addView(directionBtn, android.widget.LinearLayout.LayoutParams(-1, -2))
        sheet.label("可选辅助字段")
        listOf(categoryBtn, merchantBtn, noteBtn, tagBtn).forEach {
            sheet.content.addView(it, android.widget.LinearLayout.LayoutParams(-1, -2).apply { topMargin = sheet.dp(6) })
        }
        refreshLabels()

        sheet.action("下一步：预览导入", true) {
            val mapping = CompetitorStatementImport.ColumnMapping(
                headerRowIndex = unmapped.headerRowIndex,
                timeCol = timeCol,
                amountCol = amountCol,
                directionMode = directionMode,
                directionCol = directionCol,
                categoryCol = categoryCol,
                merchantCol = merchantCol,
                noteCol = noteCol,
                tagCol = tagCol,
            )
            uiScope.launch {
                dispatch("fileOperation", JSONObject.quote("正在解析映射账单"))
                try {
                    val result = withContext(Dispatchers.IO) {
                        val store = ledger.store
                        val doc = CompetitorStatementImport.parseWithMapping(
                            unmapped.rows,
                            mapping,
                            store.customCategories(),
                            store.merchantCategoryMap(),
                        )
                        doc to LedgerCsvImport.preview(store, doc)
                    }
                    sheet.dismiss()
                    previewBills(result.first, result.second)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    message(error.message?.take(70) ?: "列映射参数无效，请重新核对")
                } finally {
                    dispatch("fileOperation", "null")
                }
            }
        }
        sheet.action("取消") { sheet.dismiss() }
        sheet.show()
    }

    private fun handleIncomingShareIntent(incoming: Intent?) {
        val intent = incoming ?: return
        val action = intent.action ?: return
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return

        val uris = linkedSetOf<Uri>()
        if (action == Intent.ACTION_SEND) {
            val single = if (Build.VERSION.SDK_INT >= 33) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
            }
            single?.let(uris::add)
        } else {
            val multiple = if (Build.VERSION.SDK_INT >= 33) {
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
            }
            multiple?.forEach(uris::add)
        }
        intent.clipData?.let { clip ->
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i)?.uri?.let(uris::add)
            }
        }

        val mimeType = intent.type?.lowercase(java.util.Locale.ROOT).orEmpty()
        // Consume one-shot share payload immediately so Activity recreation never replays it
        intent.action = Intent.ACTION_MAIN
        intent.removeExtra(Intent.EXTRA_STREAM)
        intent.clipData = null

        val ownShareAuthority = "$packageName.shareprovider"
        val safeUris = uris.filter {
            it.scheme == android.content.ContentResolver.SCHEME_CONTENT && it.authority != ownShareAuthority
        }.take(20)
        if (safeUris.isEmpty()) return

        val isImageShare = mimeType.startsWith("image/") ||
            (mimeType.isEmpty() && safeUris.all { (contentResolver.getType(it) ?: "").startsWith("image/") })

        privacyLock.runWhenUnlocked {
            if (isImageShare) {
                if (usesScreenshotReview()) {
                    try {
                        ledger.screenshotBatch.add(safeUris, ledger.store.databaseName)
                        renderScreenshotReview()
                    } catch (failure: IllegalStateException) {
                        message(failure.message ?: "无法导入分享的截图")
                    }
                } else {
                    if (safeUris.size > 1) {
                        message("当前主题一次识别 1 张截图，已载入第 1 张")
                    }
                    if (ready) dispatch("navigate", JSONObject.quote("import"))
                    else pendingOpenScreen = "import"
                    ledger.importer.start(safeUris.first())
                }
            } else {
                importBillsFromUri(safeUris.first())
            }
        }
    }

    private fun exportDiagnostics() {
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            type="application/json";addCategory(Intent.CATEGORY_OPENABLE)
            putExtra(Intent.EXTRA_TITLE,"77记账识别诊断-${java.time.LocalDate.now()}.json")
        }, DIAGNOSTICS_REQUEST)
    }
    fun restoreBackup() {
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type="*/*";putExtra(Intent.EXTRA_MIME_TYPES,arrayOf("application/zip","application/json","application/octet-stream","application/x-zip-compressed"));addCategory(Intent.CATEGORY_OPENABLE)
        }, RESTORE_REQUEST)
    }

    fun pickAutoBackupFolder() {
        privacyLock.markTransientSystemPicker()
        try {
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION,
                )
            }, AUTO_BACKUP_TREE_REQUEST)
        } catch (_: Exception) {
            message("无法打开系统文件夹选择器")
        }
    }

    internal fun runAutoBackupNow() {
        uiScope.launch {
            dispatch("fileOperation", JSONObject.quote("正在生成本地自动备份"))
            try {
                val status = withContext(Dispatchers.IO) {
                    AutoBackupManager.runBackupNow(ledger)
                }
                dispatch("autoBackupState", status.toString())
                message("自动备份完成：${status.optString("fileName")}")
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                dispatch("autoBackupState", AutoBackupManager.statusJson(ledger).toString())
                message(error.message?.take(70) ?: "本地自动备份失败")
            } finally {
                dispatch("fileOperation", "null")
            }
        }
    }
    @Deprecated("Native document picker result")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if (requestCode == SCREENSHOT_REVIEW_REQUEST || requestCode == ASSET_IMAGE_REVIEW_REQUEST) {
            val book = screenshotPickerBook
            screenshotPickerBook = null
            if (resultCode != RESULT_OK || data == null || book == null || !usesScreenshotReview()) return
            val clips = data.clipData
            val images = if (clips == null) listOfNotNull(data.data)
                else (0 until clips.itemCount).mapNotNull { clips.getItemAt(it).uri }
            if (images.isEmpty()) return
            try {
                val assetImport = requestCode == ASSET_IMAGE_REVIEW_REQUEST
                if (assetImport) ledger.assetImageBatch.add(images, book) else ledger.screenshotBatch.add(images, book)
                renderScreenshotReview(assetImport)
            } catch (failure: IllegalStateException) {
                message(failure.message ?: "无法继续导入截图")
            }
            return
        }
        if (requestCode==WISH_PHOTO_REQUEST) {
            val (book,request)=pendingWishPhoto ?: return
            pendingWishPhoto=null
            uiScope.launch {
                val result=JSONObject().put("requestId",request)
                val photo=data?.data
                if (resultCode!=RESULT_OK || photo==null) result.put("cancelled",true)
                else try {
                    val key=withContext(Dispatchers.IO) {
                        check(ledger.store.databaseName==book) { "账本已切换" }
                        ledger.wishPhotos.pick(book,photo)
                    }
                    result.put("key",key)
                } catch (cancelled:CancellationException) { throw cancelled }
                catch (failure:Exception) { result.put("error",failure.message ?: "无法读取留念照") }
                dispatch("wishPhoto",result.toString())
            }
            return
        }
        if (requestCode == CATEGORY_ICON_PHOTO_REQUEST) {
            val (book, requestId) = pendingCategoryIconPhoto ?: return
            pendingCategoryIconPhoto = null
            uiScope.launch {
                val result = JSONObject().put("requestId", requestId)
                val uri = data?.data
                if (resultCode != RESULT_OK || uri == null) result.put("cancelled", true)
                else try {
                    val photo = withContext(Dispatchers.IO) {
                        check(ledger.store.databaseName == book) { "账本已切换，请重新打开" }
                        ledger.categoryIcons.preview(uri)
                    }
                    result.put("photo", photo)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (failure: Exception) {
                    android.util.Log.w("MainActivity", "Could not open category icon photo", failure)
                    result.put("error", if (ledger.store.databaseName != book) "账本已切换，请重新打开" else "无法读取图片，请重新选图")
                }
                dispatch("categoryIconPhoto", result.toString())
            }
            return
        }
        if (resultCode!=RESULT_OK) return
        val uri=data?.data ?: return
        when(requestCode) {
            CSV_IMPORT_REQUEST -> importBillsFromUri(uri)
            DIAGNOSTICS_REQUEST -> uiScope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        val json=net.ankio.ledger.data.RecognitionDiagnostics.encode(ledger)
                        (contentResolver.openOutputStream(uri,"wt")?:error("无法写入")).use { it.write(json.toByteArray(Charsets.UTF_8)) }
                    };message("诊断已导出，含限时调试采集的脱敏交易消息，不含截图和密钥")
                } catch(cancelled:CancellationException) { throw cancelled }
                catch(_:Exception) { message("诊断导出失败，请检查文件位置") }
            }
            IMAGE_REQUEST -> {
                dispatch("navigate", JSONObject.quote("import"))
                ledger.importer.start(uri)
            }
            AUTO_BACKUP_TREE_REQUEST -> {
                runCatching {
                    contentResolver.takePersistableUriPermission(
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
                    )
                }.onSuccess {
                    AutoBackupManager.saveFolderUri(this, uri)
                    AutoBackupManager.updateConfig(this, enabled = true, frequency = AutoBackupManager.readConfig(this).frequency)
                    dispatch("autoBackupState", AutoBackupManager.statusJson(ledger).toString())
                    message("已授权本地自动备份目录")
                }.onFailure {
                    message("未能保留目录写入权限，请重新选择本地目录")
                }
            }
            EXPORT_REQUEST,CSV_GENERAL_REQUEST,CSV_QIANJI_REQUEST -> uiScope.launch {
                val exportScope = pendingCsvExportScope
                dispatch("fileOperation",JSONObject.quote(if(requestCode==EXPORT_REQUEST)"正在生成完整备份" else "正在导出账单"))
                try {
                    val result=withContext(Dispatchers.IO) {
                        val temporary=java.io.File.createTempFile("ledger-export-",".tmp",cacheDir)
                        try {
                            val count=temporary.outputStream().use { output ->
                                if(requestCode==EXPORT_REQUEST) {
                                    val store=ledger.store
                                    LedgerArchive.write(store,ledger.channels,output) { key -> ledger.cloud.wishPhoto(store.databaseName,key,thumb=false) };null
                                } else {
                                    val store=ledger.store
                                    val bookNames=store.books(includeDeleted=true).associate { it.uid.lowercase(java.util.Locale.ROOT) to it.name }
                                    val sourceRecords=LedgerCsvExport.selectRecordsForScope(store.all(), exportScope, store.activeBookUid())
                                    val installments=LedgerInstallments.installmentsForRecords(store, sourceRecords.map { it.uid })
                                    val csvFormat=if(requestCode==CSV_QIANJI_REQUEST)LedgerCsvExport.Format.QIANJI else LedgerCsvExport.Format.GENERAL
                                    LedgerCsvExport.write(sourceRecords, csvFormat, output, bookNames, installments)
                                }
                            }
                            ensureActive()
                            (contentResolver.openOutputStream(uri,"wt") ?: error("无法写入")).use { output -> temporary.inputStream().use { it.copyTo(output) } }
                            if (requestCode == EXPORT_REQUEST) {
                                AutoBackupManager.recordManualBackupExport(this@MainActivity)
                                runOnUiThread {
                                    if (!isDestroyed && !isFinishing) {
                                        dispatch("autoBackupState", AutoBackupManager.statusJson(ledger).toString())
                                    }
                                }
                            }
                            count
                        } finally { temporary.delete() }
                    }; message(if(result==null)"完整备份已导出" else "已导出 $result 笔账单")
                } catch(cancelled:CancellationException) { throw cancelled }
                catch(_:Exception) { message("导出失败，请检查文件位置或可用空间") }
                finally { dispatch("fileOperation", "null") }
            }
            RESTORE_REQUEST -> AppAppearance.current(this).backupConfirmation(this).setTitle("恢复本地备份？")
                .setMessage("将合并账单、账户、分类、图片、心愿和缴费计划。已有编辑不会覆盖；旧版备份缺少的内容不影响恢复。采集保持暂停。")
                .setPositiveButton("恢复") { _,_ -> uiScope.launch {
                    dispatch("fileOperation",JSONObject.quote("正在校验并恢复备份"))
                    try {
                        val count=withContext(Dispatchers.IO) {
                            val imported=(contentResolver.openInputStream(uri) ?: error("无法读取")).use { input ->
                                LedgerArchive.read(input,cacheDir).use { prepared ->
                                    val store=ledger.store
                                    LedgerArchive.restore(store,prepared) { key,bytes -> ledger.wishPhotos.put(store.databaseName,key,bytes) }
                                }
                            }
                            // Restoring data must never silently start collection or restore cloud consent.
                            ChannelSettings.Channel.entries.forEach { ledger.channels.set(it,false) }
                            imported
                        }; CaptureRuntime.stopSafely(); ledger.changed(); message("已恢复 $count 笔账单，采集保持暂停，可按需开启")
                    } catch(cancelled:CancellationException) { throw cancelled }
                    catch(_:Exception) { message("恢复失败，备份无效或已损坏，现有账单未修改") }
                    finally { dispatch("fileOperation","null") }
                }}.setNegativeButton("取消",null).show()
        }
    }
    fun changeChannel(key: String, enabled: Boolean) {
        val channel = ChannelSettings.Channel.entries.firstOrNull { it.key == key && it == ChannelSettings.Channel.OCR } ?: return
        if (!enabled) { revokeChannel(key); return }
        permissionSetup.start(channel)
    }
    private fun requestChannelPermission(channel: ChannelSettings.Channel) {
        pendingChannel = channel
        try {
            when (channel) {
                ChannelSettings.Channel.PAGE, ChannelSettings.Channel.SMS, ChannelSettings.Channel.NOTIFICATION -> return
                ChannelSettings.Channel.OCR -> {
                    val component = net.ankio.ledger.capture.captureServiceComponent(this)
                    val detail = Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS")
                        .putExtra(Intent.EXTRA_COMPONENT_NAME, component.flattenToString())
                    try { startActivity(detail) } catch (_: Exception) { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                }

            }
        } catch (_: Exception) { pendingChannel = null; message("无法打开授权页面，请在系统设置中授权") }
    }
    private fun enableChannel(channel: ChannelSettings.Channel) {
        if (!ledger.channels.permitted(channel)) return
        if (channel.capture && permissionSetup.backgroundNeedsReview()) {
            permissionSetup.start(channel); return
        }
        ledger.channels.set(channel, true)
        if (channel.capture) {
            try { CaptureRuntime.refreshHealth() }
            catch (_: Exception) { ledger.channels.set(channel, false); message("无法启动识别服务，请重新打开应用后开启") }
        }
        ledger.changed()
    }
    private fun pauseChannel(channel: ChannelSettings.Channel) {
        if (pendingChannel == channel) pendingChannel = null
        ledger.channels.set(channel, false)
        if (channel.capture) {
            ScreenCaptureService.current?.cancelChannel(channel)
            if(ledger.channels.captureEnabled())CaptureRuntime.refreshHealth() else CaptureRuntime.stopSafely()
        }
        ledger.changed()
    }
    fun revokeChannel(key: String) {
        val channel = ChannelSettings.Channel.entries.firstOrNull { it.key == key && it == ChannelSettings.Channel.OCR } ?: return
        val name=when(channel) {
            ChannelSettings.Channel.OCR -> "截图识别授权"
            else -> return
        }
        val permitted=ledger.channels.permitted(channel)
        val direct=channel.capture && ScreenCaptureService.current!=null
        val detail=if(!permitted) "将停止此渠道的记账。已有本地账单会保留。"
            else if(direct) "将关闭摇一摇和支付自动识别，并撤销共用的无障碍授权。已有本地账单会保留。\n\n部分银行会限制具有截图能力的无障碍服务。关闭后可重新打开银行；若仍提示，请检查系统录屏和其他应用。再次识别需由你重新开启系统授权。"
            else "将先停止此渠道，再打开系统设置，请关闭对应授权。已有本地账单会保留。"
        MintDialog.confirmRecognition(this,"关闭${name}？",detail,
            if(!permitted) "确认关闭" else if(direct) "关闭并撤销授权" else "关闭并前往撤销") {
            if(channel==ChannelSettings.Channel.OCR) {
                ledger.channels.setAutomaticEnabled(false)
                ledger.captureQueue.cancelAll()
            }
            pauseChannel(channel)
            if(!permitted) { message("已关闭$name"); return@confirmRecognition }
            if(direct) {
                ScreenCaptureService.current?.revoke()
                message("已关闭摇一摇，正在撤销无障碍授权")
            } else try {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                message("请在系统页面关闭对应授权")
            } catch (_: Exception) { message("请在系统设置中关闭对应权限；77记账已停止此渠道采集") }
        }
    }
    fun showShakeStatus() {
        val state=ledger.shakeRuntime.snapshot()
        val running=state.optBoolean("running")&&state.optBoolean("accessibilityConnected")
        val sheet=MintDialog(this,NativePanelId.SHAKE_STATUS,"摇一摇运行状态")
        sheet.content.addView(sheet.text(when {
            !state.optBoolean("running") -> "摇一摇未运行"
            !state.optBoolean("accessibilityConnected") -> "页面识别尚未连接"
            state.optBoolean("backgroundRestricted") -> "后台运行受限"
            else -> "运行中"
        },20,if(running)sheet.accent else sheet.ink,true))
        sheet.content.addView(sheet.text("打开单笔账单详情，摇一摇即可补录。",14,sheet.muted).apply { setPadding(0,sheet.dp(10),0,sheet.dp(16)) })
        val recent=ledger.captureHealth.snapshot()
        val successfulAt=recent.optLong("lastSuccessfulAt",0)
        val recentRecord=recent.optLong("lastSuccessfulRecordId",0).takeIf { it>0 }?.let { ledger.store.get(it) }
        if(successfulAt>0 && recentRecord?.state==RecordState.POSTED)sheet.content.addView(sheet.text(
            "最近成功识别  ·  "+java.text.SimpleDateFormat("MM-dd HH:mm",java.util.Locale.ROOT).format(java.util.Date(successfulAt)),13,sheet.muted).apply { setPadding(0,sheet.dp(10),0,0) })
        sheet.action(if(running)"检查后台运行设置" else "检查识别与运行设置",true) { sheet.dismiss();showBackgroundSetup(false) }
        if(ledger.channels.permitted(ChannelSettings.Channel.OCR))sheet.action("关闭并撤销识别授权") { sheet.dismiss();revokeChannel("ocr") }
        sheet.show()
    }
    fun configureWechatAuto() {
        val enabled=ledger.channels.wechatAutoConsented()
        val sheet=MintDialog(this,NativePanelId.WECHAT_RECOGNITION,"微信支付自动识别",if(enabled)"已开启 · 与摇一摇共用无障碍授权" else "微信没发通知，也能识别前台支付结果")
        sheet.content.addView(sheet.text("开启后，在微信付款或转账成功页、已完成交易详情页停留片刻，应用会检查交易页面；可读取文字时先核对状态和单笔金额，微信转账结果页没有提供文字时改用截图识别。匹配后弹出识别进度，全部在本机识别，截图不上传。有效结果直接记账，可再编辑或删除。\n\n不读取聊天内容，不点击、不支付；输入密码、待支付或交易失败的页面不采集。截图和账本保存在本机。\n\n此功能需要同时开启摇一摇及无障碍。后台代扣如果既没有通知、也没有显示支付结果页面，仍无法实时感知；可之后打开单笔详情识别。暂未适配的结果页请摇一摇补录。",14,sheet.muted))
        sheet.action(if(enabled)"关闭微信自动识别" else "同意并开启微信自动识别",true) {
            ledger.channels.setWechatAuto(!enabled)
            ScreenCaptureService.current?.cancelRecognition()
            ledger.changed();sheet.dismiss()
            if(!enabled && !ledger.channels.captureEnabled())changeChannel("ocr",true)
            else { ScreenCaptureService.current?.checkPaymentPages();message(if(enabled)"已关闭微信自动识别" else "已开启，请停留在微信支付成功页片刻") }
        }
        sheet.action("取消") { sheet.dismiss() };sheet.show()
    }
    internal fun showBackgroundSetup(enableAfter:Boolean) { permissionSetup.openShake(enableAfter) }
    fun privacy(origin:android.graphics.RectF?=null,originRadius:Float?=null) {
        if(modelPage?.isClosing==true)modelPage?.dismiss(false)
        if(modelPage!=null)return
        val sheet=MintDialog(this,NativePanelId.PRIVACY,"数据与隐私","离线记账与账号同步")
        sheet.content.addView(sheet.text("账单、账户、分类、备注及新增、修改、删除操作均在本机完成和保存。未连接账号时，数据只保存在本机。主动连接账号后，账单、资产账户、分类、退款及识别历史和图片会同步到该账号；首次连接可选择同步当前账本或使用云端账本。其他用户不能访问你的账单和图片。退出登录后，本机账本仍可离线使用，重新登录后继续同步。卸载或清除应用数据会删除尚未同步的数据，请及时同步或导出备份。\n\n自动记账、摇一摇和截图导入均在本机识别，不使用云端 OCR；只有连接账号后，账单截图才随账单同步。主动摇动手机或选择图片时取图识别；另外同意并开启支付自动识别后，只会检查你主动选择的应用中的前台付款成功页，先从可读取的节点确认付款成功和单笔金额，再核对当前页面后截图识别。出现输入框、密码或验证提示，或无法确认页面时直接跳过，不用截图来猜测是否成功。摇一摇也不能绕过这层检查。仅自动记录支出，不等待对方确认收款；收入请手动记账、导入截图或主动摇一摇记录。识别成功后直接记账，可在详情中编辑或删除。不会代你点击、收款或支付。识别开始即保存本地任务；识别中、成功、失败均可查看。识别截图会压缩后保存在应用私有目录，用于详情核对。账单与任务共享同一张图片。已关联账单的付款及退款截图随识别历史保留，按第 1 次、第 2 次顺序核对。未关联的成功任务截图默认保留30天，失败截图7天，并按200MiB容量预算清理；仍被账单历史或待识别任务引用的图片继续保留。清理截图不删除账单、识别历史和商户图标，缺失图片会明确提示。删除最后一个引用后释放图片。完整 ZIP 备份包含账单、识别历史、截图、商户图标、账户及分类，相同图片只保存一次；支持恢复旧版 JSON。账单 CSV 可导出全部月份的已入账收支，通用格式保留商户与订单号，也提供钱迹官方模板格式。失败识别任务不作为账单导出，也不进入完整备份。\n\n此版本不再读取短信和其他应用通知。没有显示前台结果页的后台代扣可能漏记，可打开交易详情后摇一摇补录。暂停自动识别与关闭摇一摇分别生效；撤销无障碍授权会同时停止两种截图功能。",14,sheet.muted))
        var afterDismiss:(()->Unit)?=null
        sheet.fixedActions(
            sheet.button("管理截图授权").apply { setOnClickListener { afterDismiss={ changeChannel("ocr",false) };sheet.dismiss() } },
            sheet.button("调试与诊断").apply { setOnClickListener { afterDismiss={ showDiagnostics() };sheet.dismiss() } }
        )
        sheet.onPageDismiss { if(!isFinishing&&!isDestroyed)afterDismiss?.invoke() }
        sheet.showEmbedded(this,origin,originRadius,"privacy-page")
    }
    internal fun showDiagnostics() {
        val snapshot=ledger.executionLog.snapshot()
        val active=snapshot.optBoolean("active")
        val sheet=MintDialog(this,NativePanelId.DIAGNOSTICS,"调试与诊断",if(active)"限时调试正在记录 · 最多 15 分钟" else "调试记录未开启")
        sheet.content.addView(sheet.text("记录应用选择、功能开关、服务连接、支付页面候选匹配或跳过原因、截图和识别任务的执行状态。小米自启动、后台锁为手动确认项，无法由应用可靠检测。\n\n仅保存技术状态，不采集普通聊天、验证码或截图。日志只在本机保存，最多 300 条，15 分钟后停止采集，超过一天的内容在下次打开或导出时清理。",14,sheet.muted))
        sheet.label("使用步骤")
        sheet.content.addView(sheet.text("1 · 开启 15 分钟调试\n2 · 在微信 / 支付宝完成一笔交易，或复现摇一摇问题\n3 · 回到这里停止记录，导出诊断文件",14,sheet.ink))
        sheet.label("当前已记录 ${snapshot.getJSONArray("events").length()} 条执行事件")
        if(active)sheet.action("停止调试记录",true) { ledger.executionLog.stop();sheet.dismiss();showDiagnostics() }
        else sheet.action("开启 15 分钟调试",true) {
            ledger.executionLog.start()
            ledger.executionLog.event("system","permissions","session_start",net.ankio.ledger.data.RecognitionDiagnostics.permissions(ledger))
            sheet.dismiss();message("调试已开启，请复现问题后导出诊断")
        }
        sheet.action("导出完整诊断文件") { sheet.dismiss();exportDiagnostics() }
        sheet.action("清空调试日志") { ledger.executionLog.clear();sheet.dismiss();message("调试已停止，日志已清空") }
        sheet.action("关闭") { sheet.dismiss() };sheet.show()
    }
    fun showAbout(origin:android.graphics.RectF?=null,originRadius:Float?=null) {
        if(modelPage?.isClosing==true)modelPage?.dismiss(false)
        if(modelPage!=null)return
        val sheet=MintDialog(this,NativePanelId.ABOUT,"77记账","把日子记在一起 · ${BuildConfig.VERSION_NAME}")
        sheet.label("为什么做这个 App")
        sheet.content.addView(sheet.text("平时想把账记清楚，却总会遇到这些小麻烦：付款时忘了记，月底想补又记不清；账单散在不同应用里，手动一笔笔填也很费时间。\n\n所以做了77记账，希望把日常记账变得简单一点。能识别的收支少填几步，需要补充的账单随时记录，让每个月的钱花在哪里更清楚。\n\n无需配置，识别在本机完成，截图和账本保存在本机。",15,sheet.ink))
        var afterDismiss:(()->Unit)?=null
        sheet.action("检查新版本", true) { checkAppUpdate() }
        sheet.action("许可与第三方声明") { afterDismiss={ showLicenses() };sheet.dismiss() }
        sheet.onPageDismiss { if(!isFinishing&&!isDestroyed)afterDismiss?.invoke() }
        sheet.showEmbedded(this,origin,originRadius,"about-page")
    }

    internal fun checkAppUpdate() {
        if (checkingAppUpdate) return
        checkingAppUpdate = true
        uiScope.launch {
            try {
                val ops = ledger.cloud.fetchAppOpsConfig()
                if (isFinishing || isDestroyed) return@launch
                val release = ops.optJSONObject("release") ?: JSONObject()
                val latestCode = release.optInt("latestVersionCode", 1)
                val latestName = release.optString("latestVersionName", BuildConfig.VERSION_NAME).trim()
                    .ifEmpty { BuildConfig.VERSION_NAME }
                val releaseNotes = release.optString("releaseNotes", "").trim()
                val downloadUrl = release.optString("downloadUrl", "").trim()
                val currentDisplay = "v${BuildConfig.VERSION_NAME.removePrefix("v")}"
                if (latestCode > BuildConfig.VERSION_CODE) {
                    showUpdateAvailableDialog(latestName, releaseNotes, downloadUrl, latestCode)
                } else {
                    message("当前已是最新版本（$currentDisplay）")
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                if (!isFinishing && !isDestroyed) {
                    message("检查更新失败，请检查网络连接后重试")
                }
            } finally {
                checkingAppUpdate = false
            }
        }
    }

    internal fun showUpdateAvailableDialog(
        latestVersionName: String,
        releaseNotes: String,
        downloadUrl: String,
        latestVersionCode: Int = 0,
    ) {
        if (isFinishing || isDestroyed) return
        if (latestVersionCode > 0) {
            ledger.cloud.markUpdateBadgeSeen(latestVersionCode)
        }
        updateCheckSheet?.dismiss()
        val nextDisplay = "v${latestVersionName.removePrefix("v")}"
        val currentDisplay = "v${BuildConfig.VERSION_NAME.removePrefix("v")}"
        val sheet = MintDialog(
            this,
            NativePanelId.ABOUT,
            "发现新版本 $nextDisplay",
            "当前版本 $currentDisplay",
        )
        updateCheckSheet = sheet
        sheet.dialog.setOnDismissListener { if (updateCheckSheet === sheet) updateCheckSheet = null }
        sheet.label("更新说明")
        sheet.content.addView(
            sheet.text(
                releaseNotes.ifEmpty { "包含性能优化与体验改进，建议升级体验。" },
                14,
                sheet.ink,
            ),
        )
        val safeHttpsUri = parseSafeHttpsDownloadUri(downloadUrl)
        if (safeHttpsUri != null) {
            sheet.action("浏览器打开下载页", true) {
                sheet.dismiss()
                runCatching {
                    startActivity(
                        Intent(Intent.ACTION_VIEW, safeHttpsUri).apply {
                            addCategory(Intent.CATEGORY_BROWSABLE)
                        },
                    )
                }.onFailure {
                    message("未找到可用的系统浏览器，请复制下载链接")
                }
            }
            sheet.action("复制下载链接") {
                val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                clipboard?.setPrimaryClip(ClipData.newPlainText("77记账下载链接", safeHttpsUri.toString()))
                message("已复制下载链接")
            }
        }
        sheet.action("稍后再说") { sheet.dismiss() }
        sheet.show()
    }
    private fun showLicenses() {
        val sheet=MintDialog(this,NativePanelId.LICENSES,"许可与第三方声明")
        sheet.content.addView(sheet.text("77记账项目代码以 GPL-3.0 开源，允许使用、修改与再分发。分发衍生程序时，须遵守 GPL 的对应源码与许可要求。\n\n内置识别使用 ${net.ankio.ledger.BuildConfig.LOCAL_OCR_LABEL}，另使用 AndroidX、Kotlin 等基础库；这些第三方内容保留各自许可与署名。\n\nFont Awesome：代码 MIT、字体 SIL OFL 1.1、图标 CC BY 4.0。银行标识权利属于各银行。来源与授权范围见 LICENSE、NOTICE.md。",14,sheet.muted))
        var afterDismiss:(()->Unit)?=null
        sheet.action("查看项目开源协议") { afterDismiss={ showOfflineNotices(false,true) };sheet.dismiss() }
        sheet.action("查看第三方依赖声明") { afterDismiss={ showOfflineNotices(false) };sheet.dismiss() }
        sheet.action("字体与图标声明") { afterDismiss={ showOfflineNotices(true) };sheet.dismiss() }
        sheet.action("返回关于77记账",true) { afterDismiss={ showAbout() };sheet.dismiss() }
        sheet.onPageDismiss { if(!isFinishing&&!isDestroyed)afterDismiss?.invoke() }
        sheet.showEmbedded(this,null,pageTag="licenses-page")
    }
    private fun showOfflineNotices(fonts:Boolean,projectLicense:Boolean=false) {
        val sheet=MintDialog(this,NativePanelId.OFFLINE_NOTICE,if(projectLicense)"项目开源协议 · GPL-3.0" else if(fonts)"字体与图标声明" else "第三方依赖声明")
        val viewer=WebView(this).apply {
            settings.javaScriptEnabled=false
            settings.allowContentAccess=false
            settings.blockNetworkLoads=true
            webViewClient=object:WebViewClient() {
                override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest):Boolean =
                    !Regex("file:///android_asset/licenses/[A-Za-z0-9][A-Za-z0-9._-]*\\.(?:html|txt)").matches(request.url.toString())
            }
            if(fonts)loadDataWithBaseURL(null,"<meta name='viewport' content='width=device-width,initial-scale=1'><pre style='white-space:pre-wrap;overflow-wrap:anywhere'>"+
                assets.open("web/vendor/LICENSE.txt").bufferedReader().use { it.readText() }.htmlEncode()+"</pre>","text/html","utf-8",null)
            else loadUrl("file:///android_asset/licenses/${if(projectLicense)"project-GPL-3.0.txt" else "index.html"}")
        }
        sheet.content.addView(viewer,android.widget.LinearLayout.LayoutParams(-1,(resources.displayMetrics.heightPixels*.55f).toInt()))
        var returning=false
        sheet.action("返回许可说明",true) { returning=true;sheet.dismiss() }
        sheet.onPageDismiss { viewer.destroy();if(returning&&!isFinishing&&!isDestroyed)showLicenses() }
        sheet.showEmbedded(this,null,pageTag="third-party-notices-page")
    }
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,grantResults:IntArray) {
        super.onRequestPermissionsResult(requestCode,permissions,grantResults)
        if (requestCode == SAVINGS_NOTIFICATION_REQUEST) {
            savingsPermissionRequest?.let(::dispatchSavingsPermission)
            savingsPermissionRequest = null
            return
        }
        if (requestCode == CHECKUP_NOTIFICATION_REQUEST) {
            ledger.scope.launch { ledger.savingsReminders.reconcile() }
            refresh()
            if (ready && !isDestroyed) {
                webView.evaluateJavascript("window.LedgerAssetCfo&&window.LedgerAssetCfo.onNotificationPermissionChanged()", null)
            }
            return
        }
        refresh()
        if(permissionSetup.active)permissionSetup.resume()
    }
    companion object {
        const val OPEN_RECORD="net.ankio.ledger.OPEN_RECORD";const val IMAGE_REQUEST=10; const val EXPORT_REQUEST=11; const val RESTORE_REQUEST=12; const val DIAGNOSTICS_REQUEST=13;const val CSV_GENERAL_REQUEST=14;const val CSV_QIANJI_REQUEST=15;const val CSV_IMPORT_REQUEST=16;private const val WISH_PHOTO_REQUEST=17;private const val SCREENSHOT_REVIEW_REQUEST=18;private const val CATEGORY_ICON_PHOTO_REQUEST=19;private const val ASSET_IMAGE_REVIEW_REQUEST=20;private const val AUTO_BACKUP_TREE_REQUEST=21;private const val SAVINGS_NOTIFICATION_REQUEST=710;private const val CHECKUP_NOTIFICATION_REQUEST=711

        internal fun parseSafeHttpsDownloadUri(raw: String?): Uri? {
            val trimmed = raw?.trim().orEmpty()
            if (trimmed.length !in 9..300) return null
            if (trimmed.any(Char::isWhitespace)) return null
            if (!trimmed.startsWith("https://", ignoreCase = true)) return null
            val normalized = "https://" + trimmed.substring(8)
            val parsed = runCatching { Uri.parse(normalized) }.getOrNull() ?: return null
            if (parsed.scheme != "https" || parsed.host.isNullOrBlank()) return null
            return parsed
        }
    }
}
