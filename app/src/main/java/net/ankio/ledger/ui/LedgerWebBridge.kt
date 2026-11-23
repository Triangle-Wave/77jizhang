package net.ankio.ledger.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import net.ankio.ledger.BuildConfig
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.CreditCardCycle
import net.ankio.ledger.core.CreditCardSchedule
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.InstallmentPlan
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.core.PaymentApps
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerInstallments
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.SharedBookMeta
import net.ankio.ledger.data.LedgerAccount
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.AutoBackupManager
import net.ankio.ledger.data.MerchantRankItem
import net.ankio.ledger.data.AccountBucket
import net.ankio.ledger.data.AccountBanks
import net.ankio.ledger.data.AccountBalanceConflictException
import net.ankio.ledger.data.AccountCheckupItem
import net.ankio.ledger.data.AssetHistoryCalculator
import net.ankio.ledger.data.AssetRunway
import net.ankio.ledger.data.MerchantCategoryRule
import net.ankio.ledger.data.MonthlyCategoryShare
import net.ankio.ledger.data.CheckupFrequency
import net.ankio.ledger.data.CheckupReminderConfig
import java.io.File
import net.ankio.ledger.data.CustomCategory
import net.ankio.ledger.data.CategoryIcons
import net.ankio.ledger.data.LedgerReadView
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerPayments
import net.ankio.ledger.data.AdvancedBillSearch
import net.ankio.ledger.data.AnnualWrappedEngine
import net.ankio.ledger.data.LedgerWishes
import net.ankio.ledger.data.PayeeAliasAndTrialReport
import net.ankio.ledger.data.QuickSmartEntryStore
import net.ankio.ledger.data.SubscriptionAndCoolingSentinel
import net.ankio.ledger.data.WishConflict
import net.ankio.ledger.data.WishPhotos
import net.ankio.ledger.data.paymentProvider
import net.ankio.ledger.ledger
import net.ankio.ledger.ui.theme.AppAppearance
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeParseException
import java.util.UUID

/** Exposed only to the packaged ledger page; native storage remains the source of truth. */
class LedgerWebBridge(private val activity: MainActivity) {
    private val app get() = activity.ledger
    private val themeTwo get() = AppAppearance.current(activity).id == "theme-2"

    @JavascriptInterface
    fun cloudState(): String = app.cloud.state.value.toString()

    @JavascriptInterface
    fun requestVipOverview(requestId:String) {
        if(requestId.length<=48)onMain { activity.requestVipOverview(requestId) }
    }

    @JavascriptInterface
    fun redeemVipCode(requestId:String,code:String) {
        if(requestId.length<=48 && code.length<=64)onMain { activity.redeemVipCode(requestId,code) }
    }

    @JavascriptInterface
    fun requestReferralOverview(requestId: String) {
        if (requestId.length <= 48) onMain { activity.requestReferralOverview(requestId) }
    }

    @JavascriptInterface
    fun redeemReferralCode(requestId: String, code: String) {
        if (requestId.length <= 48 && code.length <= 32) onMain { activity.redeemReferralCode(requestId, code) }
    }

    @JavascriptInterface
    fun claimVipTrial(requestId: String) {
        if (requestId.length <= 48) onMain { activity.claimVipTrial(requestId) }
    }

    /** Strictly desensitized environment metadata only: booleans, SDK/app version, theme & book scope. */
    @JavascriptInterface
    fun supportDiagnostics(): String = buildSupportDiagnosticsJson().toString()

    internal fun buildSupportDiagnosticsJson(): JSONObject {
        val batteryIgnored = runCatching {
            activity.getSystemService(android.os.PowerManager::class.java)
                ?.isIgnoringBatteryOptimizations(activity.packageName) == true
        }.getOrDefault(false)
        val bookScope = if (app.store.activeBookUid() != null) "custom" else "default"
        return JSONObject()
            .put("appVersion", BuildConfig.VERSION_NAME)
            .put("themeId", AppAppearance.current(activity).id)
            .put("sdkInt", android.os.Build.VERSION.SDK_INT)
            .put("accessibilityEnabled", app.channels.permitted(ChannelSettings.Channel.OCR))
            .put("batteryOptimizationIgnored", batteryIgnored)
            .put("shakeEnabled", app.channels.enabled(ChannelSettings.Channel.OCR))
            .put("bookScope", bookScope)
    }

    @JavascriptInterface
    fun listSupportTickets(requestId: String) {
        if (requestId.length <= 48) onMain { activity.listSupportTickets(requestId) }
    }

    @JavascriptInterface
    fun getSupportTicket(requestId: String, ticketId: String) {
        if (requestId.length <= 48 && ticketId.length <= 64) {
            onMain { activity.getSupportTicket(requestId, ticketId) }
        }
    }

    @JavascriptInterface
    fun createSupportTicket(requestId: String, json: String): String = try {
        checkInput(requestId.length <= 48 && json.length <= 8192, "反馈参数无效")
        val input = JSONObject(json)
        val category = string(input, "category", 32).trim()
        checkInput(category in setOf("recognition", "sync_vip", "suggestion", "other"), "问题分类无效")
        val subject = string(input, "subject", 80).trim()
        checkInput(subject.length in 2..80, "标题需为 2 至 80 个字符")
        val body = string(input, "body", 1000).trim()
        checkInput(body.length in 1..1000, "问题描述需为 1 至 1000 个字符")
        val includeDiag = input.optBoolean("includeDiagnostics", false)
        val diag = if (includeDiag) buildSupportDiagnosticsJson() else null
        onMain { activity.createSupportTicket(requestId, category, subject, body, diag) }
        JSONObject().put("ok", true).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "反馈参数无效").toString()
    } catch (_: JSONException) {
        failure("反馈数据格式错误").toString()
    }

    @JavascriptInterface
    fun replySupportTicket(requestId: String, json: String): String = try {
        checkInput(requestId.length <= 48 && json.length <= 8192, "补充说明参数无效")
        val input = JSONObject(json)
        val ticketId = string(input, "ticketId", 64).trim()
        val body = string(input, "body", 1000).trim()
        checkInput(body.length in 1..1000, "补充说明需为 1 至 1000 个字符")
        onMain { activity.replySupportTicket(requestId, ticketId, body) }
        JSONObject().put("ok", true).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "补充说明参数无效").toString()
    } catch (_: JSONException) {
        failure("补充说明格式错误").toString()
    }

    @JavascriptInterface
    fun closeSupportTicket(requestId: String, ticketId: String) {
        if (requestId.length <= 48 && ticketId.length <= 64) {
            onMain { activity.closeSupportTicket(requestId, ticketId) }
        }
    }

    @JavascriptInterface
    fun requestProfileBillCount(requestId:String) {
        if(requestId.length<=48)onMain { activity.requestProfileBillCount(requestId) }
    }

    @JavascriptInterface
    fun requestRecoveryCodeStatus(requestId: String) {
        if (requestId.length <= 48) onMain { activity.requestRecoveryCodeStatus(requestId) }
    }

    @JavascriptInterface
    fun generateRecoveryCode(requestId: String) {
        if (requestId.length <= 48) onMain { activity.generateRecoveryCode(requestId) }
    }

    @JavascriptInterface
    fun resetPasswordWithRecovery(requestId: String, json: String): String = try {
        checkInput(requestId.length <= 48 && json.length <= 4096, "重设密码参数无效")
        val input = JSONObject(json)
        val username = string(input, "username", 64).trim()
        val recoveryCode = string(input, "recoveryCode", 64).trim()
        val newPassword = string(input, "newPassword", 128)
        onMain { activity.resetPasswordWithRecovery(requestId, username, recoveryCode, newPassword) }
        JSONObject().put("ok", true).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "重设密码参数无效").toString()
    } catch (_: JSONException) {
        failure("重设密码数据格式错误").toString()
    }

    @JavascriptInterface
    fun clearIssuedRecoveryCode(): String {
        app.cloud.clearIssuedRecoveryCode()
        return JSONObject().put("ok", true).toString()
    }

    @JavascriptInterface
    fun copyText(label: String, text: String): Boolean {
        if (label.length > 64 || text.isEmpty() || text.length > 512) return false
        val manager = activity.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return false
        manager.setPrimaryClip(ClipData.newPlainText(label, text))
        return true
    }

    @JavascriptInterface
    fun cloudAction(action:String,json:String):String {
        val data=JSONObject(json)
        app.scope.launch { app.cloud.action(action,data) }
        return JSONObject().put("ok",true).toString()
    }

    @JavascriptInterface
    fun snapshot(): String = buildSnapshot().toString()

    /** Production list entry: exactly one bounded page, with a revision for continuation. */
    @JavascriptInterface
    fun snapshotFirst(month:String,search:String,direction:String,known:String,expenseScope:String):String = synchronized(app.store) {
        val revision=app.revision.value.toString()
        snapshotViewData(month,search,200,direction,known,expenseScope).put("dataRevision",revision).toString()
    }

    /** A mutation invalidates the cursor rather than mixing two different ledger views. */
    @JavascriptInterface
    fun recordPage(month:String,search:String,direction:String,beforeAt:Long,beforeId:Long,expectedRevision:String,expenseScope:String):String = try {
        synchronized(app.store) {
            val revision=app.revision.value.toString()
            if(expectedRevision!=revision)JSONObject().put("ok",true).put("reset",true).toString()
            else {
                val view=LedgerReadView(app.store).records(month,search,direction=direction,beforeAt=beforeAt,beforeId=beforeId,
                    expenses=LedgerReadView.PostedExpenses.parse(expenseScope))
                    .put("summary",JSONObject()).put("month",month)
                val result=buildSnapshot(view).put("dataRevision",revision)
                if(app.revision.value.toString()!=revision)JSONObject().put("ok",true).put("reset",true).toString()
                else result.toString()
            }
        }
    } catch(_:Exception) { failure("更多账单读取失败，请重试").toString() }

    @JavascriptInterface
    fun trendDayPage(book: String, month: String, day: Int, direction: String, expenseScope: String,
        beforeAt: Long, beforeId: Long, expectedRevision: String): String = try {
        checkInput(direction == "EXPENSE" || direction == "INCOME", "收支方向无效")
        checkInput(beforeAt >= 0 && beforeId >= 0 && (beforeAt == 0L) == (beforeId == 0L), "分页参数无效")
        synchronized(app.channels) {
            val store = app.store
            checkInput(store.databaseName == book, "账本已切换，请重新打开")
            synchronized(store) {
                checkInput(app.revision.value.toString() == expectedRevision, "账本已更新，请重试")
                val result = LedgerReadView(store).records(month, limit=24, direction=direction,
                    beforeAt=beforeAt.takeIf { it > 0 }, beforeId=beforeId.takeIf { it > 0 },
                    expenses=LedgerReadView.PostedExpenses.parse(expenseScope), postedDay=day)
                decorateBillIcons(result.getJSONArray("records"), store.databaseName)
                checkInput(app.store === store && app.revision.value.toString() == expectedRevision, "账本已更新，请重试")
                result.put("ok", true).toString()
            }
        }
    } catch (e: IllegalArgumentException) { failure(e.message ?: "日期或筛选无效").toString() }
      catch (e: Exception) {
          android.util.Log.e("LedgerWebBridge", "Trend day read failed", e)
          failure("当日明细读取失败，请重试").toString()
      }

    @JavascriptInterface
    fun snapshotView(month:String,search:String,limit:Int,direction:String,known:String):String =
        snapshotViewData(month,search,limit,direction,known).toString()

    private fun snapshotViewData(month:String,search:String,limit:Int,direction:String,known:String,expenseScope:String=""):JSONObject = try {
        val read=LedgerReadView(app.store)
        val activeSharedSig = app.store.sharedBookMeta(app.store.activeBookUid())
            ?.let { "${it.memberCount}:${it.lastRevision}:${it.inviteCode.orEmpty()}" }.orEmpty()
        val key="${app.revision.value}|$month|$search|$limit|$direction|$expenseScope|$activeSharedSig|${app.cloud.opsNoticeSignature()}|${System.currentTimeMillis()/30_000}|${app.channels.permitted(ChannelSettings.Channel.OCR)}|${net.ankio.ledger.capture.CaptureRuntime.running}|${net.ankio.ledger.capture.ScreenCaptureService.current!=null}"
        if(known==key)JSONObject().put("ok",true).put("unchanged",true)
        else {
            val expenses=LedgerReadView.PostedExpenses.parse(expenseScope)
            val view=read.records(month,search,limit=200,direction=direction,expenses=expenses)
            // Each page is bounded, even when the caller requests more history.
            val pages=limit.coerceIn(200,1_000_000)/200
            for(page in 1 until pages) {
                if(!view.getBoolean("hasMore"))break
                val next=read.records(month,search,page*200,200,direction,expenses=expenses)
                val rows=next.getJSONArray("records");repeat(rows.length()){view.getJSONArray("records").put(rows.getJSONObject(it))}
                view.put("hasMore",next.getBoolean("hasMore"))
            }
            view.put("summary",read.summary(month,expenses)).put("month",month)
            buildSnapshot(view).put("viewKey",key)
        }
    } catch(_:Exception) { failure("账本读取失败，请重试") }

    private fun tagsJson(note: String?): JSONArray =
        JSONArray().apply { BillTags.extract(note).forEach(::put) }

    private fun installmentJson(plan: InstallmentPlan?, asOfMonth: String): Any =
        if (plan == null) JSONObject.NULL
        else JSONObject()
            .put("recordUid", plan.recordUid)
            .put("totalCents", plan.totalCents)
            .put("periods", plan.periods)
            .put("feePerPeriodCents", plan.feePerPeriodCents)
            .put("startMonth", plan.startMonth)
            .put("budgetAmortized", plan.budgetAmortized)
            .put("basePrincipalCents", plan.basePrincipalCents)
            .put("firstRemainderCents", plan.firstRemainderCents)
            .put("firstPaymentCents", plan.paymentForPeriod(1))
            .put("laterPaymentCents", plan.paymentForPeriod(2))
            .put("currentPeriod", plan.periodIndexIn(asOfMonth) ?: JSONObject.NULL)
            .put("completedPeriods", plan.completedPeriods(asOfMonth))
            .put("remainingPrincipalCents", plan.remainingPrincipalCents(asOfMonth))

    private fun creditCycleJson(cycle: CreditCardCycle?, today: LocalDate): Any =
        if (cycle == null) JSONObject.NULL
        else JSONObject()
            .put("accountUid", cycle.accountUid)
            .put("statementDay", cycle.statementDay)
            .put("dueMode", cycle.dueMode)
            .put("dueDay", cycle.dueDay)
            .put("remindDaysBefore", cycle.remindDaysBefore)
            .put("nextDueDate", CreditCardSchedule.nextDueDate(cycle, today).toString())
            .put("daysUntilDue", CreditCardSchedule.daysUntilDue(cycle, today))
            .put("statusLabel", CreditCardSchedule.statusLabel(cycle, today))

    private fun decorateBillIcons(rows: JSONArray, book: String): JSONArray {
        val uids = (0 until rows.length()).mapNotNull { idx ->
            rows.getJSONObject(idx).optString("uid").takeIf { it.isNotBlank() }
        }
        val installments = LedgerInstallments.installmentsForRecords(app.store, uids)
        val currentMonth = YearMonth.now().toString()
        for (index in 0 until rows.length()) {
            val row = rows.getJSONObject(index)
            val uid = row.optString("uid")
            if (themeTwo) {
                row.put("billIconId", app.categoryIcons.billIcon(book, uid))
            }
            row.put("tags", tagsJson(row.optString("note")))
            row.put("installment", installmentJson(installments[uid], currentMonth))
        }
        return rows
    }

    private fun buildSnapshot(view:JSONObject?=null):JSONObject = try {
        val book = app.store.databaseName
        val records = JSONArray()
        val requestedIds=view?.getJSONArray("records")?.let { rows -> (0 until rows.length()).mapTo(mutableSetOf()) { rows.getJSONObject(it).getLong("id") } }
        val availableOwners = if(requestedIds==null)app.screenshots.availableOwners() else app.store.availableScreenshotOwners(requestedIds)
        val screenshotIds = app.store.screenshotIds(availableOwners,requestedIds)
        val historyRevisions = app.store.historyRevisions(availableOwners,requestedIds)
        val merchantIconKeys = if(view==null)app.store.merchantIconKeys() else emptyMap()
        val merchantIconRevisions=app.store.merchantIconRevisions(requestedIds)
        val range=view?.optString("month")?.let { LedgerReadView(app.store).window(it) }
        val tasks=app.tasks.snapshot(200,range?.start,range?.end)
        val pageRecordIds=mutableSetOf<Long>()
        val iconStatuses=mutableMapOf<Long,String>()
        val iconDetails=mutableMapOf<Long,String>()
        val taskMetadata=if(requestedIds==null)tasks else app.tasks.metadataForRecords(requestedIds)
        for(index in 0 until taskMetadata.length()) {
            val task=taskMetadata.getJSONObject(index)
            val id=task.optLong("recordId",0)
            if(id>0 && (task.optString("origin").startsWith("payment_auto:") || task.optJSONObject("diagnostic")?.optString("trigger").orEmpty().let { it.startsWith("page_auto") || it.startsWith("wechat_auto") || it.startsWith("payment_auto") }))pageRecordIds.add(id)
            val status=task.optJSONObject("diagnostic")?.optString("icon").orEmpty()
            if(id>0 && status.isNotBlank()) {
                iconStatuses.putIfAbsent(id,status)
                iconDetails.putIfAbsent(id,task.optJSONObject("diagnostic")?.optString("icon_details").orEmpty())
            }
        }
        if(view!=null) {
            val rows=view.getJSONArray("records")
            for(index in 0 until rows.length()) {
                val row=rows.getJSONObject(index);val id=row.getLong("id")
                row.put("captureMode",if(id in pageRecordIds)"page" else "")
                    .put("hasScreenshot",id in screenshotIds)
                    .put("historyRevision",historyRevisions[id]?:"")
                    .put("merchantIconRevision",merchantIconRevisions[row.optString("merchantIconKey")]?:0)
                    .put("iconDetails",iconDetails[id].orEmpty())
                if(!row.getBoolean("hasMerchantIcon"))row.put("iconStatus",iconStatuses[id].orEmpty())
                records.put(row)
            }
        } else app.store.recordsForBook().forEach { record ->
            records.put(JSONObject().apply {
                put("id", record.id)
                put("uid", record.uid)
                put("bookUid", record.bookUid ?: JSONObject.NULL)
                put("reimburseStatus", record.reimburseStatus)
                put("excludeFromBudget", record.excludeFromBudget)
                put("reimbursedAt", record.reimbursedAt ?: JSONObject.NULL)
                put("reimbursedNote", record.reimbursedNote ?: JSONObject.NULL)
                put("authorName", record.authorName ?: JSONObject.NULL)
                put("merchant", record.bill.merchant)
                put("category", record.bill.category)
                put("note", record.note)
                put("amountCents", record.bill.amountCents ?: JSONObject.NULL)
                put("direction", record.bill.direction?.name ?: JSONObject.NULL)
                put("occurredAt", record.bill.occurredAt)
                put("state", record.state.name)
                put("source", record.capture.source.name)
                put("paymentProvider", paymentProvider(record.capture) ?: JSONObject.NULL)
                put("captureMode",if(record.id in pageRecordIds)"page" else "")
                put("reason", record.reason)
                put("historyRevision", historyRevisions[record.id] ?: "")
                put("hasScreenshot", record.id in screenshotIds)
                put("hasMerchantIcon", record.id in merchantIconKeys)
                put("merchantIconKey", merchantIconKeys[record.id] ?: JSONObject.NULL)
                put("merchantIconRevision",merchantIconKeys[record.id]?.let { merchantIconRevisions[it] }?:0)
                put("iconStatus",if(record.id in merchantIconKeys)"cached" else iconStatuses[record.id].orEmpty())
                put("iconDetails",iconDetails[record.id].orEmpty())
                put("duplicateId", record.duplicateId ?: JSONObject.NULL)
                put("refundCandidateCount",if(record.bill.refund!=null && record.state==RecordState.REVIEW)
                    app.store.refundCandidates(record.id).size else 0)
                put("refund", record.bill.refund?.let { refund ->
                    JSONObject().put("provider", refund.provider)
                        .put("originalAmountCents", refund.originalAmountCents)
                        .put("refundedCents", refund.refundedCents).put("mode", refund.mode)
                        .put("refundId", refund.refundId ?: JSONObject.NULL)
                } ?: JSONObject.NULL)
            })
        }
        val channels = JSONObject()
        listOf(ChannelSettings.Channel.OCR).forEach { channel ->
            val state = JSONObject()
                .put("enabled", app.channels.enabled(channel))
                .put("permitted", app.channels.permitted(channel))
            channels.put(channel.key, state)
        }
        val accounts = JSONArray()
        val earmarks = LedgerWishes(app.store).earmarks()
        val creditCycles = LedgerInstallments.creditCyclesByAccount(app.store)
        val today = LocalDate.now()
        app.store.accounts().forEach { account ->
            val earmarked = if (account.type==AccountType.ASSET) earmarks[account.uid] ?: 0L else 0L
            accounts.put(JSONObject().put("id", account.id).put("uid", account.uid)
                .put("name", account.name).put("description", account.description)
                .put("amountCents", account.amountCents).put("kind", account.kind).put("type", account.type.name)
                .put("bucket", account.bucket.name)
                .put("earmarkedCents",earmarked).put("disposableCents",account.amountCents-earmarked)
                .put("isEarmarkExceeded",account.amountCents<earmarked)
                .put("creditCycle", creditCycleJson(creditCycles[account.uid], today)))
        }
        val custom = JSONObject()
        val categories = app.store.customCategories()
        Direction.entries.forEach { direction ->
            val names = JSONArray()
            categories.filter { it.direction == direction }.forEach { names.put(it.name) }
            custom.put(if (direction == Direction.EXPENSE) "expense" else "income", names)
        }
        val applications=JSONArray()
        val selectedPackages=app.channels.selectedAutoPackages()
        PaymentApps.entries.forEach { item ->
            val installed=runCatching { activity.packageManager.getApplicationInfo(item.packageName,0) }.isSuccess
            applications.put(JSONObject().put("packageName",item.packageName).put("label",item.label)
                .put("selected",item.packageName in selectedPackages).put("installed",installed)
                .put("coverage",if(item.packageName=="com.taobao.taobao")"testing" else "adapted"))
        }
        val pulse = app.store.assetPulse()
        val runway = app.store.assetRunway()
        val reminder = app.store.checkupReminder()
        val assetPulse = JSONObject()
            .put("lastUpdatedAt", pulse.lastUpdatedAt ?: JSONObject.NULL)
            .put("lastCheckupAt", pulse.lastCheckupAt ?: JSONObject.NULL)
            .put("previousNetWorthCents", pulse.previousNetWorthCents ?: JSONObject.NULL)
            .put("snapshotCount", pulse.snapshotCount)
            .put("runway", runwayJson(runway))
            .put("checkupReminder", checkupReminderJson(reminder))
        val activeBookUid = app.store.activeBookUid()
        val activeBook = activeBookUid?.let(app.store::getBook)
        val booksCount = app.store.books().size + 1
        val hasCustomBookRecords = app.store.hasCustomBookRecords()
        val activeBookAllTime = if (activeBookUid != null) app.store.bookAllTimeStats()[activeBookUid] else null
        val cloudStateSnapshot = app.cloud.state.value
        JSONObject().put("ok", true).put("version", BuildConfig.VERSION_NAME)
            .put("vipActive", app.cloud.isVipActive())
            .put("vipIsTrial", cloudStateSnapshot.optBoolean("vipIsTrial", false))
            .put("vipTrialExpiring", app.cloud.vipTrialExpiringSummary() ?: JSONObject.NULL)
            .put("capturePermissionLost", app.channels.capturePermissionLost())
            .put("unreadSupportCount", cloudStateSnapshot.optInt("unreadSupportCount", 0))
            .put("opsNotice", app.cloud.activeOpsNotice() ?: JSONObject.NULL)
            .put("appUpdate", app.cloud.availableAppUpdate() ?: JSONObject.NULL)
            .put("privacyLock", activity.privacyLock.snapshotJson())
            .put("popularTags", JSONArray().apply { app.store.popularTags(activeBookUid, 12).forEach(::put) })
            .put("activeBookUid", activeBookUid ?: JSONObject.NULL)
            .put("activeBookName", activeBook?.name ?: LedgerBook.DEFAULT_NAME)
            .put("activeBookIcon", activeBook?.icon ?: LedgerBook.DEFAULT_ICON)
            .put("activeBookTotalBudgetCents", activeBook?.totalBudgetCents ?: JSONObject.NULL)
            .put("activeBookAllTimeExpenseCents", activeBookAllTime?.expenseCents ?: 0L)
            .put("activeBookAllTimeRecordCount", activeBookAllTime?.recordCount ?: 0)
            .put("activeBookShared", activeBookUid?.let { sharedMetaJson(app.store.sharedBookMeta(it)) } ?: JSONObject.NULL)
            .put("booksCount", booksCount)
            .put("hasCustomBookRecords", hasCustomBookRecords)
            .put("ledgerView",view?.let { JSONObject().put("hasMore",it.getBoolean("hasMore")).put("summary",it.getJSONObject("summary"))
                .put("nextCursor",it.opt("nextCursor")?:JSONObject.NULL) }?:JSONObject.NULL)
            .put("pendingDeletion",app.store.pendingDeletion()?.let { JSONObject().put("id",it.id).put("expiresAt",it.expiresAt) }?:JSONObject.NULL)
            .put("records", decorateBillIcons(records, book)).put("recognitionTasks",tasks).put("channels", channels)
            .put("accounts", accounts).put("assetPulse", assetPulse).put("customCategories", custom)
            .put("categoryIcons", if (themeTwo) app.categoryIcons.state(book) else JSONObject.NULL)
            .put("bankOptions",JSONArray().apply { AccountBanks.entries.forEach {
                put(JSONObject().put("kind",it.kind).put("label",it.label).put("icon",it.icon))
            } })
            .put("captureHealth",app.captureHealth.snapshot())
            .put("automationRunning", net.ankio.ledger.capture.CaptureRuntime.running && net.ankio.ledger.capture.ScreenCaptureService.current != null)
            .put("wechatAutoConsented",app.channels.wechatAutoConsented())
            .put("automatic",JSONObject().put("enabled",app.channels.automaticEnabled())
                .put("incomeAutoCapture",app.channels.incomeAutoCaptureEnabled())
                .put("applications",applications))
            .put("screenshotStorage",app.screenshots.stats())
            .put("status", app.channels.lastStatus())
    } catch (_: Exception) {
        // An explicit error avoids making a failed read look like an empty ledger.
        failure("账本读取失败，请稍后重试").put("version", BuildConfig.VERSION_NAME)
    }

    @JavascriptInterface
    fun recordDetails(id:Long):String = try {
        val store = app.store
        val record=requireNotNull(store.get(id)) { "账单已不存在" }
        val ids=setOf(id);val owners=app.store.availableScreenshotOwners(ids)
        val iconKey=app.store.merchantIconKeys(ids)[id]
        val task=app.tasks.metadataForRecords(ids).optJSONObject(0)
        JSONObject().put("ok",true).put("record",JSONObject().put("id",id).put("uid",record.uid)
            .put("bookUid", record.bookUid ?: JSONObject.NULL)
            .put("bookName", record.bookUid?.let { store.getBook(it)?.name } ?: LedgerBook.DEFAULT_NAME)
            .put("reimburseStatus", record.reimburseStatus)
            .put("excludeFromBudget", record.excludeFromBudget)
            .put("reimbursedAt", record.reimbursedAt ?: JSONObject.NULL)
            .put("reimbursedNote", record.reimbursedNote ?: JSONObject.NULL)
            .put("authorName", record.authorName ?: JSONObject.NULL)
            .put("splitMembers", JSONArray(record.splitMembers))
            .put("billIconId", if (themeTwo) app.categoryIcons.billIcon(store.databaseName, record.uid) else null)
            .put("hasScreenshot",app.store.screenshotIds(owners,ids).contains(id)).put("historyRevision",app.store.historyRevisions(owners,ids)[id]?:"")
            .put("hasMerchantIcon",iconKey!=null).put("merchantIconKey",iconKey?:JSONObject.NULL)
            .put("merchantIconRevision",iconKey?.let { app.store.merchantIconAsset(it)?.contentHashCode() }?:0)
            .put("captureMode",if(task?.optString("origin")?.startsWith("payment_auto:")==true)"page" else "")
            .put("refundCandidateCount",if(record.bill.refund!=null&&record.state==RecordState.REVIEW)app.store.refundCandidates(id).size else 0)
            .put("merchant",record.bill.merchant).put("category",record.bill.category)
            .put("note",record.note).put("tags", tagsJson(record.note))
            .put("installment", installmentJson(LedgerInstallments.getInstallment(store, record.uid), YearMonth.now().toString()))
            .put("amountCents",record.bill.amountCents?:JSONObject.NULL).put("direction",record.bill.direction?.name?:JSONObject.NULL)
            .put("occurredAt",record.bill.occurredAt).put("state",record.state.name).put("source",record.capture.source.name)
            .put("paymentProvider",paymentProvider(record.capture)?:JSONObject.NULL)
            .put("refund",record.bill.refund?.let { JSONObject().put("provider",it.provider).put("originalAmountCents",it.originalAmountCents).put("refundedCents",it.refundedCents).put("mode",it.mode).put("refundId",it.refundId?:JSONObject.NULL) }?:JSONObject.NULL))
            .put("rawText",record.capture.text).put("history",JSONArray().apply {
            app.store.captureHistory(id).forEach { item ->
                put(JSONObject().put("sequence",item.sequence).put("at",item.at).put("kind",item.kind)
                    .put("amountCents",item.amountCents?:JSONObject.NULL).put("refundedCents",item.refundedCents)
                    .put("rawText",item.rawText).put("hasScreenshot",item.hasScreenshot)
                    .put("screenshotUrl",if(item.hasScreenshot)"/record-history/$id/${item.sequence}.jpg" else JSONObject.NULL))
            }
        }).toString()
    } catch(_:Exception) { failure("账单详情读取失败，请重试").toString() }

    @JavascriptInterface
    fun exportBills(format:String) {
        if(format !in setOf("general","qianji"))return
        onMain { activity.exportBills(format, "current") }
    }

    @JavascriptInterface
    fun exportBillsScoped(format: String, scope: String) {
        if (format !in setOf("general", "qianji")) return
        if (scope !in setOf("current", "all", "reimburse_pending")) return
        onMain { activity.exportBills(format, scope) }
    }

    @JavascriptInterface
    fun billExportInfo(): String = try {
        synchronized(app.store) {
            val activeUid = app.store.activeBookUid()
            val activeName = activeUid?.let(app.store::getBook)?.name ?: LedgerBook.DEFAULT_NAME
            val booksCount = app.store.books().size + 1
            val hasCustomRecords = app.store.hasCustomBookRecords()
            val (currentCount, allCount) = app.store.postedRecordCountsForExport(activeUid)
            val reimburseSummary = app.store.reimbursementSummary(null, filterByBook = false)
            JSONObject()
                .put("ok", true)
                .put("activeBookUid", activeUid ?: JSONObject.NULL)
                .put("activeBookName", activeName)
                .put("booksCount", booksCount)
                .put("showScopeSelector", booksCount > 1 || activeUid != null || hasCustomRecords || reimburseSummary.pendingCount > 0)
                .put("currentCount", currentCount)
                .put("allCount", allCount)
                .put("reimbursePendingCount", reimburseSummary.pendingCount)
                .put("reimbursePendingAmountCents", reimburseSummary.pendingAmountCents)
                .toString()
        }
    } catch (_: Exception) {
        failure("导出统计读取失败").toString()
    }

    @JavascriptInterface
    fun dismissOpsNotice(noticeId: String): String = try {
        val clean = noticeId.trim()
        checkInput(clean.isNotEmpty() && clean.length <= 64, "公告标识无效")
        app.cloud.dismissOpsNotice(clean)
        JSONObject().put("ok", true).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "公告标识无效").toString()
    } catch (_: Exception) {
        failure("关闭公告失败").toString()
    }

    @JavascriptInterface
    fun importBills()=onMain { activity.importBills() }

    @JavascriptInterface
    fun categoryRecords(month:String,category:String,direction:String,offset:Int):String = try {
        checkInput(category.length<=1024,"分类无效")
        val store = app.store
        LedgerReadView(store).records(month,offset=offset,direction=direction,category=category)
            .also { decorateBillIcons(it.getJSONArray("records"), store.databaseName) }
            .put("ok",true).toString()
    } catch(_:Exception) { failure("明细读取失败").toString() }

    @JavascriptInterface
    fun expenseCategoryPage(
        month: String, category: String, group: String, ascending: Boolean, cursorAt: Long, cursorId: Long, known: String
    ): String = try {
        checkInput(category.isNotBlank() && category.length <= 1024, "分类无效")
        checkInput(group == "all" || category == "餐饮" && (group == "meal" || group == "coffee"), "筛选无效")
        checkInput(cursorAt >= 0 && cursorId >= 0 && (cursorAt == 0L) == (cursorId == 0L), "分页参数无效")
        val store = app.store
        synchronized(store) {
            val revision = app.revision.value.toString()
            val response = when {
                cursorId == 0L && known == revision -> JSONObject().put("unchanged", true)
                cursorId != 0L && known != revision -> JSONObject().put("reset", true)
                else -> LedgerReadView(store).expenseCategoryPage(month, category, group, ascending, cursorAt, cursorId)
                    .also { decorateBillIcons(it.getJSONArray("records"), store.databaseName) }
            }
            if (store !== app.store || cursorId != 0L && revision != app.revision.value.toString())
                JSONObject().put("ok", true).put("reset", true).toString()
            else response.put("ok", true).put("revision", revision).toString()
        }
    } catch (e: InvalidInput) { failure(requireNotNull(e.message)).toString() }
      catch (e: Exception) {
          android.util.Log.e("LedgerWebBridge", "Expense detail read failed", e)
          failure("明细读取失败，请重试").toString()
      }

    @JavascriptInterface
    fun reviewRecords(month: String, offset: Int): String = try {
        LedgerReadView(app.store).records(month, offset = offset, reviewOnly = true).put("ok", true).toString()
    } catch (_: Exception) { failure("待确认账单读取失败").toString() }

    @JavascriptInterface
    fun planMovements(book: String, goalId: Long, offset: Int): String = try {
        val store = app.store
        checkInput(store.databaseName == book, "账本已切换，请重新打开")
        checkInput(goalId in 1..MAX_SAFE_INTEGER && offset >= 0, "存取记录参数无效")
        LedgerWishes(store).movements(goalId, offset).put("ok", true).toString()
    } catch (e: InvalidInput) { failure(e.message ?: "账本已切换").toString() }
      catch (_: Exception) { failure("存取记录读取失败").toString() }

    @JavascriptInterface
    fun monthlyBudget(book: String, month: String): String = try {
        synchronized(app.channels) {
            val store = app.store
            checkInput(store.databaseName == book, "账本已切换，请重新打开")
            synchronized(store) {
                LedgerPlans(store).budgetSettings(month).put("ok", true).toString()
            }
        }
    } catch (e: IllegalArgumentException) { failure(requireNotNull(e.message)).toString() }
      catch (e: Exception) {
          android.util.Log.e("LedgerWebBridge", "Monthly budget read failed", e)
          failure("预算读取失败，请重试").toString()
      }

    @JavascriptInterface
    fun savePlan(action: String, json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "计划数据过大")
        val input = JSONObject(json)
        val budgetAction = action == "budget" || action == "budget-settings"
        fun id(minimum: Long) = integer(input, "id", minimum, MAX_SAFE_INTEGER)
        fun name() = string(input, "name", 40).trim().also { checkInput(it.isNotEmpty(), "请输入名称") }
        synchronized(app.channels) {
            val store = app.store
            checkInput(string(input, "book", 80) == store.databaseName, "账本已切换，请重新打开")
            val plans = LedgerPlans(store)
            synchronized(store) {
                when (action) {
                    "budget" -> plans.setBudget(string(input, "month", 7), planAmount(input))
                    "budget-settings" -> {
                        val rows = input.getJSONArray("limits")
                        val limits = linkedMapOf<String, Long>()
                        for (index in 0 until rows.length()) {
                            val row = rows.getJSONObject(index)
                            val category = string(row, "name", 40)
                            checkInput(category !in limits, "分类限额不能重复")
                            limits[category] = planAmount(row)
                        }
                        plans.setBudget(string(input, "month", 7), planAmount(input),
                            LedgerPlans.BudgetSettings(planFlag(input, "carryForward"), planFlag(input, "warnAt80"), limits))
                    }
                    "goal" -> {
                        val icon = string(input, "icon", 16)
                        checkInput(icon in LedgerPlans.savingsIcons, "心愿图标无效")
                        val mode = string(input, "mode", 5)
                        checkInput(mode == "FREE" || mode == "FIXED", "攒钱模式无效")
                        val date = string(input, "targetDate", 10).takeIf(String::isNotEmpty)?.let(::planDate)
                        val remind = planFlag(input,"remind")
                        checkInput(!remind || date != null, "请先选择目标日期")
                        val day = if (mode == "FIXED") integer(input, "installmentDay", 1, 31).toInt() else null
                        val installment = if (mode == "FIXED") planAmount(input,"installmentAmount") else null
                        plans.saveGoal(id(0), name(), planAmount(input), LedgerPlans.SavingsSettings(icon, mode, day, installment, date, remind))
                    }
                    "payment" -> {
                        val kind = string(input, "kind", 16)
                        checkInput(kind in LedgerPayments.kinds, "缴费分类无效")
                        val planDirection = if (input.has("planDirection") && !input.isNull("planDirection")) {
                            string(input, "planDirection", 12)
                        } else {
                            "EXPENSE"
                        }
                        checkInput(planDirection in LedgerPayments.directions, "计划收支方向无效")
                        val rawCycle = if (input.has("cycle") && !input.isNull("cycle")) {
                            string(input, "cycle", 16).uppercase(java.util.Locale.ROOT)
                        } else if (planFlag(input, "repeat")) {
                            "MONTHLY"
                        } else {
                            "ONCE"
                        }
                        checkInput(rawCycle in LedgerPayments.cycles, "计划周期设置无效")
                        val repeat = rawCycle != "ONCE"
                        val due = planDate(string(input, "due", 10))
                        val day = if (rawCycle in setOf("MONTHLY", "QUARTERLY", "YEARLY")) {
                            integer(input, "day", 1, 31).toInt()
                        } else {
                            due.dayOfMonth
                        }
                        val starts = if (rawCycle in setOf("MONTHLY", "QUARTERLY", "YEARLY")) {
                            due.withDayOfMonth(minOf(day, due.lengthOfMonth()))
                        } else {
                            due
                        }
                        val remind = integer(input, "remindDays", -1, 30).toInt().takeIf { it >= 0 }
                        val reminderTime = try { LocalTime.parse(string(input, "remindAt", 5)) }
                            catch (_: DateTimeParseException) { throw InvalidInput("请选择有效的提醒时间") }
                        val autoRecord = planFlag(input,"autoRecord")
                        val debit = if (autoRecord) integer(input, "accountId", 0, MAX_SAFE_INTEGER) else 0L
                        LedgerPayments(store).save(LedgerPayments.Rule(id(0),name(),planAmount(input),kind,repeat,starts,day,remind,reminderTime,autoRecord,debit,rawCycle,planDirection))
                    }
                    else -> throw InvalidInput("未知计划操作")
                }
            }
            if (budgetAction) app.localChanged() else app.changed()
        }
        if (!budgetAction) app.scope.launch { app.savingsReminders.reconcile() }
        JSONObject().put("ok", true).toString()
    } catch (e: IllegalArgumentException) { failure(e.message ?: "计划数据无效").toString() }
      catch (_: JSONException) { failure("计划数据格式错误").toString() }
      catch (e: Exception) { failure(e.message ?: "计划未保存，请重试").toString() }

    @JavascriptInterface
    fun newPlanRequest(): String = UUID.randomUUID().toString()

    @JavascriptInterface
    fun wishArchive(book:String,filter:String,beforeAt:Long,beforeId:Long):String = try {
        synchronized(app.channels) {
            val store=app.store
            checkInput(store.databaseName==book,"账本已切换，请重新打开")
            synchronized(store) {
                LedgerWishes(store).archive(filter,beforeAt.takeIf { it>0 },beforeId.takeIf { it>0 }).put("ok",true).toString()
            }
        }
    } catch(e:Exception) { failure(e.message ?: "读取历史心愿失败").toString() }

    @JavascriptInterface
    fun planPaymentMonth(book:String,month:String):String = try {
        synchronized(app.channels) {
            val store=app.store
            checkInput(store.databaseName==book,"账本已切换，请重新打开")
            synchronized(store) {
                val period=YearMonth.from(planDate("$month-01"))
                JSONObject().put("ok",true).put("payments", LedgerPayments(store).month(period)).toString()
            }
        }
    } catch(e:Exception) { failure(e.message ?: "读取缴费计划失败").toString() }

    @JavascriptInterface
    fun pickWishPhoto(book:String,requestId:String) {
        if (book==app.store.databaseName && requestId.length==36) onMain { activity.pickWishPhoto(book,requestId) }
    }

    @JavascriptInterface
    fun submitPlanAction(requestId: String, action: String, json: String) {
        if (action!="paid") { submitWishAction(requestId,action,json); return }
        app.scope.launch {
            val result=try {
                checkInput(json.length<=MAX_INPUT_LENGTH && requestId.length==36 &&
                    UUID.fromString(requestId).toString()==requestId, "计划提交参数无效")
                val input=JSONObject(json)
                val book=string(input,"book",80)
                val id=integer(input,"id",1,MAX_SAFE_INTEGER)
                val amount=planAmount(input)
                val rawPeriod = if (input.has("period") && !input.isNull("period")) {
                    string(input, "period", 10)
                } else {
                    string(input, "month", 7)
                }
                val periodKey = if (rawPeriod.length == 7) {
                    YearMonth.from(planDate("$rawPeriod-01")).toString()
                } else {
                    planDate(rawPeriod).toString()
                }
                val record=planFlag(input,"record")
                val accountId=if(record) integer(input,"accountId",0,MAX_SAFE_INTEGER) else 0L
                val local=synchronized(app.channels) {
                    val store=app.store
                    checkInput(store.databaseName==book, "账本已切换，请重新打开")
                    if (app.cloud.session.activeUser.isNotEmpty()) false else {
                        synchronized(store) {
                            LedgerPayments(store).confirm(id,periodKey,amount,record,accountId)
                        }
                        app.localChanged()
                        true
                    }
                }
                if (!local) {
                    val intent=JSONObject().put("action",action).put("amount",amount).put("period",periodKey).put("record",record)
                    app.cloud.commitPlan(book,requestId,id,accountId,intent)
                } else app.scope.launch { app.savingsReminders.reconcile() }
                JSONObject().put("ok",true)
            } catch(cancelled:CancellationException) { throw cancelled }
              catch(e:JSONException) { failure("计划数据格式错误") }
              catch(e:Exception) { failure(e.message ?: "计划未提交，请重试") }
            onMain { activity.planActionResult(requestId,result) }
        }
    }

    private fun submitWishAction(requestId:String,action:String,json:String) {
        app.scope.launch {
            val result=try {
                checkInput(json.length<=MAX_INPUT_LENGTH && requestId.length==36 &&
                    UUID.fromString(requestId).toString()==requestId,"心愿提交参数无效")
                val input=JSONObject(json)
                val book=string(input,"book",80)
                val id=integer(input,"id",1,MAX_SAFE_INTEGER)
                val intent=JSONObject().put("action",action).put("wishId",id)
                val remote=JSONObject().put("action",action)
                val local=synchronized(app.channels) {
                    val store=app.store
                    checkInput(store.databaseName==book,"账本已切换，请重新打开")
                    synchronized(store) {
                        val db=store.readableDatabase
                        fun uid(table:String,itemId:Long):String = db.rawQuery("SELECT uid FROM $table WHERE id=?",arrayOf(itemId.toString())).use {
                            checkInput(it.moveToFirst(),"对应记录不存在"); it.getString(0)
                        }
                        when (action) {
                            "deposit","withdraw","edit_record" -> {
                                val amount=planAmount(input)
                                intent.put("amount",amount)
                                remote.put("amount_cents",amount)
                                if (action!="edit_record" || input.has("accountId")) {
                                    val aid=integer(input,"accountId",0,MAX_SAFE_INTEGER)
                                    intent.put("accountId",aid)
                                    remote.put("deposit_account_id",if (aid==0L) JSONObject.NULL else uid("accounts",aid))
                                }
                                if (action=="edit_record") {
                                    val rid=integer(input,"recordId",1,MAX_SAFE_INTEGER)
                                    intent.put("recordId",rid); remote.put("record_id",uid("wish_records",rid))
                                } else {
                                    val fill=action=="deposit" && planFlag(input,"fill")
                                    val note=string(input,"note",120).trim()
                                    intent.put("fill",fill).put("note",note); remote.put("fill",fill).put("note",note)
                                }
                            }
                            "delete_record" -> {
                                val rid=integer(input,"recordId",1,MAX_SAFE_INTEGER)
                                intent.put("recordId",rid); remote.put("record_id",uid("wish_records",rid))
                            }
                            "pin" -> {
                                val pin=planFlag(input,"isPinned")
                                intent.put("isPinned",pin); remote.put("is_pinned",pin)
                            }
                            "terminate" -> {
                                val mode=string(input,"disposeMode",20)
                                checkInput(mode in setOf("TRANSFER_TO_WISH","RELEASE_ONLY"),"终止方式无效")
                                intent.put("disposeMode",mode); remote.put("dispose_mode",mode)
                                if (mode=="TRANSFER_TO_WISH") {
                                    val tid=integer(input,"targetId",1,MAX_SAFE_INTEGER)
                                    intent.put("targetId",tid); remote.put("target_wish_id",uid("wishes",tid))
                                }
                            }
                            "fulfill" -> {
                                val amount=planAmount(input)
                                val sync=planFlag(input,"syncToLedger")
                                val key=string(input,"photoKey",68)
                                checkInput(key.isEmpty() || WishPhotos.keyPattern.matches(key) && app.wishPhotos.read(book,key)!=null,"留念照不可用")
                                intent.put("actualSpendCents",amount).put("syncToLedger",sync).put("photoKey",key)
                                remote.put("actual_spend_cents",amount).put("sync_to_ledger",sync)
                                    .put("memorial_photo_key",key.ifEmpty { null } ?: JSONObject.NULL)
                                if (sync) {
                                    val category=string(input,"category",40)
                                    checkInput(category in LedgerPlans.builtInExpenseCategories || store.customCategories().any { it.direction==Direction.EXPENSE && it.name==category },"请选择支出分类")
                                    val date=planDate(string(input,"billDate",10)).toString()
                                    val remark=string(input,"remark",500).trim()
                                    intent.put("category",category).put("billDate",date).put("remark",remark)
                                    remote.put("ledger_payload",JSONObject().put("category_id","EXPENSE:$category")
                                        .put("bill_date",date).put("remark",remark).put("timezone",ZoneId.systemDefault().id))
                                }
                            }
                            else -> throw InvalidInput("未知心愿操作")
                        }
                        if (app.cloud.session.activeUser.isNotEmpty()) false else {
                            LedgerWishes(store).commit(requestId,id,intent); true
                        }
                    }
                }
                if (local) { app.localChanged(); app.scope.launch { app.savingsReminders.reconcile() } }
                else app.cloud.commitWish(book,requestId,id,remote)
                JSONObject().put("ok",true)
            } catch(cancelled:CancellationException) { throw cancelled }
              catch(e:WishConflict) { failure(e.message ?: "心愿已经变更").put("status",409) }
              catch(e:net.ankio.ledger.cloud.CloudHttpException) { failure(e.message ?: "心愿未提交").put("status",e.status) }
              catch(e:JSONException) { failure("心愿数据格式错误") }
              catch(e:Exception) { failure(e.message ?: "心愿未提交，请重试") }
            onMain { activity.planActionResult(requestId,result) }
        }
    }

    private fun planFlag(input:JSONObject,key:String) = input.get(key) as? Boolean ?: throw InvalidInput("字段格式错误：$key")

    private fun planAmount(input:JSONObject,key:String="amount"):Long {
        val value=string(input,key,32).trim()
        checkInput(DECIMAL.matches(value), "请输入有效金额，最多两位小数")
        return Money.parseCents(value)?.takeIf { it>0 } ?: throw InvalidInput("金额须大于零且不超过 999,999,999.99 元")
    }

    private fun planDate(text:String):LocalDate {
        val date=try { LocalDate.parse(text) } catch(_:DateTimeParseException) { throw InvalidInput("请选择有效日期") }
        checkInput(date.year in 2000..2100, "日期应在 2000 至 2100 年之间")
        return date
    }

    @JavascriptInterface
    fun savingsNotificationAllowed(): Boolean = app.savingsReminders.allowed()

    @JavascriptInterface
    fun requestSavingsNotification(requestId: Int) = onMain { activity.requestSavingsNotification(requestId) }

    @JavascriptInterface
    fun setHomeChrome(home: Boolean) = onMain { activity.setHomeChrome(home) }

    private fun sharedMetaJson(meta: SharedBookMeta?): Any = if (meta == null) JSONObject.NULL else JSONObject()
        .put("isShared", true)
        .put("isOwner", meta.isOwner)
        .put("inviteCode", meta.inviteCode ?: JSONObject.NULL)
        .put("memberCount", meta.memberCount)
        .put("members", runCatching { JSONArray(meta.membersJson) }.getOrElse { JSONArray() })
        .put("revision", meta.lastRevision)

    @JavascriptInterface
    fun ledgerBooks(month: String): String = try {
        val cleanMonth = month.trim().ifEmpty { YearMonth.now().toString() }
        val window = LedgerReadView(app.store).window(cleanMonth)
        val stats = app.store.bookMonthExpenses(window.start, window.end)
        val allTimeStats = app.store.bookAllTimeStats()
        val activeUid = app.store.activeBookUid()
        val sharedMetas = app.store.sharedBookMetas().associateBy { it.bookUid }
        val defaultStats = stats[""] ?: (0L to 0)
        val defaultAllTime = allTimeStats[""]
        val list = JSONArray().apply {
            put(
                JSONObject()
                    .put("uid", JSONObject.NULL)
                    .put("name", LedgerBook.DEFAULT_NAME)
                    .put("icon", LedgerBook.DEFAULT_ICON)
                    .put("isDefault", true)
                    .put("sortOrder", 0)
                    .put("totalBudgetCents", JSONObject.NULL)
                    .put("expenseCents", defaultStats.first)
                    .put("recordCount", defaultStats.second)
                    .put("allTimeExpenseCents", defaultAllTime?.expenseCents ?: 0L)
                    .put("allTimeRecordCount", defaultAllTime?.recordCount ?: 0)
                    .put("shared", JSONObject.NULL),
            )
            app.store.books().forEach { book ->
                val bookStats = stats[book.uid] ?: (0L to 0)
                val bookAllTime = allTimeStats[book.uid]
                put(
                    JSONObject()
                        .put("uid", book.uid)
                        .put("name", book.name)
                        .put("icon", book.icon)
                        .put("isDefault", false)
                        .put("sortOrder", book.sortOrder)
                        .put("createdAt", book.createdAt)
                        .put("updatedAt", book.updatedAt)
                        .put("totalBudgetCents", book.totalBudgetCents ?: JSONObject.NULL)
                        .put("expenseCents", bookStats.first)
                        .put("recordCount", bookStats.second)
                        .put("allTimeExpenseCents", bookAllTime?.expenseCents ?: 0L)
                        .put("allTimeRecordCount", bookAllTime?.recordCount ?: 0)
                        .put("shared", sharedMetaJson(sharedMetas[book.uid])),
                )
            }
        }
        JSONObject()
            .put("ok", true)
            .put("vipActive", app.cloud.isVipActive())
            .put("activeBookUid", activeUid ?: JSONObject.NULL)
            .put("maxCustomBooks", LedgerBook.MAX_CUSTOM_BOOKS)
            .put("books", list)
            .toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "账本列表读取失败").toString()
    } catch (_: Exception) {
        failure("账本列表读取失败").toString()
    }

    @JavascriptInterface
    fun selectBook(uid: String): String = try {
        val selected = app.store.setActiveBookUid(uid)
        app.localChanged()
        JSONObject()
            .put("ok", true)
            .put("activeBookUid", selected ?: JSONObject.NULL)
            .put("vipActive", app.cloud.isVipActive())
            .toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "账本切换失败").toString()
    } catch (_: Exception) {
        failure("账本切换失败").toString()
    }

    @JavascriptInterface
    fun saveBook(json: String): String = try {
        checkInput(json.length <= 4096, "账本参数过大")
        val input = JSONObject(json)
        val rawUid = if (input.has("uid") && !input.isNull("uid")) string(input, "uid", 36).trim().lowercase() else ""
        val existing = rawUid.takeIf(String::isNotEmpty)?.let(app.store::getBook)
        val sharedMeta = existing?.let { app.store.sharedBookMeta(it.uid) }
        checkInput(sharedMeta == null || sharedMeta.isOwner, "仅共享账本创建者可编辑账本信息")
        if (existing == null && !app.cloud.isVipActive()) {
            failure("开通 VIP 解锁多账本管理").put("vipRequired", true).toString()
        } else {
            val now = System.currentTimeMillis()
            val name = string(input, "name", 48).trim()
            val icon = if (input.has("icon") && !input.isNull("icon")) string(input, "icon", 24).trim() else (existing?.icon ?: "travel")
            val nextOrder = if (input.has("sortOrder")) integer(input, "sortOrder", 0, 999).toInt()
            else existing?.sortOrder ?: ((app.store.books().maxOfOrNull { it.sortOrder } ?: 0) + 1).coerceAtMost(999)
            val totalBudgetCents = if (input.has("totalBudget")) {
                if (input.isNull("totalBudget")) null
                else {
                    val rawBudget = string(input, "totalBudget", 32).trim()
                    if (rawBudget.isEmpty()) null
                    else {
                        checkInput(DECIMAL.matches(rawBudget), "请输入有效的总预算，最多两位小数")
                        val parsedBudget = Money.parseCents(rawBudget)
                        checkInput(parsedBudget != null && parsedBudget in 1L..Money.MAX_CENTS, "总预算需大于 0 且不超过 999999999.99")
                        parsedBudget
                    }
                }
            } else {
                existing?.totalBudgetCents
            }
            val saved = app.store.saveBook(
                LedgerBook(
                    uid = existing?.uid ?: rawUid.ifEmpty { UUID.randomUUID().toString() },
                    name = name,
                    icon = icon,
                    sortOrder = nextOrder,
                    createdAt = existing?.createdAt ?: now,
                    updatedAt = maxOf(now, (existing?.updatedAt ?: 0L) + 1L),
                    totalBudgetCents = totalBudgetCents,
                ),
            )
            if (existing == null && input.optBoolean("select", false)) {
                app.store.setActiveBookUid(saved.uid)
            }
            app.changed()
            JSONObject().put("ok", true).put(
                "book",
                JSONObject()
                    .put("uid", saved.uid)
                    .put("name", saved.name)
                    .put("icon", saved.icon)
                    .put("sortOrder", saved.sortOrder)
                    .put("createdAt", saved.createdAt)
                    .put("updatedAt", saved.updatedAt)
                    .put("totalBudgetCents", saved.totalBudgetCents ?: JSONObject.NULL),
            ).put("activeBookUid", app.store.activeBookUid() ?: JSONObject.NULL).toString()
        }
    } catch (error: InvalidInput) {
        failure(error.message ?: "账本参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "账本保存失败").toString()
    } catch (_: JSONException) {
        failure("账本数据格式错误").toString()
    } catch (_: Exception) {
        failure("账本保存失败，请稍后重试").toString()
    }

    @JavascriptInterface
    fun deleteBook(uid: String): String = try {
        val clean = uid.trim().lowercase()
        checkInput(clean.isNotEmpty(), "默认账本不可删除")
        requireNotNull(app.store.getBook(clean)) { "账本不存在" }
        val sharedMeta = app.store.sharedBookMeta(clean)
        checkInput(sharedMeta == null, if (sharedMeta?.isOwner == true) "请先关闭共享后再删除账本" else "协作加入的账本请先在「协作」中退出")
        val moved = app.store.deleteBook(clean)
        app.changed()
        JSONObject()
            .put("ok", true)
            .put("movedCount", moved)
            .put("activeBookUid", app.store.activeBookUid() ?: JSONObject.NULL)
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "账本标识无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "账本不存在").toString()
    } catch (_: Exception) {
        failure("账本删除失败，请稍后重试").toString()
    }

    @JavascriptInterface
    fun moveRecordsToBook(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "批量归类参数过大")
        val input = JSONObject(json)
        val rawIds = input.optJSONArray("ids") ?: throw InvalidInput("请选择要迁移的账单")
        checkInput(rawIds.length() in 1..LedgerStore.MAX_BATCH_MOVE_RECORDS, "单次最多批量迁移 ${LedgerStore.MAX_BATCH_MOVE_RECORDS} 笔账单")
        val ids = ArrayList<Long>(rawIds.length())
        for (i in 0 until rawIds.length()) {
            val value = rawIds.get(i)
            checkInput(value is Int || value is Long, "账单编号无效")
            val id = (value as Number).toLong()
            checkInput(id in 1..MAX_SAFE_INTEGER, "账单编号超出范围")
            ids.add(id)
        }
        val targetBookUid = if (input.has("targetBookUid") && !input.isNull("targetBookUid")) {
            string(input, "targetBookUid", 36).trim().lowercase().takeIf(String::isNotEmpty)
        } else {
            null
        }
        // Moving back to default book (targetBookUid == null) or into a joined shared book is allowed even without active VIP!
        if (targetBookUid != null && !app.cloud.isVipActive() && !app.store.isSharedBook(targetBookUid)) {
            failure("移入自定义账本需要有效 VIP 会员").put("vipRequired", true).toString()
        } else {
            val movedCount = app.store.moveRecordsToBook(ids, targetBookUid)
            if (movedCount > 0) app.changed() else app.localChanged()
            val targetName = targetBookUid?.let { app.store.getBook(it)?.name } ?: LedgerBook.DEFAULT_NAME
            JSONObject()
                .put("ok", true)
                .put("movedCount", movedCount)
                .put("targetBookUid", targetBookUid ?: JSONObject.NULL)
                .put("targetBookName", targetName)
                .toString()
        }
    } catch (error: InvalidInput) {
        failure(error.message ?: "批量归类参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "批量归类失败").toString()
    } catch (_: JSONException) {
        failure("批量归类数据格式错误").toString()
    } catch (_: Exception) {
        failure("批量归类失败，请稍后重试").toString()
    }

    @JavascriptInterface
    fun appearanceTheme(): String = AppAppearance.current(activity).id

    @JavascriptInterface
    fun useAppearanceTheme(id: String, state: String): Boolean {
        if (state.length > 65_536) return false
        if (id == "theme-2" && !app.cloud.isVipActive()) return false
        val next = try { JSONObject(state).put("page", "themes").toString() } catch (_: JSONException) { return false }
        if (!AppAppearance.select(activity, id)) return false
        onMain { activity.reloadAppearance(next) }
        return true
    }

    @JavascriptInterface
    fun applyAppearanceTheme(id: String, state: String): String {
        if (id == "theme-2" && !app.cloud.isVipActive()) {
            return failure("开通 VIP 解锁专属皮肤").put("vipRequired", true).toString()
        }
        return if (useAppearanceTheme(id, state)) JSONObject().put("ok", true).toString()
        else failure("无法应用主题").toString()
    }

    @JavascriptInterface
    fun holdEntryViewport(hold: Boolean) = onMain { activity.holdEntryViewport(hold) }

    private fun saveBill(store: LedgerStore, record: LedgerRecord, icon: String): LedgerRecord {
        if (icon.isEmpty()) return store.saveEdited(record)
        val db = store.writableDatabase
        db.beginTransaction()
        try {
            val saved = store.saveEdited(record)
            app.categoryIcons.saveBillIcon(store.databaseName, saved.uid, icon)
            db.setTransactionSuccessful()
            return saved
        } finally {
            db.endTransaction()
        }
    }

    @JavascriptInterface
    fun save(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "账单数据过大")
        val input = JSONObject(json)
        val id = integer(input, "id", 0, MAX_SAFE_INTEGER)
        val taskId=if(input.has("recognitionTaskId")) integer(input,"recognitionTaskId",0,MAX_SAFE_INTEGER) else 0L
        val billIcon = if (input.has("billIconId")) string(input, "billIconId", 48) else ""
        val store = app.store
        if (billIcon.isNotEmpty()) {
            checkInput(themeTwo && id == 0L && taskId == 0L && app.categoryIcons.isBundledIcon(billIcon), "本笔图标无效")
            checkInput(string(input, "billIconBook", 80) == store.databaseName, "账本已切换，请重新打开")
        }
        if(taskId>0) checkInput(app.tasks.status(taskId) in setOf("FAILED","NO_BILL","CANCELLED","DUPLICATE"),"请等待识别完成，或重新打开识别记录")
        val amount = string(input, "amount", 32).trim()
        checkInput(DECIMAL.matches(amount), "请输入有效金额，最多两位小数")
        val cents = Money.parseCents(amount)?.takeIf { it >= 0 }
            ?: throw InvalidInput("请输入有效金额，最多两位小数")
        val direction = when (string(input, "direction", 16)) {
            Direction.EXPENSE.name -> Direction.EXPENSE
            Direction.INCOME.name -> Direction.INCOME
            else -> throw InvalidInput("请选择收入或支出")
        }
        val merchant = string(input, "merchant", 1024).trim().ifBlank { "未填写商户" }
        val category = string(input, "category", 1024).trim().ifBlank { "其他" }
        val occurredAt = integer(input, "occurredAt", 1, MAX_TIME)
        val note = string(input, "note", 500).trim()
        val hasExplicitBookUid = input.has("bookUid")
        val explicitBookUid = if (hasExplicitBookUid && !input.isNull("bookUid")) {
            string(input, "bookUid", 36).trim().takeIf(String::isNotEmpty)?.lowercase()
        } else null
        val confirmed = if (input.has("confirmDuplicate")) {
            input.get("confirmDuplicate") as? Boolean ?: throw InvalidInput("重复确认参数无效")
        } else false
        val rememberMerchantRule = if (input.has("rememberMerchantRule")) {
            input.get("rememberMerchantRule") as? Boolean ?: throw InvalidInput("保存商户规则参数无效")
        } else false
        val applyMerchantRuleToHistory = if (input.has("applyMerchantRuleToHistory")) {
            input.get("applyMerchantRuleToHistory") as? Boolean ?: throw InvalidInput("批量应用规则参数无效")
        } else false
        val hasReimburseStatus = input.has("reimburseStatus") && !input.isNull("reimburseStatus")
        val rawReimburseStatus = if (hasReimburseStatus) string(input, "reimburseStatus", 16).trim() else null
        if (rawReimburseStatus != null) {
            checkInput(rawReimburseStatus in setOf("NONE", "PENDING", "REIMBURSED"), "报销状态无效")
        }
        val hasExcludeBudget = input.has("excludeFromBudget") && !input.isNull("excludeFromBudget")
        val rawExcludeBudget = if (hasExcludeBudget) {
            input.get("excludeFromBudget") as? Boolean ?: throw InvalidInput("预算隔离设置无效")
        } else null
        val rawReimbursedNote = if (input.has("reimbursedNote") && !input.isNull("reimbursedNote")) {
            string(input, "reimbursedNote", 120).trim()
        } else null
        val result = synchronized(store) {
            if (billIcon.isNotEmpty()) checkInput(store === app.store, "账本已切换，请重新打开")
            val original = if (id == 0L) null else (store.get(id)
                ?: throw InvalidInput("账单已不存在，请刷新后重试"))
            val targetBookUid = if (hasExplicitBookUid) explicitBookUid else (original?.bookUid ?: store.activeBookUid())
            if (targetBookUid != null && store.getBook(targetBookUid) == null) {
                throw InvalidInput("所选账本不存在")
            }
            val originalBookUid = store.normalizeBookUid(original?.bookUid)
            val isSharedTarget = targetBookUid != null && store.isSharedBook(targetBookUid)
            if (targetBookUid != null && (original == null || originalBookUid != targetBookUid) && !app.cloud.isVipActive() && !isSharedTarget) {
                failure("VIP 已到期，新账单请记入日常账本或续费解锁").put("vipRequired", true)
            } else {
                checkInput(original?.bill?.refund == null || original.state == RecordState.POSTED,
                    "退款需先选择原账单，不能另记为一笔支出")
                val refund = original?.bill?.refund
                val validatedRefund = original != null && original.state == RecordState.POSTED && refund != null &&
                    refund.originalAmountCents > 0 && refund.refundedCents in 0..refund.originalAmountCents &&
                    original.bill.direction == Direction.EXPENSE &&
                    original.bill.amountCents == refund.originalAmountCents - refund.refundedCents
                checkInput(cents > 0 || validatedRefund, "请输入大于零的有效金额")
                if (refund != null) {
                    val existing = requireNotNull(original)
                    checkInput(validatedRefund && cents == existing.bill.amountCents && direction == existing.bill.direction,
                        "退款后的实付金额由识别记录计算，请勿手动更改金额或收支方向")
                    checkInput(merchant == existing.bill.merchant && occurredAt == existing.bill.occurredAt,
                        "退款账单保留原商户和交易时间，可修改分类和备注")
                }
                if (original?.duplicateId != null && !confirmed) {
                    failure("这笔账单可能重复，请核对后确认保存").put("duplicateRequired", true)
                } else {
                    val now = System.currentTimeMillis()
                    val base = original ?: LedgerRecord(
                        capture = Capture(Source.MANUAL, "manual", "", now),
                        bill = ParsedBill(null, null, "", "其他", now, null, true, ""),
                        state = RecordState.POSTED,
                        bookUid = targetBookUid)
                    val nextReimburse = if (direction == Direction.EXPENSE) {
                        rawReimburseStatus ?: original?.reimburseStatus ?: "NONE"
                    } else "NONE"
                    val nextExclude = if (direction == Direction.EXPENSE) {
                        rawExcludeBudget ?: if (hasReimburseStatus && nextReimburse != original?.reimburseStatus) {
                            nextReimburse == "PENDING"
                        } else {
                            original?.excludeFromBudget ?: false
                        }
                    } else false
                    val nextReimbursedAt = if (nextReimburse == "REIMBURSED") {
                        original?.reimbursedAt ?: now
                    } else null
                    val nextReimbursedNote = if (nextReimburse != "NONE") {
                        rawReimbursedNote ?: original?.reimbursedNote
                    } else null
                    val currentUsername = app.cloud.state.value.optString("username").trim().takeIf { it.isNotEmpty() }
                    val nextAuthorName = base.authorName?.takeIf { it.isNotBlank() }
                        ?: if (isSharedTarget) currentUsername else null
                    val saved = saveBill(store, base.copy(
                        bill = base.bill.copy(amountCents = cents, direction = direction,
                            merchant = merchant, category = category, occurredAt = occurredAt,
                            reliable = true, reason = "", timeExplicit = if(original!=null && occurredAt==base.bill.occurredAt)base.bill.timeExplicit else true),
                        note = note,
                        bookUid = targetBookUid,
                        reimburseStatus = nextReimburse,
                        excludeFromBudget = nextExclude,
                        reimbursedAt = nextReimbursedAt,
                        reimbursedNote = nextReimbursedNote,
                        authorName = nextAuthorName), billIcon)
                    if(taskId>0) {
                        app.tasks.image(taskId)?.let { store.attachScreenshot(saved.id,it) }
                        app.tasks.update(taskId,"SUCCEEDED","已手动补录账单",saved.id)
                    }
                    val updatedMerchantBills = if (
                        rememberMerchantRule &&
                        direction == Direction.EXPENSE &&
                        store.isRememberableMerchant(merchant)
                    ) {
                        store.saveMerchantCategoryRule(
                            merchantName = merchant,
                            category = category,
                            applyToHistory = applyMerchantRuleToHistory,
                            nowMs = now,
                        ).second
                    } else 0
                    LedgerInstallments.syncWithUpdatedRecord(store, saved)
                    app.changed()
                    JSONObject()
                        .put("ok", true)
                        .put("id", saved.id)
                        .put("uid", saved.uid)
                        .put("updatedMerchantBills", updatedMerchantBills)
                }
            }
        }
        result.toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "账单数据无效").toString()
    } catch (_: JSONException) {
        failure("账单数据格式错误").toString()
    } catch (_: Exception) {
        failure("保存失败，内容已保留，请重试").toString()
    }

    @JavascriptInterface
    fun refundCandidates(id: Long): String = try {
        checkInput(id in 1..MAX_SAFE_INTEGER, "账单编号无效")
        val candidates = JSONArray()
        app.store.refundCandidates(id).forEach { record ->
            candidates.put(JSONObject().put("id", record.id).put("merchant", record.bill.merchant)
                .put("occurredAt", record.bill.occurredAt).put("amountCents", record.bill.amountCents ?: JSONObject.NULL)
                .put("originalAmountCents", record.bill.refund?.originalAmountCents ?: record.bill.amountCents ?: JSONObject.NULL))
        }
        JSONObject().put("ok", true).put("candidates", candidates).toString()
    } catch (error: Exception) {
        failure(error.message ?: "无法读取原账单，请重试").toString()
    }

    @JavascriptInterface
    fun confirmRefund(pendingId: Long, targetId: Long): String = try {
        checkInput(pendingId in 1..MAX_SAFE_INTEGER && targetId in 1..MAX_SAFE_INTEGER, "账单编号无效")
        val saved = app.store.confirmRefund(pendingId, targetId)
        app.tasks.reassignRecord(pendingId, saved.record.id)
        app.changed()
        JSONObject().put("ok", true).put("id", saved.record.id).put("updated", saved.updated).toString()
    } catch (error: Exception) {
        failure(error.message ?: "退款关联失败，请重新核对原账单").toString()
    }

    @JavascriptInterface
    fun delete(id: Long): String = try {
        checkInput(id in 1..MAX_SAFE_INTEGER, "账单编号无效")
        synchronized(app.store) {
            checkInput(app.store.get(id) != null, "账单已不存在，请刷新后重试")
            checkInput(app.store.softDelete(id),"账单已不存在，请刷新后重试")
            app.changed()
        }
        val deletion=app.store.pendingDeletion()
        app.scope.launch {
            kotlinx.coroutines.delay(net.ankio.ledger.data.LedgerStore.UNDO_WINDOW_MS+150)
            app.store.purgeExpiredDeletes().forEach(app.tasks::deleteForRecord)
            app.changed()
        }
        JSONObject().put("ok", true).put("id", id).put("expiresAt",deletion?.expiresAt?:0).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "账单编号无效").toString()
    } catch (_: Exception) {
        failure("删除失败，请稍后重试").toString()
    }

    @JavascriptInterface
    fun undoDelete(id:Long):String = try {
        checkInput(id in 1..MAX_SAFE_INTEGER,"账单编号无效")
        checkInput(app.store.undoDelete(id),"撤销时间已过")
        app.changed();JSONObject().put("ok",true).toString()
    } catch(error:Exception) { failure(error.message?:"撤销失败，请重试").toString() }

    @JavascriptInterface
    fun deleteTask(id:Long):String=try {
        checkInput(id in 1..MAX_SAFE_INTEGER,"识别记录编号无效")
        checkInput(app.tasks.exists(id),"识别记录已不存在")
        checkInput(app.tasks.status(id) !in setOf("CAPTURING","RECOGNIZING"),"正在识别，请稍后再删除")
        app.tasks.delete(id);app.changed();JSONObject().put("ok",true).toString()
    } catch(error:Exception) { failure((error as? InvalidInput)?.message?:"删除失败，请重试").toString() }

    private fun accountAmount(input: JSONObject): Long {
        val amount = string(input, "amount", 32).trim()
        checkInput(amount.isNotEmpty(), "请输入余额，可填 0")
        checkInput(DECIMAL.matches(amount), "余额需为零或正数，最多两位小数")
        return Money.parseCents(amount) ?: throw InvalidInput("账户余额无效或过大")
    }

    @JavascriptInterface
    fun saveAccount(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "账户数据过大")
        val input = JSONObject(json)
        val id = integer(input, "id", 0, MAX_SAFE_INTEGER)
        val enteredName = string(input, "name", 40).trim()
        val description = if (input.has("description")) string(input, "description", 80).trim() else ""
        val cents = accountAmount(input)
        val kind = string(input, "kind", 16)
        checkInput(kind in LedgerAccount.KINDS, "账户图标类型无效")
        val type = when (string(input, "type", 16)) {
            "ASSET" -> AccountType.ASSET
            "LIABILITY" -> AccountType.LIABILITY
            else -> throw InvalidInput("请选择资产或负债")
        }
        val explicitBucket = if (type == AccountType.LIABILITY) {
            AccountBucket.DEBT
        } else if (input.has("bucket") && !input.isNull("bucket")) {
            val rawBucket = string(input, "bucket", 16).trim()
            val parsed = AccountBucket.entries.firstOrNull { it.name == rawBucket }
                ?: throw InvalidInput("请选择有效的资金分层")
            checkInput(LedgerAccount.validBucket(parsed, type), "账户资金分层无效")
            parsed
        } else {
            null
        }
        val name = enteredName.ifBlank { LedgerAccount.defaultName(kind, type) }
        val saved = synchronized(app.store) {
            val original = if (id == 0L) null else (app.store.getAccount(id)
                ?: throw InvalidInput("账户已不存在，请刷新后重试"))
            val bucket = explicitBucket ?: if (original != null && original.type == AccountType.ASSET && original.kind == kind) {
                original.bucket
            } else {
                LedgerAccount.defaultBucket(kind, type)
            }
            app.store.saveAccount((original ?: LedgerAccount(name = name, amountCents = cents, kind = kind, type = type, bucket = bucket)).copy(
                name = name, description = description, amountCents = cents, kind = kind, type = type, bucket = bucket))
        }
        app.changed()
        JSONObject().put("ok", true).put("id", saved.id).put("uid", saved.uid).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "账户数据无效").toString()
    } catch (_: JSONException) {
        failure("账户数据格式错误").toString()
    } catch (_: Exception) {
        failure("账户保存失败，内容已保留，请重试").toString()
    }

    @JavascriptInterface
    fun updateAccountBalance(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "账户数据过大")
        val input = JSONObject(json)
        val id = integer(input, "id", 1, MAX_SAFE_INTEGER)
        val uid = string(input, "uid", 36)
        val book = string(input, "book", 64)
        val previous = integer(input, "expectedCents", 0, Money.MAX_CENTS)
        val cents = accountAmount(input)
        val hasDescription = input.has("description") && !input.isNull("description")
        val nextDescription = if (hasDescription) string(input, "description", 80).trim() else null
        val store = app.store
        var changed = false
        val result = synchronized(store) {
            checkInput(store === app.store && store.databaseName == book, "账本已切换，请重新打开账户")
            try {
                changed = store.updateAccountBalance(id, uid, previous, cents, nextDescription)
                JSONObject().put("ok", true).put("id", id)
            } catch (conflict: AccountBalanceConflictException) {
                failure("余额已变化，请核对差额后再确认").put("currentCents", conflict.currentCents)
            } catch (missing: IllegalArgumentException) {
                throw InvalidInput(missing.message ?: "账户已不存在，请重新打开")
            }
        }
        if (changed) app.changed()
        result.toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "余额数据无效").toString()
    } catch (_: JSONException) {
        failure("账户数据格式错误").toString()
    } catch (_: Exception) {
        failure("余额更新失败，内容已保留，请重试").toString()
    }

    @JavascriptInterface
    fun assetHistory(json: String): String = try {
        checkInput(json.length <= 2048, "查询参数过大")
        val input = if (json.isBlank()) JSONObject() else JSONObject(json)
        val accountUid = if (input.has("accountUid") && !input.isNull("accountUid")) string(input, "accountUid", 36).trim() else ""
        val store = app.store
        synchronized(store) {
            if (accountUid.isNotEmpty()) {
                val limit = if (input.has("limit")) integer(input, "limit", 1, 200).toInt() else 100
                val offset = if (input.has("offset")) integer(input, "offset", 0, 100_000).toInt() else 0
                val (rows, hasMore) = store.accountSnapshotsFor(accountUid, limit, offset)
                val items = JSONArray()
                rows.forEach { snap ->
                    items.put(
                        JSONObject()
                            .put("uid", snap.uid)
                            .put("at", snap.recordedAt)
                            .put("previousCents", snap.previousCents ?: JSONObject.NULL)
                            .put("amountCents", snap.amountCents)
                            .put("description", snap.description)
                            .put("eventType", snap.eventType)
                            .put("batchUid", snap.batchUid ?: JSONObject.NULL)
                            .put("accountType", snap.accountType.name)
                    )
                }
                JSONObject()
                    .put("ok", true)
                    .put("accountUid", accountUid)
                    .put("hasMore", hasMore)
                    .put("items", items)
                    .toString()
            } else {
                val range = if (input.has("range") && !input.isNull("range")) string(input, "range", 8).trim() else "3m"
                checkInput(range in AssetHistoryCalculator.VALID_RANGES, "时间范围无效")
                val series = store.assetHistory(range)
                val points = JSONArray()
                series.points.forEach { p ->
                    points.put(
                        JSONObject()
                            .put("at", p.at)
                            .put("assetsCents", p.assetsCents)
                            .put("debtCents", p.debtCents)
                            .put("netCents", p.netCents)
                    )
                }
                val lastCheckup = series.lastCheckup?.let { c ->
                    JSONObject()
                        .put("batchUid", c.batchUid ?: JSONObject.NULL)
                        .put("at", c.at)
                        .put("checkedCount", c.checkedCount)
                        .put("changedCount", c.changedCount)
                        .put("beforeNetCents", c.beforeNetCents)
                        .put("afterNetCents", c.afterNetCents)
                } ?: JSONObject.NULL
                JSONObject()
                    .put("ok", true)
                    .put("range", series.range)
                    .put("points", points)
                    .put("lastCheckup", lastCheckup)
                    .toString()
            }
        }
    } catch (error: InvalidInput) {
        failure(error.message ?: "资产历史参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "资产历史参数无效").toString()
    } catch (_: JSONException) {
        failure("资产历史参数格式错误").toString()
    } catch (_: Exception) {
        failure("资产轨迹读取失败，请重试").toString()
    }

    @JavascriptInterface
    fun commitAssetCheckup(json: String): String = try {
        checkInput(json.length <= 65_536, "盘点数据过大")
        val input = JSONObject(json)
        val book = string(input, "book", 80)
        val rows = input.getJSONArray("items")
        checkInput(rows.length() in 1..1_000, "盘点账户数量无效")
        val items = (0 until rows.length()).map { index ->
            val row = rows.getJSONObject(index)
            val id = integer(row, "id", 1, MAX_SAFE_INTEGER)
            val uid = string(row, "uid", 36)
            val expectedCents = integer(row, "expectedCents", 0, Money.MAX_CENTS)
            val cents = accountAmount(row)
            val description = if (row.has("description") && !row.isNull("description")) {
                string(row, "description", 80).trim()
            } else null
            AccountCheckupItem(id = id, uid = uid, expectedCents = expectedCents, amountCents = cents, description = description)
        }
        val store = app.store
        var committed = false
        val response = synchronized(store) {
            checkInput(store === app.store && store.databaseName == book, "账本已切换，请重新打开盘点")
            try {
                val summary = store.commitAccountCheckup(items)
                committed = true
                val deltas = JSONArray()
                summary.deltas.forEach { d ->
                    deltas.put(
                        JSONObject()
                            .put("id", d.id)
                            .put("uid", d.uid)
                            .put("name", d.name)
                            .put("kind", d.kind)
                            .put("type", d.type.name)
                            .put("beforeCents", d.beforeCents)
                            .put("afterCents", d.afterCents)
                            .put("deltaCents", d.deltaCents)
                            .put("netImpactCents", d.netImpactCents)
                            .put("description", d.description)
                    )
                }
                JSONObject()
                    .put("ok", true)
                    .put("batchUid", summary.batchUid)
                    .put("at", summary.recordedAt)
                    .put("checkedCount", summary.checkedCount)
                    .put("changedCount", summary.changedCount)
                    .put("beforeAssetsCents", summary.beforeAssetsCents)
                    .put("afterAssetsCents", summary.afterAssetsCents)
                    .put("beforeDebtCents", summary.beforeDebtCents)
                    .put("afterDebtCents", summary.afterDebtCents)
                    .put("beforeNetCents", summary.beforeNetCents)
                    .put("afterNetCents", summary.afterNetCents)
                    .put("deltas", deltas)
                    .put("runway", runwayJson(store.assetRunway()))
            } catch (conflict: AccountBalanceConflictException) {
                failure(conflict.message ?: "余额已变化，请重新盘点")
                    .put("conflictAccountId", conflict.accountId)
                    .put("currentCents", conflict.currentCents)
            } catch (error: IllegalArgumentException) {
                throw InvalidInput(error.message ?: "盘点数据无效")
            }
        }
        if (committed) {
            app.changed()
            app.scope.launch { app.savingsReminders.reconcile() }
        }
        response.toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "盘点数据无效").toString()
    } catch (_: JSONException) {
        failure("盘点数据格式错误").toString()
    } catch (_: Exception) {
        failure("盘点提交失败，请重试").toString()
    }

    private fun runwayJson(runway: AssetRunway): JSONObject = JSONObject()
        .put("safetyCents", runway.safetyCents)
        .put("liquidCents", runway.liquidCents)
        .put("steadyCents", runway.steadyCents)
        .put("monthlyBurnCents", runway.monthlyBurnCents)
        .put("months", runway.months ?: JSONObject.NULL)
        .put("basis", runway.basis)
        .put("sampledMonths", runway.sampledMonths)

    private fun checkupReminderJson(config: CheckupReminderConfig): JSONObject = JSONObject()
        .put("frequency", config.frequency.name)
        .put("dayOfMonth", config.dayOfMonth)
        .put("hour", config.hour)
        .put("minute", config.minute)
        .put("notificationsAllowed", app.savingsReminders.allowed())
        .put("nextTriggerAt", config.nextTriggerAt)

    @JavascriptInterface
    fun saveCheckupReminder(json: String): String = try {
        checkInput(json.length <= 1024, "提醒设置参数过大")
        val input = JSONObject(json)
        val rawFreq = string(input, "frequency", 16).trim()
        val frequency = CheckupFrequency.entries.firstOrNull { it.name == rawFreq }
            ?: throw InvalidInput("提醒周期无效")
        val dayOfMonth = if (input.has("dayOfMonth") && !input.isNull("dayOfMonth")) {
            integer(input, "dayOfMonth", 1, 28).toInt()
        } else {
            15
        }
        val store = app.store
        val saved = synchronized(store) {
            store.saveCheckupReminder(frequency = frequency, dayOfMonth = dayOfMonth)
        }
        app.localChanged()
        app.scope.launch { app.savingsReminders.reconcile() }
        if (frequency != CheckupFrequency.OFF && !app.savingsReminders.allowed()) {
            onMain { activity.requestCheckupNotificationPermission() }
        }
        JSONObject()
            .put("ok", true)
            .put("checkupReminder", checkupReminderJson(saved))
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "提醒设置无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "提醒设置无效").toString()
    } catch (_: JSONException) {
        failure("提醒设置格式错误").toString()
    } catch (_: Exception) {
        failure("提醒保存失败，请重试").toString()
    }

    @JavascriptInterface
    fun openNotificationSettings() = onMain { activity.openAppNotificationSettings() }

    private fun categorySharesJson(list: List<MonthlyCategoryShare>): JSONArray = JSONArray().apply {
        list.forEach { cat ->
            put(
                JSONObject()
                    .put("name", cat.name)
                    .put("amountCents", cat.amountCents)
                    .put("sharePct", cat.sharePct)
                    .put("count", cat.count)
            )
        }
    }

    @JavascriptInterface
    fun monthlyFinancialReview(month: String): String = try {
        val cleanMonth = month.trim()
        checkInput(Regex("(?:20[0-9]{2}|2100)-(?:0[1-9]|1[0-2])").matches(cleanMonth), "请选择有效月份")
        val review = synchronized(app.store) {
            app.store.monthlyFinancialReview(cleanMonth)
        }
        val zone = java.time.ZoneId.systemDefault()
        val ym = java.time.YearMonth.parse(cleanMonth)
        val startMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val endMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val (autoCaptureCount, totalRecordCount) = synchronized(app.store) {
            app.store.autoCaptureStatsForRange(startMs, endMs, filterBook = true)
        }
        val autoCapturePct = if (totalRecordCount > 0) ((autoCaptureCount * 100.0) / totalRecordCount).toInt().coerceIn(0, 100) else 0
        JSONObject()
            .put("ok", true)
            .put("month", review.month)
            .put("incomeCents", review.incomeCents)
            .put("expenseCents", review.expenseCents)
            .put("incomeCount", review.incomeCount)
            .put("expenseCount", review.expenseCount)
            .put("autoCaptureCount", autoCaptureCount)
            .put("totalRecordCount", totalRecordCount)
            .put("autoCapturePct", autoCapturePct)
            .put("prevMonthExpenseCents", review.prevMonthExpenseCents)
            .put("budgetCents", review.budgetCents ?: JSONObject.NULL)
            .put("surplusCents", review.surplusCents)
            .put("savingsRatePct", review.savingsRatePct ?: JSONObject.NULL)
            .put("topCategories", categorySharesJson(review.topCategories))
            .put("startNetWorthCents", review.startNetWorthCents)
            .put("endNetWorthCents", review.endNetWorthCents)
            .put("netWorthDeltaCents", review.netWorthDeltaCents)
            .put("netWorthDeltaPct", review.netWorthDeltaPct ?: JSONObject.NULL)
            .put("hasAssetSnapshots", review.hasAssetSnapshots)
            .put("runway", runwayJson(review.runway))
            .put("zeroSpendDays", review.zeroSpendDays)
            .put("elapsedDays", review.elapsedDays)
            .put("topMerchant", if (review.topMerchant != null) merchantRankJson(review.topMerchant) else JSONObject.NULL)
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "月份参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "月份参数无效").toString()
    } catch (_: Exception) {
        failure("月度复盘读取失败，请重试").toString()
    }

    @JavascriptInterface
    fun bookSummaryReport(bookUid: String): String = try {
        val cleanUid = bookUid.trim().lowercase()
        checkInput(cleanUid.isNotEmpty() && cleanUid.length <= 36, "请选择有效的项目账本")
        val report = synchronized(app.store) {
            app.store.bookSummaryReport(cleanUid)
        }
        JSONObject()
            .put("ok", true)
            .put(
                "book",
                JSONObject()
                    .put("uid", report.book.uid)
                    .put("name", report.book.name)
                    .put("icon", report.book.icon)
                    .put("totalBudgetCents", report.book.totalBudgetCents ?: JSONObject.NULL)
            )
            .put("expenseCents", report.expenseCents)
            .put("incomeCents", report.incomeCents)
            .put("expenseCount", report.expenseCount)
            .put("incomeCount", report.incomeCount)
            .put("firstOccurredAt", report.firstOccurredAt ?: JSONObject.NULL)
            .put("lastOccurredAt", report.lastOccurredAt ?: JSONObject.NULL)
            .put("spanDays", report.spanDays)
            .put("budgetUsedPct", report.budgetUsedPct ?: JSONObject.NULL)
            .put("topCategories", categorySharesJson(report.topCategories))
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "项目账本参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "项目账本不存在").toString()
    } catch (_: Exception) {
        failure("项目结项报告读取失败，请重试").toString()
    }

    @JavascriptInterface
    fun annualFinancialReview(year: Int): String = try {
        checkInput(year in 2000..2100, "请选择有效年份")
        val review = synchronized(app.store) {
            app.store.annualFinancialReview(year)
        }
        val zone = java.time.ZoneId.systemDefault()
        val startMs = java.time.YearMonth.of(year, 1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val endMs = java.time.YearMonth.of(year + 1, 1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val (autoCaptureCount, totalRecordCount) = synchronized(app.store) {
            app.store.autoCaptureStatsForRange(startMs, endMs, filterBook = true)
        }
        val autoCapturePct = if (totalRecordCount > 0) ((autoCaptureCount * 100.0) / totalRecordCount).toInt().coerceIn(0, 100) else 0
        val months = JSONArray().apply {
            review.months.forEach { point ->
                put(
                    JSONObject()
                        .put("month", point.month)
                        .put("expenseCents", point.expenseCents)
                        .put("incomeCents", point.incomeCents)
                )
            }
        }
        JSONObject()
            .put("ok", true)
            .put("year", review.year)
            .put("incomeCents", review.incomeCents)
            .put("expenseCents", review.expenseCents)
            .put("incomeCount", review.incomeCount)
            .put("expenseCount", review.expenseCount)
            .put("autoCaptureCount", autoCaptureCount)
            .put("totalRecordCount", totalRecordCount)
            .put("autoCapturePct", autoCapturePct)
            .put("prevYearExpenseCents", review.prevYearExpenseCents)
            .put("surplusCents", review.surplusCents)
            .put("savingsRatePct", review.savingsRatePct ?: JSONObject.NULL)
            .put("activeMonthsCount", review.activeMonthsCount)
            .put("peakMonth", review.peakMonth ?: JSONObject.NULL)
            .put("months", months)
            .put("topCategories", categorySharesJson(review.topCategories))
            .put("startNetWorthCents", review.startNetWorthCents)
            .put("endNetWorthCents", review.endNetWorthCents)
            .put("netWorthDeltaCents", review.netWorthDeltaCents)
            .put("netWorthDeltaPct", review.netWorthDeltaPct ?: JSONObject.NULL)
            .put("hasAssetSnapshots", review.hasAssetSnapshots)
            .put("runway", runwayJson(review.runway))
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "年份参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "年份参数无效").toString()
    } catch (_: Exception) {
        failure("年度复盘读取失败，请重试").toString()
    }

    private fun merchantRankJson(item: MerchantRankItem): JSONObject = JSONObject()
        .put("merchantName", item.merchantName)
        .put("category", item.category)
        .put("amountCents", item.amountCents)
        .put("count", item.count)
        .put("avgCents", item.avgCents)
        .put("sharePct", item.sharePct)
        .put("isLatteFactor", item.isLatteFactor)

    private fun merchantRuleJson(rule: MerchantCategoryRule): JSONObject = JSONObject()
        .put("merchantKey", rule.merchantKey)
        .put("merchantName", rule.merchantName)
        .put("category", rule.category)
        .put("updatedAt", rule.updatedAt)
        .put("matchingBillCount", rule.matchingBillCount)
        .put("matchMode", rule.matchMode)
        .put("targetBookUid", rule.targetBookUid ?: JSONObject.NULL)
        .put("autoTag", rule.autoTag)
        .put("autoReimburse", rule.autoReimburse)
        .put("minAmountCents", rule.minAmountCents)
        .put("afterHour", rule.afterHour)

    @JavascriptInterface
    fun merchantCategoryRules(): String = try {
        val rules = synchronized(app.store) { app.store.merchantCategoryRules() }
        val array = JSONArray().apply { rules.forEach { put(merchantRuleJson(it)) } }
        JSONObject().put("ok", true).put("rules", array).toString()
    } catch (_: Exception) {
        failure("商户分类规则读取失败，请重试").toString()
    }

    @JavascriptInterface
    fun saveMerchantCategoryRule(json: String): String = try {
        checkInput(json.length <= 4096, "规则参数过大")
        val input = JSONObject(json)
        val matchMode = if (input.has("matchMode") && !input.isNull("matchMode")) {
            string(input, "matchMode", 16).trim().uppercase(java.util.Locale.ROOT)
        } else "EXACT"
        checkInput(matchMode in setOf("EXACT", "CONTAINS"), "规则匹配模式无效")
        val merchantName = string(input, "merchantName", 200).trim()
        if (matchMode == "CONTAINS") {
            checkInput(merchantName.length in 2..40, "关键词需输入 2 至 40 个字符")
        } else {
            checkInput(app.store.isRememberableMerchant(merchantName), "请输入有效的商户名称")
        }
        val category = string(input, "category", 64).trim()
        checkInput(category.isNotEmpty(), "请选择目标分类")
        val applyToHistory = if (input.has("applyToHistory")) {
            input.get("applyToHistory") as? Boolean ?: throw InvalidInput("批量应用参数无效")
        } else true
        val targetBookUid = if (input.has("targetBookUid") && !input.isNull("targetBookUid")) {
            string(input, "targetBookUid", 48).trim().takeIf(String::isNotEmpty)
        } else null
        val autoTag = if (input.has("autoTag") && !input.isNull("autoTag")) {
            string(input, "autoTag", 24).trim()
        } else ""
        val autoReimburse = if (input.has("autoReimburse") && !input.isNull("autoReimburse")) {
            input.get("autoReimburse") as? Boolean ?: throw InvalidInput("自动待报销参数无效")
        } else false
        val minAmountCents = if (input.has("minAmountCents") && !input.isNull("minAmountCents")) {
            integer(input, "minAmountCents", 0L, Money.MAX_CENTS)
        } else 0L
        val afterHour = if (input.has("afterHour") && !input.isNull("afterHour")) {
            integer(input, "afterHour", -1L, 23L).toInt()
        } else -1
        val (saved, updatedCount) = synchronized(app.store) {
            app.store.saveMerchantCategoryRule(
                merchantName = merchantName,
                category = category,
                applyToHistory = applyToHistory,
                matchMode = matchMode,
                targetBookUid = targetBookUid,
                autoTag = autoTag,
                autoReimburse = autoReimburse,
                minAmountCents = minAmountCents,
                afterHour = afterHour,
            )
        }
        app.changed()
        JSONObject()
            .put("ok", true)
            .put("rule", merchantRuleJson(saved))
            .put("updatedCount", updatedCount)
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "商户规则参数无效").toString()
    } catch (_: JSONException) {
        failure("商户规则格式错误").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "商户规则保存失败").toString()
    } catch (_: Exception) {
        failure("商户规则保存失败，请重试").toString()
    }

    @JavascriptInterface
    fun deleteMerchantCategoryRule(merchantKey: String): String = try {
        val cleanKey = merchantKey.trim()
        checkInput(cleanKey.isNotEmpty() && cleanKey.length <= 200, "商户规则标识无效")
        val deleted = synchronized(app.store) {
            app.store.deleteMerchantCategoryRule(cleanKey)
        }
        if (deleted) app.changed()
        JSONObject().put("ok", true).put("deleted", deleted).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "商户规则标识无效").toString()
    } catch (_: Exception) {
        failure("商户规则删除失败，请重试").toString()
    }

    @JavascriptInterface
    fun sameMerchantBillCount(json: String): String = try {
        checkInput(json.length <= 1024, "查询参数过大")
        val input = JSONObject(json)
        val merchantName = if (input.has("merchantName") && !input.isNull("merchantName")) {
            string(input, "merchantName", 200).trim()
        } else ""
        val excludeId = if (input.has("excludeId")) integer(input, "excludeId", 0, MAX_SAFE_INTEGER) else 0L
        val category = if (input.has("category") && !input.isNull("category")) {
            string(input, "category", 64).trim()
        } else ""
        val count = if (app.store.isRememberableMerchant(merchantName) && category.isNotEmpty()) {
            synchronized(app.store) {
                app.store.countSameMerchantExpenseBills(merchantName, excludeId, category)
            }
        } else 0
        JSONObject().put("ok", true).put("count", count).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "查询参数无效").toString()
    } catch (_: JSONException) {
        failure("查询参数格式错误").toString()
    } catch (_: Exception) {
        failure("同商户账单数量查询失败").toString()
    }

    @JavascriptInterface
    fun exportPosterCard(json: String): String = try {
        checkInput(json.length in 16..12_000_000, "海报图片数据无效或过大")
        val input = JSONObject(json)
        val mode = string(input, "mode", 16).trim()
        checkInput(mode == "save" || mode == "share", "导出操作无效")
        val rawTag = if (input.has("tag") && !input.isNull("tag")) string(input, "tag", 64) else "poster"
        val safeTag = rawTag.replace(Regex("[^A-Za-z0-9_-]"), "-").trim('-').take(32).ifEmpty { "poster" }
        val encoded = string(input, "base64Png", 11_600_000).trim().removePrefix("data:image/png;base64,").trim()
        val bytes = try {
            Base64.decode(encoded, Base64.DEFAULT)
        } catch (_: IllegalArgumentException) {
            throw InvalidInput("海报图片编码无效")
        }
        checkInput(bytes.size in 100..8_388_608, "海报图片大小超出限制")
        val pngMagic = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
        checkInput(bytes.take(8).toByteArray().contentEquals(pngMagic), "海报图片必须为 PNG 格式")
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        checkInput(bounds.outWidth in 64..4096 && bounds.outHeight in 64..4096 && bounds.outMimeType == "image/png", "海报图片内容无效")

        val fileName = "77记账-${safeTag}-${LocalDate.now()}.png"
        if (mode == "save") {
            val resolver = activity.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/77记账")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                ?: error("无法创建系统相册图片")
            try {
                (resolver.openOutputStream(uri) ?: error("无法写入系统相册")).use { out ->
                    out.write(bytes)
                    out.flush()
                }
                resolver.update(uri, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
            } catch (error: Throwable) {
                runCatching { resolver.delete(uri, null, null) }
                throw error
            }
            JSONObject().put("ok", true).put("mode", "save").put("fileName", fileName).toString()
        } else {
            val dir = File(activity.cacheDir, "share_cards").apply { mkdirs() }
            val cutoff = System.currentTimeMillis() - 86_400_000L
            dir.listFiles()?.forEach { file ->
                if (file.isFile && file.lastModified() < cutoff) file.delete()
            }
            val shareFile = File(dir, fileName)
            shareFile.writeBytes(bytes)
            val contentUri = FileProvider.getUriForFile(activity, "${activity.packageName}.shareprovider", shareFile)
            onMain {
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "image/png"
                    putExtra(Intent.EXTRA_STREAM, contentUri)
                    clipData = ClipData.newRawUri("77记账晒单卡", contentUri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(Intent.createChooser(send, "分享晒单卡片"))
            }
            JSONObject().put("ok", true).put("mode", "share").put("fileName", fileName).toString()
        }
    } catch (error: InvalidInput) {
        failure(error.message ?: "海报导出参数无效").toString()
    } catch (_: JSONException) {
        failure("海报导出参数格式错误").toString()
    } catch (_: Exception) {
        failure("海报导出失败，请稍后重试").toString()
    }

    @JavascriptInterface
    fun deleteAccount(id: Long): String = try {
        checkInput(id in 1..MAX_SAFE_INTEGER, "账户编号无效")
        synchronized(app.store) {
            checkInput(app.store.getAccount(id) != null, "账户已不存在，请刷新后重试")
            app.store.deleteAccount(id)
        }
        app.changed()
        JSONObject().put("ok", true).put("id", id).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "账户编号无效").toString()
    } catch (_: Exception) {
        failure("账户删除失败，请稍后重试").toString()
    }

    @JavascriptInterface
    fun addCategory(name: String, direction: String): String = try {
        val category = categoryInput(name, direction)
        val added = app.store.addCategory(category)
        app.changed()
        JSONObject().put("ok", true).put("added", added).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "分类数据无效").toString()
    } catch (_: Exception) {
        failure("分类保存失败，请重试").toString()
    }

    @JavascriptInterface
    fun pickCategoryIconPhoto(book: String, requestId: String): Boolean {
        if (!themeTwo || book != app.store.databaseName || requestId.length != 36) return false
        onMain { activity.pickCategoryIconPhoto(book, requestId) }
        return true
    }

    @JavascriptInterface
    fun saveThemeTwoCategory(json: String): String = try {
        checkInput(themeTwo && json.length <= CategoryIcons.MAX_PHOTO_TEXT + 512, "分类图标数据无效")
        val data = JSONObject(json)
        val category = categoryInput(data.getString("name"), data.getString("type"))
        val book = data.getString("book")
        val create = data.getBoolean("create")
        val id = data.getString("id")
        val photo = data.getString("photo")
        val store = app.store
        synchronized(store) {
            checkInput(store === app.store && store.databaseName == book, "账本已切换，请重新打开")
            val builtIn = CategoryIcons.isBuiltIn(category)
            if (create) {
                checkInput(!builtIn, "分类已存在")
                val db = store.writableDatabase
                db.beginTransaction()
                try {
                    checkInput(store.addCategory(category), "分类已存在")
                    app.categoryIcons.save(book, category, id, photo)
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
            } else {
                checkInput(builtIn || category in store.customCategories(), "该分类已不存在")
                app.categoryIcons.save(book, category, id, photo)
            }
        }
        if (create) app.changed()
        JSONObject().put("ok", true).put("state", app.categoryIcons.state(book)).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "分类数据无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "分类图标数据无效").toString()
    } catch (error: Exception) {
        android.util.Log.e("LedgerWebBridge", "Could not save category icon", error)
        failure("分类图标保存失败，请重试").toString()
    }

    @JavascriptInterface
    fun deleteCategory(name: String, direction: String): String = try {
        app.store.deleteCategory(categoryInput(name, direction))
        app.changed()
        JSONObject().put("ok", true).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "分类数据无效").toString()
    } catch (_: Exception) {
        failure("分类删除失败，请重试").toString()
    }

    private fun categoryInput(name: String, direction: String): CustomCategory {
        checkInput(name.length <= 40 && name.isNotBlank(), "分类名称需为 1 至 40 个字符")
        val parsed = when (direction) {
            "expense" -> Direction.EXPENSE
            "income" -> Direction.INCOME
            else -> throw InvalidInput("分类收支类型无效")
        }
        return CustomCategory(name.trim(), parsed)
    }

    @JavascriptInterface
    fun importImage() = onMain { activity.importImage() }

    @JavascriptInterface
    fun screenshotReview(action: String, data: String): String = try {
        checkInput(activity.usesScreenshotReview(), "当前主题不使用批量截图导入")
        checkInput(data.length <= MAX_INPUT_LENGTH, "截图编辑内容过长")
        app.screenshotBatch.action(action, JSONObject(data)).toString()
    } catch (error: Exception) {
        failure(error.message ?: "截图操作失败，请重试").toString()
    }

    @JavascriptInterface
    fun importAssetImages() = onMain { activity.importAssetImages() }

    @JavascriptInterface
    fun assetImageReview(action: String, data: String): String = try {
        checkInput(activity.usesScreenshotReview(), "当前主题不支持图片导入账户")
        checkInput(data.length <= MAX_INPUT_LENGTH, "账户编辑内容过长")
        app.assetImageBatch.action(action, JSONObject(data)).toString()
    } catch (error: Exception) {
        failure(error.message ?: "账户导入操作失败，请重试").toString()
    }

    @JavascriptInterface
    fun setChannel(key: String, enabled: Boolean) {
        if (ChannelSettings.Channel.entries.none { it.key == key }) return
        onMain { activity.changeChannel(key, enabled) }
    }
    @JavascriptInterface
    fun configureWechatAuto()=onMain { activity.configureWechatAuto() }

    @JavascriptInterface
    fun setAutoApplication(packageName:String,enabled:Boolean):String = try {
        checkInput(PaymentApps.entries.any { it.packageName==packageName },"暂不支持此应用")
        checkInput(!enabled || runCatching { activity.packageManager.getApplicationInfo(packageName,0) }.isSuccess,"请先安装此应用")
        app.channels.setAutoPackage(packageName,enabled)
        if(!enabled)app.captureQueue.cancelAutomatic(packageName)
        onMain {
            if(app.channels.selectedAutoPackages().isEmpty()) {
                app.channels.setAutomaticEnabled(false)
                net.ankio.ledger.capture.ScreenCaptureService.current?.cancelAutomaticRecognition()
                if(!app.channels.captureEnabled())net.ankio.ledger.capture.CaptureRuntime.stopSafely()
            }
            net.ankio.ledger.capture.ScreenCaptureService.current?.checkPaymentPages()
            app.changed()
        }
        JSONObject().put("ok",true).toString()
    } catch(e:Exception) { failure(e.message?:"无法修改应用选择").toString() }

    /** An individual switch only commits its application after the shared setup completes. */
    @JavascriptInterface
    fun setPaymentApplication(packageName:String,enabled:Boolean)=onMain {
        val label = PaymentApps.entries.firstOrNull { it.packageName == packageName }?.label ?: return@onMain
        if(enabled) {
            if(runCatching { activity.packageManager.getApplicationInfo(packageName,0) }.isFailure) { activity.message("请先安装${label}");return@onMain }
            activity.permissionSetup.startAutomatic(packageName)
        } else {
            MintDialog.confirmRecognition(activity,"关闭${label}自动识别？","将停止${label}支付成功页自动记账，其他应用与摇一摇的设置保留。","关闭自动识别") {
                app.channels.setAutoPackage(packageName,false);app.captureQueue.cancelAutomatic(packageName)
                if(app.channels.selectedAutoPackages().isEmpty())app.channels.setAutomaticEnabled(false)
                net.ankio.ledger.capture.ScreenCaptureService.current?.checkPaymentPages()
                if(!app.channels.captureEnabled())net.ankio.ledger.capture.CaptureRuntime.stopSafely()
                app.changed()
            }
        }
    }

    @JavascriptInterface
    fun setIncomeAutoCapture(enabled: Boolean) {
        app.channels.setIncomeAutoCaptureEnabled(enabled)
        onMain { app.changed() }
    }

    @JavascriptInterface
    fun repairCapture()=onMain { activity.repairCapture() }

    @JavascriptInterface
    fun setAutomaticEnabled(enabled:Boolean)=onMain {
        if(enabled) {
            if(app.channels.selectedAutoPackages().isEmpty()) { activity.message("请先选择至少一个允许自动识别的应用");return@onMain }
            activity.permissionSetup.startAutomatic()
        } else MintDialog.confirmRecognition(activity,"暂停自动识别？","将停止所选应用的支付页面自动识别。摇一摇补录及已有账单会保留。","暂停自动识别") {
            app.channels.setAutomaticEnabled(false)
            net.ankio.ledger.capture.ScreenCaptureService.current?.cancelAutomaticRecognition()
            if(app.channels.captureEnabled())runCatching { net.ankio.ledger.capture.CaptureRuntime.refreshHealth() }
            else net.ankio.ledger.capture.CaptureRuntime.stopSafely()
            app.changed()
        }
    }

    @JavascriptInterface
    fun setScreenshotRetention(days:Int):String = try {
        checkInput(days in setOf(7,30,90,0),"截图保留期限无效")
        app.screenshots.setRetentionDays(days)
        app.screenshots.cleanup()
        JSONObject().put("ok",true).put("storage",app.screenshots.stats()).toString()
    } catch(_:Exception) { failure("无法更新截图保留设置").toString() }

    @JavascriptInterface
    fun backup(action: String) {
        when (action) {
            "export" -> onMain { activity.exportBackup() }
            "restore" -> onMain { activity.restoreBackup() }
        }
    }

    @JavascriptInterface
    fun about() = onMain { activity.showAbout() }

    @JavascriptInterface
    fun openAppUpdate() = onMain {
        val cached = app.cloud.availableAppUpdate()
        if (cached != null) {
            activity.showUpdateAvailableDialog(
                latestVersionName = cached.optString("latestVersionName"),
                releaseNotes = cached.optString("releaseNotes"),
                downloadUrl = cached.optString("downloadUrl"),
                latestVersionCode = cached.optInt("latestVersionCode", 0),
            )
        } else {
            activity.checkAppUpdate()
        }
    }

    @JavascriptInterface
    fun openPrivacyLockSettings() = onMain {
        activity.privacyLock.showSettingsDialog(activity) { app.localChanged() }
    }

    @JavascriptInterface
    fun aboutFrom(json:String) = withPageOrigin(json, { activity.showAbout() }) { bounds,radius -> activity.showAbout(bounds,radius) }

    /** Only finite geometry inside the visible WebView may influence a native surface. */
    private fun withPageOrigin(json:String,fallback:()->Unit={},open:(android.graphics.RectF,Float?)->Unit) {
        if(json.length>1024) { onMain(fallback); return }
        val bounds=runCatching { JSONObject(json) }.getOrNull() ?: run { onMain(fallback); return }
        onMain {
            val viewport=bounds.optDouble("viewportWidth",0.0).toFloat()
            if(!viewport.isFinite() || viewport<=0 || activity.webView.width<=0 || activity.webView.height<=0) {
                fallback(); return@onMain
            }
            val scale=activity.webView.width/viewport
            val location=IntArray(2);activity.webView.getLocationOnScreen(location)
            val x=bounds.optDouble("left",Double.NaN).toFloat()*scale
            val y=bounds.optDouble("top",Double.NaN).toFloat()*scale
            val w=bounds.optDouble("width",Double.NaN).toFloat()*scale
            val h=bounds.optDouble("height",Double.NaN).toFloat()*scale
            if(!listOf(x,y,w,h).all { it.isFinite() } || x<0 || y<0 || w<=0 || h<=0 || x+w>activity.webView.width+1 || y+h>activity.webView.height+1) {
                fallback(); return@onMain
            }
            val radius=if(bounds.has("radius"))bounds.optDouble("radius",Double.NaN).toFloat()*scale else null
            if(radius!=null && (!radius.isFinite() || radius<0)) {
                fallback(); return@onMain
            }
            open(android.graphics.RectF(x+location[0],y+location[1],x+w+location[0],y+h+location[1]),radius?.coerceAtMost(minOf(w,h)/2f))
        }
    }

    @JavascriptInterface
    fun privacy() = onMain { activity.privacy() }

    @JavascriptInterface
    fun privacyFrom(json:String) = withPageOrigin(json, { activity.privacy() }) { bounds,radius -> activity.privacy(bounds,radius) }

    @JavascriptInterface
    fun shakeStatus()=onMain { activity.showShakeStatus() }

    /** Technical metadata only; no bill text, images or model credentials. */
    @JavascriptInterface
    fun captureDiagnostics():String=net.ankio.ledger.data.RecognitionDiagnostics.permissions(app).toString()


    @JavascriptInterface
    fun setupAction(action:String) { if(action in setOf("open","check","close","restricted","back","skip","view:battery","view:autostart","view:task_lock","reset:autostart","reset:task_lock","open:accessibility","open:battery_oem","open:battery","open:task_lock","open:autostart"))onMain { activity.permissionSetup.action(action) } }

    @JavascriptInterface
    fun revokeChannel(key: String) = onMain { activity.revokeChannel(key) }

    @JavascriptInterface
    fun dismissTrialNotice(expiresOn: String) {
        if (expiresOn.length <= 16) app.cloud.dismissTrialNotice(expiresOn)
    }

    @JavascriptInterface
    fun detectClipboardRedeemCode(): String = runCatching {
        val clipboard = app.getSystemService(ClipboardManager::class.java) ?: return@runCatching ""
        val clip = clipboard.primaryClip ?: return@runCatching ""
        if (clip.itemCount <= 0) return@runCatching ""
        val raw = clip.getItemAt(0).coerceToText(app)?.toString()?.trim()?.uppercase(java.util.Locale.ROOT).orEmpty()
        val match = Regex("\\b77(VIP|BOOK|INV)-[A-Z0-9-]{4,32}\\b").find(raw)
        match?.value.orEmpty()
    }.getOrDefault("")

    @JavascriptInterface
    fun runAutoCaptureSandboxDemo(): String = JSONObject()
        .put("ok", true)
        .put("merchant", "瑞幸咖啡")
        .put("amountCents", 1850L)
        .put("category", "餐饮")
        .put("channel", "微信支付 · 演示沙盒")
        .put("elapsedMs", 420)
        .put(
            "steps",
            JSONArray()
                .put("1/3 检测到微信「支付成功」页面")
                .put("2/3 本机 OCR 解析：瑞幸咖啡 ¥18.50")
                .put("3/3 自动归类「餐饮」（演示模式，不写入账本）"),
        )
        .toString()

    @JavascriptInterface
    fun reimbursementPool(): String = reimbursementPoolScoped("")

    @JavascriptInterface
    fun reimbursementPoolScoped(bookScope: String): String = try {
        val store = app.store
        synchronized(store) {
            val activeUid = store.activeBookUid()
            val filterByBook = bookScope == "current"
            val summary = store.reimbursementSummary(activeUid, filterByBook = filterByBook)
            val rows = JSONArray()
            for (item in summary.items) {
                rows.put(
                    JSONObject()
                        .put("id", item.id)
                        .put("uid", item.uid)
                        .put("merchant", item.merchant)
                        .put("category", item.category)
                        .put("amountCents", item.amountCents)
                        .put("occurredAt", item.occurredAt)
                        .put("note", item.note)
                        .put("bookUid", item.bookUid ?: JSONObject.NULL)
                        .put("bookName", item.bookName)
                        .put("excludeFromBudget", item.excludeFromBudget),
                )
            }
            JSONObject()
                .put("ok", true)
                .put("pendingCount", summary.pendingCount)
                .put("pendingAmountCents", summary.pendingAmountCents)
                .put("settledMonthCount", summary.settledMonthCount)
                .put("settledMonthAmountCents", summary.settledMonthAmountCents)
                .put("items", rows)
                .toString()
        }
    } catch (_: Exception) {
        failure("待报销池读取失败").toString()
    }

    @JavascriptInterface
    fun batchSettleReimbursements(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "报销核销参数过大")
        val input = JSONObject(json)
        val rawIds = input.optJSONArray("ids") ?: throw InvalidInput("请选择要核销的账单")
        checkInput(rawIds.length() in 1..LedgerStore.MAX_BATCH_MOVE_RECORDS, "单次最多核销 ${LedgerStore.MAX_BATCH_MOVE_RECORDS} 笔")
        val ids = ArrayList<Long>(rawIds.length())
        for (i in 0 until rawIds.length()) {
            val v = rawIds.get(i)
            checkInput(v is Int || v is Long, "账单编号无效")
            val id = (v as Number).toLong()
            checkInput(id in 1..MAX_SAFE_INTEGER, "账单编号超出范围")
            ids.add(id)
        }
        val note = if (input.has("note") && !input.isNull("note")) string(input, "note", 120).trim() else ""
        val settledCount = app.store.settleReimbursements(ids, note)
        if (settledCount > 0) app.changed() else app.localChanged()
        JSONObject().put("ok", true).put("settledCount", settledCount).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "报销核销参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "报销核销失败").toString()
    } catch (_: JSONException) {
        failure("报销核销数据格式错误").toString()
    } catch (_: Exception) {
        failure("报销核销失败，请稍后重试").toString()
    }

    @JavascriptInterface
    fun sharedBookAction(requestId: String, action: String, json: String): String = try {
        checkInput(requestId.length <= 48 && json.length <= 4096, "共享操作参数无效")
        checkInput(action in setOf("enable", "rotate", "join", "leave", "sync"), "不支持的共享操作")
        val input = if (json.isBlank()) JSONObject() else JSONObject(json)
        if (action in setOf("enable", "rotate", "leave")) {
            val uid = string(input, "bookUid", 36).trim().lowercase()
            checkInput(UUID_PATTERN.matches(uid), "项目账本标识无效")
            input.put("bookUid", uid)
        } else if (action == "join") {
            val code = string(input, "inviteCode", 32).trim().uppercase()
            checkInput(Regex("^77BOOK-[A-HJ-NP-Z2-9]{6}$").matches(code), "邀请码格式应为 77BOOK-XXXXXX")
            input.put("inviteCode", code)
        }
        onMain { activity.sharedBookAction(requestId, action, input) }
        JSONObject().put("ok", true).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "共享操作参数无效").toString()
    } catch (_: JSONException) {
        failure("共享操作数据格式错误").toString()
    }

    @JavascriptInterface
    fun tagRanking(period: String, direction: String): String = try {
        val cleanPeriod = period.trim()
        checkInput(
            Regex("\\d{4}-\\d{2}").matches(cleanPeriod) || Regex("\\d{4}").matches(cleanPeriod),
            "统计周期格式无效",
        )
        val cleanDir = direction.trim().uppercase()
        val parsedDirection = when (cleanDir) {
            "", "ALL" -> null
            "EXPENSE" -> Direction.EXPENSE
            "INCOME" -> Direction.INCOME
            else -> throw InvalidInput("标签聚合方向无效")
        }
        val items = app.store.tagRanking(cleanPeriod, parsedDirection)
        val array = JSONArray()
        for (item in items) {
            array.put(
                JSONObject()
                    .put("tag", item.tag)
                    .put("amountCents", item.amountCents)
                    .put("count", item.count),
            )
        }
        JSONObject()
            .put("ok", true)
            .put("period", cleanPeriod)
            .put("direction", if (parsedDirection == null) "ALL" else parsedDirection.name)
            .put("items", array)
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "标签查询参数无效").toString()
    } catch (_: DateTimeParseException) {
        failure("统计周期无效").toString()
    } catch (_: Exception) {
        failure("标签统计读取失败，请重试").toString()
    }

    @JavascriptInterface
    fun saveInstallmentPlan(json: String): String = try {
        checkInput(json.length <= 2048, "分期参数过大")
        val input = JSONObject(json)
        val recordUid = string(input, "recordUid", 64).trim()
        val periods = integer(input, "periods", 2L, 60L).toInt()
        val feeCents = when {
            input.has("feePerPeriodCents") && !input.isNull("feePerPeriodCents") ->
                integer(input, "feePerPeriodCents", 0L, 10_000_000L)
            input.has("feePerPeriod") && !input.isNull("feePerPeriod") -> {
                val feeText = string(input, "feePerPeriod", 24).trim()
                if (feeText.isEmpty()) 0L
                else {
                    checkInput(DECIMAL.matches(feeText), "每期手续费格式无效")
                    Money.parseCents(feeText)?.takeIf { it <= 10_000_000L }
                        ?: throw InvalidInput("每期手续费金额过大")
                }
            }
            else -> 0L
        }
        val budgetAmortized = if (input.has("budgetAmortized") && !input.isNull("budgetAmortized")) {
            input.get("budgetAmortized") as? Boolean ?: throw InvalidInput("预算分摊参数无效")
        } else {
            true
        }
        val saved = LedgerInstallments.saveInstallment(
            store = app.store,
            recordUid = recordUid,
            periods = periods,
            feePerPeriodCents = feeCents,
            budgetAmortized = budgetAmortized,
        )
        app.changed()
        JSONObject()
            .put("ok", true)
            .put("installment", installmentJson(saved, YearMonth.now().toString()))
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "分期参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "分期设置失败").toString()
    } catch (_: JSONException) {
        failure("分期参数格式错误").toString()
    } catch (_: Exception) {
        failure("分期设置保存失败，请重试").toString()
    }

    @JavascriptInterface
    fun clearInstallmentPlan(recordUid: String): String = try {
        val cleanUid = recordUid.trim()
        checkInput(cleanUid.length in 1..64, "账单标识无效")
        LedgerInstallments.deleteInstallment(app.store, cleanUid)
        app.changed()
        JSONObject().put("ok", true).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "取消分期失败").toString()
    } catch (_: Exception) {
        failure("取消分期失败，请重试").toString()
    }

    @JavascriptInterface
    fun saveCreditCardCycle(json: String): String = try {
        checkInput(json.length <= 2048, "还款提醒参数过大")
        val input = JSONObject(json)
        val accountUid = string(input, "accountUid", 64).trim()
        val statementDay = integer(input, "statementDay", 1L, 28L).toInt()
        val dueMode = string(input, "dueMode", 16).trim()
        checkInput(
            dueMode in setOf(CreditCardCycle.MODE_FIXED_DAY, CreditCardCycle.MODE_DAYS_AFTER),
            "还款日规则无效",
        )
        val maxDueDay = if (dueMode == CreditCardCycle.MODE_FIXED_DAY) 28L else 30L
        val dueDay = integer(input, "dueDay", 1L, maxDueDay).toInt()
        val remindDaysBefore = integer(input, "remindDaysBefore", 0L, 5L).toInt()
        checkInput(remindDaysBefore in setOf(0, 1, 3, 5), "提前提醒天数无效")
        val saved = LedgerInstallments.saveCreditCycle(
            store = app.store,
            accountUid = accountUid,
            statementDay = statementDay,
            dueMode = dueMode,
            dueDay = dueDay,
            remindDaysBefore = remindDaysBefore,
        )
        app.savingsReminders.reconcile()
        app.changed()
        JSONObject()
            .put("ok", true)
            .put("creditCycle", creditCycleJson(saved, LocalDate.now()))
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "还款提醒参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "还款提醒设置失败").toString()
    } catch (_: JSONException) {
        failure("还款提醒数据格式错误").toString()
    } catch (_: Exception) {
        failure("还款提醒保存失败，请重试").toString()
    }

    @JavascriptInterface
    fun clearCreditCardCycle(accountUid: String): String = try {
        val cleanUid = accountUid.trim()
        checkInput(cleanUid.length in 1..64, "账户标识无效")
        LedgerInstallments.deleteCreditCycle(app.store, cleanUid)
        app.savingsReminders.reconcile()
        app.changed()
        JSONObject().put("ok", true).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "关闭还款提醒失败").toString()
    } catch (_: Exception) {
        failure("关闭还款提醒失败，请重试").toString()
    }

    @JavascriptInterface
    fun annualWrapped(year: Int, allBooks: Boolean): String = try {
        checkInput(year in 2000..2100, "请选择有效年份")
        AnnualWrappedEngine.compute(app.store, year, allBooks).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "生成年度复盘失败").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "生成年度复盘失败").toString()
    } catch (_: Exception) {
        failure("生成年度复盘失败，请重试").toString()
    }

    @JavascriptInterface
    fun advancedSearchBills(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "检索条件过大")
        val input = JSONObject(json)
        val rawQuery = input.optString("query", "").trim()
        checkInput(rawQuery.length <= 120, "关键词过长")
        val dir = input.optString("direction", "ALL").trim().uppercase().ifEmpty { "ALL" }
        checkInput(dir in setOf("ALL", "EXPENSE", "INCOME"), "收支方向无效")
        fun optionalLong(key: String, min: Long, max: Long): Long? {
            if (!input.has(key) || input.isNull(key)) return null
            val v = (input.opt(key) as? Number)?.toLong() ?: throw InvalidInput("字段格式错误：$key")
            checkInput(v in min..max, "字段超出范围：$key")
            return v
        }
        val limit = input.optInt("limit", 80).coerceIn(1, 200)
        val offset = input.optInt("offset", 0).coerceAtLeast(0)
        val filter = AdvancedBillSearch.SearchFilter(
            query = rawQuery,
            allBooks = input.optBoolean("allBooks", true),
            startTimeMs = optionalLong("startTimeMs", 0L, MAX_TIME),
            endTimeMs = optionalLong("endTimeMs", 0L, MAX_TIME),
            minAmountCents = optionalLong("minAmountCents", 0L, Money.MAX_CENTS),
            maxAmountCents = optionalLong("maxAmountCents", 0L, Money.MAX_CENTS),
            direction = dir,
            onlyWithScreenshot = input.optBoolean("onlyWithScreenshot", false),
            onlyRefunded = input.optBoolean("onlyRefunded", false),
            onlyReimbursePending = input.optBoolean("onlyReimbursePending", false),
            limit = limit,
            offset = offset,
        )
        AdvancedBillSearch.search(app.store, filter).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "搜索条件无效").toString()
    } catch (_: JSONException) {
        failure("搜索参数格式错误").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "检索失败").toString()
    } catch (_: Exception) {
        failure("检索失败，请重试").toString()
    }

    @JavascriptInterface
    fun parseQuickEntry(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "输入过长")
        val input = JSONObject(json)
        val rawText = input.optString("text", "")
        checkInput(rawText.length <= 240, "一句话快记最多 240 字")
        val customRates = linkedMapOf<String, Double>()
        input.optJSONObject("rates")?.let { ratesObj ->
            val keys = ratesObj.keys()
            var count = 0
            while (keys.hasNext() && count < 20) {
                val code = keys.next().trim().uppercase()
                val rate = ratesObj.optDouble(code, Double.NaN)
                if (code.length in 2..8 && rate.isFinite() && rate > 0.0 && rate <= 1_000_000.0) {
                    customRates[code] = rate
                    count += 1
                }
            }
        }
        QuickSmartEntryStore.previewParse(app.store, rawText, customRates).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "解析失败").toString()
    } catch (_: JSONException) {
        failure("解析参数格式错误").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "未能识别金额").toString()
    } catch (_: Exception) {
        failure("快记解析失败，请重试").toString()
    }

    @JavascriptInterface
    fun submitQuickEntry(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "提交内容过大")
        val input = JSONObject(json)
        val merchant = string(input, "merchant", 80)
        val amountCents = integer(input, "amountCents", 1L, Money.MAX_CENTS)
        val dirRaw = input.optString("direction", "EXPENSE").trim().uppercase()
        val direction = when (dirRaw) {
            "EXPENSE" -> Direction.EXPENSE
            "INCOME" -> Direction.INCOME
            else -> throw InvalidInput("收支方向无效")
        }
        val category = string(input, "category", 40)
        val note = input.optString("note", "").take(500)
        val reimbursePending = input.optBoolean("reimbursePending", false)
        val occurredAt = if (input.has("occurredAt") && !input.isNull("occurredAt")) {
            integer(input, "occurredAt", 1L, MAX_TIME)
        } else {
            System.currentTimeMillis()
        }
        val templateId = input.optLong("templateId", 0L).takeIf { it in 1L..MAX_SAFE_INTEGER }
        val saved = QuickSmartEntryStore.executeQuickEntry(
            store = app.store,
            merchant = merchant,
            amountCents = amountCents,
            direction = direction,
            category = category,
            note = note,
            reimbursePending = reimbursePending,
            occurredAt = occurredAt,
            templateId = templateId,
        )
        app.savingsReminders.reconcile()
        app.changed()
        JSONObject()
            .put("ok", true)
            .put("recordId", saved.id)
            .put("recordUid", saved.uid)
            .toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "快记入账失败").toString()
    } catch (_: JSONException) {
        failure("入账参数格式错误").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "快记入账失败").toString()
    } catch (_: Exception) {
        failure("快记入账失败，请重试").toString()
    }

    @JavascriptInterface
    fun quickEntryTemplates(): String = try {
        QuickSmartEntryStore.listTemplates(app.store).toString()
    } catch (_: Exception) {
        failure("读取秒记胶囊失败").toString()
    }

    @JavascriptInterface
    fun saveQuickEntryTemplate(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "提交内容过大")
        val input = JSONObject(json)
        val id = input.optLong("id", 0L)
        checkInput(id in 0L..MAX_SAFE_INTEGER, "胶囊编号无效")
        val title = string(input, "title", 20)
        val merchant = string(input, "merchant", 60)
        val amountCents = integer(input, "amountCents", 1L, Money.MAX_CENTS)
        val dirRaw = input.optString("direction", "EXPENSE").trim().uppercase()
        val direction = when (dirRaw) {
            "EXPENSE" -> Direction.EXPENSE
            "INCOME" -> Direction.INCOME
            else -> throw InvalidInput("收支方向无效")
        }
        val category = string(input, "category", 40)
        val note = input.optString("note", "").take(200)
        val reimbursePending = input.optBoolean("reimbursePending", false)
        val savedId = QuickSmartEntryStore.saveTemplate(
            store = app.store,
            id = id,
            title = title,
            merchant = merchant,
            amountCents = amountCents,
            direction = direction,
            category = category,
            note = note,
            reimbursePending = reimbursePending,
        )
        app.localChanged()
        JSONObject().put("ok", true).put("id", savedId).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "保存胶囊失败").toString()
    } catch (_: JSONException) {
        failure("胶囊参数格式错误").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "保存胶囊失败").toString()
    } catch (_: Exception) {
        failure("保存胶囊失败，请重试").toString()
    }

    @JavascriptInterface
    fun deleteQuickEntryTemplate(id: Long): String = try {
        checkInput(id in 1L..MAX_SAFE_INTEGER, "胶囊编号无效")
        val ok = QuickSmartEntryStore.deleteTemplate(app.store, id)
        if (ok) app.localChanged()
        JSONObject().put("ok", ok).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "删除胶囊失败").toString()
    } catch (_: Exception) {
        failure("删除胶囊失败，请重试").toString()
    }

    @JavascriptInterface
    fun subscriptionSentinelOverview(month: String): String = try {
        val cleanMonth = month.trim().take(16)
        SubscriptionAndCoolingSentinel.overview(app.store, cleanMonth).toString()
    } catch (_: Exception) {
        failure("读取订阅哨兵失败").toString()
    }

    @JavascriptInterface
    fun dismissSentinelAlert(id: Long): String = try {
        checkInput(id in 1L..MAX_SAFE_INTEGER, "预警编号无效")
        val ok = SubscriptionAndCoolingSentinel.dismissAlert(app.store, id)
        if (ok) app.localChanged()
        JSONObject().put("ok", ok).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "关闭预警失败").toString()
    } catch (_: Exception) {
        failure("关闭预警失败，请重试").toString()
    }

    @JavascriptInterface
    fun coolingPoolOverview(): String = try {
        SubscriptionAndCoolingSentinel.coolingOverview(app.store).toString()
    } catch (_: Exception) {
        failure("读取冷静池失败").toString()
    }

    @JavascriptInterface
    fun addCoolingItem(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "提交内容过大")
        val input = JSONObject(json)
        val name = string(input, "name", 60)
        val amountCents = integer(input, "amountCents", 1L, Money.MAX_CENTS)
        val category = input.optString("category", "购物").trim().take(40).ifEmpty { "购物" }
        val reason = input.optString("reason", "").trim().take(120)
        val coolingHours = integer(input, "coolingHours", 24L, 336L).toInt()
        val id = SubscriptionAndCoolingSentinel.addCoolingItem(
            store = app.store,
            name = name,
            amountCents = amountCents,
            category = category,
            reason = reason,
            coolingHours = coolingHours,
        )
        app.savingsReminders.reconcile()
        app.localChanged()
        JSONObject().put("ok", true).put("id", id).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "加入冷静池失败").toString()
    } catch (_: JSONException) {
        failure("冷静池参数格式错误").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "加入冷静池失败").toString()
    } catch (_: Exception) {
        failure("加入冷静池失败，请重试").toString()
    }

    @JavascriptInterface
    fun resolveCoolingItem(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "提交内容过大")
        val input = JSONObject(json)
        val id = integer(input, "id", 1L, MAX_SAFE_INTEGER)
        val resolution = string(input, "resolution", 20).trim().uppercase()
        val syncToLedger = input.optBoolean("syncToLedger", false)
        val res = SubscriptionAndCoolingSentinel.resolveCoolingItem(
            store = app.store,
            id = id,
            resolution = resolution,
            syncToLedger = syncToLedger,
        )
        app.savingsReminders.reconcile()
        if (syncToLedger && resolution == "PURCHASED") app.changed() else app.localChanged()
        res.toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "处理冷静池失败").toString()
    } catch (_: JSONException) {
        failure("冷静池操作格式错误").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "处理冷静池失败").toString()
    } catch (_: Exception) {
        failure("处理冷静池失败，请重试").toString()
    }

    @JavascriptInterface
    fun vipValueReport(): String = try {
        PayeeAliasAndTrialReport.computeVipValueReport(app.store).toString()
    } catch (_: Exception) {
        failure("生成个人价值成绩单失败").toString()
    }

    @JavascriptInterface
    fun payeeAliases(): String = try {
        PayeeAliasAndTrialReport.listAliases(app.store).toString()
    } catch (_: Exception) {
        failure("读取店名词典失败").toString()
    }

    @JavascriptInterface
    fun savePayeeAlias(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "提交内容过大")
        val input = JSONObject(json)
        val rawPayee = string(input, "rawPayee", 120)
        val displayName = string(input, "displayName", 80)
        val applyHistory = input.optBoolean("applyHistory", false)
        val res = PayeeAliasAndTrialReport.saveAlias(
            store = app.store,
            rawPayee = rawPayee,
            displayName = displayName,
            applyHistory = applyHistory,
        )
        if (res.optInt("updatedRecordsCount", 0) > 0) app.changed() else app.localChanged()
        res.toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "保存店名记忆失败").toString()
    } catch (_: JSONException) {
        failure("店名参数格式错误").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "保存店名记忆失败").toString()
    } catch (_: Exception) {
        failure("保存店名记忆失败，请重试").toString()
    }

    @JavascriptInterface
    fun deletePayeeAlias(rawPayee: String): String = try {
        val clean = rawPayee.trim()
        checkInput(clean.isNotEmpty() && clean.length <= 120, "原始收款方名称无效")
        val ok = PayeeAliasAndTrialReport.deleteAlias(app.store, clean)
        if (ok) app.localChanged()
        JSONObject().put("ok", ok).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "删除店名记忆失败").toString()
    } catch (_: Exception) {
        failure("删除店名记忆失败，请重试").toString()
    }

    @JavascriptInterface
    fun autoBackupState(): String = try {
        AutoBackupManager.statusJson(app).toString()
    } catch (_: Exception) {
        failure("本地自动备份状态读取失败").toString()
    }

    @JavascriptInterface
    fun pickAutoBackupFolder() {
        onMain { activity.pickAutoBackupFolder() }
    }

    @JavascriptInterface
    fun updateAutoBackupConfig(json: String): String = try {
        checkInput(json.length <= 1024, "自动备份配置参数过大")
        val input = JSONObject(json)
        val enabled = input.get("enabled") as? Boolean ?: throw InvalidInput("开关参数无效")
        val frequency = string(input, "frequency", 16).trim().uppercase(java.util.Locale.ROOT)
        checkInput(frequency in setOf(AutoBackupManager.FREQ_DAILY, AutoBackupManager.FREQ_WEEKLY), "备份频率无效")
        AutoBackupManager.updateConfig(app, enabled, frequency)
        AutoBackupManager.statusJson(app).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "自动备份设置无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "自动备份设置无效").toString()
    } catch (_: Exception) {
        failure("保存自动备份设置失败").toString()
    }

    @JavascriptInterface
    fun runAutoBackupNow(): String = try {
        onMain { activity.runAutoBackupNow() }
        JSONObject().put("ok", true).put("started", true).toString()
    } catch (_: Exception) {
        failure("启动本地自动备份失败").toString()
    }

    @JavascriptInterface
    fun merchantRanking(json: String): String = try {
        checkInput(json.length <= 1024, "商户排行参数过大")
        val input = JSONObject(json)
        val period = string(input, "period", 16).trim()
        val rawDir = if (input.has("direction") && !input.isNull("direction")) {
            string(input, "direction", 16).trim().uppercase(java.util.Locale.ROOT)
        } else Direction.EXPENSE.name
        val direction = runCatching { Direction.valueOf(rawDir) }.getOrNull() ?: throw InvalidInput("收支方向无效")
        val sortBy = if (input.has("sortBy") && !input.isNull("sortBy")) {
            string(input, "sortBy", 16).trim().lowercase(java.util.Locale.ROOT)
        } else "amount"
        val limit = if (input.has("limit") && !input.isNull("limit")) {
            integer(input, "limit", 1L, 100L).toInt()
        } else 20
        synchronized(app.store) {
            app.store.merchantRanking(period = period, direction = direction, sortBy = sortBy, limit = limit).toString()
        }
    } catch (error: InvalidInput) {
        failure(error.message ?: "商户排行参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "商户排行参数无效").toString()
    } catch (_: Exception) {
        failure("商户消费排行读取失败，请重试").toString()
    }

    @JavascriptInterface
    fun batchUpdateRecords(json: String): String = try {
        checkInput(json.length <= MAX_INPUT_LENGTH, "批量参数过大")
        val input = JSONObject(json)
        val idsArray = input.optJSONArray("ids") ?: throw InvalidInput("请选择要操作的账单")
        checkInput(idsArray.length() in 1..LedgerStore.MAX_BATCH_MOVE_RECORDS, "单次最多批量处理 ${LedgerStore.MAX_BATCH_MOVE_RECORDS} 笔账单")
        val ids = List(idsArray.length()) { idx ->
            val raw = idsArray.get(idx)
            checkInput(raw is Int || raw is Long, "账单编号无效")
            val v = (raw as Number).toLong()
            checkInput(v in 1L..MAX_SAFE_INTEGER, "账单编号无效")
            v
        }.distinct()
        val category = if (input.has("category") && !input.isNull("category")) string(input, "category", 40).trim().takeIf(String::isNotEmpty) else null
        val addTag = if (input.has("addTag") && !input.isNull("addTag")) string(input, "addTag", 24).trim().takeIf(String::isNotEmpty) else null
        val reimburseAction = if (input.has("reimburseAction") && !input.isNull("reimburseAction")) {
            string(input, "reimburseAction", 32).trim().takeIf(String::isNotEmpty)
        } else null
        val updatedCount = synchronized(app.store) {
            app.store.batchUpdateRecords(ids = ids, category = category, addTag = addTag, reimburseAction = reimburseAction)
        }
        if (updatedCount > 0) app.changed()
        JSONObject().put("ok", true).put("updatedCount", updatedCount).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "批量操作参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "批量操作失败").toString()
    } catch (_: JSONException) {
        failure("批量操作格式错误").toString()
    } catch (_: Exception) {
        failure("批量操作失败，请重试").toString()
    }

    @JavascriptInterface
    fun saveRecordSplitMembers(json: String): String = try {
        checkInput(json.length <= 2048, "分摊参数过大")
        val input = JSONObject(json)
        val id = integer(input, "id", 1L, MAX_SAFE_INTEGER)
        val arr = input.optJSONArray("splitMembers") ?: JSONArray()
        checkInput(arr.length() <= 10, "参与分摊成员过多")
        val members = (0 until arr.length()).map { idx ->
            val item = arr.get(idx) as? String ?: throw InvalidInput("分摊成员名称无效")
            checkInput(item.length <= 32, "分摊成员名称过长")
            item
        }
        val saved = synchronized(app.store) {
            app.store.saveRecordSplitMembers(id, members)
        }
        app.changed()
        JSONObject().put("ok", true).put("splitMembers", JSONArray(saved.splitMembers)).toString()
    } catch (error: InvalidInput) {
        failure(error.message ?: "分摊成员参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "分摊成员设置无效").toString()
    } catch (_: JSONException) {
        failure("分摊成员格式错误").toString()
    } catch (_: Exception) {
        failure("分摊成员保存失败，请重试").toString()
    }

    @JavascriptInterface
    fun sharedBookSettlement(json: String): String = try {
        checkInput(json.length <= 1024, "结算参数过大")
        val input = if (json.isBlank()) JSONObject() else JSONObject(json)
        val bookUid = if (input.has("bookUid") && !input.isNull("bookUid")) {
            string(input, "bookUid", 48).trim()
        } else app.store.activeBookUid().orEmpty()
        val month = if (input.has("month") && !input.isNull("month")) {
            string(input, "month", 16).trim().takeIf(String::isNotEmpty)
        } else null
        val selfUsername = app.cloud.state.value.optString("username").trim().takeIf(String::isNotEmpty)
        synchronized(app.store) {
            app.store.sharedBookSettlement(bookUid = bookUid, month = month, fallbackSelfName = selfUsername).toString()
        }
    } catch (error: InvalidInput) {
        failure(error.message ?: "AA 结算参数无效").toString()
    } catch (error: IllegalArgumentException) {
        failure(error.message ?: "无法生成 AA 结算").toString()
    } catch (_: Exception) {
        failure("AA 结算计算失败，请重试").toString()
    }

    @JavascriptInterface
    fun remember(json: String) {
        if (json.length > 65_536) return
        try {
            val validated = JSONObject(json).toString()
            onMain { activity.rememberPage(validated) }
        } catch (_: JSONException) {
            // A malformed transient page state must not replace the last valid draft.
        }
    }

    private fun onMain(action: () -> Unit) {
        activity.runOnUiThread { if (!activity.isFinishing && !activity.isDestroyed) action() }
    }

    private fun string(input: JSONObject, key: String, maxLength: Int): String {
        val value = input.get(key) as? String ?: throw InvalidInput("字段格式错误：$key")
        checkInput(value.length <= maxLength, "字段过长：$key")
        return value
    }

    private fun integer(input: JSONObject, key: String, minimum: Long, maximum: Long): Long {
        val value = input.get(key)
        checkInput(value is Int || value is Long, "字段必须是整数：$key")
        return (value as Number).toLong().also {
            checkInput(it in minimum..maximum, "字段超出范围：$key")
        }
    }

    private fun checkInput(valid: Boolean, message: String) {
        if (!valid) throw InvalidInput(message)
    }

    private fun failure(message: String) = JSONObject().put("ok", false).put("error", message)
    private class InvalidInput(message: String) : IllegalArgumentException(message)

    private companion object {
        const val MAX_INPUT_LENGTH = 16_384
        const val MAX_TIME = 4_102_444_800_000L
        // WebView's JavaScript numbers must represent record IDs without rounding.
        const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L
        val DECIMAL = Regex("[0-9]+(?:\\.[0-9]{1,2})?")
        val UUID_PATTERN = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
    }
}
