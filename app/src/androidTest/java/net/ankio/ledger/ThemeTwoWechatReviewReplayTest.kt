package net.ankio.ledger

import android.app.UiAutomation
import android.accessibilityservice.AccessibilityService
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import net.ankio.ledger.capture.CaptureProcessor
import net.ankio.ledger.capture.ScreenCaptureService
import net.ankio.ledger.capture.captureServiceComponent
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.PaymentApps
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.IngestResult
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.theme.second.ThemeTwoAppearance
import org.junit.Assert.*
import org.junit.Assume.assumeNotNull
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.MessageDigest

/** Opt-in replay against the active local book. Leaves the confirmed and closed examples for acceptance. */
@RunWith(AndroidJUnit4::class)
class ThemeTwoWechatReviewReplayTest {
    @Test fun replayExistingReceiptAndUseTheRealOverlay() = runBlocking {
        val args = InstrumentationRegistry.getArguments()
        val name = args.getString("wechatReplay")
        assumeNotNull("Use an explicit local receipt image and book", name)
        require(name!!.matches(Regex("[A-Za-z0-9_-]+\\.(png|jpg|webp)")))
        val app = ApplicationProvider.getApplicationContext<LedgerApp>()
        check(AppAppearance.current(app) === ThemeTwoAppearance)
        val automation = InstrumentationRegistry.getInstrumentation()
            .getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
        // Starting instrumentation force-stops the target; reconnect the real OS service in this process.
        automation.adoptShellPermissionIdentity("android.permission.WRITE_SECURE_SETTINGS")
        try {
            val resolver = app.contentResolver
            val serviceComponent = captureServiceComponent(app).flattenToString()
            val otherServices = Settings.Secure.getString(resolver, "enabled_accessibility_services").orEmpty()
                .split(':').filter { it.isNotBlank() && it != serviceComponent }
            check(Settings.Secure.putString(resolver, "enabled_accessibility_services", otherServices.joinToString(":")))
            await("system cleared the previous service binding") {
                val state = ParcelFileDescriptor.AutoCloseInputStream(automation.executeShellCommand("dumpsys accessibility"))
                    .bufferedReader().use { it.readText() }
                if (state.lineSequence().none { "Enabled services:" in it && serviceComponent in it }) true else null
            }
            check(Settings.Secure.putString(resolver, "enabled_accessibility_services", (otherServices + serviceComponent).joinToString(":")))
            check(Settings.Secure.putInt(resolver, "accessibility_enabled", 1))
        } finally { automation.dropShellPermissionIdentity() }
        val service = await("page recognition service") { ScreenCaptureService.current }
        val store = app.store
        val initial = store.all().map { it.id }.toSet()
        val assetsBefore = store.accounts()
        val png = requireNotNull(BitmapFactory.decodeFile(File(app.cacheDir, name).path))
        val prepared = try { app.recognizer.prepareScreenshot(png) } finally { png.recycle() }
        app.channels.setWechatAuto(true)
        val now = System.currentTimeMillis()
        val task = captureTask(app, "pixel-$now-ocr")
        val recognized = CompletableDeferred<LedgerRecord>()
        synchronized(app.captureQueue) {
            check(app.tasks.queued(task, prepared))
            check(app.captureQueue.enqueue(task, PaymentApps.WECHAT, true,
                factory = { CaptureProcessor(app, confirmWechatAuto = true) },
                onWechatReview = { record ->
                    recognized.complete(record)
                    true
                },
                feedback = { message, loading ->
                    if (!loading) recognized.completeExceptionally(AssertionError("OCR did not open review: $message"))
                }))
        }
        val original = withTimeout(40_000) { recognized.await() }
        assertEquals(RecordState.REVIEW, store.get(original.id)?.state)
        assertEquals(assetsBefore, store.accounts())
        val hostWindow = service.windows.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }.maxByOrNull { it.layer }
        val windowId = checkNotNull(hostWindow).id
        check(service.presentWechatReview(windowId, task, original)) { "Could not present the native sheet" }
        val originalCents = requireNotNull(original.bill.amountCents)
        val updatedCents = originalCents + 22
        if (original.bill.category != "餐饮") click(automation, "餐饮")
        waitNode(automation, "确认入账")
        screenshot(automation, app, "wechat-review")

        click(automation, "修改金额", byDescription = true)
        waitNode(automation, "完成")
        if (args.getString("expectIme") == "true") {
            await("software keyboard") { service.windows.firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD } }
        }
        screenshot(automation, app, "wechat-review-keyboard")
        setText(automation, "0")
        click(automation, "完成")
        waitNode(automation, "请输入大于零的有效金额")
        assertEquals(originalCents, store.get(original.id)?.bill?.amountCents)
        setText(automation, Money.format(updatedCents))
        click(automation, "完成")
        waitNode(automation, "修改金额，-¥${Money.format(updatedCents)}", true)
        click(automation, "账单备注")
        setText(automation, "下午茶")
        click(automation, "完成")
        click(automation, "全部 ›")
        click(automation, "交通")
        click(automation, "记住该商户默认归入「交通」", byDescription = true)
        screenshot(automation, app, "wechat-review-edited")
        click(automation, "确认入账")
        val posted = await("posted receipt") { store.get(original.id)?.takeIf { it.state == RecordState.POSTED } }
        assertEquals(updatedCents, posted.bill.amountCents)
        assertEquals("交通", posted.bill.category)
        assertEquals("下午茶", posted.note)
        assertEquals("SUCCEEDED", await("successful task") { app.tasks.status(task)?.takeIf { it == "SUCCEEDED" } })
        assertEquals(initial + original.id, store.all().map { it.id }.toSet())

        // Replay both the same acquisition and the same scoped transaction with a different acquisition key.
        for (key in listOf("pixel-$now-ocr", "pixel-$now-reopen")) {
            val duplicate = captureTask(app, key)
            assertEquals(IngestResult.DuplicateSkipped,
                CaptureProcessor(app, confirmWechatAuto = true).processPrepared(prepared, Source.OCR, PaymentApps.WECHAT, duplicate) { true })
            assertEquals(initial + original.id, store.all().map { it.id }.toSet())
        }

        fun nextReceipt(sequence: Int): Pair<Long, LedgerRecord> {
            val reusedTask = captureTask(app, "pixel-$now-next-$sequence")
            val tx = "62${now}00$sequence"
            val next = store.ingest(
                original.capture.copy(text = "微信支付\n当前状态：支付成功\n交易单号：$tx", receivedAt = now + sequence),
                original.bill.copy(amountCents = originalCents + 100 + sequence, transactionId = tx, occurredAt = now + sequence),
                eventKey = requireNotNull(app.tasks.paymentIdentity(reusedTask)), confirmWechatPayment = true,
            ) as IngestResult.Saved
            assertTrue(next.needsWechatConfirmation)
            assertEquals("交通", next.record.bill.category)
            app.tasks.update(reusedTask, "REVIEW", next.record.reason, next.record.id)
            app.changed()
            return reusedTask to next.record
        }

        val (closeTask, closed) = nextReceipt(1)
        check(service.presentWechatReview(windowId, closeTask, closed))
        waitNode(automation, "交通 ✓")
        click(automation, "购物")
        click(automation, "关闭", byDescription = true)
        await("sheet closed") { if (find(automation.rootInActiveWindow, "确认入账", false) == null) true else null }
        assertEquals(RecordState.REVIEW, store.get(closed.id)?.state)
        assertEquals("交通", store.get(closed.id)?.bill?.category)
        assertEquals("REVIEW", app.tasks.status(closeTask))

        val (ignoreTask, ignored) = nextReceipt(2)
        check(service.presentWechatReview(windowId, ignoreTask, ignored))
        waitNode(automation, "确认入账")
        check(automation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK))
        await("Back dismissed the sheet") { if (find(automation.rootInActiveWindow, "确认入账", false) == null) true else null }
        automation.waitForIdle(150, 3000)
        assertEquals(RecordState.REVIEW, store.get(ignored.id)?.state)
        check(service.presentWechatReview(windowId, ignoreTask, ignored))
        click(automation, "忽略此笔")
        await("ignored task") { app.tasks.status(ignoreTask)?.takeIf { it == "SKIPPED" } }
        assertNull(store.get(ignored.id))
        assertNull(app.tasks.recordId(ignoreTask))
        val ignoredIdentity = requireNotNull(app.tasks.paymentIdentity(ignoreTask))
        assertTrue(store.hasCaptureEvent(ignoredIdentity))
        val ignoredReplay = captureTask(app, "pixel-$now-ignored-replay")
        app.tasks.diagnose(ignoredReplay, "payment_identity", ignoredIdentity)
        assertEquals(IngestResult.DuplicateSkipped,
            CaptureProcessor(app, confirmWechatAuto = true).processPrepared(prepared, Source.OCR, PaymentApps.WECHAT, ignoredReplay) { true })
        assertEquals(initial + original.id + closed.id, store.all().map { it.id }.toSet())
        assertEquals(assetsBefore, store.accounts())
        println("WECHAT_REPLAY posted=${original.id}; review=${closed.id}; ignoredTask=$ignoreTask; originalCents=$originalCents; postedCents=$updatedCents")
    }

    private fun captureTask(app: LedgerApp, key: String): Long =
        app.tasks.create(Source.OCR, "payment_auto:${PaymentApps.WECHAT}").also { id ->
            val hash = MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) }
            app.tasks.diagnose(id, "payment_identity", "payment_page:8888:$hash")
            app.tasks.diagnose(id, "capture_context", "payment_success_result:${System.currentTimeMillis()}")
        }

    private fun find(node: AccessibilityNodeInfo?, value: String, description: Boolean): AccessibilityNodeInfo? {
        node ?: return null
        val text = (if (description) node.contentDescription else node.text)?.toString()
        if (if (description) text?.startsWith(value) == true else text == value) return node
        for (i in 0 until node.childCount) find(node.getChild(i), value, description)?.let { return it }
        return null
    }

    private fun waitNode(automation: UiAutomation, value: String, description: Boolean = false): AccessibilityNodeInfo =
        await(value) { find(automation.rootInActiveWindow, value, description) }

    private fun click(automation: UiAutomation, label: String, byDescription: Boolean = false) {
        var node = waitNode(automation, label, byDescription)
        while (!node.isClickable) node = checkNotNull(node.parent) { "Not clickable: $label" }
        check(node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) { "Click failed: $label" }
        SystemClock.sleep(260)
    }

    private fun setText(automation: UiAutomation, value: String) {
        val field = await("editable input") { automation.rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable } }
        check(field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value)
        }))
    }

    private fun screenshot(automation: UiAutomation, app: LedgerApp, name: String) {
        automation.waitForIdle(200, 3000)
        val bitmap = requireNotNull(automation.takeScreenshot())
        try {
            File(app.cacheDir, "$name.png").outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
        } finally { bitmap.recycle() }
    }

    private fun <T : Any> await(label: String, block: () -> T?): T {
        val deadline = SystemClock.elapsedRealtime() + 8_000
        do {
            block()?.let { return it }
            SystemClock.sleep(100)
        } while (SystemClock.elapsedRealtime() < deadline)
        error("Timed out: $label")
    }
}
