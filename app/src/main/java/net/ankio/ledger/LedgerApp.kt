package net.ankio.ledger

import android.app.Application
import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.ocr.RecognitionSession
import net.ankio.ledger.ocr.OcrClient
import net.ankio.ledger.capture.ImageImporter
import net.ankio.ledger.data.*

class LedgerApp : Application() {
    override fun onCreate() {
        super.onCreate()
        net.ankio.ledger.security.SecurityGuard.enforceProcessIntegrity(this)
        getSharedPreferences("ledger_cloud", Context.MODE_PRIVATE).registerOnSharedPreferenceChangeListener(reminderBookChange)
        recognitionSession
        getSystemService(android.app.NotificationManager::class.java).apply {
            // Remove the previous version's runtime/result channels during upgrade.
            listOf("shake_ledger","capture_repair","capture_feedback").forEach(::deleteNotificationChannel)
        }
        scope.launch {
            try {
                tasks.recoverInterrupted(preserveCurrentSession=true)
                taskRecovery.complete(Unit)
            } catch (error: Throwable) {
                taskRecovery.completeExceptionally(error)
                throw error
            }
            store.readableDatabase
            store.purgeExpiredDeletes().forEach(tasks::deleteForRecord)
            store.pendingDeletion()?.let { deletion ->
                scope.launch {
                    delay((deletion.expiresAt-System.currentTimeMillis()).coerceAtLeast(0)+150)
                    store.purgeExpiredDeletes().forEach(tasks::deleteForRecord);changed()
                }
            }
            for(record in store.merchantLabelRepairCandidates()) {
                val image=store.screenshot(record.id)?:continue
                runCatching {
                    val result=net.ankio.ledger.ocr.LocalRecognitionClient(this@LedgerApp).recognizePrepared(image,
                        receivedAt=record.capture.receivedAt,origin=record.capture.origin)
                    result.bill?.let { store.repairMerchantLabel(record.id,it,result.merchantIcon) }
                }
            }
            store.discardRejectedDrafts().forEach { (id,message) -> tasks.skipRefundReceipt(id,message) }
            store.discardStandaloneRefundReceipts().forEach { tasks.skipRefundReceipt(it) }
            store.reconcilePendingRefunds().forEach { (from,to) -> tasks.reassignRecord(from,to) }
            store.reconcilePendingDuplicates().forEach { (from,to) ->
                val cents=store.get(to)?.bill?.amountCents
                tasks.reassignRecord(from,to,if(cents==null)"已记账" else "已记账 ¥${net.ankio.ledger.core.Money.format(cents)}")
            }
            screenshots.cleanup()
            runCatching { DirectionFiveStore.reconcileRecurringPlans(store) }
            changed();captureQueue.resume()
        }
    }
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    internal val taskRecovery = CompletableDeferred<Unit>()
    val revision = MutableStateFlow(0L)
    private val stores=java.util.concurrent.ConcurrentHashMap<String,LedgerStore>()
    private val taskStores=java.util.concurrent.ConcurrentHashMap<String,RecognitionTasks>()
    private val activeUser get()=getSharedPreferences("ledger_cloud",Context.MODE_PRIVATE).getString("active_user","")!!
    fun storeForUser(user:String):LedgerStore {
        require(user.isEmpty() || java.util.UUID.fromString(user).toString()==user)
        return stores.getOrPut(user) { LedgerStore(this,if(user.isEmpty())"ledger.db" else "ledger-cloud-$user.db") }
    }
    val store get()=storeForUser(activeUser)
    val tasks get()=taskStores.getOrPut(activeUser) { RecognitionTasks(this,if(activeUser.isEmpty())"recognition.db" else "recognition-cloud-$activeUser.db") }
    val cloud by lazy { net.ankio.ledger.cloud.CloudSync(this) }
    val liveMarket by lazy { LiveMarketService(this) }
    val cryptoPortfolio by lazy { CryptoPortfolioSyncService(this, liveMarket) }
    internal val savingsReminders by lazy { SavingsReminders(this) }
    private val reminderBookChange = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
        if (key == "active_user") {
            scope.launch { savingsReminders.reconcile() }
            net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(this)
        }
    }
    val screenshots by lazy { ScreenshotStore.get(this) }
    internal val wishPhotos by lazy { WishPhotos(this) }
    internal val coolingPhotos by lazy { CoolingPhotos(this) }
    internal val reimburseInvoices by lazy { ReimbursementInvoices(this) }
    internal val categoryIcons by lazy { CategoryIcons(this) }
    val captureQueue by lazy { net.ankio.ledger.capture.PaymentRecognitionQueue(this) }
    val executionLog by lazy { ExecutionLog(this) }
    val channels by lazy { ChannelSettings(this) }
    val shakeRuntime by lazy { net.ankio.ledger.capture.ShakeRuntime(this) }
    val captureHealth by lazy { net.ankio.ledger.capture.CaptureHealth(this) }
    val recognitionSession by lazy { RecognitionSession(this) }
    val recognizer by lazy { OcrClient(this) }
    val importer by lazy { ImageImporter(this) }
    internal val screenshotBatch by lazy { net.ankio.ledger.capture.ScreenshotBatchImporter(this) }
    internal val assetImageBatch by lazy { net.ankio.ledger.capture.AssetImageImporter(this) }
    val coordinator by lazy { CaptureCoordinator(this) }
    fun targetCaptureBookUid(): String? = store.activeBookUid()?.takeIf { cloud.isVipActive() }
    fun localChanged() {
        revision.value = System.nanoTime()
        net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(this)
    }
    fun changed() { localChanged();cloud.schedule() }
}

val Context.ledger: LedgerApp get() = applicationContext as LedgerApp
