package net.ankio.ledger.ui

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.provider.Settings
import android.util.LruCache
import android.view.Gravity
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.*
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.Toast
import android.window.OnBackInvokedDispatcher
import androidx.core.text.htmlEncode
import kotlinx.coroutines.*
import net.ankio.ledger.ocr.MerchantIconEncoding
import net.ankio.ledger.BuildConfig
import net.ankio.ledger.R
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.capture.ImageImportState
import net.ankio.ledger.capture.CaptureRuntime
import net.ankio.ledger.capture.ScreenCaptureService
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.data.*
import net.ankio.ledger.ledger
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.theme.NativePanelId
import net.ankio.ledger.ui.theme.PanelTone
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import kotlin.math.roundToInt

/** Web UI is served locally in debug and bundled in release; ledger operations always stay native. */
class MainActivity : Activity() {
    val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    lateinit var webView: WebView
        private set
    lateinit var pageHost: FrameLayout
        private set
    private var pendingWishPhoto: Pair<String,String>? = null
    private var pendingCoolingPhoto: Triple<String, String, Boolean>? = null
    private var pendingCategoryIconPhoto: Pair<String, String>? = null
    internal var pendingVoiceTarget: String? = null
    private var screenshotPickerBook: String? = null
    internal var modelPage: EmbeddedModelPage? = null
    internal var backupFileForm: BackupFileForm? = null
    private var updateCheckSheet: MintDialog? = null
    private var checkingAppUpdate = false
    private var pendingTrialExpiredNotice = false
    private var lastAutoBackupCheckMs = 0L
    internal val privacyLock by lazy { AppPrivacyLock(this) }
    private var pendingCsvExportScope: LedgerCsvExport.Scope = LedgerCsvExport.Scope.CURRENT
    private var pendingReimbursePackIds: LongArray? = null
    private var pendingReimburseAttachment: Triple<String, Long, String>? = null
    private var pendingSplitReceiptPick: Triple<String, Long, String>? = null
    private var debugLoadError: MintDialog? = null
    private var ready = false
    private var homeChrome = true
    private var topInsetDp = 0f
    private var holdingEntryViewport = false
    private var entryFaceHeight = -1
    private var pendingCaptureRepair=false
    private var pendingRecordId:Long?=null
    private var pendingOpenScreen:String?=null
    private var pendingCommandToken: String? = null
    private var pendingQuickText: String? = null
    private var pendingCoolingShare: String? = null
    private var pendingChannel: ChannelSettings.Channel? = null
    private var savingsPermissionRequest: Int? = null
    private val reconcileLock = Any()
    @Volatile private var reconcileSession: ReconcileSessionState? = null
    internal val permissionSetup by lazy { PermissionSetupController(this) }
    @Volatile private var savedPageState: String? = null
    @Volatile private var previewBytes: ByteArray? = null
    private val memoryThumbCache = object : LruCache<String, ByteArray>(6 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ByteArray): Int = value.size.coerceAtLeast(1)
    }

    private fun downsampleJpegThumbnail(cacheKey: String, raw: ByteArray, maxEdgePx: Int = 560): ByteArray {
        if (raw.size <= 90_000) return raw
        memoryThumbCache.get(cacheKey)?.let { return it }
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
            val width = bounds.outWidth
            val height = bounds.outHeight
            if (width <= 0 || height <= 0 || maxOf(width, height) <= maxEdgePx) return raw
            var sampleSize = 1
            while (maxOf(width / (sampleSize * 2), height / (sampleSize * 2)) >= maxEdgePx) {
                sampleSize *= 2
            }
            val decodeOpts = BitmapFactory.Options().apply {
                inSampleSize = sampleSize
                inPreferredConfig = Bitmap.Config.RGB_565
            }
            val bitmap = BitmapFactory.decodeByteArray(raw, 0, raw.size, decodeOpts) ?: return raw
            val compressed = try {
                ByteArrayOutputStream().use { out ->
                    if (bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)) out.toByteArray() else raw
                }
            } finally {
                bitmap.recycle()
            }
            val outBytes = if (compressed.size < raw.size) compressed else raw
            memoryThumbCache.put(cacheKey, outBytes)
            outBytes
        } catch (_: Exception) {
            raw
        }
    }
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
        pendingTrialExpiredNotice = AppAppearance.syncTrialWithEntitlement(
            this,
            runCatching { ledger.cloud.isVipActive() }.getOrDefault(false),
        )
        val appearance = AppAppearance.current(this)
        setTheme(appearance.windowStyle)
        super.onCreate(savedInstanceState)
        screenshotPickerBook = savedInstanceState?.getString("screenshotPickerBook")
        savedInstanceState?.getString("pendingCsvExportScope")?.let { raw ->
            pendingCsvExportScope = runCatching { LedgerCsvExport.Scope.fromKey(raw) }
                .getOrDefault(LedgerCsvExport.Scope.CURRENT)
        }
        pendingReimbursePackIds = savedInstanceState?.getLongArray("pendingReimbursePackIds")
        val attBook = savedInstanceState?.getString("pendingReimburseAttachmentBook")
        val attId = savedInstanceState?.getLong("pendingReimburseAttachmentId", 0L) ?: 0L
        val attReq = savedInstanceState?.getString("pendingReimburseAttachmentReq")
        if (!attBook.isNullOrBlank() && attId > 0L && !attReq.isNullOrBlank()) {
            pendingReimburseAttachment = Triple(attBook, attId, attReq)
        }
        pendingCaptureRepair=intent.action==net.ankio.ledger.capture.CaptureHealth.REPAIR
        pendingRecordId=savedInstanceState?.getLong("pendingRecordId",0)?.takeIf { it>0 }
            ?:intent.takeIf { it.action==OPEN_RECORD }?.getLongExtra("recordId",0)?.takeIf { it>0 }
        pendingOpenScreen = savedInstanceState?.getString("pendingOpenScreen")
            ?: intent.getStringExtra(SavingsReminders.OPEN_SCREEN)?.takeIf { it.isNotBlank() }
        pendingCommandToken = savedInstanceState?.getString("pendingCommandToken")?.takeIf { it.isNotBlank() }
        pendingQuickText = savedInstanceState?.getString("pendingQuickText")?.takeIf { it.isNotBlank() }
        pendingCoolingShare = savedInstanceState?.getString("pendingCoolingShare")?.takeIf { it.isNotBlank() }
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
                    if (uri?.path == "/ops-community-qr.img" &&
                        ((uri.scheme == "https" && uri.host == "appassets.androidplatform.net") || isDebugResource(uri))) {
                        return try {
                            val remote = ledger.cloud.communityQrAsset()
                            if (remote != null) {
                                WebResourceResponse(
                                    remote.second, null, 200, "OK",
                                    mapOf("Cache-Control" to "no-store"),
                                    ByteArrayInputStream(remote.first),
                                )
                            } else {
                                missing()
                            }
                        } catch (_: Exception) { missing() }
                    }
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
                            val key = match.groupValues[1]
                            val full = uri.getQueryParameter("full") == "1"
                            val raw = ledger.cloud.wishPhoto(ledger.store.databaseName, key, thumb = !full)
                            val bytes = if (full) raw else downsampleJpegThumbnail("wish:${ledger.store.databaseName}:$key", raw)
                            val headers = if (full) mapOf("Cache-Control" to "no-store") else mapOf("Cache-Control" to "private, max-age=60")
                            WebResourceResponse("image/jpeg", null, 200, "OK", headers, ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/cooling-photo/") == true) {
                            val match = Regex("^/cooling-photo/([a-f0-9]{64}\\.jpg)$").matchEntire(uri.path!!) ?: return missing()
                            val bytes = ledger.coolingPhotos.read(ledger.store.databaseName, match.groupValues[1]) ?: return missing()
                            WebResourceResponse("image/jpeg", null, 200, "OK", mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/reimburse-invoice/") == true) {
                            val match = Regex("^/reimburse-invoice/([a-f0-9]{64}\\.jpg)$").matchEntire(uri.path!!) ?: return missing()
                            val bytes = ledger.reimburseInvoices.read(ledger.store.databaseName, match.groupValues[1]) ?: return missing()
                            WebResourceResponse("image/jpeg", null, 200, "OK", mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(bytes))
                        } else if (uri.path?.startsWith("/category-icon/") == true) {
                            if (!AppAppearance.current(this@MainActivity).isExtended) return missing()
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
                            val raw = ledger.store.screenshot(id) ?: return missing()
                            val isThumb = uri.getQueryParameter("thumb") == "1"
                            val bytes = if (isThumb) downsampleJpegThumbnail("rec:$id:${ledger.store.databaseName}", raw) else raw
                            val headers = if (isThumb) mapOf("Cache-Control" to "private, max-age=60") else mapOf("Cache-Control" to "no-store")
                            WebResourceResponse("image/jpeg", null, 200, "OK", headers, ByteArrayInputStream(bytes))
                        } else {
                            val path = uri.path?.removePrefix("/") ?: return missing()
                            if (path.contains("..") || !path.startsWith("web/") || path == "web/asset-seal.manifest") return missing()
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
                            val isPackPreview = path.startsWith("web/themes/") && path.contains("/previews/") && path.endsWith(".webp")
                            val verified = (if (isPackPreview) net.ankio.ledger.ui.theme.ThemePackManager.openVerifiedPackAsset(this@MainActivity, path) else null)
                                ?: net.ankio.ledger.security.SecurityGuard.openVerifiedWebAsset(this@MainActivity, path)
                                ?: net.ankio.ledger.ui.theme.ThemePackManager.openVerifiedPackAsset(this@MainActivity, path)
                                ?: return missing()
                            WebResourceResponse(mime, if (mime.startsWith("text/") || mime.contains("javascript")) "UTF-8" else null, ByteArrayInputStream(verified))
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
                    dispatchIncomingPayloads()
                    if (pendingTrialExpiredNotice) {
                        pendingTrialExpiredNotice = false
                        dispatch(
                            "message",
                            JSONObject.quote("3 天新人主题试穿已到期，已恢复默认奶油蜜桃软糖主题，开通 VIP 可解锁全部 107 款"),
                        )
                    }
                }
            }
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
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
            handleIncomingDeepLink(intent)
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
    internal fun usesScreenshotReview() = AppAppearance.current(this).isExtended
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
    internal fun requestLiveFxRates(requestId: String, force: Boolean) {
        uiScope.launch {
            val result = try {
                withContext(Dispatchers.IO) { ledger.liveMarket.refreshRates(force = force) }
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                ledger.liveMarket.snapshotJson()
                    .put("ok", false)
                    .put("error", failure.message ?: "实时行情拉取失败，已使用本地参考汇率")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) {
                webView.evaluateJavascript("window.LedgerLiveFx&&window.LedgerLiveFx.onRates($result)", null)
            }
        }
    }
    internal fun requestCryptoValuation(requestId: String, payloadJson: String) {
        uiScope.launch {
            val result = try {
                withContext(Dispatchers.IO) {
                    val input = JSONObject(payloadJson)
                    if (input.optBoolean("useBound", false)) {
                        ledger.cryptoPortfolio.syncBoundAccount(input.optString("accountUid", ""))
                    } else {
                        ledger.cryptoPortfolio.queryValuation(input)
                    }
                }
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                JSONObject()
                    .put("ok", false)
                    .put("error", failure.message ?: "持仓同步失败，请检查地址或网络连接")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) {
                webView.evaluateJavascript("window.LedgerLiveFx&&window.LedgerLiveFx.onPortfolio($result)", null)
            }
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
                val created = ledger.cloud.createSupportTicket(category, subject, body, diagnostics)
                    .put("ok", true)
                    .put("action", "create")
                val unlocked = MilestoneVaultStore.unlockCoCreator(ledger.store, "提交有效产品反馈")
                if (unlocked != null) {
                    created.put("newlyUnlockedMilestone", MilestoneVaultStore.toJson(unlocked))
                    ledger.cloud.schedule()
                    ledger.localChanged()
                }
                created
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "create").put("error", failure.message ?: "提交反馈失败，请稍后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerSupport&&window.LedgerSupport.onResult($result)", null)
        }
    }
    internal fun listFeaturePolls(requestId: String) {
        uiScope.launch {
            val result = try {
                ledger.cloud.listFeaturePolls()
                    .put("ok", true)
                    .put("action", "list")
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "list")
                    .put("error", failure.message ?: "无法加载共创议题")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) {
                webView.evaluateJavascript("window.LedgerSupport&&window.LedgerSupport.onPollResult($result)", null)
            }
        }
    }
    internal fun toggleFeaturePollVote(requestId: String, pollId: String, vote: Boolean?) {
        uiScope.launch {
            val result = try {
                ledger.cloud.toggleFeaturePollVote(pollId, vote)
                    .put("ok", true)
                    .put("action", "vote")
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "vote")
                    .put("error", failure.message ?: "投票操作失败，请稍后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) {
                webView.evaluateJavascript("window.LedgerSupport&&window.LedgerSupport.onPollResult($result)", null)
            }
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
                    "setAaLock" -> ledger.cloud.setSharedBookAaLock(
                        input.getString("bookUid"),
                        input.optBoolean("locked", false),
                    )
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
    internal fun downloadThemePack(requestId: String, themeId: String) {
        uiScope.launch {
            val result = try {
                net.ankio.ledger.ui.theme.ThemePackManager.ensureDownloaded(this@MainActivity, themeId) { pct ->
                    uiScope.launch {
                        if (ready && !isDestroyed) {
                            val prog = JSONObject()
                                .put("requestId", requestId)
                                .put("themeId", themeId)
                                .put("progress", pct)
                            webView.evaluateJavascript("window.LedgerThemePacks&&window.LedgerThemePacks.onProgress($prog)", null)
                        }
                    }
                }
                JSONObject().put("ok", true).put("themeId", themeId)
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                JSONObject()
                    .put("ok", false)
                    .put("themeId", themeId)
                    .put("error", failure.message ?: "主题资源包下载失败，请检查网络后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) {
                webView.evaluateJavascript("window.LedgerThemePacks&&window.LedgerThemePacks.onResult($result)", null)
            }
        }
    }
    internal fun sendEmailAuthCode(requestId: String, email: String, purpose: String) {
        uiScope.launch {
            val result = try {
                ledger.cloud.sendEmailVerificationCode(email, purpose)
                    .put("ok", true).put("purpose", purpose)
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("purpose", purpose).put("error", failure.message ?: "验证码发送失败，请稍后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) webView.evaluateJavascript("window.LedgerEmailAuth&&window.LedgerEmailAuth.onCodeResult($result)", null)
        }
    }
    internal fun deleteCloudAccount(requestId: String, password: String) {
        uiScope.launch {
            val result = try {
                ledger.cloud.deleteCloudAccount(password)
                    .put("ok", true)
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                JSONObject()
                    .put("ok", false)
                    .put("error", failure.message ?: "注销失败，请核对密码或稍后重试")
            }
            result.put("requestId", requestId)
            if (ready && !isDestroyed) {
                webView.evaluateJavascript("window.AccountProfile&&window.AccountProfile.onDeleteAccountResult($result)", null)
            }
        }
    }
    internal fun resetPasswordWithEmailCode(requestId: String, email: String, code: String, newPassword: String) {
        uiScope.launch {
            val result = try {
                ledger.cloud.resetPasswordWithEmailCode(email, code, newPassword)
                    .put("ok", true).put("action", "reset")
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (failure: Exception) {
                JSONObject().put("ok", false).put("action", "reset").put("error", failure.message ?: "重设密码失败，请核对后重试")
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
        backupFileForm?.let { it.back(); return }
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
        if (!net.ankio.ledger.security.SecurityGuard.verifyRuntime(this)) return
        if (AppAppearance.syncTrialWithEntitlement(this, runCatching { ledger.cloud.isVipActive() }.getOrDefault(false))) {
            pendingTrialExpiredNotice = true
            reloadAppearance(savedPageState ?: JSONObject().put("page", "home").toString())
            return
        }
        privacyLock.onResume()
        ledger.cloud.schedule()
        ledger.cloud.observeForeground(true)
        ledger.scope.launch(Dispatchers.IO) { ledger.cloud.maybeRefreshOpsConfigSilently() }
        ledger.scope.launch(Dispatchers.IO) {
            val fresh = runCatching { ledger.liveMarket.refreshRates(force = false) }.getOrNull()
            if (fresh != null) {
                runOnUiThread {
                    if (ready && !isDestroyed && ::webView.isInitialized) {
                        webView.evaluateJavascript("window.LedgerLiveFx&&window.LedgerLiveFx.onRates($fresh)", null)
                    }
                }
            }
        }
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
        handleIncomingDeepLink(intent)
        handleIncomingShareIntent(intent)
    }
    private fun dispatchIncomingPayloads() {
        if (!ready || isDestroyed) return
        pendingCommandToken?.let { token ->
            pendingCommandToken = null
            dispatch("incomingCommandToken", JSONObject.quote(token))
        }
        pendingQuickText?.let { text ->
            pendingQuickText = null
            dispatch("incomingQuickText", JSONObject.quote(text))
        }
        pendingCoolingShare?.let { shareJson ->
            pendingCoolingShare = null
            dispatch("incomingCoolingShare", shareJson)
        }
    }
    private fun openPendingScreen() {
        if (!ready) return
        val screen = pendingOpenScreen ?: return
        pendingOpenScreen = null
        intent.removeExtra(SavingsReminders.OPEN_SCREEN)
        refresh()
        if (screen == net.ankio.ledger.ui.widget.WidgetSharedSupport.SCREEN_QUICK_VOICE) {
            if (OfflineSpeechHelper.isAvailable(this)) {
                dispatch("openScreen", JSONObject.quote(net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.SCREEN_HOME))
                OfflineSpeechHelper.startVoiceEntry(this, "smart")
            } else {
                dispatch("openScreen", JSONObject.quote(net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.SCREEN_QUICK_MANUAL))
            }
            return
        }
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
        pendingCommandToken?.let { outState.putString("pendingCommandToken", it) }
        pendingQuickText?.let { outState.putString("pendingQuickText", it) }
        pendingCoolingShare?.let { outState.putString("pendingCoolingShare", it) }
        savedPageState?.let { outState.putString("pageState", it) }
        pendingChannel?.let { outState.putString("pendingChannel", it.key) }
        screenshotPickerBook?.let { outState.putString("screenshotPickerBook", it) }
        outState.putString("pendingCsvExportScope", pendingCsvExportScope.key)
        pendingReimbursePackIds?.let { outState.putLongArray("pendingReimbursePackIds", it) }
        pendingReimburseAttachment?.let { (book, id, req) ->
            outState.putString("pendingReimburseAttachmentBook", book)
            outState.putLong("pendingReimburseAttachmentId", id)
            outState.putString("pendingReimburseAttachmentReq", req)
        }
        permissionSetup.saveState()?.let { outState.putString("permissionSetup",it.toString()) }
        super.onSaveInstanceState(outState)
    }
    override fun onDestroy() {
        debugLoadError?.dialog?.setOnDismissListener(null)
        debugLoadError?.dismiss()
        debugLoadError=null
        updateCheckSheet?.dismiss();updateCheckSheet=null
        backupFileForm?.dismiss();backupFileForm=null
        clearReconcileSession()
        modelPage?.dismiss(false); uiScope.cancel(); webView.removeJavascriptInterface("LedgerNative"); webView.destroy(); super.onDestroy()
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
    internal fun pickCoolingPhoto(book: String, requestId: String, recognize: Boolean) {
        pendingCoolingPhoto = Triple(book, requestId, recognize)
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
        }, COOLING_PHOTO_REQUEST)
    }
    internal fun pickCategoryIconPhoto(book: String, requestId: String) {
        pendingCategoryIconPhoto = book to requestId
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
        }, CATEGORY_ICON_PHOTO_REQUEST)
    }
    internal fun pickReimbursementScreenshot(book: String, recordId: Long, requestId: String) {
        pendingReimburseAttachment = Triple(book, recordId, requestId)
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
        }, REIMBURSE_SCREENSHOT_REQUEST)
    }
    internal fun pickReimbursementInvoice(book: String, recordId: Long, requestId: String) {
        pendingReimburseAttachment = Triple(book, recordId, requestId)
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/pdf", "image/*"))
            addCategory(Intent.CATEGORY_OPENABLE)
        }, REIMBURSE_INVOICE_REQUEST)
    }
    internal fun pickSplitReceiptImages(book: String, recordId: Long, requestId: String) {
        pendingSplitReceiptPick = Triple(book, recordId, requestId)
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            type = "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }, SPLIT_RECEIPT_IMAGES_REQUEST)
    }
    internal fun recognizeExistingSplitScreenshot(book: String, recordId: Long, requestId: String) {
        runSplitReceiptRecognition(
            book = book,
            recordId = recordId,
            requestId = requestId,
            source = "record",
            imageCount = 1,
            truncatedNotice = null,
        ) { stillAllowed ->
            val bytes = ledger.store.screenshot(recordId)
                ?: ledger.store.captureHistory(recordId).lastOrNull { it.hasScreenshot }?.let {
                    ledger.store.historyScreenshot(recordId, it.sequence)
                }
                ?: throw net.ankio.ledger.ocr.RecognitionException("当前账单暂无关联截图，请从相册选择小票或订单截图")
            net.ankio.ledger.ocr.LocalRecognitionClient(this@MainActivity)
                .recognizeReceiptBytes(listOf(bytes), stillAllowed)
        }
    }
    private fun dispatchSplitOcrResult(payload: JSONObject) {
        val encoded = JSONObject.quote(payload.toString())
        runOnUiThread {
            if (ready && !isFinishing && !isDestroyed) {
                runCatching {
                    webView.evaluateJavascript(
                        "window.PersonalFinanceSuite&&window.PersonalFinanceSuite.onSplitOcrResult(JSON.parse($encoded))",
                        null,
                    )
                }
            }
        }
    }
    private fun runSplitReceiptRecognition(
        book: String,
        recordId: Long,
        requestId: String,
        source: String,
        imageCount: Int,
        truncatedNotice: String?,
        recognizeBlock: suspend (() -> Boolean) -> List<net.ankio.ledger.core.ReceiptPageLines>,
    ) {
        val recognitionGeneration = ledger.recognitionSession.generation
        uiScope.launch {
            dispatchSplitOcrResult(
                JSONObject()
                    .put("requestId", requestId)
                    .put("recordId", recordId)
                    .put("source", source)
                    .put("imageCount", imageCount)
                    .put("recognizing", true),
            )
            val result = try {
                val payload = withContext(Dispatchers.IO) {
                    check(ledger.store.databaseName == book) { "账本已切换，请重试" }
                    val record = PersonalFinanceStore.validateSplittableRecord(ledger.store, recordId)
                    val pages = recognizeBlock {
                        ledger.store.databaseName == book && ledger.recognitionSession.generation == recognitionGeneration
                    }
                    check(ledger.store.databaseName == book) { "账本已切换，请重试" }
                    val cats = PersonalFinanceStore.availableSplitCategories(
                        ledger.store,
                        record.bill.direction ?: net.ankio.ledger.core.Direction.EXPENSE,
                    )
                    PersonalFinanceStore.buildReceiptOcrJson(record, pages, cats)
                }
                payload
                    .put("requestId", requestId)
                    .put("recordId", recordId)
                    .put("source", source)
                    .put("recognizing", false)
                if (!truncatedNotice.isNullOrBlank()) {
                    payload.put("notice", truncatedNotice)
                }
                payload
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: net.ankio.ledger.ocr.RecognitionException) {
                JSONObject()
                    .put("ok", false)
                    .put("requestId", requestId)
                    .put("recordId", recordId)
                    .put("source", source)
                    .put("recognizing", false)
                    .put("error", error.userMessage)
            } catch (error: Exception) {
                JSONObject()
                    .put("ok", false)
                    .put("requestId", requestId)
                    .put("recordId", recordId)
                    .put("source", source)
                    .put("recognizing", false)
                    .put("error", error.message ?: "本地小票识别失败，请换一张清晰截图重试")
            }
            dispatchSplitOcrResult(result)
        }
    }
    fun exportBackup() {
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            type="application/zip"; addCategory(Intent.CATEGORY_OPENABLE); putExtra(Intent.EXTRA_TITLE,"77记账完整备份-${java.time.LocalDate.now()}.zip")
        }, EXPORT_REQUEST)
    }
    fun exportReimbursementPack(ids: List<Long>? = null) {
        pendingReimbursePackIds = ids?.toLongArray()
        privacyLock.markTransientSystemPicker()
        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            type = "application/zip"
            addCategory(Intent.CATEGORY_OPENABLE)
            putExtra(Intent.EXTRA_TITLE, "77记账报销凭证包-${java.time.LocalDate.now()}.zip")
        }, REIMBURSE_PACK_EXPORT_REQUEST)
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
                "application/zip",
                "application/x-zip-compressed",
                "multipart/x-zip",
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
        val sheet=BackupFileForm(this,"导入账单预览",preview.format)
        val skipText=buildList {
            add("重复 ${preview.duplicates} 笔")
            if(preview.skippedNeutral>0)add("不计收支/退款跳过 ${preview.skippedNeutral} 笔")
            add("无效 ${preview.errors.size} 笔")
        }.joinToString(" · ")
        if(sheet.isThemeTwo) {
            sheet.card(PanelTone.PEACH) {
                addView(sheet.text("共 ${preview.total} 笔 · 可导入 ${preview.ready} 笔",18,sheet.ink,true))
                addView(sheet.text(skipText,13,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
            }
            if(preview.samples.isNotEmpty()) {
                sheet.label("账单样例")
                sheet.card(PanelTone.WELL) {
                    preview.samples.forEachIndexed { idx, record ->
                        addView(sheet.text("${java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.ROOT).format(java.util.Date(record.bill.occurredAt))}  ${record.bill.merchant.take(20)}  ${if(record.bill.direction==net.ankio.ledger.core.Direction.INCOME)"收入" else "支出"} ¥${net.ankio.ledger.core.Money.format(record.bill.amountCents!!)}",13,sheet.ink).apply {
                            if(idx>0)setPadding(0,sheet.dp(6),0,0)
                        })
                    }
                }
            }
            if(preview.errors.isNotEmpty()) {
                sheet.label("以下无效行将跳过")
                sheet.card(PanelTone.DANGER) {
                    preview.errors.take(4).forEachIndexed { idx, err ->
                        addView(sheet.text("第 ${err.row} 行：${err.message}",13,0xFFCC3833.toInt()).apply {
                            if(idx>0)setPadding(0,sheet.dp(4),0,0)
                        })
                    }
                    if(preview.errors.size>4)addView(sheet.text("另有 ${preview.errors.size-4} 行无效",12,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
                }
            }
            sheet.content.addView(sheet.text("支持微信/支付宝官方账单、77记账通用 CSV、钱迹 V10、一木/鲨鱼/随手记及自定义列映射；重复账单自动跳过，已有账单不覆盖。资产余额保持独立。",12,sheet.muted).apply { setPadding(0,sheet.dp(12),0,0) })
        } else {
            sheet.content.addView(sheet.text("共 ${preview.total} 笔 · 可导入 ${preview.ready} 笔",20,sheet.ink,true))
            sheet.content.addView(sheet.text(skipText,14,sheet.muted).apply { setPadding(0,sheet.dp(8),0,sheet.dp(8)) })
            for(record in preview.samples)sheet.content.addView(sheet.text("${java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.ROOT).format(java.util.Date(record.bill.occurredAt))}  ${record.bill.merchant.take(20)}  ${if(record.bill.direction==net.ankio.ledger.core.Direction.INCOME)"收入" else "支出"} ¥${net.ankio.ledger.core.Money.format(record.bill.amountCents!!)}",13,sheet.ink))
            if(preview.errors.isNotEmpty()) {
                sheet.label("以下无效行将跳过")
                preview.errors.take(4).forEach { sheet.content.addView(sheet.text("第 ${it.row} 行：${it.message}",13,sheet.muted)) }
                if(preview.errors.size>4)sheet.content.addView(sheet.text("另有 ${preview.errors.size-4} 行无效",13,sheet.muted))
            }
            sheet.content.addView(sheet.text("支持微信/支付宝官方账单、77记账通用 CSV、钱迹 V10、一木/鲨鱼/随手记及自定义列映射；重复账单自动跳过，已有账单不覆盖。资产余额保持独立。",12,sheet.muted).apply { setPadding(0,sheet.dp(16),0,0) })
        }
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
    internal class ReconcileSessionState(
        val token: String,
        val storeDatabaseName: String,
        val fileName: String,
        var encryptedBytes: ByteArray? = null,
        var entryHint: String? = null,
        var bundle: OfficialStatementImport.StatementBundle? = null,
        var plan: StatementReconciler.ReconciliationPlan? = null,
        var unmapped: CompetitorStatementImport.UnmappedTable? = null,
    ) {
        fun wipeEncryptedBytes() {
            encryptedBytes?.fill(0)
            encryptedBytes = null
        }

        fun clear() {
            wipeEncryptedBytes()
            bundle = null
            plan = null
            unmapped = null
        }
    }

    internal fun clearReconcileSession() {
        synchronized(reconcileLock) {
            reconcileSession?.clear()
            reconcileSession = null
        }
    }

    internal fun cancelStatementReconciliation(token: String) {
        synchronized(reconcileLock) {
            if (token.isEmpty() || reconcileSession?.token == token) {
                reconcileSession?.clear()
                reconcileSession = null
            }
        }
    }

    private fun queryDisplayName(uri: Uri): String? = runCatching {
        contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        }
    }.getOrNull()

    private fun buildReconcilePasswordPayload(session: ReconcileSessionState, errorMessage: String? = null): JSONObject =
        JSONObject()
            .put("ok", true)
            .put("stage", "password")
            .put("token", session.token)
            .put("fileName", session.fileName)
            .put("entryHint", session.entryHint ?: JSONObject.NULL)
            .put("error", errorMessage ?: JSONObject.NULL)

    private fun buildReconcileColumnMapPayload(session: ReconcileSessionState, errorMessage: String? = null): JSONObject {
        val unmapped = requireNotNull(session.unmapped)
        val store = ledger.store
        val booksArr = org.json.JSONArray().apply {
            put(JSONObject().put("uid", "").put("name", LedgerBook.DEFAULT_NAME).put("icon", LedgerBook.DEFAULT_ICON))
            store.books().forEach { b ->
                put(JSONObject().put("uid", b.uid).put("name", b.name).put("icon", b.icon))
            }
        }
        val headersArr = org.json.JSONArray().apply {
            unmapped.headers.forEach(::put)
        }
        val samplesArr = org.json.JSONArray().apply {
            unmapped.sampleRows.take(4).forEach { row ->
                put(org.json.JSONArray().apply { row.forEach(::put) })
            }
        }
        val dataRowCount = unmapped.rows.drop(unmapped.headerRowIndex + 1).count { r -> r.any { it.isNotBlank() } }
        val sug = unmapped.suggested
        val suggestedJson = JSONObject()
            .put("headerRowIndex", sug.headerRowIndex)
            .put("timeCol", sug.timeCol)
            .put("amountCol", sug.amountCol)
            .put("directionMode", sug.directionMode.key)
            .put("directionCol", sug.directionCol)
            .put("categoryCol", sug.categoryCol)
            .put("subCategoryCol", sug.subCategoryCol)
            .put("merchantCol", sug.merchantCol)
            .put("noteCol", sug.noteCol)
            .put("tagCol", sug.tagCol)
        return JSONObject()
            .put("ok", true)
            .put("stage", "column_map")
            .put("token", session.token)
            .put("fileName", session.fileName)
            .put("headerRowIndex", unmapped.headerRowIndex)
            .put("totalRows", dataRowCount)
            .put("headers", headersArr)
            .put("sampleRows", samplesArr)
            .put("suggested", suggestedJson)
            .put("defaultBookUid", store.activeBookUid() ?: "")
            .put("books", booksArr)
            .put("error", errorMessage ?: JSONObject.NULL)
    }

    internal fun readStatementUnlockClipboard(token: String): JSONObject {
        val session = reconcileSession
        if (session == null || session.token != token || session.encryptedBytes == null) {
            return JSONObject().put("ok", false).put("error", "当前无需读取剪贴板")
        }
        val cm = getSystemService(android.content.ClipboardManager::class.java)
        val rawText = cm?.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString().orEmpty().trim()
        if (rawText.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "剪贴板为空，请先复制解压密码")
        }
        val digits6 = Regex("(?<!\\d)(\\d{6})(?!\\d)").find(rawText)?.groupValues?.get(1).orEmpty()
        val firstLine = rawText.lineSequence().firstOrNull()?.trim()?.take(128).orEmpty()
        return JSONObject()
            .put("ok", true)
            .put("digits6", digits6)
            .put("text", firstLine)
    }

    private fun buildReconcileDiffPayload(session: ReconcileSessionState): JSONObject {
        val plan = requireNotNull(session.plan)
        val store = ledger.store
        val booksArr = org.json.JSONArray().apply {
            put(JSONObject().put("uid", "").put("name", LedgerBook.DEFAULT_NAME).put("icon", LedgerBook.DEFAULT_ICON))
            store.books().forEach { b ->
                put(JSONObject().put("uid", b.uid).put("name", b.name).put("icon", b.icon))
            }
        }
        val customCats = store.customCategories()
        val expenseCatsArr = org.json.JSONArray().apply {
            store.wechatExpenseCategories().forEach(::put)
        }
        val incomeCatsArr = org.json.JSONArray().apply {
            (StatementReconciler.builtInIncomeCategories +
                customCats.filter { it.direction == net.ankio.ledger.core.Direction.INCOME }.map { it.name })
                .distinct()
                .forEach(::put)
        }
        val expSubMap = store.subcategoriesMap(net.ankio.ledger.core.Direction.EXPENSE)
        val incSubMap = store.subcategoriesMap(net.ankio.ledger.core.Direction.INCOME)
        fun toSubJson(map: Map<String, List<String>>) = JSONObject().apply {
            for ((parent, subs) in map) {
                if (subs.isNotEmpty()) {
                    put(parent, org.json.JSONArray().apply { subs.forEach(::put) })
                }
            }
        }
        val subcategoriesJson = JSONObject().apply {
            for ((parent, subs) in (incSubMap + expSubMap)) {
                if (subs.isNotEmpty()) {
                    put(parent, org.json.JSONArray().apply { subs.forEach(::put) })
                }
            }
        }
        val subcategoriesByDirectionJson = JSONObject()
            .put("EXPENSE", toSubJson(expSubMap))
            .put("INCOME", toSubJson(incSubMap))
        val alignedLimit = 80
        val alignedArr = org.json.JSONArray().apply {
            plan.aligned.take(alignedLimit).forEach { a ->
                put(
                    JSONObject()
                        .put("uid", a.uid)
                        .put("direction", a.direction.name)
                        .put("merchant", a.merchant)
                        .put("amountCents", a.amountCents)
                        .put("occurredAt", a.occurredAt)
                        .put("officialTxId", a.officialTxId ?: JSONObject.NULL)
                        .put("localRecordId", a.localRecordId)
                        .put("localMerchant", a.localMerchant)
                        .put("localCategory", a.localCategory)
                        .put("localBookName", a.localBookName)
                        .put("localOccurredAt", a.localOccurredAt)
                        .put("localSourceLabel", a.localSourceLabel)
                        .put("matchReason", a.matchReason),
                )
            }
        }
        val missingArr = org.json.JSONArray().apply {
            plan.missing.forEach { m ->
                val suspectedJson = m.suspectedLocal?.let { s ->
                    JSONObject()
                        .put("localRecordId", s.localRecordId)
                        .put("localMerchant", s.localMerchant)
                        .put("localCategory", s.localCategory)
                        .put("localNote", s.localNote)
                        .put("localAmountCents", s.localAmountCents)
                        .put("localOccurredAt", s.localOccurredAt)
                        .put("localBookName", s.localBookName)
                        .put("localSourceLabel", s.localSourceLabel)
                        .put("isReviewDraft", s.isReviewDraft)
                        .put("canBindTxId", s.canBindTxId)
                        .put("deltaMinutes", s.deltaMinutes)
                } ?: JSONObject.NULL
                put(
                    JSONObject()
                        .put("itemUid", m.itemUid)
                        .put("direction", (m.record.bill.direction ?: net.ankio.ledger.core.Direction.EXPENSE).name)
                        .put("merchant", m.record.bill.merchant)
                        .put("product", m.product)
                        .put("note", m.record.note)
                        .put("originalCents", m.originalCents)
                        .put("refundedCents", m.refundedCents)
                        .put("netCents", m.netCents)
                        .put("occurredAt", m.record.bill.occurredAt)
                        .put("timeExplicit", m.record.bill.timeExplicit)
                        .put("txId", m.txId ?: JSONObject.NULL)
                        .put("suggestedCategory", m.suggestedCategory)
                        .put("subCategory", m.record.subCategory)
                        .put("canRememberMerchant", store.isRememberableMerchant(m.record.bill.merchant))
                        .put("ruleTargetBookUid", m.ruleTargetBookUid ?: JSONObject.NULL)
                        .put("ruleTargetBookName", m.ruleTargetBookName ?: JSONObject.NULL)
                        .put("autoTag", m.autoTag)
                        .put("autoReimburse", m.autoReimburse)
                        .put("defaultChecked", m.defaultChecked)
                        .put("suspectedLocal", suspectedJson),
                )
            }
        }
        val refundsArr = org.json.JSONArray().apply {
            plan.refunds.forEach { r ->
                put(
                    JSONObject()
                        .put("localRecordId", r.localRecordId)
                        .put("provider", r.provider)
                        .put("merchant", r.merchant)
                        .put("localCategory", r.localCategory)
                        .put("localNote", r.localNote)
                        .put("localBookName", r.localBookName)
                        .put("localOccurredAt", r.localOccurredAt)
                        .put("hasScreenshot", r.hasScreenshot)
                        .put("originalCents", r.originalCents)
                        .put("previousRefundedCents", r.previousRefundedCents)
                        .put("newRefundedCents", r.newRefundedCents)
                        .put("newNetCents", r.newNetCents)
                        .put("isFullRefund", r.isFullRefund)
                        .put("isCrossPeriod", r.isCrossPeriod)
                        .put("refundOccurredAt", r.refundOccurredAt)
                        .put("officialTxId", r.officialTxId ?: JSONObject.NULL)
                        .put("evidenceSummary", r.evidenceSummary)
                        .put("defaultChecked", r.defaultChecked),
                )
            }
        }
        val errorSamplesArr = org.json.JSONArray().apply {
            plan.errors.take(3).forEach { err ->
                put("第 ${err.row} 行：${err.message}")
            }
        }
        return JSONObject()
            .put("ok", true)
            .put("stage", "diff")
            .put("token", session.token)
            .put("fileName", session.fileName)
            .put("provider", plan.provider)
            .put("format", plan.format)
            .put("totalRows", plan.totalRows)
            .put("skippedNeutral", plan.skippedNeutral)
            .put("skippedUnrecordedFullRefunds", plan.skippedUnrecordedFullRefunds)
            .put("errorCount", plan.errors.size)
            .put("errorSamples", errorSamplesArr)
            .put("minOccurredAt", plan.minOccurredAt ?: JSONObject.NULL)
            .put("maxOccurredAt", plan.maxOccurredAt ?: JSONObject.NULL)
            .put("defaultBookUid", plan.defaultBookUid ?: "")
            .put("books", booksArr)
            .put("expenseCategories", expenseCatsArr)
            .put("incomeCategories", incomeCatsArr)
            .put("subcategories", subcategoriesJson)
            .put("subcategoriesByDirection", subcategoriesByDirectionJson)
            .put("alignedTotal", plan.aligned.size)
            .put("alignedOverflow", (plan.aligned.size - alignedLimit).coerceAtLeast(0))
            .put("aligned", alignedArr)
            .put("missing", missingArr)
            .put("refunds", refundsArr)
    }

    internal fun unlockStatementArchive(token: String, password: String) {
        val session = reconcileSession
        if (session == null || session.token != token || session.storeDatabaseName != ledger.store.databaseName) {
            clearReconcileSession()
            dispatch(
                "statementReconcile",
                JSONObject().put("ok", false).put("stage", "expired").put("error", "对账会话已失效，请重新选择账单文件").toString(),
            )
            return
        }
        val rawBytes = session.encryptedBytes
        if (rawBytes == null) {
            dispatch("statementReconcile", buildReconcileDiffPayload(session).toString())
            return
        }
        uiScope.launch {
            dispatch("fileOperation", JSONObject.quote("正在内存中解密账单"))
            try {
                val pwdChars = password.toCharArray()
                val outcome = try {
                    withContext(Dispatchers.IO) {
                        ensureActive()
                        val store = ledger.store
                        when (val unlock = OfficialArchiveExtractor.unlock(rawBytes, pwdChars)) {
                            is OfficialArchiveExtractor.UnlockResult.WrongPassword -> unlock
                            is OfficialArchiveExtractor.UnlockResult.Invalid -> unlock
                            is OfficialArchiveExtractor.UnlockResult.Success -> {
                                val resolved = LedgerCsvImport.resolveExtractedEntries(
                                    unlock.entries,
                                    store.customCategories(),
                                    store.merchantCategoryMap(),
                                )
                                when (resolved) {
                                    is LedgerCsvImport.ArchiveImportOutcome.OfficialStatement -> {
                                        val plan = store.buildReconciliationPlan(resolved.bundle, store.activeBookUid())
                                        Triple(resolved.bundle, plan, null)
                                    }
                                    is LedgerCsvImport.ArchiveImportOutcome.LegacyImport -> {
                                        val preview = (resolved.result as? LedgerCsvImport.InteractiveReadResult.Ready)?.let {
                                            LedgerCsvImport.preview(store, it.document)
                                        }
                                        Triple(null, null, resolved.result to preview)
                                    }
                                    is LedgerCsvImport.ArchiveImportOutcome.EncryptedZip ->
                                        throw IllegalArgumentException("暂不支持嵌套加密压缩包")
                                }
                            }
                        }
                    }
                } finally {
                    pwdChars.fill('\u0000')
                }

                when (outcome) {
                    is OfficialArchiveExtractor.UnlockResult.WrongPassword -> {
                        dispatch("statementReconcile", buildReconcilePasswordPayload(session, outcome.message).toString())
                    }
                    is OfficialArchiveExtractor.UnlockResult.Invalid -> {
                        dispatch("statementReconcile", buildReconcilePasswordPayload(session, outcome.message).toString())
                    }
                    is Triple<*, *, *> -> {
                        @Suppress("UNCHECKED_CAST")
                        val bundle = outcome.first as? OfficialStatementImport.StatementBundle
                        val plan = outcome.second as? StatementReconciler.ReconciliationPlan
                        @Suppress("UNCHECKED_CAST")
                        val legacy = outcome.third as? Pair<LedgerCsvImport.InteractiveReadResult, LedgerCsvImport.Preview?>
                        if (bundle != null && plan != null) {
                            val active = synchronized(reconcileLock) {
                                if (reconcileSession !== session) return@synchronized false
                                session.wipeEncryptedBytes()
                                session.bundle = bundle
                                session.plan = plan
                                true
                            }
                            if (active) dispatch("statementReconcile", buildReconcileDiffPayload(session).toString())
                        } else if (legacy != null) {
                            val useThemeTwoWeb = AppAppearance.current(this@MainActivity).isExtended
                            if (useThemeTwoWeb) {
                                when (val res = legacy.first) {
                                    is LedgerCsvImport.InteractiveReadResult.Ready -> {
                                        val bAndP = withContext(Dispatchers.IO) {
                                            val b = OfficialStatementImport.StatementBundle.fromDocument(res.document)
                                            b to ledger.store.buildReconciliationPlan(b, ledger.store.activeBookUid())
                                        }
                                        val active = synchronized(reconcileLock) {
                                            if (reconcileSession !== session) return@synchronized false
                                            session.wipeEncryptedBytes()
                                            session.bundle = bAndP.first
                                            session.plan = bAndP.second
                                            true
                                        }
                                        if (active) dispatch("statementReconcile", buildReconcileDiffPayload(session).toString())
                                    }
                                    is LedgerCsvImport.InteractiveReadResult.NeedsMapping -> {
                                        val active = synchronized(reconcileLock) {
                                            if (reconcileSession !== session) return@synchronized false
                                            session.wipeEncryptedBytes()
                                            session.unmapped = res.unmapped
                                            true
                                        }
                                        if (active) dispatch("statementReconcile", buildReconcileColumnMapPayload(session).toString())
                                    }
                                }
                            } else {
                                clearReconcileSession()
                                dispatch("statementReconcile", JSONObject().put("ok", true).put("stage", "close").toString())
                                when (val res = legacy.first) {
                                    is LedgerCsvImport.InteractiveReadResult.Ready -> previewBills(res.document, legacy.second!!)
                                    is LedgerCsvImport.InteractiveReadResult.NeedsMapping -> showColumnMappingDialog(res.unmapped)
                                }
                            }
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                dispatch(
                    "statementReconcile",
                    buildReconcilePasswordPayload(session, error.message?.take(70) ?: "解密或解析账单失败").toString(),
                )
            } finally {
                dispatch("fileOperation", "null")
            }
        }
    }

    internal fun bindStatementTransactionId(token: String, itemUid: String): JSONObject {
        val (plan, bundle, storeDb) = synchronized(reconcileLock) {
            val session = reconcileSession
            if (session == null || session.token != token || session.storeDatabaseName != ledger.store.databaseName) {
                reconcileSession?.clear()
                reconcileSession = null
                return JSONObject().put("ok", false).put("error", "对账会话已失效，请重新选择账单")
            }
            Triple(session.plan, session.bundle, session.storeDatabaseName)
        }
        if (plan == null || bundle == null || storeDb != ledger.store.databaseName) {
            return JSONObject().put("ok", false).put("error", "账单数据已失效，请重新选择文件")
        }
        val candidate = plan.missing.firstOrNull { it.itemUid == itemUid }
            ?: return JSONObject().put("ok", false).put("error", "未找到对应待对账条目")
        val suspected = candidate.suspectedLocal
            ?: return JSONObject().put("ok", false).put("error", "该条目没有可绑定的本地账单")
        val txId = candidate.txId?.takeIf { it.isNotBlank() }
            ?: return JSONObject().put("ok", false).put("error", "该官方记录无交易单号")
        val bindProvider = StatementReconciler.resolveBindProvider(plan.provider, txId, candidate.record)
            ?: return JSONObject().put("ok", false).put("error", "当前账单渠道不支持绑定官方单号")
        require(!suspected.isReviewDraft) { "请先确认待核对账单后再绑定单号" }
        ledger.store.bindReconciledTransactionId(suspected.localRecordId, bindProvider, txId)
        val refreshedPlan = ledger.store.buildReconciliationPlan(bundle, plan.defaultBookUid)
        val payload = synchronized(reconcileLock) {
            val current = reconcileSession
            if (current == null || current.token != token || current.storeDatabaseName != ledger.store.databaseName) {
                return JSONObject().put("ok", false).put("error", "对账会话已失效")
            }
            current.plan = refreshedPlan
            buildReconcileDiffPayload(current)
        }
        ledger.changed()
        return payload
    }

    internal fun previewMappedStatement(
        token: String,
        mapping: CompetitorStatementImport.ColumnMapping,
        defaultBookUid: String?,
    ) {
        val session = reconcileSession
        if (session == null || session.token != token || session.storeDatabaseName != ledger.store.databaseName) {
            clearReconcileSession()
            dispatch(
                "statementReconcile",
                JSONObject().put("ok", false).put("stage", "expired").put("error", "映射会话已失效，请重新选择文件").toString(),
            )
            return
        }
        val unmapped = session.unmapped
        if (unmapped == null) {
            dispatch("statementReconcile", JSONObject().put("ok", false).put("stage", "expired").put("error", "未找到待映射表格数据").toString())
            return
        }
        uiScope.launch {
            dispatch("fileOperation", JSONObject.quote("正在解析表格账单"))
            try {
                val (bundle, plan) = withContext(Dispatchers.IO) {
                    ensureActive()
                    val store = ledger.store
                    val doc = CompetitorStatementImport.parseWithMapping(
                        unmapped.rows,
                        mapping,
                        store.customCategories(),
                        store.merchantCategoryMap(),
                    )
                    val b = OfficialStatementImport.StatementBundle.fromDocument(doc)
                    val targetBook = if (defaultBookUid == null) {
                        store.activeBookUid()
                    } else {
                        defaultBookUid.takeIf { it.isNotBlank() }
                    }
                    b to store.buildReconciliationPlan(b, targetBook)
                }
                val active = synchronized(reconcileLock) {
                    if (reconcileSession !== session) return@synchronized false
                    session.bundle = bundle
                    session.plan = plan
                    true
                }
                if (active) dispatch("statementReconcile", buildReconcileDiffPayload(session).toString())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                dispatch("statementReconcile", buildReconcileColumnMapPayload(session, error.message?.take(70) ?: "列映射参数无效，请核对").toString())
            } finally {
                dispatch("fileOperation", "null")
            }
        }
    }

    internal fun applyStatementReconciliation(
        token: String,
        defaultBookUid: String?,
        selectedMissingUids: Set<String>,
        categoryOverrides: Map<String, String>,
        selectedRefundLocalIds: Set<Long>,
        subCategoryOverrides: Map<String, String> = emptyMap(),
        rememberMerchantRules: List<Triple<String, String, String>> = emptyList(),
    ) {
        val session = reconcileSession
        if (session == null || session.token != token || session.storeDatabaseName != ledger.store.databaseName) {
            clearReconcileSession()
            dispatch(
                "statementReconcile",
                JSONObject().put("ok", false).put("stage", "expired").put("error", "对账会话已失效，请重新选择账单").toString(),
            )
            return
        }
        val plan = session.plan
        if (plan == null) {
            dispatch("statementReconcile", buildReconcilePasswordPayload(session, "请先输入密码解锁账单").toString())
            return
        }
        uiScope.launch {
            dispatch("fileOperation", JSONObject.quote("正在补录账单并合并退款"))
            try {
                val (summary, savedRules, bookLabel) = withContext(Dispatchers.IO) {
                    ensureActive()
                    val store = ledger.store
                    val commitRes = store.commitReconciliation(
                        plan = plan,
                        selectedMissingUids = selectedMissingUids,
                        categoryOverrides = categoryOverrides,
                        selectedRefundLocalIds = selectedRefundLocalIds,
                        selectedDefaultBookUid = defaultBookUid,
                        subCategoryOverrides = subCategoryOverrides,
                    )
                    var ruleCount = 0
                    for ((merchant, cat, sub) in rememberMerchantRules) {
                        val ok = runCatching {
                            store.saveMerchantCategoryRule(
                                merchantName = merchant,
                                category = cat,
                                applyToHistory = false,
                                subCategory = sub,
                            )
                        }.isSuccess
                        if (ok) ruleCount++
                    }
                    val targetBookName = defaultBookUid?.trim()?.takeIf { it.isNotEmpty() }
                        ?.let { uid -> store.getBook(uid)?.name }
                        ?: LedgerBook.DEFAULT_NAME
                    Triple(commitRes, ruleCount, targetBookName)
                }
                clearReconcileSession()
                ledger.changed()
                val msg = buildString {
                    append("对账完成：")
                    if (summary.insertedCount > 0) append("补齐 ${summary.insertedCount} 笔")
                    if (summary.refundedCount > 0) {
                        if (summary.insertedCount > 0) append("，")
                        append("更新退款 ${summary.refundedCount} 笔")
                    }
                    if (summary.insertedCount == 0 && summary.refundedCount == 0) {
                        append("无需修改，已跳过重复/冲突项")
                    }
                }
                message(msg)
                dispatch(
                    "statementReconcile",
                    JSONObject()
                        .put("ok", true)
                        .put("stage", "done")
                        .put("format", plan.format)
                        .put("provider", plan.provider)
                        .put("minOccurredAt", plan.minOccurredAt ?: JSONObject.NULL)
                        .put("maxOccurredAt", plan.maxOccurredAt ?: JSONObject.NULL)
                        .put("bookName", bookLabel)
                        .put("alignedCount", plan.aligned.size)
                        .put("insertedCount", summary.insertedCount)
                        .put("skippedDuplicateCount", summary.skippedDuplicateCount)
                        .put("refundedCount", summary.refundedCount)
                        .put("skippedRefundCount", summary.skippedRefundCount)
                        .put("routedBookCount", summary.routedBookCount)
                        .put("ruleCategorizedCount", summary.ruleCategorizedCount)
                        .put("totalRefundDeltaCents", summary.totalRefundDeltaCents)
                        .put("rememberedRuleCount", savedRules)
                        .put("message", msg)
                        .toString(),
                )
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                dispatch(
                    "statementReconcile",
                    JSONObject().put("ok", false).put("stage", "error").put("error", error.message?.take(80) ?: "对账提交失败，账单未修改").toString(),
                )
            } finally {
                dispatch("fileOperation", "null")
            }
        }
    }

    private fun importBillsFromUri(uri: Uri) {
        clearReconcileSession()
        uiScope.launch {
            dispatch("fileOperation", JSONObject.quote("正在检查账单文件"))
            try {
                val displayName = withContext(Dispatchers.IO) { queryDisplayName(uri) }
                    ?.takeIf { it.isNotBlank() } ?: "官方账单"
                val inspected = withContext(Dispatchers.IO) {
                    ensureActive()
                    val store = ledger.store
                    val outcome = (contentResolver.openInputStream(uri) ?: error("无法读取文件")).use {
                        LedgerCsvImport.inspectImportStream(
                            it,
                            displayName,
                            store.customCategories(),
                            store.merchantCategoryMap(),
                        )
                    }
                    when (outcome) {
                        is LedgerCsvImport.ArchiveImportOutcome.EncryptedZip -> outcome to null
                        is LedgerCsvImport.ArchiveImportOutcome.OfficialStatement -> {
                            val plan = store.buildReconciliationPlan(outcome.bundle, store.activeBookUid())
                            outcome to plan
                        }
                        is LedgerCsvImport.ArchiveImportOutcome.LegacyImport -> {
                            val preview = (outcome.result as? LedgerCsvImport.InteractiveReadResult.Ready)?.let {
                                LedgerCsvImport.preview(store, it.document)
                            }
                            outcome to preview
                        }
                    }
                }

                when (val outcome = inspected.first) {
                    is LedgerCsvImport.ArchiveImportOutcome.EncryptedZip -> {
                        val session = ReconcileSessionState(
                            token = java.util.UUID.randomUUID().toString(),
                            storeDatabaseName = ledger.store.databaseName,
                            fileName = displayName,
                            encryptedBytes = outcome.rawBytes,
                            entryHint = outcome.entryHint,
                        )
                        synchronized(reconcileLock) {
                            reconcileSession?.clear()
                            reconcileSession = session
                        }
                        dispatch("statementReconcile", buildReconcilePasswordPayload(session).toString())
                    }
                    is LedgerCsvImport.ArchiveImportOutcome.OfficialStatement -> {
                        val plan = inspected.second as StatementReconciler.ReconciliationPlan
                        val session = ReconcileSessionState(
                            token = java.util.UUID.randomUUID().toString(),
                            storeDatabaseName = ledger.store.databaseName,
                            fileName = displayName,
                            bundle = outcome.bundle,
                            plan = plan,
                        )
                        synchronized(reconcileLock) {
                            reconcileSession?.clear()
                            reconcileSession = session
                        }
                        dispatch("statementReconcile", buildReconcileDiffPayload(session).toString())
                    }
                    is LedgerCsvImport.ArchiveImportOutcome.LegacyImport -> {
                        if (AppAppearance.current(this@MainActivity).isExtended) {
                            when (val interactive = outcome.result) {
                                is LedgerCsvImport.InteractiveReadResult.Ready -> {
                                    val (bundle, plan) = withContext(Dispatchers.IO) {
                                        val b = OfficialStatementImport.StatementBundle.fromDocument(interactive.document)
                                        b to ledger.store.buildReconciliationPlan(b, ledger.store.activeBookUid())
                                    }
                                    val session = ReconcileSessionState(
                                        token = java.util.UUID.randomUUID().toString(),
                                        storeDatabaseName = ledger.store.databaseName,
                                        fileName = displayName,
                                        bundle = bundle,
                                        plan = plan,
                                    )
                                    synchronized(reconcileLock) {
                                        reconcileSession?.clear()
                                        reconcileSession = session
                                    }
                                    dispatch("statementReconcile", buildReconcileDiffPayload(session).toString())
                                }
                                is LedgerCsvImport.InteractiveReadResult.NeedsMapping -> {
                                    val session = ReconcileSessionState(
                                        token = java.util.UUID.randomUUID().toString(),
                                        storeDatabaseName = ledger.store.databaseName,
                                        fileName = displayName,
                                        unmapped = interactive.unmapped,
                                    )
                                    synchronized(reconcileLock) {
                                        reconcileSession?.clear()
                                        reconcileSession = session
                                    }
                                    dispatch("statementReconcile", buildReconcileColumnMapPayload(session).toString())
                                }
                            }
                        } else {
                            when (val interactive = outcome.result) {
                                is LedgerCsvImport.InteractiveReadResult.Ready ->
                                    previewBills(interactive.document, inspected.second as LedgerCsvImport.Preview)
                                is LedgerCsvImport.InteractiveReadResult.NeedsMapping ->
                                    showColumnMappingDialog(interactive.unmapped)
                            }
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                clearReconcileSession()
                message(error.message?.take(70) ?: "文件无法读取，请检查格式")
            } finally {
                dispatch("fileOperation", "null")
            }
        }
    }

    private fun showColumnMappingDialog(unmapped: CompetitorStatementImport.UnmappedTable) {
        if (isDestroyed || isFinishing) return
        val sheet = BackupFileForm(this, "自定义账单列映射", "请选择账单中对应的列")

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

        val summaryView = sheet.text("", 13, if (sheet.isThemeTwo) sheet.ink else sheet.muted)
        if (sheet.isThemeTwo) {
            sheet.card(PanelTone.PEACH) {
                addView(sheet.text("数据样例（第 ${unmapped.headerRowIndex + 1} 行为表头）", 12, sheet.accent, true))
                addView(summaryView.apply { setPadding(0, sheet.dp(4), 0, 0) })
            }
            sheet.label("必填关键列")
        } else {
            summaryView.setPadding(0, sheet.dp(4), 0, sheet.dp(8))
            sheet.label("数据样例（第 ${unmapped.headerRowIndex + 1} 行为表头）")
            sheet.content.addView(summaryView)
        }

        val timeBtn = if (sheet.isThemeTwo) sheet.optionRow("") {} else sheet.button("", false)
        val amountBtn = if (sheet.isThemeTwo) sheet.optionRow("") {} else sheet.button("", false)
        val modeBtn = if (sheet.isThemeTwo) sheet.optionRow("") {} else sheet.button("", false)
        val directionColLabel = sheet.text("收支类型列 *", 13, sheet.muted, true).apply {
            setPadding(0, sheet.dp(10), 0, sheet.dp(4))
        }
        val directionBtn = if (sheet.isThemeTwo) sheet.optionRow("") {} else sheet.button("", false)
        val categoryBtn = if (sheet.isThemeTwo) sheet.optionRow("") {} else sheet.button("", false)
        val merchantBtn = if (sheet.isThemeTwo) sheet.optionRow("") {} else sheet.button("", false)
        val noteBtn = if (sheet.isThemeTwo) sheet.optionRow("") {} else sheet.button("", false)
        val tagBtn = if (sheet.isThemeTwo) sheet.optionRow("") {} else sheet.button("", false)
        if (sheet.isThemeTwo) {
            listOf(timeBtn, amountBtn, modeBtn, directionBtn, categoryBtn, merchantBtn, noteBtn, tagBtn).forEach {
                (it.parent as? android.view.ViewGroup)?.removeView(it)
            }
        }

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

        fun pickColumn(title: String, optional: Boolean, current: Int, onPicked: (Int) -> Unit) {
            val labels = buildList {
                if (optional) add("不使用")
                headers.forEachIndexed { idx, name ->
                    val ex = sample.getOrNull(idx)?.take(14).orEmpty()
                    add(if (ex.isNotEmpty()) "${idx + 1}. $name（$ex）" else "${idx + 1}. $name")
                }
            }
            val offset = if (optional) 1 else 0
            sheet.choose(title, labels, current + offset) { which ->
                onPicked(which - offset)
                refreshLabels()
            }
        }

        timeBtn.setOnClickListener { pickColumn("选择交易时间列", false, timeCol) { timeCol = it } }
        amountBtn.setOnClickListener { pickColumn("选择金额列", false, amountCol) { amountCol = it } }
        modeBtn.setOnClickListener {
            val modes = CompetitorStatementImport.DirectionMode.entries
            sheet.choose("选择收支识别方式", modes.map { it.label }, modes.indexOf(directionMode)) { which ->
                    directionMode = modes[which]
                    if (directionMode == CompetitorStatementImport.DirectionMode.COLUMN && directionCol !in headers.indices) {
                        directionCol = headers.indices.firstOrNull { it != timeCol && it != amountCol } ?: 0
                    }
                    refreshLabels()
            }
        }
        directionBtn.setOnClickListener { pickColumn("选择收支类型列", false, directionCol) { directionCol = it } }
        categoryBtn.setOnClickListener { pickColumn("选择分类列（可选）", true, categoryCol) { categoryCol = it } }
        merchantBtn.setOnClickListener { pickColumn("选择商户列（可选）", true, merchantCol) { merchantCol = it } }
        noteBtn.setOnClickListener { pickColumn("选择备注列（可选）", true, noteCol) { noteCol = it } }
        tagBtn.setOnClickListener { pickColumn("选择标签列（可选）", true, tagCol) { tagCol = it } }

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

        val mappingError = sheet.text("", 14, sheet.accent).apply { visibility = android.view.View.GONE }
        sheet.content.addView(mappingError)
        lateinit var previewAction: android.widget.Button
        previewAction = sheet.action("下一步：预览导入", true) {
            previewAction.isEnabled = false
            mappingError.visibility = android.view.View.GONE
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
                    if (backupFileForm !== sheet) return@launch
                    sheet.dismiss()
                    previewBills(result.first, result.second)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    mappingError.text = error.message?.take(70) ?: "列映射参数无效，请重新核对"
                    mappingError.visibility = android.view.View.VISIBLE
                } finally {
                    previewAction.isEnabled = true
                    dispatch("fileOperation", "null")
                }
            }
        }
        sheet.action("取消") { sheet.dismiss() }
        sheet.show()
    }

    private fun handleIncomingDeepLink(incoming: Intent?) {
        val intent = incoming ?: return
        if (intent.action != Intent.ACTION_VIEW) return
        val uri = intent.data ?: return
        if (!uri.scheme.equals("huiming", ignoreCase = true)) return
        intent.action = Intent.ACTION_MAIN
        intent.data = null
        val host = uri.host?.lowercase(java.util.Locale.ROOT).orEmpty()
        when (host) {
            "vip", "invite", "book" -> {
                val token = LedgerWebBridge.extractCommandToken(uri.getQueryParameter("code").orEmpty())
                if (token.isNotEmpty()) {
                    privacyLock.runWhenUnlocked {
                        pendingCommandToken = token
                        dispatchIncomingPayloads()
                    }
                }
            }
            "quick" -> {
                val text = uri.getQueryParameter("text")?.trim()?.take(240).orEmpty()
                if (text.isNotEmpty()) {
                    privacyLock.runWhenUnlocked {
                        pendingQuickText = text
                        dispatchIncomingPayloads()
                    }
                }
            }
        }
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

        val isCoolingShare = intent.component?.className?.endsWith("CoolingShareAlias") == true
        val mimeType = intent.type?.lowercase(java.util.Locale.ROOT).orEmpty()
        val rawShareText = if (action == Intent.ACTION_SEND) {
            intent.getStringExtra(Intent.EXTRA_TEXT)?.trim()?.take(600).orEmpty()
                .ifEmpty {
                    if (mimeType == "text/plain") {
                        intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString()?.trim()?.take(600).orEmpty()
                    } else ""
                }
        } else ""
        val extraText = rawShareText.take(300)
        // Consume one-shot share payload immediately so Activity recreation never replays it
        intent.action = Intent.ACTION_MAIN
        intent.component = android.content.ComponentName(this, MainActivity::class.java)
        intent.removeExtra(Intent.EXTRA_STREAM)
        intent.removeExtra(Intent.EXTRA_TEXT)
        intent.clipData = null

        val ownShareAuthority = "$packageName.shareprovider"
        val safeUris = uris.filter {
            it.scheme == android.content.ContentResolver.SCHEME_CONTENT && it.authority != ownShareAuthority
        }.take(20)

        if (isCoolingShare) {
            val isImageShare = safeUris.isNotEmpty() && (mimeType.startsWith("image/") ||
                (mimeType.isEmpty() && safeUris.all { (contentResolver.getType(it) ?: "").startsWith("image/") }))
            privacyLock.runWhenUnlocked {
                if (isImageShare) {
                    val shareUri = safeUris.first()
                    val reqId = "share-${System.nanoTime()}"
                    val textParsed = if (rawShareText.isNotEmpty()) {
                        net.ankio.ledger.data.CoolingPhotos.parseSharedShoppingText(rawShareText, requireShoppingSignal = false)
                    } else null
                    uiScope.launch {
                        val book = ledger.store.databaseName
                        val picked = try {
                            withContext(Dispatchers.IO) {
                                ledger.coolingPhotos.decodeAndStore(book, shareUri)
                            }
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (failure: Exception) {
                            message(failure.message ?: "无法读取分享的商品图片")
                            return@launch
                        }
                        val initial = JSONObject()
                            .put("requestId", reqId)
                            .put("key", picked.key)
                            .put("recognizing", true)
                        if (textParsed != null) initial.put("parsed", textParsed)
                        pendingCoolingShare = initial.toString()
                        dispatchIncomingPayloads()

                        val finalPayload = JSONObject()
                            .put("requestId", reqId)
                            .put("key", picked.key)
                            .put("recognizing", false)
                        try {
                            val ocrParsed = withContext(Dispatchers.IO) {
                                val lines = net.ankio.ledger.ocr.LocalRecognitionClient(this@MainActivity)
                                    .recognizeText(picked.bytes) { true }
                                net.ankio.ledger.data.CoolingPhotos.parseShoppingScreenshot(lines, picked.width, picked.height)
                            }
                            finalPayload.put("parsed", ocrParsed)
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (_: Exception) {
                            if (textParsed != null) finalPayload.put("parsed", textParsed)
                            else finalPayload.put("ocrError", "已保留商品图片，文字未能自动识别")
                        }
                        if (ready && !isDestroyed) {
                            dispatch("coolingPhoto", finalPayload.toString())
                        } else {
                            pendingCoolingShare = finalPayload.toString()
                        }
                    }
                } else if (rawShareText.isNotEmpty()) {
                    val parsed = net.ankio.ledger.data.CoolingPhotos.parseSharedShoppingText(rawShareText, requireShoppingSignal = false)
                        ?: JSONObject().put("name", rawShareText.lineSequence().firstOrNull()?.trim()?.take(60).orEmpty())
                    pendingCoolingShare = JSONObject().put("parsed", parsed).toString()
                    dispatchIncomingPayloads()
                }
            }
            return
        }

        if (safeUris.isEmpty()) {
            if (extraText.isNotEmpty()) {
                val token = LedgerWebBridge.extractCommandToken(extraText)
                privacyLock.runWhenUnlocked {
                    if (token.isNotEmpty()) pendingCommandToken = token
                    else pendingQuickText = extraText.take(240)
                    dispatchIncomingPayloads()
                }
            }
            return
        }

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

    internal fun exportDiagnostics() {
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
                    val s = AutoBackupManager.runBackupNow(ledger)
                    val unlocked = MilestoneVaultStore.unlockVaultGuardian(ledger.store, "已完成本地自动备份守护")
                    if (unlocked != null) {
                        ledger.cloud.schedule()
                        ledger.localChanged()
                    }
                    s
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
        if (OfflineSpeechHelper.handleActivityResult(this, requestCode, resultCode, data)) return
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
        if (requestCode == WISH_PHOTO_REQUEST) {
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
        if (requestCode == COOLING_PHOTO_REQUEST) {
            val (book, requestId, shouldRecognize) = pendingCoolingPhoto ?: return
            pendingCoolingPhoto = null
            uiScope.launch {
                val uri = data?.data
                if (resultCode != RESULT_OK || uri == null) {
                    dispatch("coolingPhoto", JSONObject().put("requestId", requestId).put("cancelled", true).toString())
                    return@launch
                }
                val picked = try {
                    withContext(Dispatchers.IO) {
                        check(ledger.store.databaseName == book) { "账本已切换，请重试" }
                        ledger.coolingPhotos.decodeAndStore(book, uri)
                    }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (failure: Exception) {
                    dispatch(
                        "coolingPhoto",
                        JSONObject()
                            .put("requestId", requestId)
                            .put("error", failure.message ?: "无法读取商品图片")
                            .toString(),
                    )
                    return@launch
                }
                if (!shouldRecognize) {
                    dispatch(
                        "coolingPhoto",
                        JSONObject()
                            .put("requestId", requestId)
                            .put("key", picked.key)
                            .put("recognizing", false)
                            .toString(),
                    )
                    return@launch
                }
                // Immediately display the saved thumbnail while local PaddleOCR runs in background
                dispatch(
                    "coolingPhoto",
                    JSONObject()
                        .put("requestId", requestId)
                        .put("key", picked.key)
                        .put("recognizing", true)
                        .toString(),
                )
                val finalPayload = JSONObject()
                    .put("requestId", requestId)
                    .put("key", picked.key)
                    .put("recognizing", false)
                try {
                    val parsed = withContext(Dispatchers.IO) {
                        val lines = net.ankio.ledger.ocr.LocalRecognitionClient(this@MainActivity)
                            .recognizeText(picked.bytes) { true }
                        net.ankio.ledger.data.CoolingPhotos.parseShoppingScreenshot(lines, picked.width, picked.height)
                    }
                    finalPayload.put("parsed", parsed)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    finalPayload.put("ocrError", "已保留商品图片，文字未能自动识别")
                }
                dispatch("coolingPhoto", finalPayload.toString())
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
        if (requestCode == REIMBURSE_SCREENSHOT_REQUEST || requestCode == REIMBURSE_INVOICE_REQUEST) {
            val (book, recordId, requestId) = pendingReimburseAttachment ?: return
            pendingReimburseAttachment = null
            val kind = if (requestCode == REIMBURSE_SCREENSHOT_REQUEST) "screenshot" else "invoice"
            uiScope.launch {
                val result = JSONObject()
                    .put("requestId", requestId)
                    .put("recordId", recordId)
                    .put("kind", kind)
                val uri = data?.data
                if (resultCode != RESULT_OK || uri == null) {
                    result.put("cancelled", true)
                } else {
                    try {
                        withContext(Dispatchers.IO) {
                            check(ledger.store.databaseName == book) { "账本已切换，请重试" }
                            if (requestCode == REIMBURSE_SCREENSHOT_REQUEST) {
                                val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(contentResolver, uri)) { decoder, info, _ ->
                                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                                    val ratio = (2000.0 / maxOf(info.size.width, info.size.height)).coerceAtMost(1.0)
                                    val w = (info.size.width * ratio).roundToInt().coerceAtLeast(1)
                                    val h = (info.size.height * ratio).roundToInt().coerceAtLeast(1)
                                    decoder.setTargetSize(w, h)
                                }
                                val jpegBytes = try {
                                    ByteArrayOutputStream().use { out ->
                                        check(bitmap.compress(Bitmap.CompressFormat.JPEG, 88, out)) { "付款截图处理失败" }
                                        out.toByteArray()
                                    }
                                } finally {
                                    bitmap.recycle()
                                }
                                ledger.store.supplementRecordScreenshot(recordId, jpegBytes)
                            } else {
                                val picked = ledger.reimburseInvoices.pickAndStore(book, uri)
                                val orphanKey = ledger.store.attachReimbursementInvoice(recordId, picked.key, picked.displayName)
                                if (!orphanKey.isNullOrBlank()) {
                                    ledger.reimburseInvoices.deleteIfPresent(book, orphanKey)
                                }
                                result.put("invoiceKey", picked.key)
                                    .put("invoiceName", picked.displayName)
                                    .put("isPdf", picked.isPdf)
                            }
                        }
                        ledger.changed()
                        result.put("ok", true)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (failure: Exception) {
                        result.put("ok", false).put("error", failure.message ?: if (kind == "screenshot") "付款截图上传失败" else "电子发票上传失败")
                    }
                }
                dispatch("reimburseAttachment", result.toString())
            }
            return
        }
        if (requestCode == SPLIT_RECEIPT_IMAGES_REQUEST) {
            val (book, recordId, requestId) = pendingSplitReceiptPick ?: return
            pendingSplitReceiptPick = null
            val clips = data?.clipData
            val rawUris = if (clips != null) {
                (0 until clips.itemCount).mapNotNull { clips.getItemAt(it).uri }
            } else {
                listOfNotNull(data?.data)
            }
            if (resultCode != RESULT_OK || rawUris.isEmpty()) {
                dispatchSplitOcrResult(
                    JSONObject()
                        .put("ok", false)
                        .put("requestId", requestId)
                        .put("recordId", recordId)
                        .put("source", "gallery")
                        .put("cancelled", true)
                        .put("recognizing", false),
                )
                return
            }
            val pickedUris = rawUris.take(4)
            val truncatedNotice = if (rawUris.size > 4) "单次最多支持 4 张截图，已识别前 4 张" else null
            runSplitReceiptRecognition(
                book = book,
                recordId = recordId,
                requestId = requestId,
                source = "gallery",
                imageCount = pickedUris.size,
                truncatedNotice = truncatedNotice,
            ) { stillAllowed ->
                net.ankio.ledger.ocr.LocalRecognitionClient(this@MainActivity)
                    .recognizeReceiptUris(pickedUris, stillAllowed)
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
                                    LedgerArchive.write(
                                        store,
                                        ledger.channels,
                                        output,
                                        photo = { key -> ledger.cloud.wishPhoto(store.databaseName, key, thumb = false) },
                                        coolingPhoto = { key -> ledger.coolingPhotos.read(store.databaseName, key) },
                                        reimburseInvoice = { key -> ledger.reimburseInvoices.read(store.databaseName, key) },
                                    );null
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
                                val unlocked = MilestoneVaultStore.unlockVaultGuardian(ledger.store, "已完成完整加密备份导出")
                                if (unlocked != null) {
                                    ledger.cloud.schedule()
                                    ledger.localChanged()
                                }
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
                catch(error:Exception) {
                    android.util.Log.e("LedgerFileExport", "Export failed (request $requestCode)", error)
                    message("导出失败：" + (error.localizedMessage ?: "无法生成文件"))
                }
                finally { dispatch("fileOperation", "null") }
            }
            REIMBURSE_PACK_EXPORT_REQUEST -> uiScope.launch {
                val ids = pendingReimbursePackIds?.toList()
                pendingReimbursePackIds = null
                dispatch("fileOperation", JSONObject.quote("正在生成报销凭证包"))
                try {
                    val result = withContext(Dispatchers.IO) {
                        val temporary = java.io.File.createTempFile("reimburse-pack-", ".tmp", cacheDir)
                        try {
                            val packResult = synchronized(ledger.store) {
                                val store = ledger.store
                                val all = store.all()
                                val targetRecords = if (ids == null) {
                                    LedgerCsvExport.selectRecordsForScope(all, LedgerCsvExport.Scope.REIMBURSE_PENDING, store.activeBookUid())
                                } else {
                                    val wanted = ids.toSet()
                                    all.filter {
                                        it.id in wanted &&
                                            it.state == RecordState.POSTED &&
                                            it.bill.direction == net.ankio.ledger.core.Direction.EXPENSE &&
                                            it.bill.amountCents != null
                                    }
                                }
                                require(targetRecords.isNotEmpty()) { "暂无符合条件的待报销账单" }
                                val bookNames = store.books(includeDeleted = true).associate {
                                    it.uid.lowercase(java.util.Locale.ROOT) to it.name
                                }
                                val dbName = store.databaseName
                                temporary.outputStream().use { out ->
                                    ReimbursementPackExporter.write(
                                        records = targetRecords,
                                        bookNames = bookNames,
                                        screenshotLoader = { id ->
                                            store.screenshot(id) ?: store.captureHistory(id).lastOrNull()?.let {
                                                store.historyScreenshot(id, it.sequence)
                                            }
                                        },
                                        output = out,
                                        invoiceLoader = { id ->
                                            val rec = targetRecords.firstOrNull { it.id == id }
                                            val key = rec?.reimburseInvoiceKey?.trim()?.takeIf(String::isNotEmpty)
                                            val bytes = if (key != null) ledger.reimburseInvoices.read(dbName, key) else null
                                            if (bytes != null && bytes.isNotEmpty()) {
                                                ReimbursementPackExporter.InvoiceAttachment(bytes, rec?.reimburseInvoiceName.orEmpty())
                                            } else null
                                        },
                                    )
                                }
                            }
                            ensureActive()
                            (contentResolver.openOutputStream(uri, "wt") ?: error("无法写入")).use { out ->
                                temporary.inputStream().use { it.copyTo(out) }
                            }
                            packResult
                        } finally {
                            temporary.delete()
                        }
                    }
                    val invPart = if (result.invoiceCount > 0) "、${result.invoiceCount} 份发票" else ""
                    message("已导出 ${result.recordCount} 笔报销单（含 ${result.screenshotCount} 张付款截图$invPart）")
                    val exportedIds = org.json.JSONArray()
                    ids?.forEach { exportedIds.put(it) }
                    dispatch(
                        "reimbursePackExported",
                        JSONObject()
                            .put("ids", exportedIds)
                            .put("recordCount", result.recordCount)
                            .put("screenshotCount", result.screenshotCount)
                            .put("invoiceCount", result.invoiceCount)
                            .toString(),
                    )
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: IllegalArgumentException) {
                    message(error.message ?: "暂无可导出的待报销账单")
                } catch (_: Exception) {
                    message("报销凭证包导出失败，请检查文件位置")
                } finally {
                    dispatch("fileOperation", "null")
                }
            }
            RESTORE_REQUEST -> confirmBackupRestore(uri)
        }
    }

    private fun confirmBackupRestore(uri: Uri) {
        val explanation = "将合并账单、账户、分类、图片、心愿和缴费计划。已有编辑不会覆盖；旧版备份缺少的内容不影响恢复。采集保持暂停。"
        fun restore() {
            uiScope.launch {
                    dispatch("fileOperation",JSONObject.quote("正在校验并恢复备份"))
                    try {
                        val count=withContext(Dispatchers.IO) {
                            val imported=(contentResolver.openInputStream(uri) ?: error("无法读取")).use { input ->
                                LedgerArchive.read(input,cacheDir).use { prepared ->
                                    val store=ledger.store
                                    LedgerArchive.restore(
                                        store,
                                        prepared,
                                        photo = { key, bytes -> ledger.wishPhotos.put(store.databaseName, key, bytes) },
                                        coolingPhoto = { key, bytes -> ledger.coolingPhotos.put(store.databaseName, key, bytes) },
                                        reimburseInvoice = { key, bytes -> ledger.reimburseInvoices.put(store.databaseName, key, bytes) },
                                    )
                                }
                            }
                            // Restoring data must never silently start collection or restore cloud consent.
                            ChannelSettings.Channel.entries.forEach { ledger.channels.set(it,false) }
                            imported
                        }; CaptureRuntime.stopSafely(); ledger.changed(); message("已恢复 $count 笔账单，采集保持暂停，可按需开启")
                    } catch(cancelled:CancellationException) { throw cancelled }
                    catch(_:Exception) { message("恢复失败，备份无效或已损坏，现有账单未修改") }
                    finally { dispatch("fileOperation","null") }
            }
        }
        if (AppAppearance.current(this).isExtended) {
            val form = BackupFileForm(this, "恢复备份")
            form.card(PanelTone.SURFACE) { addView(form.text(explanation, 15)) }
            form.action("确认恢复", true) { form.dismiss(); restore() }
            form.action("取消") { form.dismiss() }
            form.show()
        } else {
            AppAppearance.current(this).backupConfirmation(this).setTitle("恢复本地备份？")
                .setMessage(explanation).setPositiveButton("恢复") { _, _ -> restore() }
                .setNegativeButton("取消", null).show()
        }
    }
    fun changeChannel(key: String, enabled: Boolean) {
        val channel = ChannelSettings.Channel.entries.firstOrNull { it.key == key && it == ChannelSettings.Channel.OCR } ?: return
        if (!enabled) { revokeChannel(key); return }
        permissionSetup.start(channel)
        if (runCatching {
            val pref = ledger.channels.captureBackend()
            (pref == net.ankio.ledger.core.CaptureBackend.AUTO || pref == net.ankio.ledger.core.CaptureBackend.PRIVILEGE) &&
                !net.ankio.ledger.privilege.ShizukuBridge.permitted(this)
        }.getOrDefault(false)) {
            runCatching { permissionSetup.action("privilege:request") }
        }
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
            try {
                if (ledger.channels.captureBackend() == net.ankio.ledger.core.CaptureBackend.PRIVILEGE)
                    CaptureRuntime.refreshActive(ledger)
                else CaptureRuntime.refreshHealth()
            } catch (_: Exception) { ledger.channels.set(channel, false); message("无法启动识别服务，请重新打开应用后开启") }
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
            if (runCatching {
                net.ankio.ledger.capture.CaptureBackends.resolve(ledger) == net.ankio.ledger.core.CaptureBackend.PRIVILEGE
            }.getOrDefault(false)) {
                runCatching { net.ankio.ledger.privilege.PrivilegeRuntime.stop() }
            }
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
        val statusText = when {
            !state.optBoolean("running") -> "摇一摇未运行"
            !state.optBoolean("accessibilityConnected") -> "页面识别尚未连接"
            state.optBoolean("backgroundRestricted") -> "后台运行受限"
            else -> "运行中"
        }
        val sheet=MintDialog(this,NativePanelId.SHAKE_STATUS,"摇一摇运行状态")
        val recent=ledger.captureHealth.snapshot()
        val successfulAt=recent.optLong("lastSuccessfulAt",0)
        val recentRecord=recent.optLong("lastSuccessfulRecordId",0).takeIf { it>0 }?.let { ledger.store.get(it) }
        if(sheet.isThemeTwo) {
            sheet.card(if(running)PanelTone.MINT else PanelTone.WELL) {
                addView(sheet.badge(if(running)"状态正常" else "需检查权限", if(running)PanelTone.MINT else PanelTone.BUTTER), LinearLayout.LayoutParams(-2,-2))
                addView(sheet.text(statusText,20,if(running)0xFF237855.toInt() else sheet.ink,true).apply { setPadding(0,sheet.dp(8),0,0) })
                addView(sheet.text("打开单笔账单详情，摇一摇即可补录。",14,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
                if(successfulAt>0 && recentRecord?.state==RecordState.POSTED) {
                    addView(sheet.text(
                        "最近成功识别  ·  "+java.text.SimpleDateFormat("MM-dd HH:mm",java.util.Locale.ROOT).format(java.util.Date(successfulAt)),
                        13,
                        sheet.muted,
                    ).apply { setPadding(0,sheet.dp(8),0,0) })
                }
            }
        } else {
            sheet.content.addView(sheet.text(statusText,20,if(running)sheet.accent else sheet.ink,true))
            sheet.content.addView(sheet.text("打开单笔账单详情，摇一摇即可补录。",14,sheet.muted).apply { setPadding(0,sheet.dp(10),0,sheet.dp(16)) })
            if(successfulAt>0 && recentRecord?.state==RecordState.POSTED)sheet.content.addView(sheet.text(
                "最近成功识别  ·  "+java.text.SimpleDateFormat("MM-dd HH:mm",java.util.Locale.ROOT).format(java.util.Date(successfulAt)),13,sheet.muted).apply { setPadding(0,sheet.dp(10),0,0) })
        }
        sheet.action(if(running)"检查后台运行设置" else "检查识别与运行设置",true) { sheet.dismiss();showBackgroundSetup(false) }
        if(ledger.channels.permitted(ChannelSettings.Channel.OCR))sheet.action("关闭并撤销识别授权") { sheet.dismiss();revokeChannel("ocr") }
        sheet.show()
    }
    fun configureWechatAuto() {
        val enabled=ledger.channels.wechatAutoConsented()
        val sheet=MintDialog(this,NativePanelId.WECHAT_RECOGNITION,"微信支付自动识别",if(enabled)"已开启 · 与摇一摇共用无障碍授权" else "微信没发通知，也能识别前台支付结果")
        if(sheet.isThemeTwo) {
            sheet.badgeRow(listOf(
                (if(enabled)"自动识别已开启" else "当前未开启") to (if(enabled)PanelTone.MINT else PanelTone.PEACH),
                "本机完成识别" to PanelTone.SKY,
                "不采集聊天" to PanelTone.LAVENDER,
            ))
            sheet.card(PanelTone.WELL) {
                addView(sheet.text("识别范围与隐私保护",14,sheet.ink,true))
                addView(sheet.text("开启后，在微信付款或转账成功页、已完成交易详情页停留片刻，应用会检查交易页面；可读取文字时先核对状态和单笔金额，微信转账结果页没有提供文字时改用截图识别。匹配后弹出识别进度，全部在本机识别，截图不上传。有效结果直接记账，可再编辑或删除。\n\n不读取聊天内容，不点击、不支付；输入密码、待支付或交易失败的页面不采集。截图和账本保存在本机。",13,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
            }
            sheet.card(PanelTone.BUTTER) {
                addView(sheet.text("使用须知",14,0xFF965F14.toInt(),true))
                addView(sheet.text("此功能需要同时开启摇一摇及无障碍。后台代扣如果既没有通知、也没有显示支付结果页面，仍无法实时感知；可之后打开单笔详情识别。暂未适配的结果页请摇一摇补录。",13,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
            }
        } else {
            sheet.content.addView(sheet.text("开启后，在微信付款或转账成功页、已完成交易详情页停留片刻，应用会检查交易页面；可读取文字时先核对状态和单笔金额，微信转账结果页没有提供文字时改用截图识别。匹配后弹出识别进度，全部在本机识别，截图不上传。有效结果直接记账，可再编辑或删除。\n\n不读取聊天内容，不点击、不支付；输入密码、待支付或交易失败的页面不采集。截图和账本保存在本机。\n\n此功能需要同时开启摇一摇及无障碍。后台代扣如果既没有通知、也没有显示支付结果页面，仍无法实时感知；可之后打开单笔详情识别。暂未适配的结果页请摇一摇补录。",14,sheet.muted))
        }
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
        val p1="账单、账户、分类、备注及新增、修改、删除操作均在本机完成和保存。未连接账号时，数据只保存在本机。主动连接账号后，账单、资产账户、分类、退款及识别历史和图片会同步到该账号；首次连接可选择同步当前账本或使用云端账本。其他用户不能访问你的账单和图片。退出登录后，本机账本仍可离线使用，重新登录后继续同步。卸载或清除应用数据会删除尚未同步的数据，请及时同步或导出备份。"
        val p2="自动记账、摇一摇和截图导入均在本机识别，不使用云端 OCR；只有连接账号后，账单截图才随账单同步。主动摇动手机或选择图片时取图识别；另外同意并开启支付自动识别后，只会检查你主动选择的应用中的前台付款成功页，先从可读取的节点确认付款成功和单笔金额，再核对当前页面后截图识别。出现输入框、密码或验证提示，或无法确认页面时直接跳过，不用截图来猜测是否成功。摇一摇也不能绕过这层检查。仅自动记录支出，不等待对方确认收款；收入请手动记账、导入截图或主动摇一摇记录。识别成功后直接记账，可在详情中编辑或删除。不会代你点击、收款或支付。识别开始即保存本地任务；识别中、成功、失败均可查看。识别截图会压缩后保存在应用私有目录，用于详情核对。账单与任务共享同一张图片。已关联账单的付款及退款截图随识别历史保留，按第 1 次、第 2 次顺序核对。未关联的成功任务截图默认保留30天，失败截图7天，并按200MiB容量预算清理；仍被账单历史或待识别任务引用的图片继续保留。清理截图不删除账单、识别历史和商户图标，缺失图片会明确提示。删除最后一个引用后释放图片。完整 ZIP 备份包含账单、识别历史、截图、商户图标、账户及分类，相同图片只保存一次；支持恢复旧版 JSON。账单 CSV 可导出全部月份的已入账收支，通用格式保留商户与订单号，也提供钱迹官方模板格式。失败识别任务不作为账单导出，也不进入完整备份。"
        val p3="此版本不再读取短信和其他应用通知。没有显示前台结果页的后台代扣可能漏记，可打开交易详情后摇一摇补录。暂停自动识别与关闭摇一摇分别生效；撤销无障碍授权会同时停止两种截图功能。"
        if(sheet.isThemeTwo) {
            sheet.badgeRow(listOf(
                "本机识别" to PanelTone.MINT,
                "离线可用" to PanelTone.SKY,
                "账号可控同步" to PanelTone.PEACH,
            ))
            sheet.card(PanelTone.WELL) {
                addView(sheet.text("数据保存与账号同步",14,sheet.ink,true))
                addView(sheet.text(p1,13,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
            }
            sheet.card(PanelTone.SURFACE) {
                addView(sheet.text("本机识别与截图管理",14,sheet.ink,true))
                addView(sheet.text(p2,13,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
            }
            sheet.card(PanelTone.WELL) {
                addView(sheet.text("权限与采集边界",14,sheet.ink,true))
                addView(sheet.text(p3,13,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
            }
        } else {
            sheet.content.addView(sheet.text("$p1\n\n$p2\n\n$p3",14,sheet.muted))
        }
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
        val eventCount=snapshot.getJSONArray("events").length()
        val sheet=MintDialog(this,NativePanelId.DIAGNOSTICS,"调试与诊断",if(active)"限时调试正在记录 · 最多 15 分钟" else "调试记录未开启")
        if(sheet.isThemeTwo) {
            sheet.card(if(active)PanelTone.MINT else PanelTone.WELL) {
                addView(sheet.badge(if(active)"记录中 · 限时 15 分钟" else "未开启", if(active)PanelTone.MINT else PanelTone.BUTTER), LinearLayout.LayoutParams(-2,-2))
                addView(sheet.text("已记录 $eventCount 条执行事件",16,sheet.ink,true).apply { setPadding(0,sheet.dp(8),0,0) })
                addView(sheet.text("仅保存技术状态，不采集普通聊天、验证码或截图。日志只在本机保存，最多 300 条，15 分钟后停止采集，超过一天的内容在下次打开或导出时清理。",13,sheet.muted).apply { setPadding(0,sheet.dp(6),0,0) })
            }
            sheet.label("使用步骤")
            sheet.card(PanelTone.SURFACE) {
                addView(sheet.text("1 · 开启 15 分钟调试\n2 · 在微信 / 支付宝完成一笔交易，或复现摇一摇问题\n3 · 回到这里停止记录，导出诊断文件",14,sheet.ink))
                addView(sheet.text("记录应用选择、功能开关、服务连接、支付页面候选匹配或跳过原因、截图和识别任务的执行状态。小米自启动、后台锁为手动确认项，无法由应用可靠检测。",12,sheet.muted).apply { setPadding(0,sheet.dp(8),0,0) })
            }
            if(active)sheet.action("停止调试记录",true) { ledger.executionLog.stop();sheet.dismiss();showDiagnostics() }
            else sheet.action("开启 15 分钟调试",true) {
                ledger.executionLog.start()
                ledger.executionLog.event("system","permissions","session_start",net.ankio.ledger.data.RecognitionDiagnostics.permissions(ledger))
                sheet.dismiss();message("调试已开启，请复现问题后导出诊断")
            }
            sheet.optionRow("导出完整诊断文件") { sheet.dismiss();exportDiagnostics() }
            sheet.optionRow("清空调试日志") { ledger.executionLog.clear();sheet.dismiss();message("调试已停止，日志已清空") }
        } else {
            sheet.content.addView(sheet.text("记录应用选择、功能开关、服务连接、支付页面候选匹配或跳过原因、截图和识别任务的执行状态。小米自启动、后台锁为手动确认项，无法由应用可靠检测。\n\n仅保存技术状态，不采集普通聊天、验证码或截图。日志只在本机保存，最多 300 条，15 分钟后停止采集，超过一天的内容在下次打开或导出时清理。",14,sheet.muted))
            sheet.label("使用步骤")
            sheet.content.addView(sheet.text("1 · 开启 15 分钟调试\n2 · 在微信 / 支付宝完成一笔交易，或复现摇一摇问题\n3 · 回到这里停止记录，导出诊断文件",14,sheet.ink))
            sheet.label("当前已记录 $eventCount 条执行事件")
            if(active)sheet.action("停止调试记录",true) { ledger.executionLog.stop();sheet.dismiss();showDiagnostics() }
            else sheet.action("开启 15 分钟调试",true) {
                ledger.executionLog.start()
                ledger.executionLog.event("system","permissions","session_start",net.ankio.ledger.data.RecognitionDiagnostics.permissions(ledger))
                sheet.dismiss();message("调试已开启，请复现问题后导出诊断")
            }
            sheet.action("导出完整诊断文件") { sheet.dismiss();exportDiagnostics() }
            sheet.action("清空调试日志") { ledger.executionLog.clear();sheet.dismiss();message("调试已停止，日志已清空") }
            sheet.action("关闭") { sheet.dismiss() }
        }
        sheet.show()
    }
    fun showAbout(origin:android.graphics.RectF?=null,originRadius:Float?=null) {
        if(modelPage?.isClosing==true)modelPage?.dismiss(false)
        if(modelPage!=null)return
        val sheet=MintDialog(this,NativePanelId.ABOUT,"77记账","把日子记在一起 · ${BuildConfig.VERSION_NAME}")
        var afterDismiss:(()->Unit)?=null
        if(sheet.isThemeTwo) {
            val verDisplay = "v${BuildConfig.VERSION_NAME.removePrefix("v")}"
            sheet.card(PanelTone.PEACH) {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                addView(
                    ImageView(this@MainActivity).apply {
                        setImageResource(R.drawable.zhiyu_icon)
                        scaleType = ImageView.ScaleType.CENTER_CROP
                        background = GradientDrawable().apply {
                            setColor(Color.WHITE)
                            cornerRadius = sheet.dp(15).toFloat()
                        }
                        clipToOutline = true
                        importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
                    },
                    LinearLayout.LayoutParams(sheet.dp(52), sheet.dp(52)).apply { marginEnd = sheet.dp(14) },
                )
                addView(
                    LinearLayout(this@MainActivity).apply {
                        orientation = LinearLayout.VERTICAL
                        addView(sheet.text("77记账", 17, sheet.ink, true))
                        addView(sheet.text("把日子记在一起", 13, sheet.muted).apply { setPadding(0, sheet.dp(2), 0, sheet.dp(6)) })
                        addView(sheet.badge("版本 $verDisplay", PanelTone.SURFACE), LinearLayout.LayoutParams(-2, -2))
                    },
                    LinearLayout.LayoutParams(0, -2, 1f),
                )
            }
            sheet.badgeRow(listOf(
                "自动识别" to PanelTone.PEACH,
                "多账本资产" to PanelTone.BUTTER,
                "预算与心愿" to PanelTone.MINT,
                "本地备份" to PanelTone.SKY,
            ))
            sheet.card(PanelTone.MINT) {
                addView(sheet.text("本地优先 · 安心记账", 14, 0xFF237855.toInt(), true))
                addView(sheet.text("无需配置，识别在本机完成，截图与账本默认保存在本机，随时可离线使用。", 13, sheet.muted).apply { setPadding(0, sheet.dp(5), 0, 0) })
            }
            sheet.action("检查新版本", true) { checkAppUpdate() }
            sheet.optionRow("许可与第三方声明") { afterDismiss={ showLicensesPage(returnToNativeAbout = true) };sheet.dismiss() }
        } else {
            sheet.label("为什么做这个 App")
            sheet.content.addView(sheet.text("平时想把账记清楚，却总会遇到这些小麻烦：付款时忘了记，月底想补又记不清；账单散在不同应用里，手动一笔笔填也很费时间。\n\n所以做了77记账，希望把日常记账变得简单一点。能识别的收支少填几步，需要补充的账单随时记录，让每个月的钱花在哪里更清楚。\n\n无需配置，识别在本机完成，截图和账本保存在本机。",15,sheet.ink))
            sheet.action("检查新版本", true) { checkAppUpdate() }
            sheet.action("许可与第三方声明") { afterDismiss={ showLicensesPage(returnToNativeAbout = true) };sheet.dismiss() }
        }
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

    internal fun checkAppUpdateInline(requestId: String) {
        if (checkingAppUpdate) return
        checkingAppUpdate = true
        uiScope.launch {
            val payload = JSONObject().put("requestId", requestId)
            try {
                val ops = ledger.cloud.fetchAppOpsConfig()
                if (isFinishing || isDestroyed) return@launch
                val release = ops.optJSONObject("release") ?: JSONObject()
                val latestCode = release.optInt("latestVersionCode", 1)
                val latestName = release.optString("latestVersionName", BuildConfig.VERSION_NAME).trim()
                    .ifEmpty { BuildConfig.VERSION_NAME }
                val releaseNotes = release.optString("releaseNotes", "").trim()
                val downloadUrl = release.optString("downloadUrl", "").trim()
                val hasUpdate = latestCode > BuildConfig.VERSION_CODE
                payload.put("ok", true)
                    .put("hasUpdate", hasUpdate)
                    .put("currentVersion", BuildConfig.VERSION_NAME)
                if (hasUpdate) {
                    ledger.cloud.markUpdateBadgeSeen(latestCode)
                    payload.put(
                        "appUpdate",
                        JSONObject()
                            .put("latestVersionCode", latestCode)
                            .put("latestVersionName", latestName.removePrefix("v").removePrefix("V"))
                            .put("releaseNotes", releaseNotes)
                            .put("downloadUrl", downloadUrl)
                            .put("unread", false)
                            .put("hasNewBadge", false)
                            .put("bannerDismissed", false),
                    )
                }
                payload.put("releaseChangelog", ledger.cloud.currentReleaseChangelog())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                payload.put("ok", false).put("error", "检查更新失败，请检查网络连接后重试")
            } finally {
                checkingAppUpdate = false
            }
            if (ready && !isDestroyed) {
                webView.evaluateJavascript("window.ThemeTwoAbout&&window.ThemeTwoAbout.onCheckUpdateDone($payload)", null)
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
        val notes = releaseNotes.ifEmpty { "包含性能优化与体验改进，建议升级体验。" }
        if (sheet.isThemeTwo) {
            sheet.card(PanelTone.PEACH) {
                addView(sheet.badge("推荐升级", PanelTone.PEACH), LinearLayout.LayoutParams(-2, -2))
                addView(sheet.text("$currentDisplay  →  $nextDisplay", 18, sheet.ink, true).apply { setPadding(0, sheet.dp(8), 0, 0) })
            }
            sheet.label("更新说明")
            sheet.card(PanelTone.WELL) {
                addView(sheet.text(notes, 14, sheet.ink))
            }
        } else {
            sheet.label("更新说明")
            sheet.content.addView(sheet.text(notes, 14, sheet.ink))
        }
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
    private fun showLicenses() = showLicensesPage(returnToNativeAbout = true)

    internal fun showLicensesPage(
        origin: android.graphics.RectF? = null,
        originRadius: Float? = null,
        returnToNativeAbout: Boolean = true,
    ) {
        if (modelPage?.isClosing == true) modelPage?.dismiss(false)
        if (modelPage != null) return
        val sheet=MintDialog(this,NativePanelId.LICENSES,"许可与第三方声明")
        val licenseSummary = "77记账项目源码采用 GNU GPL v3.0（GPL-3.0-only）开源许可；分发衍生版本时请保留原始许可声明并提供对应源码。\n\n内置识别使用 ${net.ankio.ledger.BuildConfig.LOCAL_OCR_LABEL}，另使用 AndroidX、Kotlin 等基础库；这些第三方开源组件保留各自许可与署名。\n\nFont Awesome：代码 MIT、字体 SIL OFL 1.1、图标 CC BY 4.0。银行标识权利属于各银行。"
        var afterDismiss:(()->Unit)?=null
        if(sheet.isThemeTwo) {
            sheet.card(PanelTone.WELL) {
                addView(sheet.badge("GNU GPL v3.0", PanelTone.MINT), LinearLayout.LayoutParams(-2, -2))
                addView(sheet.text(licenseSummary, 13, sheet.muted).apply { setPadding(0, sheet.dp(8), 0, 0) })
            }
            sheet.optionRow("查看 GNU GPL v3.0 全文") { afterDismiss={ showOfflineNotices(false,true,returnToNativeAbout) };sheet.dismiss() }
            sheet.optionRow("查看第三方依赖声明") { afterDismiss={ showOfflineNotices(false,false,returnToNativeAbout) };sheet.dismiss() }
            sheet.optionRow("字体与图标声明") { afterDismiss={ showOfflineNotices(true,false,returnToNativeAbout) };sheet.dismiss() }
            sheet.action("返回关于77记账",true) {
                if(returnToNativeAbout)afterDismiss={ showAbout() }
                sheet.dismiss()
            }
        } else {
            sheet.content.addView(sheet.text(licenseSummary,14,sheet.muted))
            sheet.action("查看 GNU GPL v3.0 全文") { afterDismiss={ showOfflineNotices(false,true,returnToNativeAbout) };sheet.dismiss() }
            sheet.action("查看第三方依赖声明") { afterDismiss={ showOfflineNotices(false,false,returnToNativeAbout) };sheet.dismiss() }
            sheet.action("字体与图标声明") { afterDismiss={ showOfflineNotices(true,false,returnToNativeAbout) };sheet.dismiss() }
            sheet.action("返回关于77记账",true) {
                if(returnToNativeAbout)afterDismiss={ showAbout() }
                sheet.dismiss()
            }
        }
        sheet.onPageDismiss { if(!isFinishing&&!isDestroyed)afterDismiss?.invoke() }
        sheet.showEmbedded(this,origin,originRadius,"licenses-page")
    }
    private fun showOfflineNotices(fonts:Boolean,projectLicense:Boolean=false,returnToNativeAbout:Boolean=true) {
        val sheet=MintDialog(this,NativePanelId.OFFLINE_NOTICE,if(projectLicense)"GNU GPL v3.0 开源许可" else if(fonts)"字体与图标声明" else "第三方依赖声明")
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
            else loadUrl("file:///android_asset/licenses/${if(projectLicense)"project-license.txt" else "index.html"}")
        }
        var returning=false
        val viewerHeight=(resources.displayMetrics.heightPixels*.55f).toInt()
        if(sheet.isThemeTwo) {
            val container=FrameLayout(this).apply {
                background=GradientDrawable().apply {
                    setColor(Color.rgb(247,244,241))
                    cornerRadius=sheet.dp(16).toFloat()
                    setStroke(sheet.dp(1).coerceAtLeast(1),Color.rgb(239,234,229))
                }
                clipToOutline=true
                val pad=sheet.dp(1).coerceAtLeast(1)
                setPadding(pad,pad,pad,pad)
                addView(viewer,FrameLayout.LayoutParams(-1,viewerHeight))
            }
            sheet.content.addView(container,LinearLayout.LayoutParams(-1,-2))
            sheet.fixedActions(
                sheet.button("返回许可说明",true).apply { setOnClickListener { returning=true;sheet.dismiss() } }
            )
        } else {
            sheet.content.addView(viewer,LinearLayout.LayoutParams(-1,viewerHeight))
            sheet.action("返回许可说明",true) { returning=true;sheet.dismiss() }
        }
        sheet.onPageDismiss { viewer.destroy();if(returning&&!isFinishing&&!isDestroyed)showLicensesPage(returnToNativeAbout=returnToNativeAbout) }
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
        const val OPEN_RECORD="net.ankio.ledger.OPEN_RECORD";const val IMAGE_REQUEST=10; const val EXPORT_REQUEST=11; const val RESTORE_REQUEST=12; const val DIAGNOSTICS_REQUEST=13;const val CSV_GENERAL_REQUEST=14;const val CSV_QIANJI_REQUEST=15;const val CSV_IMPORT_REQUEST=16;private const val WISH_PHOTO_REQUEST=17;private const val SCREENSHOT_REVIEW_REQUEST=18;private const val CATEGORY_ICON_PHOTO_REQUEST=19;private const val ASSET_IMAGE_REVIEW_REQUEST=20;private const val AUTO_BACKUP_TREE_REQUEST=21;private const val REIMBURSE_PACK_EXPORT_REQUEST=22;private const val COOLING_PHOTO_REQUEST=23;private const val REIMBURSE_SCREENSHOT_REQUEST=24;private const val REIMBURSE_INVOICE_REQUEST=25;private const val SPLIT_RECEIPT_IMAGES_REQUEST=26;private const val SAVINGS_NOTIFICATION_REQUEST=710;private const val CHECKUP_NOTIFICATION_REQUEST=711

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
