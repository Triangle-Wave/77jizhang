package net.ankio.ledger.capture

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.PixelFormat
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.animation.PathInterpolator
import android.widget.Toast
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.theme.InteractiveRecognitionCapsuleView
import net.ankio.ledger.ui.theme.NativeAppearance
import org.json.JSONObject

/** Result feedback supports in-place quick edits or opens its saved bill; removed before every screenshot. */
class RecognitionBanner(private val service: Context) {
    private val handler = Handler(Looper.getMainLooper())
    private val windows = service.getSystemService(WindowManager::class.java)
    private val editMutex = Mutex()
    private var view: View? = null
    private var ownedBitmap: Bitmap? = null
    private var hide: Runnable? = null

    @Volatile private var lastWindowType = 0
    @Volatile private var lastFailure = ""
    @Volatile private var delivery = "not_shown"
    internal val attached get() = view?.isAttachedToWindow == true

    fun diagnostics() = JSONObject()
        .put("delivery", delivery)
        .put("windowType", lastWindowType)
        .put("lastFailure", lastFailure)
        .put("attached", attached)

    fun show(message: String, loading: Boolean = false, onRepair: (() -> Unit)? = null, recordId: Long? = null) {
        handler.post {
            removeNow()
            val display = compactMessage(message)
            val app = service.applicationContext as? LedgerApp
            val appearance = AppAppearance.current(service)
            val openIntent = buildOpenIntent(recordId)
            val record = if (!loading && onRepair == null && recordId != null && recordId > 0L && app != null) {
                runCatching { app.store.get(recordId) }.getOrNull()
            } else {
                null
            }
            val config = app?.channels?.capsuleConfig() ?: CapsuleUserConfig()
            val billAmountCents = record?.bill?.amountCents
            val billDirection = record?.bill?.direction
            if (app != null && record != null && record.state == RecordState.POSTED &&
                billAmountCents != null && billDirection != null
            ) {
                if (config.mode == InteractiveCapsuleModel.MODE_MINIMAL) {
                    val label = record.bill.merchant.ifBlank { record.bill.category }
                    val signed = InteractiveCapsuleModel.formatSignedAmount(billAmountCents, billDirection)
                    showPlainBanner(
                        appearance = appearance,
                        display = "✓ $label $signed",
                        loading = false,
                        onRepair = null,
                        openIntent = openIntent,
                        timeoutMs = InteractiveCapsuleModel.MINIMAL_TIMEOUT_MS,
                    )
                } else {
                    showInteractiveCapsule(app, appearance, record, openIntent, config)
                }
            } else {
                showPlainBanner(
                    appearance = appearance,
                    display = display,
                    loading = loading,
                    onRepair = onRepair,
                    openIntent = openIntent,
                    timeoutMs = config.durationMs,
                )
            }
            app?.executionLog?.event("ocr", "feedback", delivery, diagnostics())
        }
    }

    private fun buildOpenIntent(recordId: Long?): Intent? = recordId?.takeIf { it > 0L }?.let { id ->
        Intent(service, MainActivity::class.java).apply {
            action = MainActivity.OPEN_RECORD
            putExtra("recordId", id)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
    }

    private fun showInteractiveCapsule(
        app: LedgerApp,
        appearance: NativeAppearance,
        initialRecord: LedgerRecord,
        openIntent: Intent?,
        config: CapsuleUserConfig,
    ) {
        val store = app.store
        val direction = requireNotNull(initialRecord.bill.direction)
        val amountCents = requireNotNull(initialRecord.bill.amountCents)
        val initialData = buildCapsuleData(app, store, initialRecord, fixedCategories = null, config = config)
        val merchantBitmap = runCatching {
            store.merchantIcon(initialRecord.id)?.let { bytes ->
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            }
        }.getOrNull()
        ownedBitmap = merchantBitmap
        val iconBook = store.databaseName

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            InteractiveCapsuleModel.collapsedWindowFlags(interactive = true),
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = dp(16)
        }

        var currentData = initialData
        var hasEdited = false
        var editInFlight = false
        var editGeneration = 0L
        var closing = false
        lateinit var capsuleView: InteractiveRecognitionCapsuleView

        fun scheduleCurrentTimeout() {
            if (closing || view !== capsuleView) return
            val delay = when {
                !capsuleView.isExpanded -> config.durationMs
                hasEdited -> InteractiveCapsuleModel.POST_EDIT_DISMISS_MS
                else -> InteractiveCapsuleModel.EXPANDED_IDLE_TIMEOUT_MS
            }
            scheduleHide(capsuleView, delay)
        }

        fun smoothCollapseAndRemove() {
            if (closing || view !== capsuleView) return
            closing = true
            cancelHide()
            if (ValueAnimator.areAnimatorsEnabled()) {
                capsuleView.animate()
                    .alpha(0f)
                    .translationY(-dp(12).toFloat())
                    .setDuration(180)
                    .withEndAction { if (view === capsuleView) removeNow() }
                    .start()
            } else {
                removeNow()
            }
        }

        fun runQuickMutation(autoDismiss: Boolean = true, statusOverride: String? = null, mutation: () -> LedgerRecord?) {
            if (closing || view !== capsuleView) return
            val myGeneration = ++editGeneration
            hasEdited = autoDismiss
            editInFlight = true
            cancelHide()
            app.scope.launch(Dispatchers.Main.immediate) {
                val outcome = runCatching {
                    withContext(Dispatchers.IO) {
                        editMutex.withLock { mutation() }
                    }
                }
                if (myGeneration == editGeneration) editInFlight = false
                if (closing || view !== capsuleView) return@launch
                outcome.onSuccess { updated ->
                    app.changed()
                    if (updated == null) {
                        closing = true
                        showPlainBanner(
                            appearance = appearance,
                            display = "账单已移除",
                            loading = false,
                            onRepair = null,
                            openIntent = null,
                            timeoutMs = 1_000L,
                        )
                    } else {
                        currentData = buildCapsuleData(app, store, updated, fixedCategories = currentData.orderedCategories, config = config)
                        capsuleView.render(currentData)
                        if (autoDismiss) {
                            capsuleView.markEditedSaved()
                            if (myGeneration == editGeneration) {
                                scheduleHide(capsuleView, InteractiveCapsuleModel.POST_EDIT_DISMISS_MS)
                            }
                        } else {
                            if (statusOverride != null) capsuleView.setStatusHint(statusOverride)
                            if (myGeneration == editGeneration) {
                                scheduleCurrentTimeout()
                            }
                        }
                    }
                }.onFailure {
                    if (myGeneration == editGeneration) {
                        scheduleCurrentTimeout()
                    }
                }
            }
        }

        capsuleView = InteractiveRecognitionCapsuleView(
            context = service,
            palette = appearance.capsulePalette,
            initialData = initialData,
            merchantIconBitmap = merchantBitmap,
            categoryIconProvider = { dir, category ->
                runCatching { app.categoryIcons.drawable(iconBook, dir, category) }.getOrNull()
            },
            onExpandRequested = {
                if (!closing && view === capsuleView && !capsuleView.isExpanded) {
                    cancelHide()
                    val targetWidth = minOf(service.resources.displayMetrics.widthPixels - dp(24), dp(400))
                    params.width = targetWidth
                    params.flags = InteractiveCapsuleModel.expandedWindowFlags()
                    val updated = runCatching { windows.updateViewLayout(capsuleView, params) }.isSuccess
                    if (!updated) {
                        removeNow()
                    } else {
                        capsuleView.setExpanded(true, animate = ValueAnimator.areAnimatorsEnabled())
                        scheduleCurrentTimeout()
                    }
                }
            },
            onCollapseRequested = { smoothCollapseAndRemove() },
            onOutsideTouch = { smoothCollapseAndRemove() },
            onUserInteraction = {
                if (!closing && capsuleView.isExpanded && !editInFlight) {
                    scheduleCurrentTimeout()
                }
            },
            onSelectCategory = { targetCategory ->
                if (targetCategory != currentData.category || currentData.subCategory.isNotEmpty()) {
                    val hasSubs = currentData.subcategoriesByParent[targetCategory].orEmpty().isNotEmpty()
                    runQuickMutation(
                        autoDismiss = !hasSubs,
                        statusOverride = if (hasSubs) "已切换「$targetCategory」" else null,
                    ) {
                        store.quickUpdateCategory(initialRecord.id, targetCategory, "", rememberMerchant = false)
                    }
                } else {
                    scheduleCurrentTimeout()
                }
            },
            onSelectSubCategory = { targetSubCategory ->
                runQuickMutation(autoDismiss = true) {
                    store.quickUpdateCategory(
                        id = initialRecord.id,
                        targetCategory = currentData.category,
                        targetSubCategory = targetSubCategory,
                        rememberMerchant = targetSubCategory.isNotEmpty(),
                    )
                }
            },
            onSelectBook = { targetBookUid ->
                val cleanTarget = store.normalizeBookUid(targetBookUid)
                if (cleanTarget == store.normalizeBookUid(currentData.bookUid)) {
                    scheduleCurrentTimeout()
                } else if (cleanTarget == null || app.cloud.isVipActive() || store.isAaCapableBook(cleanTarget)) {
                    runQuickMutation { store.quickSwitchBook(initialRecord.id, cleanTarget) }
                }
            },
            onToggleReimburse = {
                runQuickMutation { store.quickToggleReimburse(initialRecord.id) }
            },
            onUndo = {
                if (!closing && view === capsuleView) {
                    closing = true
                    cancelHide()
                    capsuleView.setUndoWorking(true)
                    app.scope.launch(Dispatchers.Main.immediate) {
                        val undone = runCatching {
                            withContext(Dispatchers.IO) {
                                editMutex.withLock {
                                    val deleted = store.softDelete(initialRecord.id)
                                    app.tasks.markUndoneForRecord(initialRecord.id, "已撤销本笔入账")
                                    deleted
                                }
                            }
                        }.getOrDefault(false)
                        app.changed()
                        if (view === capsuleView) {
                            showPlainBanner(
                                appearance = appearance,
                                display = if (undone) "已撤销本笔入账" else "账单已移除",
                                loading = false,
                                onRepair = null,
                                openIntent = null,
                                timeoutMs = InteractiveCapsuleModel.UNDO_FEEDBACK_MS,
                            )
                        }
                    }
                }
            },
            onOpenDetails = {
                removeNow()
                openIntent?.let { intent -> runCatching { service.startActivity(intent) } }
            },
        )

        val fallbackMessage = "${if (direction == net.ankio.ledger.core.Direction.INCOME) "已记收入" else "已记账"} ¥${net.ankio.ledger.core.Money.format(amountCents)}"
        if (attachOverlayView(capsuleView, params, fallbackMessage)) {
            capsuleView.startCollapsedCountdown(config.durationMs)
            scheduleHide(capsuleView, config.durationMs)
        }
    }

    private fun buildCapsuleData(
        app: LedgerApp,
        store: LedgerStore,
        record: LedgerRecord,
        fixedCategories: List<String>?,
        config: CapsuleUserConfig,
    ): InteractiveCapsuleData {
        val direction = requireNotNull(record.bill.direction)
        val orderedCategories = fixedCategories ?: InteractiveCapsuleModel.orderCategories(
            currentCategory = record.bill.category,
            direction = direction,
            allCategories = store.categoriesForDirection(direction),
            recentCategories = store.recentCategoriesForDirection(direction),
        )
        val normalizedBook = store.normalizeBookUid(record.bookUid)
        val isVip = app.cloud.isVipActive()
        val allowedBooks = store.books().filter { book ->
            isVip || store.isAaCapableBook(book.uid) || book.uid.equals(normalizedBook, ignoreCase = true)
        }
        return InteractiveCapsuleData(
            recordId = record.id,
            merchant = record.bill.merchant,
            amountCents = requireNotNull(record.bill.amountCents),
            direction = direction,
            category = record.bill.category,
            bookUid = normalizedBook,
            reimburseStatus = record.reimburseStatus,
            note = record.note,
            orderedCategories = orderedCategories,
            bookOptions = InteractiveCapsuleModel.buildBookOptions(allowedBooks),
            originLabel = InteractiveCapsuleModel.resolveOriginLabel(record.capture.origin),
            durationMs = config.durationMs,
            quickCategory = config.quickCategory,
            quickBook = config.quickBook,
            quickReimburse = config.quickReimburse,
            quickUndo = config.quickUndo,
            subCategory = record.subCategory,
            subcategoriesByParent = store.subcategoriesMap(direction),
        )
    }

    private fun showPlainBanner(
        appearance: NativeAppearance,
        display: String,
        loading: Boolean,
        onRepair: (() -> Unit)?,
        openIntent: Intent?,
        timeoutMs: Long,
    ) {
        removeNow()
        val row = appearance.recognitionBanner(service, display, loading)
        if (onRepair != null) {
            row.setOnClickListener { removeNow(); onRepair() }
        } else if (openIntent != null) {
            row.setOnClickListener { removeNow(); runCatching { service.startActivity(openIntent) } }
        }
        if (onRepair != null || openIntent != null) {
            row.contentDescription = if (onRepair != null) "$display，点击补齐设置" else "$display，点击查看账单"
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            InteractiveCapsuleModel.collapsedWindowFlags(interactive = onRepair != null || openIntent != null),
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = dp(16)
        }
        if (attachOverlayView(row, params, display) && !loading) {
            scheduleHide(row, timeoutMs)
        }
    }

    private fun attachOverlayView(target: View, params: WindowManager.LayoutParams, fallbackToast: String): Boolean {
        var added = false
        lastFailure = ""
        lastWindowType = 0
        try {
            windows.addView(target, params)
            view = target
            lastWindowType = params.type
            added = true
        } catch (error: Exception) {
            lastFailure = error.javaClass.simpleName
            if (target.isAttachedToWindow) runCatching { windows.removeViewImmediate(target) }
        }
        if (added) {
            delivery = "capsule"
            if (ValueAnimator.areAnimatorsEnabled()) {
                target.alpha = 0f
                target.translationY = dp(52).toFloat()
                target.animate()
                    .alpha(1f)
                    .translationY(0f)
                    .setDuration(440)
                    .setInterpolator(PathInterpolator(0.16f, 1f, 0.3f, 1f))
                    .start()
            }
        } else {
            view = null
            releaseOwnedBitmap()
            delivery = "toast"
            Toast.makeText(service, fallbackToast, Toast.LENGTH_LONG).show()
        }
        return added
    }

    private fun scheduleHide(targetView: View, delayMs: Long) {
        cancelHide()
        val runnable = Runnable {
            if (view !== targetView) return@Runnable
            if (ValueAnimator.areAnimatorsEnabled()) {
                targetView.animate()
                    .alpha(0f)
                    .translationY(-dp(12).toFloat())
                    .setDuration(220)
                    .withEndAction { if (view === targetView) removeNow() }
                    .start()
            } else {
                removeNow()
            }
        }
        hide = runnable
        handler.postDelayed(runnable, delayMs)
    }

    private fun cancelHide() {
        hide?.let(handler::removeCallbacks)
        hide = null
    }

    private fun dp(n: Int): Int = (n * service.resources.displayMetrics.density).toInt()

    private fun compactMessage(message: String): String = when {
        message.startsWith("已记账 ¥") || message.startsWith("已记收入 ¥") -> message
        "全额退款" in message -> "已全额退款，不予记账"
        "这是退款记录" in message || message == net.ankio.ledger.core.StandaloneRefundReceipt.MESSAGE -> "退款记录，不予记账"
        "无法确认账单窗口" in message -> "请收起浮层后重试"
        "页面正在切换" in message || "页面已经切换" in message -> "页面已切换，请重试"
        "不是已支持的应用" in message -> "请进入支持的账单页面"
        "截图" in message && ("无法" in message || "不能" in message) -> "当前页面无法截图"
        "无障碍" in message || "页面识别权限" in message -> DevicePermissionGuidance.current.permissionMessage
        "未识别到" in message -> "未识别到金额，请重试"
        "正在识别" in message -> "正在识别…"
        message.length <= 20 -> message
        "识别失败" in message -> "识别失败，请重试"
        "权限" in message -> "权限不足，请检查设置"
        else -> message.replace("\n", " ").take(19) + "…"
    }

    private fun releaseOwnedBitmap() {
        val bitmap = ownedBitmap
        ownedBitmap = null
        if (bitmap != null && !bitmap.isRecycled) {
            bitmap.recycle()
        }
    }

    fun removeNow() {
        cancelHide()
        view?.let {
            it.animate().cancel()
            (it as? InteractiveRecognitionCapsuleView)?.clearOwnedImages()
            try {
                windows.removeViewImmediate(it)
            } catch (_: Exception) {
            }
        }
        view = null
        releaseOwnedBitmap()
    }

    fun close() {
        handler.post { removeNow() }
    }
}
