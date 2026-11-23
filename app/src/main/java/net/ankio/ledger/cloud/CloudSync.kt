package net.ankio.ledger.cloud

import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.capture.ImageImportState
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.SharedBookMeta
import net.ankio.ledger.ocr.MerchantIconEncoding
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

class CloudSync(private val app: LedgerApp) {
    val session=CloudSession(app)
    private val client=SupabaseClient(session)
    private val mutex=Mutex()
    private val requested=AtomicLong()
    private var scheduled: Job?=null
    private var foregroundPull: Job?=null
    @Volatile private var login=session.read()
    @Volatile private var busy=false
    @Volatile private var error=""
    @Volatile private var lastSynced=0L
    @Volatile private var pendingIssuedRecoveryCode: String? = null
    @Volatile private var unreadSupportCount: Int = 0
    private val indexes=java.util.concurrent.ConcurrentHashMap<String,CloudIndex>()
    val state=MutableStateFlow(JSONObject())
    private val cache=File(app.cacheDir,"ledger-cloud-media").apply { mkdirs() }
    private val opsPrefs=app.getSharedPreferences("ledger_ops_config", android.content.Context.MODE_PRIVATE)
    private val deviceName=if(Build.MODEL.startsWith(Build.MANUFACTURER,ignoreCase=true)) Build.MODEL else "${Build.MANUFACTURER} ${Build.MODEL}"

    init {
        if(session.activeUser.isNotEmpty())lastSynced=index().state("last_synced")?.toLong() ?: 0
        publish()
        app.getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object:ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { schedule() }
        })
    }
    private fun index(user:String=session.activeUser)=indexes.computeIfAbsent(user) { CloudIndex(app,it) }
    private fun user()=login?.getJSONObject("user")?.getString("id")
    private fun decisions(): List<JSONObject> {
        if(session.activeUser.isEmpty()) return emptyList()
        val entries=index().state("conflicts")?.let(::JSONArray) ?: return emptyList()
        return List(entries.length()) { entries.getJSONObject(it) }
    }
    private fun publish() {
        val entries=JSONArray()
        val source=decisions().filterNot { it.has("keepLocal") }
        val local=if(source.isNotEmpty())CloudCodec.snapshot(app.store,app.channels).items else emptyMap()
        for(entry in source) {
            val item=CloudItem.read(entry)
            val record=item.data?.optJSONObject("record")
            val current=local[item.id]?.data
            val conflictName = when (item.kind) {
                CloudPlans.MERCHANT_RULE -> item.data?.optString("merchantName")?.takeIf { it.isNotBlank() }
                    ?: current?.optString("merchantName")?.takeIf { it.isNotBlank() }
                    ?: "商户分类规则"
                CloudPlans.MONTHLY_BUDGET -> {
                    val month = item.data?.optString("month")?.takeIf { it.isNotBlank() }
                        ?: current?.optString("month")?.takeIf { it.isNotBlank() }
                        ?: item.key.substringAfter(':', "")
                    val bookUid = item.data?.optString("bookUid")?.takeIf { it.isNotBlank() }
                        ?: current?.optString("bookUid")?.takeIf { it.isNotBlank() }
                    val bookName = bookUid?.let { app.store.getBook(it)?.name } ?: "日常账本"
                    if (month.isNotBlank()) "$bookName · $month 预算" else "$bookName 预算"
                }
                CloudPlans.INSTALLMENT_PLAN -> {
                    val periods = item.data?.optInt("periods") ?: current?.optInt("periods") ?: 0
                    if (periods > 0) "分期摊销计划 · ${periods}期" else "分期摊销计划"
                }
                CloudPlans.CREDIT_CARD_CYCLE -> "信用卡还款提醒"
                else -> record?.optString("merchant") ?: item.data?.optString("name") ?: item.key
            }
            entries.put(JSONObject().put("id",item.id).put("kind",item.kind)
                .put("name",conflictName)
                .put("remoteDeleted",item.data==null).put("remoteAmount",record?.opt("amount") ?: item.data?.opt("amountCents") ?: item.data?.opt("totalBudgetCents") ?: item.data?.opt("totalCents") ?: JSONObject.NULL)
                .put("localDeleted",current==null).put("localAmount",current?.optJSONObject("record")?.opt("amount") ?: current?.opt("amountCents") ?: current?.opt("totalBudgetCents") ?: current?.opt("totalCents") ?: JSONObject.NULL)
                .put("localData",current ?: JSONObject.NULL).put("remoteData",item.data ?: JSONObject.NULL))
        }
        state.value=JSONObject().put("loggedIn",login!=null).put("username",login?.getJSONObject("user")?.getString("email")?.substringBefore('@') ?: session.activeUsername)
            .put("accountId",user() ?: JSONObject.NULL)
            .put("registeredAt",login?.getJSONObject("user")?.optString("created_at") ?: JSONObject.NULL)
            .put("deviceName",deviceName)
            .put("activeUser",session.activeUser).put("needsLink",login!=null && session.activeUser.isEmpty())
            .put("vipActive",isVipActive())
            .put("vipIsTrial",session.isVipTrial(user()))
            .put("unreadSupportCount",if(login!=null) unreadSupportCount else 0)
            .put("issuedRecoveryCode",pendingIssuedRecoveryCode ?: JSONObject.NULL)
            .put("busy",busy).put("error",error).put("lastSynced",lastSynced).put("conflicts",entries)
    }

    fun isVipActive(): Boolean = session.isVipActive(user())

    fun clearIssuedRecoveryCode() {
        pendingIssuedRecoveryCode = null
        publish()
    }

    private fun storeVipSnapshot(result: JSONObject) {
        val status = result.optString("status", "")
        val userId = if (result.isNull("userId")) null else result.optString("userId")
        val member = result.optJSONObject("membership")
        val planCode = member?.optString("planCode")
        val expiresAt = member?.takeIf { !it.isNull("expiresAt") }?.optString("expiresAt")
        val isTrial = member?.optBoolean("isTrial", false) ?: false
        session.saveVipState(userId, status, planCode, expiresAt, isTrial)
    }
    @Synchronized fun schedule() {
        requested.incrementAndGet()
        if(login==null || user()!=session.activeUser || session.activeUser.isEmpty()) return
        if(decisions().any { !it.has("keepLocal") }) {
            // Native saves hold the ledger lock; do not take it inside this monitor.
            app.scope.launch { publish() }
            return
        }
        if(scheduled?.isActive==true) return
        scheduled=app.scope.launch {
            delay(700)
            var observed:Long
            do {
                observed=requested.get()
                if(!operate { sync() }) break
            } while(observed!=requested.get())
        }
    }
    suspend fun vipOverview():JSONObject=withContext(Dispatchers.IO) {
        val requestedAccount=user()
        val result=client.json("/rest/v1/rpc/ledger_vip_overview",JSONObject(),authenticated=requestedAccount!=null)
        val resultAccount=if(result.isNull("userId"))null else result.getString("userId")
        check(requestedAccount==resultAccount && requestedAccount==user()) { "账号已切换，请重试" }
        storeVipSnapshot(result)
        result.optJSONObject("channelGuide")?.let { guide ->
            synchronized(opsPrefs) {
                val cached = opsPrefs.getString("cached_ops_json", null)
                    ?.let { runCatching { JSONObject(it) }.getOrNull() }
                    ?: JSONObject()
                cached.put("vipChannel", guide)
                opsPrefs.edit().putString("cached_ops_json", cached.toString()).apply()
            }
        }
        publish()
        app.localChanged()
        result
    }

    suspend fun fetchAppOpsConfig(): JSONObject = withContext(Dispatchers.IO) {
        val result = client.json(
            "/rest/v1/rpc/ledger_app_ops_config",
            JSONObject(),
            authenticated = user() != null,
        )
        cacheOpsConfig(result)
        result
    }

    internal fun refreshAppOpsConfigSilently() {
        runCatching {
            val result = client.json(
                "/rest/v1/rpc/ledger_app_ops_config",
                JSONObject(),
                authenticated = user() != null,
            )
            cacheOpsConfig(result)
        }
    }

    internal fun cacheOpsConfig(result: JSONObject) {
        val previousSig = opsNoticeSignature()
        val previousUpdateCode = availableAppUpdate()?.optInt("latestVersionCode", 0) ?: 0
        synchronized(opsPrefs) {
            opsPrefs.edit().putString("cached_ops_json", result.toString()).commit()
        }
        val nextUpdateCode = availableAppUpdate()?.optInt("latestVersionCode", 0) ?: 0
        if (opsNoticeSignature() != previousSig || nextUpdateCode != previousUpdateCode) {
            app.localChanged()
        }
    }

    internal fun maybeRefreshOpsConfigSilently(nowMs: Long = System.currentTimeMillis()) {
        if (!networkAvailable()) return
        val lastCheck = synchronized(opsPrefs) { opsPrefs.getLong("last_ops_auto_check_ms", 0L) }
        if (lastCheck > 0L && nowMs - lastCheck < 6L * 3600_000L) return
        synchronized(opsPrefs) {
            opsPrefs.edit().putLong("last_ops_auto_check_ms", nowMs).apply()
        }
        refreshAppOpsConfigSilently()
    }

    fun availableAppUpdate(): JSONObject? = synchronized(opsPrefs) {
        val raw = opsPrefs.getString("cached_ops_json", null) ?: return null
        val root = runCatching { JSONObject(raw) }.getOrNull() ?: return null
        val release = root.optJSONObject("release") ?: return null
        val latestCode = release.optInt("latestVersionCode", 0)
        if (latestCode <= net.ankio.ledger.BuildConfig.VERSION_CODE) return null
        val latestName = release.optString("latestVersionName", "").trim()
            .removePrefix("v")
            .ifEmpty { net.ankio.ledger.BuildConfig.VERSION_NAME }
        val releaseNotes = release.optString("releaseNotes", "").trim()
        val downloadUrl = release.optString("downloadUrl", "").trim()
        val seenCode = opsPrefs.getInt("seen_update_version_code", 0)
        JSONObject()
            .put("latestVersionCode", latestCode)
            .put("latestVersionName", latestName)
            .put("releaseNotes", releaseNotes)
            .put("downloadUrl", downloadUrl)
            .put("hasNewBadge", latestCode > seenCode)
    }

    fun markUpdateBadgeSeen(versionCode: Int) {
        if (versionCode <= 0) return
        val changed = synchronized(opsPrefs) {
            val prev = opsPrefs.getInt("seen_update_version_code", 0)
            if (versionCode <= prev) false
            else opsPrefs.edit().putInt("seen_update_version_code", versionCode).commit()
        }
        if (changed) app.localChanged()
    }

    fun activeOpsNotice(): JSONObject? = synchronized(opsPrefs) {
        val raw = opsPrefs.getString("cached_ops_json", null) ?: return null
        val root = runCatching { JSONObject(raw) }.getOrNull() ?: return null
        val notice = root.optJSONObject("notice") ?: return null
        if (!notice.optBoolean("enabled", false)) return null
        val noticeId = notice.optString("noticeId", "").trim()
        if (noticeId.isEmpty() || noticeId.length > 64) return null
        val dismissedSingle = opsPrefs.getString("dismissed_notice_id", "")
        val dismissedSet = opsPrefs.getStringSet("dismissed_notice_ids", emptySet()).orEmpty()
        if (noticeId == dismissedSingle || noticeId in dismissedSet) return null
        val audience = notice.optString("audience", "all").trim().ifEmpty { "all" }
        val minVersion = notice.optInt("minVersionCode", 0)
        val maxVersion = notice.optInt("maxVersionCode", 0)
        val versionCode = net.ankio.ledger.BuildConfig.VERSION_CODE
        if (minVersion > 0 && versionCode < minVersion) return null
        if (maxVersion > 0 && versionCode > maxVersion) return null
        if (audience != "all" && session.vipNoticeTier(user()) != audience) return null
        val title = notice.optString("title", "").trim()
        val body = notice.optString("body", "").trim()
        if (title.isEmpty() && body.isEmpty()) return null
        JSONObject()
            .put("noticeId", noticeId)
            .put("title", title.ifEmpty { "系统公告" })
            .put("body", body)
            .put("audience", audience)
    }

    fun opsNoticeSignature(): String {
        val active = activeOpsNotice() ?: return "none"
        return "${active.optString("noticeId")}:${active.optString("title").hashCode()}:${active.optString("body").hashCode()}"
    }

    fun dismissOpsNotice(noticeId: String) {
        val clean = noticeId.trim()
        if (clean.isEmpty() || clean.length > 64) return
        synchronized(opsPrefs) {
            val nextSet = LinkedHashSet(opsPrefs.getStringSet("dismissed_notice_ids", emptySet()).orEmpty())
            nextSet.add(clean)
            opsPrefs.edit()
                .putString("dismissed_notice_id", clean)
                .putStringSet("dismissed_notice_ids", nextSet)
                .commit()
        }
        app.localChanged()
    }

    fun vipTrialExpiringSummary(): JSONObject? {
        val currentUser = user() ?: return null
        if (!isVipActive() || !session.isVipTrial(currentUser)) return null
        val expiresAt = session.vipExpiresAt(currentUser) ?: return null
        val now = System.currentTimeMillis()
        if (expiresAt <= now) return null
        val zone = java.time.ZoneId.of("Asia/Shanghai")
        val today = java.time.Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val expiresDate = java.time.Instant.ofEpochMilli(expiresAt).atZone(zone).toLocalDate()
        val daysBetween = java.time.temporal.ChronoUnit.DAYS.between(today, expiresDate).toInt()
        if (daysBetween !in 0..2) return null
        val expiresOn = expiresDate.toString()
        val dismissed = synchronized(opsPrefs) {
            opsPrefs.getBoolean("dismissed_trial_notice_${currentUser}_$expiresOn", false)
        }
        if (dismissed) return null
        val daysLeft = daysBetween.coerceAtLeast(1)
        val (auto7d, _) = synchronized(app.store) {
            app.store.autoCaptureStatsForRange(now - 7L * 86_400_000L, now + 1L, filterBook = false)
        }
        val customBookCount = synchronized(app.store) { app.store.books().size }
        return JSONObject()
            .put("daysLeft", daysLeft)
            .put("expiresOn", expiresOn)
            .put("autoCaptureCount7d", auto7d)
            .put("customBookCount", customBookCount)
    }

    fun dismissTrialNotice(expiresOn: String) {
        val currentUser = user() ?: return
        val clean = expiresOn.trim()
        if (!Regex("^[0-9]{4}-[0-9]{2}-[0-9]{2}$").matches(clean)) return
        synchronized(opsPrefs) {
            opsPrefs.edit().putBoolean("dismissed_trial_notice_${currentUser}_$clean", true).commit()
        }
        app.localChanged()
    }
    suspend fun redeemVipCode(code:String):JSONObject=withContext(Dispatchers.IO) {
        val requestedAccount=requireNotNull(user()) { "请先登录账号后再兑换" }
        val cleaned=code.trim().uppercase(java.util.Locale.ROOT).replace(Regex("[\\s-]+"),"")
        require(cleaned.isNotEmpty() && cleaned.length<=48) { "请输入有效的兑换码" }
        val result=client.json("/rest/v1/rpc/ledger_redeem_vip_code",JSONObject().put("p_code",code.trim()),authenticated=true)
        val resultAccount=if(result.isNull("userId"))null else result.getString("userId")
        check(requestedAccount==resultAccount && requestedAccount==user()) { "账号已切换，请重试" }
        storeVipSnapshot(result)
        publish()
        app.localChanged()
        result
    }

    suspend fun claimVipTrial(): JSONObject = withContext(Dispatchers.IO) {
        val requestedAccount = requireNotNull(user()) { "请先登录账号后再领取体验" }
        val result = client.json("/rest/v1/rpc/ledger_claim_vip_trial", JSONObject(), authenticated = true)
        val resultAccount = if (result.isNull("userId")) null else result.getString("userId")
        check(requestedAccount == resultAccount && requestedAccount == user()) { "账号已切换，请重试" }
        storeVipSnapshot(result)
        publish()
        app.localChanged()
        result
    }

    suspend fun referralOverview(): JSONObject = withContext(Dispatchers.IO) {
        val requestedAccount = requireNotNull(user()) { "请先登录账号" }
        val result = client.json("/rest/v1/rpc/ledger_referral_overview", JSONObject(), authenticated = true)
        check(requestedAccount == user()) { "账号已切换，请重试" }
        result
    }

    suspend fun redeemReferralCode(code: String): JSONObject = withContext(Dispatchers.IO) {
        val requestedAccount = requireNotNull(user()) { "请先登录账号后再填写邀请码" }
        val cleaned = code.trim().uppercase(java.util.Locale.ROOT).replace(Regex("[\\s-]+"), "")
        require(cleaned.isNotEmpty() && cleaned.length <= 32) { "请输入好友邀请码" }
        val result = client.json(
            "/rest/v1/rpc/ledger_redeem_referral_code",
            JSONObject().put("p_code", code.trim()),
            authenticated = true,
        )
        val vip = result.optJSONObject("vip")
        val vipUser = if (vip == null || vip.isNull("userId")) null else vip.optString("userId")
        check(vip != null && requestedAccount == vipUser && requestedAccount == user()) { "账号已切换，请重试" }
        storeVipSnapshot(vip)
        publish()
        app.localChanged()
        result
    }

    internal fun refreshUnreadSupportCount() {
        if (login == null) {
            if (unreadSupportCount != 0) {
                unreadSupportCount = 0
                publish()
            }
            return
        }
        runCatching {
            val list = client.json("/rest/v1/rpc/ledger_support_list_tickets", JSONObject(), authenticated = true)
            val count = list.optInt("unreadCount", 0).coerceAtLeast(0)
            if (unreadSupportCount != count) {
                unreadSupportCount = count
                publish()
            }
        }
    }

    suspend fun listSupportTickets(): JSONObject = withContext(Dispatchers.IO) {
        check(user() != null) { "请先登录" }
        val result = client.json("/rest/v1/rpc/ledger_support_list_tickets", JSONObject(), authenticated = true)
        unreadSupportCount = result.optInt("unreadCount", 0).coerceAtLeast(0)
        publish()
        result
    }

    suspend fun getSupportTicket(ticketId: String): JSONObject = withContext(Dispatchers.IO) {
        check(user() != null) { "请先登录" }
        val cleanId = UUID.fromString(ticketId.trim()).toString()
        val result = client.json(
            "/rest/v1/rpc/ledger_support_get_ticket",
            JSONObject().put("p_ticket_id", cleanId),
            authenticated = true,
        )
        refreshUnreadSupportCount()
        result
    }

    suspend fun createSupportTicket(
        category: String,
        subject: String,
        body: String,
        diagnostics: JSONObject?,
    ): JSONObject = withContext(Dispatchers.IO) {
        check(user() != null) { "请先登录" }
        client.json(
            "/rest/v1/rpc/ledger_support_create_ticket",
            JSONObject()
                .put("p_category", category.trim())
                .put("p_subject", subject.trim())
                .put("p_body", body.trim())
                .put("p_diagnostics", diagnostics ?: JSONObject.NULL),
            authenticated = true,
        )
    }

    suspend fun replySupportTicket(ticketId: String, body: String): JSONObject = withContext(Dispatchers.IO) {
        check(user() != null) { "请先登录" }
        val cleanId = UUID.fromString(ticketId.trim()).toString()
        client.json(
            "/rest/v1/rpc/ledger_support_reply_ticket",
            JSONObject().put("p_ticket_id", cleanId).put("p_body", body.trim()),
            authenticated = true,
        )
    }

    suspend fun closeSupportTicket(ticketId: String): JSONObject = withContext(Dispatchers.IO) {
        check(user() != null) { "请先登录" }
        val cleanId = UUID.fromString(ticketId.trim()).toString()
        val result = client.json(
            "/rest/v1/rpc/ledger_support_close_ticket",
            JSONObject().put("p_ticket_id", cleanId),
            authenticated = true,
        )
        refreshUnreadSupportCount()
        result
    }

    private fun generateRecoveryCodeInternal(): JSONObject {
        val result = client.json("/rest/v1/rpc/ledger_generate_recovery_code", JSONObject(), authenticated = true)
        pendingIssuedRecoveryCode = result.optString("code").takeIf(String::isNotBlank)
        publish()
        return result
    }

    suspend fun recoveryCodeStatus(): JSONObject = withContext(Dispatchers.IO) {
        check(user() != null) { "请先登录" }
        client.json("/rest/v1/rpc/ledger_recovery_code_status", JSONObject(), authenticated = true)
    }

    suspend fun generateRecoveryCode(): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            check(user() != null) { "请先登录" }
            generateRecoveryCodeInternal()
        }
    }

    suspend fun resetPasswordWithRecoveryCode(username: String, recoveryCode: String, newPassword: String): JSONObject =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                busy = true
                error = ""
                try {
                    publish()
                    val result = client.json(
                        "/rest/v1/rpc/ledger_reset_password_with_recovery_code",
                        JSONObject()
                            .put("p_username", username)
                            .put("p_recovery_code", recoveryCode)
                            .put("p_new_password", newPassword),
                        authenticated = false,
                    )
                    if (!result.optBoolean("ok")) {
                        throw IllegalStateException(result.optString("error").ifBlank { "重置密码失败，请核对后重试" })
                    }
                    signIn(username, newPassword, register = false)
                    val rotated = result.optString("newRecoveryCode").takeIf(String::isNotBlank)
                    if (rotated != null) pendingIssuedRecoveryCode = rotated
                    publish()
                    result
                } finally {
                    busy = false
                    publish()
                }
            }
        }
    suspend fun profileBillCount():JSONObject=withContext(Dispatchers.IO) {
        mutex.withLock {
            val id=requireNotNull(user()) { "请先登录" }
            check(id==session.activeUser) { "请先连接账本" }
            check(networkAvailable()) { "网络未连接，请联网后重试" }
            val enabled=client.request("/rest/v1/rpc/ledger_user_enabled",body="{}".toByteArray(Charsets.UTF_8)).toString(Charsets.UTF_8)
            check(enabled=="true") { "账号已停用或登录已失效" }
            val count=client.exactCount("/rest/v1/ledger_records?select=uid&user_id=eq.$id&bill-%3E%3Estate=eq.POSTED&limit=1")
            JSONObject().put("accountId",id).put("count",count)
        }
    }
    suspend fun action(action:String, data:JSONObject) {
        operate {
            when(action) {
                "login","register" -> signIn(data.getString("username"),data.getString("password"),action=="register")
                "connect" -> connect(data.getBoolean("importLocal"))
                "sync" -> sync()
                "logout" -> {
                    val revokeFailure=try { client.request("/auth/v1/logout?scope=local");null }
                        catch(failure:java.io.IOException) { failure }
                    // Losing the network or an expired server session must not trap
                    // the device in an account that can no longer authenticate.
                    session.clear();login=null;lastSynced=0;pendingIssuedRecoveryCode=null;unreadSupportCount=0
                    if(revokeFailure!=null) error("已退出此设备，云端会话撤销失败：${revokeFailure.message}")
                }
                "resolve" -> resolve(data.getString("id"),data.getBoolean("keepLocal"))
                else -> error("账号操作无效")
            }
        }
    }
    private suspend fun operate(block:()->Unit):Boolean = withContext(Dispatchers.IO) {
        mutex.withLock {
            busy=true;error=""
            try {
                publish();block()
                true
            } catch(cancelled:CancellationException) { throw cancelled }
            catch(failure:Exception) {
                error=failure.message ?: failure.javaClass.simpleName
                false
            } finally { busy=false;publish() }
        }
    }
    private fun ensureSwitchable() {
        check(app.store.pendingDeletion()==null) { "请等待账单撤销时间结束后再切换账号" }
        check(app.captureQueue.size()==0 && app.importer.state.value!=ImageImportState.Working &&
            app.tasks.readableDatabase.rawQuery("SELECT count(*) FROM tasks WHERE status IN ('CAPTURING','QUEUED','RECOGNIZING')",null).use { it.moveToFirst();it.getLong(0)==0L }) {
            "正在识别账单，请完成后再切换账号"
        }
    }
    private fun signIn(username:String,password:String,register:Boolean) {
        val name=username.trim().lowercase(java.util.Locale.ROOT)
        require(Regex("[a-z0-9_]{3,32}").matches(name)) { "用户名需为 3 至 32 位字母、数字或下划线" }
        require(password.length>=7) { "密码至少需要 7 位" }
        val email="$name@users.huiming.app"
        val response=client.json(if(register)"/auth/v1/signup" else "/auth/v1/token?grant_type=password",
            JSONObject().put("email",email).put("password",password),false)
        check(response.has("access_token")) { "请验证邮箱后登录" }
        val id=response.getJSONObject("user").getString("id")
        UUID.fromString(id)
        if(session.activeUser.isNotEmpty() && session.activeUser!=id) {
            synchronized(app.channels) {
                ensureSwitchable();app.recognitionSession.invalidate();app.importer.cancel()
                session.activeUser=id
                lastSynced=index(id).state("last_synced")?.toLong() ?: 0
            }
        }
        session.save(response);login=response;session.activeUsername=name;unreadSupportCount=0
        runCatching {
            val vip = client.json("/rest/v1/rpc/ledger_vip_overview", JSONObject(), authenticated = true)
            if (vip.optString("userId") == id) storeVipSnapshot(vip)
        }
        refreshUnreadSupportCount()
        app.revision.value=System.nanoTime()
        if(session.activeUser.isNotEmpty()) sync()
        else attach(importLocal=false, onlyEmpty=true)
        if (register) {
            runCatching { generateRecoveryCodeInternal() }
        } else {
            publish()
        }
    }
    private fun connect(importLocal:Boolean) {
        attach(importLocal, onlyEmpty=false)
    }
    private fun attach(importLocal:Boolean, onlyEmpty:Boolean) {
        val id=requireNotNull(user()) { "请先登录" }
        check(session.activeUser.isEmpty()) { "账本已连接账号" }
        synchronized(app.channels) {
            ensureSwitchable()
            val guest=app.store
            val snapshot=synchronized(guest) {
                if(onlyEmpty && guest.readableDatabase.rawQuery("""SELECT EXISTS(
                    SELECT 1 FROM records UNION ALL SELECT 1 FROM accounts UNION ALL SELECT 1 FROM account_snapshots
                    UNION ALL SELECT 1 FROM custom_categories UNION ALL SELECT 1 FROM wishes UNION ALL SELECT 1 FROM payment_plans
                    UNION ALL SELECT 1 FROM monthly_budgets UNION ALL SELECT 1 FROM book_monthly_budgets UNION ALL SELECT 1 FROM wechat_merchant_categories
                    UNION ALL SELECT 1 FROM installment_plans UNION ALL SELECT 1 FROM credit_card_cycles)""",null).use { it.moveToFirst();it.getInt(0)==1 }) return
                if(importLocal) CloudCodec.snapshot(guest,app.channels) else null
            }
            val target=app.storeForUser(id)
            if(snapshot!=null) {
                synchronized(target) {
                    val existing=CloudCodec.snapshot(target,app.channels).items.keys
                    val items=snapshot.items.values.filter { it.id !in existing }
                    val db=target.writableDatabase
                    db.beginTransaction()
                    try {
                        for(item in items) {
                            if (item.kind==CloudPlans.GOAL) item.data?.optString("memorialPhotoKey")?.takeIf { it.isNotEmpty() && it!="null" }?.let { key ->
                                guestPhoto(guest.databaseName,key)?.let { app.wishPhotos.put(target.databaseName,key,it) }
                            }
                            CloudCodec.apply(target,item) { snapshot.media.getValue(it).invoke() }
                        }
                        applyDuplicateLinks(target,items)
                        db.setTransactionSuccessful()
                    } finally { db.endTransaction() }
                }
            }
            app.recognitionSession.invalidate();app.importer.cancel()
            session.activeUsername=login!!.getJSONObject("user").getString("email").substringBefore('@')
            session.activeUser=id
            lastSynced=index(id).state("last_synced")?.toLong() ?: 0
        }
        app.revision.value=System.nanoTime()
        sync()
    }
    private fun mediaFile(hash:String):File {
        require(Regex("[0-9a-f]{64}").matches(hash)) { "图片标识无效" }
        return File(cache,hash)
    }
    private fun download(hash:String) {
        val file=mediaFile(hash)
        if(file.isFile) { check(sha256(file.readBytes())==hash) { "图片缓存校验失败" };return }
        val bytes=client.request("/storage/v1/object/authenticated/ledger-media/${user()}/$hash",method="GET")
        require(bytes.size in 1..5*1024*1024 && sha256(bytes)==hash && MerchantIconEncoding.mime(bytes)!=null) { "账单图片校验失败" }
        file.writeBytes(bytes)
    }
    private fun applyDuplicateLinks(store:LedgerStore,items:Collection<CloudItem>) {
        for(item in items) if(item.kind=="record" && item.data!=null)
            store.applySyncedDuplicate(item.key,if(item.data.isNull("duplicateUid"))null else item.data.getString("duplicateUid"))
    }
    private fun pull() {
        val index=index()
        var cursor=index.cursor
        val remote=linkedMapOf<String,CloudItem>()
        do {
            val page=client.json("/rest/v1/rpc/ledger_pull",JSONObject().put("p_after",cursor))
            val rows=page.getJSONArray("items")
            repeat(rows.length()) { val item=CloudItem.read(rows.getJSONObject(it));remote[item.id]=item }
            cursor=page.getLong("cursor")
        } while(page.getBoolean("hasMore"))
        val bases=index.bases()
        val incoming=remote.values.filter { it.version>(bases[it.id]?.version ?: 0) }
        for(item in incoming) for(hash in CloudCodec.hashes(item)) download(hash)
        val store=app.store
        synchronized(store) {
            val local=CloudCodec.snapshot(store,app.channels).items
            val previous=decisions().associateBy { "${it.getString("kind")}:${it.getString("key")}" }
            val choices=mutableMapOf<String,Boolean>()
            val conflicts=mutableListOf<JSONObject>()
            for(item in incoming) {
                val base=bases[item.id]?.hash ?: "-"
                val current=local[item.id]?.hash ?: "-"
                if(current!=base && current!=item.hash && item.hash!=base) {
                    val existing=previous[item.id]
                    if(existing!=null && existing.has("keepLocal") && existing.getLong("version")==item.version &&
                        existing.getString("localHash")==current) {
                        choices[item.id]=existing.getBoolean("keepLocal")
                        conflicts.add(existing)
                    } else {
                        conflicts.add(JSONObject().put("kind",item.kind).put("key",item.key).put("version",item.version)
                            .put("deleted",item.data==null).put("data",item.data ?: JSONObject.NULL).put("localHash",current))
                    }
                }
            }
            val unresolved=conflicts.size-choices.size
            if(unresolved>0) index.state("conflicts",JSONArray(conflicts).toString())
            check(unresolved==0) { "有 $unresolved 条同步冲突，请选择保留哪一端" }
            val db=store.writableDatabase
            val applied=mutableListOf<CloudItem>()
            db.beginTransaction()
            try {
                // Fresh devices may see a rule's newest revision after its paid
                // periods. Always materialize the plan before the history.
                for(item in incoming.sortedBy {
                    when {
                        it.kind == CloudPlans.LEDGER_BOOK -> 0
                        CloudPlans.owner(it) == null -> 1
                        else -> 2
                    }
                }) {
                    val base=bases[item.id]?.hash ?: "-"
                    val current=local[item.id]?.hash ?: "-"
                    if(choices[item.id]==false || current==base && current!=item.hash) {
                        CloudCodec.apply(store,item) { mediaFile(it).readBytes() };applied.add(item)
                    }
                }
                applyDuplicateLinks(store,applied)
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
            // The ledger commits first. A crash before indexing is safe: equal content
            // is recognized on the next pull instead of losing an unapplied update.
            val indexDb=index.writableDatabase
            indexDb.beginTransaction()
            try {
                for(item in incoming) index.put(item.kind,item.key,item.version,item.hash)
                index.cursor=cursor
                index.state("conflicts",null)
                indexDb.setTransactionSuccessful()
            } finally { indexDb.endTransaction() }
        }
        if(incoming.isNotEmpty()) {
            app.localChanged()
            if(incoming.any { it.kind in setOf(CloudPlans.GOAL,CloudPlans.MOVEMENT,CloudPlans.PAYMENT,CloudPlans.PAID) })
                app.scope.launch { app.savingsReminders.reconcile() }
            if(incoming.any { it.kind in setOf(CloudPlans.MONTHLY_BUDGET,CloudPlans.LEDGER_BOOK,CloudPlans.INSTALLMENT_PLAN) })
                runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(app) }
        }
    }
    private fun sendPending() {
        val index=index()
        val pending=index.pending ?: return
        val changes=pending.getJSONArray("changes")
        val response=try {
            JSONArray(client.request("/rest/v1/rpc/ledger_push",body=JSONObject().put("p_request_id",pending.getString("requestId"))
                .put("p_changes",changes).toString().toByteArray(Charsets.UTF_8)).toString(Charsets.UTF_8))
        } catch(error:CloudHttpException) {
            if(error.status in 400..499 && error.status !in setOf(401,403,408,429)) index.pending=null
            throw error
        }
        val byId=(0 until changes.length()).associate { val c=changes.getJSONObject(it);"${c.getString("kind")}:${c.getString("key")}" to c }
        val db=index.writableDatabase
        db.beginTransaction()
        try {
            repeat(response.length()) {
                val item=response.getJSONObject(it)
                val sent=byId.getValue("${item.getString("kind")}:${item.getString("key")}")
                val hash=if(sent.getBoolean("deleted"))"-" else sha256(canonical(sent.getJSONObject("data")).toByteArray(Charsets.UTF_8))
                index.put(item.getString("kind"),item.getString("key"),item.getLong("version"),hash)
            }
            index.pending=null;db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }
    private fun networkAvailable():Boolean {
        val manager=app.getSystemService(ConnectivityManager::class.java)
        return manager.getNetworkCapabilities(manager.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)==true
    }
    private fun sync() {
        check(user()!=null && user()==session.activeUser) { "请先登录并连接账本" }
        check(networkAvailable()) { "网络未连接，账单已保存在本机，联网后同步" }
        sendPending()
        pull()
        val index=index()
        val snapshot=CloudCodec.snapshot(app.store,app.channels)
        val bases=index.bases()
        val changed=snapshot.items.values.filter { it.hash!=(bases[it.id]?.hash ?: "-") }
        val histories=changed.mapNotNull { item -> CloudPlans.owner(item)?.let { it to item } }.groupBy({ it.first },{ it.second })
        val imports=histories.map { (id,history) ->
            check(id !in bases) { "此计划已同步，不能重复导入存取或缴费明细" }
            listOf(snapshot.items.getValue(id))+history
        }
        val ordinary=changed.filter { it.id !in histories && CloudPlans.owner(it)==null }.toMutableList()
        for((id,base) in bases) if(id !in snapshot.items && base.hash!="-")
            ordinary.add(CloudItem(id.substringBefore(':'),id.substringAfter(':'),null))
        val changes=ordinary.sortedBy { if (it.kind == CloudPlans.LEDGER_BOOK) 0 else 1 }
            .map { it.change(bases[it.id]?.version ?: 0) }
        val hashes=changes.flatMap { change -> if(change.getBoolean("deleted")) emptySet() else CloudCodec.hashes(CloudItem(change.getString("kind"),change.getString("key"),change.getJSONObject("data"))) }.toSet()
        val known=index.state("uploaded")?.let { JSONObject(it) } ?: JSONObject()
        for(hash in hashes) if(!known.has(hash)) {
            val bytes=snapshot.media.getValue(hash).invoke()
            val mime=requireNotNull(MerchantIconEncoding.mime(bytes)) { "账单图片格式无效" }
            client.request("/storage/v1/object/ledger-media/${user()}/$hash",body=bytes,mime=mime)
            known.put(hash,true);index.state("uploaded",known.toString())
        }
        for(batch in changes.chunked(200)+imports.map { group -> group.map { it.change(0) } }) {
            index.pending=JSONObject().put("requestId",UUID.randomUUID().toString()).put("changes",JSONArray(batch))
            sendPending()
        }
        runCatching { syncSharedBooks() }.onFailure { if (it is CancellationException) throw it }
        lastSynced=System.currentTimeMillis()
        index.state("last_synced",lastSynced.toString())
        val who=session.activeUser
        val book=app.store.databaseName
        val photos=snapshot.items.values.filter { it.kind==CloudPlans.GOAL }.mapNotNull {
            it.data?.getJSONObjectOrNullString("memorialPhotoKey")
        }.filter { index.state("wish-photo:$it")==null && guestPhoto(book,it)!=null }.distinct()
        if (photos.isNotEmpty()) app.scope.launch {
            for (key in photos) try {
                uploadWishPhoto(who,book,key)
            } catch (cancelled:CancellationException) { throw cancelled }
            catch (failure:Exception) { android.util.Log.w("WishPhotos","留念照同步失败",failure) }
        }
    }

    internal fun syncSharedBooks() {
        val currentUser = user() ?: return
        if (currentUser != session.activeUser || session.activeUser.isEmpty() || !networkAvailable()) return
        val payload = app.store.sharedBookSyncPayload(app.channels)
        val response = client.json(
            "/rest/v1/rpc/ledger_shared_books_sync",
            JSONObject().put("p_books", payload),
            authenticated = true,
        )
        if (app.store.applySharedBookSync(response, app.channels)) {
            app.localChanged()
            runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(app) }
        }
    }

    private fun storeSharedBookMeta(json: JSONObject, resetRevision: Boolean = false) {
        val bookUid = json.getString("bookUid")
        val isOwner = json.optBoolean("isOwner", false)
        val inviteCode = if (json.isNull("inviteCode")) null else json.optString("inviteCode").takeIf { it.isNotBlank() }
        val existing = app.store.sharedBookMeta(bookUid)
        app.store.saveSharedBookMeta(
            SharedBookMeta(
                bookUid = bookUid,
                inviteCode = inviteCode,
                ownerUserId = if (isOwner) (user() ?: "self") else (existing?.ownerUserId ?: "owner"),
                isOwner = isOwner,
                memberCount = json.optInt("memberCount", 1).coerceIn(1, 5),
                membersJson = (json.optJSONArray("members") ?: JSONArray()).toString(),
                lastRevision = if (resetRevision) 0L else json.optLong("revision", existing?.lastRevision ?: 0L),
                syncedAt = System.currentTimeMillis(),
            ),
        )
    }

    suspend fun enableSharedBook(bookUid: String): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            check(user() != null && user() == session.activeUser) { "请先登录并连接账本" }
            check(networkAvailable()) { "网络未连接，请联网后再开启共享" }
            val book = requireNotNull(app.store.getBook(bookUid)) { "项目账本不存在" }
            runCatching { sync() }.onFailure { if (it is CancellationException) throw it }
            val result = client.json(
                "/rest/v1/rpc/ledger_shared_book_enable",
                JSONObject()
                    .put("p_book_uid", book.uid)
                    .put("p_name", book.name)
                    .put("p_icon", book.icon)
                    .put("p_total_budget_cents", book.totalBudgetCents ?: JSONObject.NULL),
                authenticated = true,
            )
            storeSharedBookMeta(result, resetRevision = true)
            syncSharedBooks()
            app.localChanged()
            result
        }
    }

    suspend fun rotateSharedBookInvite(bookUid: String): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            check(user() != null && user() == session.activeUser) { "请先登录并连接账本" }
            check(networkAvailable()) { "网络未连接，请联网后重试" }
            val result = client.json(
                "/rest/v1/rpc/ledger_shared_book_rotate_invite",
                JSONObject().put("p_book_uid", bookUid),
                authenticated = true,
            )
            storeSharedBookMeta(result, resetRevision = false)
            app.localChanged()
            result
        }
    }

    suspend fun joinSharedBook(inviteCode: String): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            check(user() != null && user() == session.activeUser) { "请先登录并连接账本后再加入共享账本" }
            check(networkAvailable()) { "网络未连接，请联网后加入共享账本" }
            val cleaned = inviteCode.trim().uppercase(java.util.Locale.ROOT)
            require(Regex("^77BOOK-[A-HJ-NP-Z2-9]{6}$").matches(cleaned)) { "邀请码格式应为 77BOOK-XXXXXX" }
            val result = client.json(
                "/rest/v1/rpc/ledger_shared_book_join",
                JSONObject().put("p_invite_code", cleaned),
                authenticated = true,
            )
            val bookUid = result.getString("bookUid")
            storeSharedBookMeta(result, resetRevision = true)
            syncSharedBooks()
            app.store.setActiveBookUid(bookUid)
            app.localChanged()
            runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(app) }
            result
        }
    }

    suspend fun leaveSharedBook(bookUid: String): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            check(user() != null && user() == session.activeUser) { "请先登录并连接账本" }
            check(networkAvailable()) { "网络未连接，请联网后重试" }
            val result = client.json(
                "/rest/v1/rpc/ledger_shared_book_leave",
                JSONObject().put("p_book_uid", bookUid),
                authenticated = true,
            )
            app.store.removeSharedBookMeta(bookUid)
            app.localChanged()
            result
        }
    }

    suspend fun syncSharedBooksNow(): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            check(user() != null && user() == session.activeUser) { "请先登录并连接账本" }
            check(networkAvailable()) { "网络未连接，请联网后重试" }
            syncSharedBooks()
            JSONObject().put("synced", true)
        }
    }

    private fun JSONObject.getJSONObjectOrNullString(key:String) = if (isNull(key)) null else getString(key)

    fun observeForeground(active: Boolean) {
        if (!active) { foregroundPull?.cancel(); foregroundPull=null; return }
        if (foregroundPull?.isActive==true) return
        foregroundPull=app.scope.launch {
            if (networkAvailable()) {
                refreshAppOpsConfigSilently()
                if (login!=null) refreshUnreadSupportCount()
            }
            while (isActive) {
                delay(5_000)
                if (login!=null && session.activeUser.isNotEmpty() && networkAvailable()) {
                    operate {
                        pull()
                        runCatching { syncSharedBooks() }.onFailure { if (it is CancellationException) throw it }
                    }
                }
            }
        }
    }

    private fun guestPhoto(book:String,key:String)=app.wishPhotos.read(book,key)

    private fun uploadWishPhoto(who:String,book:String,key:String) {
        check(who.isNotEmpty() && who==user() && who==session.activeUser) { "账本已切换" }
        if (index(who).state("wish-photo:$key")!=null) return
        val bytes=requireNotNull(guestPhoto(book,key)) { "找不到选中的留念照" }
        val route="/storage/v1/object/upload/sign/wish-photos/$who/$key"
        val signed=client.json(route,JSONObject().put("upsert",true),upsert=true)
        client.request("$route?token="+android.net.Uri.encode(signed.getString("token")),"PUT",bytes,authenticated=false,mime="image/jpeg")
        index(who).state("wish-photo:$key","1")
    }

    internal fun wishPhoto(book:String,key:String,thumb:Boolean):ByteArray {
        guestPhoto(book,key)?.let { return it }
        val who=session.activeUser
        check(who.isNotEmpty() && who==user() && app.store.databaseName==book) { "留念照不可用" }
        val path="wish-photos/$who/$key"
        if (!thumb) {
            val bytes=client.request("/storage/v1/object/authenticated/$path","GET")
            app.wishPhotos.put(book,key,bytes)
            return bytes
        }
        val body=JSONObject().put("expiresIn",300).put("transform",JSONObject().put("width",320)
            .put("height",320).put("resize","cover").put("format","origin"))
        val signed=client.json("/storage/v1/object/sign/$path",body).getString("signedURL")
        check(signed.startsWith("/render/image/sign/")) { "缩略图签名无效" }
        return client.request("/storage/v1$signed","GET",authenticated=false)
    }

    internal suspend fun commitWish(book:String,requestId:String,id:Long,intent:JSONObject)=withContext(Dispatchers.IO) {
        val action=intent.getString("action")
        if (action=="fulfill" && !intent.isNull("memorial_photo_key")) uploadWishPhoto(
            session.activeUser,book,intent.getString("memorial_photo_key"))
        mutex.withLock {
            val store=app.store
            check(store.databaseName==book && session.activeUser.isNotEmpty() && user()==session.activeUser) { "账本已切换，请重新打开" }
            check(networkAvailable()) { "网络未连接，未提交，请联网后重试" }
            val plan=CloudPlans.settings(store,action,id)
            busy=true;error=""
            try {
                publish()
                sync()
                val base=index().bases().getValue(plan.id)
                val expected=if (base.hash==plan.hash) base.version else 0L
                client.json("/rest/v1/rpc/ledger_wish_action",JSONObject().put("p_request_id",requestId)
                    .put("p_wish_id",plan.key).put("p_action",action).put("p_payload",JSONObject(intent.toString()).apply { remove("action") })
                    .put("p_expected_version",expected))
                pull()
            } finally {
                busy=false;publish()
            }
        }
    }

    internal suspend fun commitPlan(book:String, requestId:String, planId:Long, accountId:Long, intent:JSONObject) =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                val store=app.store
                check(store.databaseName==book) { "账本已切换，请重新打开" }
                check(user()!=null && user()==session.activeUser) { "请先登录再提交" }
                check(networkAvailable()) { "网络未连接，未提交，请联网后重试" }
                val action=intent.getString("action")
                val (plan,account)=synchronized(store) {
                    val asset=if(accountId==0L) null else requireNotNull(store.getAccount(accountId)?.takeIf {
                        it.type==AccountType.ASSET
                    }) { "所选资产已不存在，请重新选择" }
                    CloudPlans.settings(store,action,planId) to asset
                }
                busy=true;error=""
                try {
                    publish()
                    sync()
                    val bases=index().bases()
                    val planVersion=bases.getValue(plan.id).let { if(it.hash==plan.hash) it.version else 0L }
                    intent.put("planUid",plan.key).put("accountUid",account?.uid ?: JSONObject.NULL)
                    try {
                        client.json("/rest/v1/rpc/ledger_plan_action",JSONObject().put("p_request_id",requestId)
                            .put("p_intent",intent).put("p_plan_version",planVersion)
                            .put("p_account_version",account?.let { bases.getValue("account:${it.uid}").version } ?: JSONObject.NULL))
                    } catch(failure:CloudTransportException) {
                        throw IllegalStateException("未能确认提交结果，请联网后重试",failure)
                    }
                    try {
                        pull()
                    } catch(cancelled:CancellationException) { throw cancelled }
                      catch(failure:Exception) {
                        throw IllegalStateException("云端已确认，本机未更新：${failure.message}。请重试",failure)
                    }
                } catch(failure:Exception) {
                    if(decisions().any { !it.has("keepLocal") }) error=failure.message.orEmpty()
                    throw failure
                } finally {
                    busy=false;publish()
                }
            }
        }

    private fun resolve(id:String,keepLocal:Boolean) {
        check(user()==session.activeUser) { "请先登录" }
        val index=index()
        val entries=decisions()
        val choice=entries.first { CloudItem.read(it).id==id && !it.has("keepLocal") }
        // Keep a financial pull atomic, even when a related asset required a
        // choice. Recheck each chosen revision inside pull before applying.
        choice.put("keepLocal",keepLocal)
            .put("localHash",CloudCodec.snapshot(app.store,app.channels).items[id]?.hash ?: "-")
        index.state("conflicts",JSONArray(entries).toString())
        if(entries.all { it.has("keepLocal") }) sync()
    }
}
