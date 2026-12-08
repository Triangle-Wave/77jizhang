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
    @Volatile private var cloudMediaUsed: Int = 0
    @Volatile private var cloudMediaQuotaReached: Boolean = false
    @Volatile private var cloudMediaSkippedCount: Int = 0
    private val indexes=java.util.concurrent.ConcurrentHashMap<String,CloudIndex>()
    val state=MutableStateFlow(JSONObject())
    private val cache=File(app.cacheDir,"ledger-cloud-media").apply { mkdirs() }
    private val opsPrefs=app.getSharedPreferences("ledger_ops_config", android.content.Context.MODE_PRIVATE)
    private val communityQrFile=File(app.filesDir,"ops_community_qr.img")
    private val qrSyncLock=Any()
    @Volatile private var lastManualOpsRefreshMs: Long = 0L
    private val deviceName=if(Build.MODEL.startsWith(Build.MANUFACTURER,ignoreCase=true)) Build.MODEL else "${Build.MANUFACTURER} ${Build.MODEL}"

    init {
        synchronized(opsPrefs) {
            val curCode = net.ankio.ledger.BuildConfig.VERSION_CODE
            val prevInstalled = opsPrefs.getInt("last_installed_version_code", 0)
            val prevSeenChangelog = opsPrefs.getInt("seen_changelog_version_code", 0)
            val upgradedFromPrior = prevInstalled in 1 until curCode ||
                (prevInstalled == 0 && prevSeenChangelog in 1 until curCode)
            if (upgradedFromPrior) {
                opsPrefs.edit()
                    .putInt("last_installed_version_code", curCode)
                    .putInt("pending_whats_new_version_code", curCode)
                    .apply()
            } else if (prevInstalled != curCode) {
                opsPrefs.edit()
                    .putInt("last_installed_version_code", curCode)
                    .apply()
            }
        }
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
                CloudPlans.INSTALLMENT_LINK -> "分期关联账户"
                CloudPlans.CREDIT_CARD_CYCLE -> "信用卡还款提醒"
                CloudPlans.USER_MILESTONE -> "里程碑勋章"
                CloudPlans.SUBCATEGORY -> {
                    val parent = item.data?.optString("parentCategory") ?: current?.optString("parentCategory") ?: ""
                    val name = item.data?.optString("name") ?: current?.optString("name") ?: ""
                    if (parent.isNotBlank() && name.isNotBlank()) "$parent · $name" else "二级分类"
                }
                else -> record?.optString("merchant") ?: item.data?.optString("name") ?: item.key
            }
            entries.put(JSONObject().put("id",item.id).put("kind",item.kind)
                .put("name",conflictName)
                .put("remoteDeleted",item.data==null).put("remoteAmount",record?.opt("amount") ?: item.data?.opt("amountCents") ?: item.data?.opt("totalBudgetCents") ?: item.data?.opt("totalCents") ?: JSONObject.NULL)
                .put("localDeleted",current==null).put("localAmount",current?.optJSONObject("record")?.opt("amount") ?: current?.opt("amountCents") ?: current?.opt("totalBudgetCents") ?: current?.opt("totalCents") ?: JSONObject.NULL)
                .put("localData",current ?: JSONObject.NULL).put("remoteData",item.data ?: JSONObject.NULL))
        }
        val rawEmail = login?.getJSONObject("user")?.optString("email")?.trim().orEmpty()
        val displayName = displayAccountName(rawEmail).ifEmpty { session.activeUsername }
        val realEmail = rawEmail.takeIf { it.isNotEmpty() && !it.endsWith("@users.huiming.app", ignoreCase = true) } ?: ""
        state.value=JSONObject().put("loggedIn",login!=null).put("username",displayName)
            .put("email",realEmail)
            .put("accountId",user() ?: JSONObject.NULL)
            .put("registeredAt",login?.getJSONObject("user")?.optString("created_at") ?: JSONObject.NULL)
            .put("deviceName",deviceName)
            .put("activeUser",session.activeUser).put("needsLink",login!=null && session.activeUser.isEmpty())
            .put("vipActive",isVipActive())
            .put("vipIsTrial",session.isVipTrial(user()))
            .put("cloudMediaUsed",if(login!=null) cloudMediaUsed else 0)
            .put("cloudMediaLimit",if(isVipActive()) 5000 else 50)
            .put("cloudMediaQuotaReached",if(login!=null) cloudMediaQuotaReached else false)
            .put("cloudMediaSkippedCount",if(login!=null) cloudMediaSkippedCount else 0)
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
        val wasVip = isVipActive()
        val status = result.optString("status", "")
        val userId = if (result.isNull("userId")) null else result.optString("userId")
        val member = result.optJSONObject("membership")
        val planCode = member?.optString("planCode")
        val expiresAt = member?.takeIf { !it.isNull("expiresAt") }?.optString("expiresAt")
        val isTrial = member?.optBoolean("isTrial", false) ?: false
        session.saveVipState(userId, status, planCode, expiresAt, isTrial)
        result.optJSONObject("entitlements")?.let { ent ->
            if (ent.has("cloudMediaUsed")) {
                cloudMediaUsed = ent.optInt("cloudMediaUsed", cloudMediaUsed).coerceAtLeast(0)
            }
        }
        val nowVip = isVipActive()
        if (nowVip && cloudMediaUsed < 5000) {
            cloudMediaQuotaReached = false
            cloudMediaSkippedCount = 0
        }
        if (wasVip != nowVip) {
            runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(app) }
            if (nowVip) schedule()
        }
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
            scheduleOpsQrSync(guide.optString("qrUrl", ""))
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

    fun triggerCommunityOpsRefresh() {
        if (!networkAvailable()) return
        val now = System.currentTimeMillis()
        if (now - lastManualOpsRefreshMs < 30_000L) return
        lastManualOpsRefreshMs = now
        app.scope.launch(Dispatchers.IO) {
            refreshAppOpsConfigSilently()
        }
    }

    internal fun cacheOpsConfig(result: JSONObject) {
        val previousSig = opsStateSignature()
        synchronized(opsPrefs) {
            opsPrefs.edit().putString("cached_ops_json", result.toString()).commit()
        }
        result.optJSONObject("vipChannel")?.let { guide ->
            scheduleOpsQrSync(guide.optString("qrUrl", ""))
        }
        if (opsStateSignature() != previousSig) {
            app.localChanged()
        }
    }

    private fun scheduleOpsQrSync(rawUrl: String) {
        app.scope.launch(Dispatchers.IO) {
            runCatching { syncOpsCommunityQr(rawUrl) }
        }
    }

    private fun detectOpsImageMime(bytes: ByteArray): String? {
        if (bytes.size < 64 || bytes.size > 2_097_152) return null
        val mime = when {
            bytes.size >= 8 &&
                bytes[0] == 0x89.toByte() && bytes[1] == 0x50.toByte() &&
                bytes[2] == 0x4E.toByte() && bytes[3] == 0x47.toByte() &&
                bytes[4] == 0x0D.toByte() && bytes[5] == 0x0A.toByte() &&
                bytes[6] == 0x1A.toByte() && bytes[7] == 0x0A.toByte() -> "image/png"
            bytes.size >= 3 &&
                bytes[0] == 0xFF.toByte() && bytes[1] == 0xD8.toByte() && bytes[2] == 0xFF.toByte() -> "image/jpeg"
            bytes.size >= 12 &&
                bytes[0] == 'R'.code.toByte() && bytes[1] == 'I'.code.toByte() &&
                bytes[2] == 'F'.code.toByte() && bytes[3] == 'F'.code.toByte() &&
                bytes[8] == 'W'.code.toByte() && bytes[9] == 'E'.code.toByte() &&
                bytes[10] == 'B'.code.toByte() && bytes[11] == 'P'.code.toByte() -> "image/webp"
            else -> return null
        }
        val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
        android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth !in 64..4096 || bounds.outHeight !in 64..4096) return null
        return mime
    }

    private fun downloadHttpsBounded(rawUrl: String): ByteArray? {
        val url = java.net.URL(rawUrl)
        if (!url.protocol.equals("https", ignoreCase = true)) return null
        val conn = (if (!net.ankio.ledger.BuildConfig.DEBUG) url.openConnection(java.net.Proxy.NO_PROXY)
        else url.openConnection()) as java.net.HttpURLConnection
        conn.requestMethod = "GET"
        conn.connectTimeout = 10_000
        conn.readTimeout = 20_000
        conn.instanceFollowRedirects = false
        return try {
            if (conn.responseCode !in 200..299) return null
            conn.inputStream.use { input ->
                val out = java.io.ByteArrayOutputStream()
                val buf = ByteArray(8192)
                var total = 0
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    total += read
                    if (total > 2_097_152) return null
                    out.write(buf, 0, read)
                }
                out.toByteArray()
            }
        } finally {
            conn.disconnect()
        }
    }

    private fun syncOpsCommunityQr(rawUrl: String) {
        val clean = rawUrl.trim()
        synchronized(qrSyncLock) {
            if (clean.isEmpty()) {
                val hadCached = communityQrFile.exists() || synchronized(opsPrefs) {
                    !opsPrefs.getString("ops_community_qr_sig", "").isNullOrEmpty()
                }
                if (communityQrFile.exists()) communityQrFile.delete()
                synchronized(opsPrefs) {
                    opsPrefs.edit()
                        .remove("ops_community_qr_url")
                        .remove("ops_community_qr_mime")
                        .remove("ops_community_qr_sig")
                        .commit()
                }
                if (hadCached) app.localChanged()
                return
            }
            val alreadyCached = synchronized(opsPrefs) {
                opsPrefs.getString("ops_community_qr_url", "") == clean &&
                    !opsPrefs.getString("ops_community_qr_sig", "").isNullOrEmpty()
            } && communityQrFile.isFile && communityQrFile.length() in 64L..2_097_152L
            if (alreadyCached) return
            val bytes = when {
                OPS_PUBLIC_QR_PATH_REGEX.matches(clean) -> client.request(clean, method = "GET", authenticated = false)
                clean.startsWith("https://") && clean.length <= 300 -> downloadHttpsBounded(clean)
                else -> null
            } ?: return
            val mime = detectOpsImageMime(bytes) ?: return
            val digest = java.security.MessageDigest.getInstance("SHA-256").digest(bytes)
            val sig = digest.take(6).joinToString("") { "%02x".format(it) }
            val tmp = File(app.filesDir, "ops_community_qr.img.tmp")
            tmp.writeBytes(bytes)
            if (communityQrFile.exists()) communityQrFile.delete()
            if (!tmp.renameTo(communityQrFile)) {
                communityQrFile.writeBytes(bytes)
                tmp.delete()
            }
            synchronized(opsPrefs) {
                opsPrefs.edit()
                    .putString("ops_community_qr_url", clean)
                    .putString("ops_community_qr_mime", mime)
                    .putString("ops_community_qr_sig", sig)
                    .commit()
            }
            app.localChanged()
        }
    }

    fun communityQrAsset(): Pair<ByteArray, String>? = synchronized(qrSyncLock) {
        if (!communityQrFile.isFile || communityQrFile.length() !in 64L..2_097_152L) return null
        val bytes = runCatching { communityQrFile.readBytes() }.getOrNull() ?: return null
        val mime = synchronized(opsPrefs) { opsPrefs.getString("ops_community_qr_mime", null) }
            ?: detectOpsImageMime(bytes)
            ?: return null
        bytes to mime
    }

    fun communityContact(): JSONObject = synchronized(opsPrefs) {
        val raw = opsPrefs.getString("cached_ops_json", null)
        val root = raw?.let { runCatching { JSONObject(it) }.getOrNull() }
        val guide = root?.optJSONObject("vipChannel")
        val title = guide?.optString("title", "")?.trim().orEmpty().ifEmpty { DEFAULT_COMMUNITY_TITLE }
        val body = guide?.optString("body", "")?.trim().orEmpty().ifEmpty { DEFAULT_COMMUNITY_BODY }
        val copyLabel = guide?.optString("copyLabel", "")?.trim().orEmpty().ifEmpty { DEFAULT_COMMUNITY_COPY_LABEL }
        val wechatId = guide?.optString("copyValue", "")?.trim().orEmpty().ifEmpty { DEFAULT_COMMUNITY_WECHAT }
        val qrUrl = guide?.optString("qrUrl", "")?.trim().orEmpty()
        val sig = opsPrefs.getString("ops_community_qr_sig", "").orEmpty()
        val hasRemoteQr = sig.isNotEmpty() && communityQrFile.isFile && communityQrFile.length() in 64L..2_097_152L
        JSONObject()
            .put("title", title)
            .put("body", body)
            .put("copyLabel", copyLabel)
            .put("wechatId", wechatId)
            .put("qrUrl", qrUrl)
            .put("qrSrc", if (hasRemoteQr) "/ops-community-qr.img?v=$sig" else "")
            .put("hasRemoteQr", hasRemoteQr)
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
            .removePrefix("V")
            .ifEmpty { net.ankio.ledger.BuildConfig.VERSION_NAME }
        val releaseNotes = release.optString("releaseNotes", "").trim()
        val downloadUrl = release.optString("downloadUrl", "").trim()
        val seenCode = opsPrefs.getInt("seen_update_version_code", 0)
        val dismissedBannerCode = opsPrefs.getInt("dismissed_update_banner_code", 0)
        val unread = latestCode > seenCode
        JSONObject()
            .put("latestVersionCode", latestCode)
            .put("latestVersionName", latestName)
            .put("releaseNotes", releaseNotes)
            .put("downloadUrl", downloadUrl)
            .put("unread", unread)
            .put("hasNewBadge", unread)
            .put("bannerDismissed", dismissedBannerCode >= latestCode)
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

    fun dismissUpdateBanner(versionCode: Int) {
        if (versionCode <= 0) return
        val changed = synchronized(opsPrefs) {
            val prevDismissed = opsPrefs.getInt("dismissed_update_banner_code", 0)
            val prevSeen = opsPrefs.getInt("seen_update_version_code", 0)
            val nextDismissed = maxOf(prevDismissed, versionCode)
            val nextSeen = maxOf(prevSeen, versionCode)
            if (nextDismissed == prevDismissed && nextSeen == prevSeen) false
            else opsPrefs.edit()
                .putInt("dismissed_update_banner_code", nextDismissed)
                .putInt("seen_update_version_code", nextSeen)
                .commit()
        }
        if (changed) app.localChanged()
    }

    fun currentReleaseChangelog(): JSONObject = synchronized(opsPrefs) {
        val curCode = net.ankio.ledger.BuildConfig.VERSION_CODE
        val curName = net.ankio.ledger.BuildConfig.VERSION_NAME.trim().removePrefix("v").removePrefix("V")
        var opsNotes = ""
        var opsDownloadUrl = ""
        var opsUpdatedAt = ""
        val raw = opsPrefs.getString("cached_ops_json", null)
        val root = raw?.let { runCatching { JSONObject(it) }.getOrNull() }
        val release = root?.optJSONObject("release")
        if (release != null) {
            val relCode = release.optInt("latestVersionCode", 0)
            val relName = release.optString("latestVersionName", "").trim().removePrefix("v").removePrefix("V")
            val matchesCurrent = relCode == curCode || (relCode <= curCode && relName.equals(curName, ignoreCase = true))
            if (matchesCurrent) {
                opsNotes = release.optString("releaseNotes", "").trim()
                opsDownloadUrl = release.optString("downloadUrl", "").trim()
                opsUpdatedAt = root.optString("updatedAt", "").trim()
            }
        }
        val pendingCode = opsPrefs.getInt("pending_whats_new_version_code", 0)
        val ackedCode = opsPrefs.getInt("seen_changelog_version_code", 0)
        val shouldAutoPopup = pendingCode == curCode && ackedCode < curCode
        JSONObject()
            .put("versionCode", curCode)
            .put("versionName", curName)
            .put("releaseNotes", opsNotes)
            .put("downloadUrl", opsDownloadUrl)
            .put("updatedAt", opsUpdatedAt)
            .put("source", if (opsNotes.isNotEmpty()) "ops_config" else "builtin")
            .put("shouldAutoPopup", shouldAutoPopup)
    }

    fun ackCurrentChangelog(versionCode: Int = net.ankio.ledger.BuildConfig.VERSION_CODE) {
        val target = if (versionCode > 0) versionCode else net.ankio.ledger.BuildConfig.VERSION_CODE
        val changed = synchronized(opsPrefs) {
            val prevAck = opsPrefs.getInt("seen_changelog_version_code", 0)
            val pending = opsPrefs.getInt("pending_whats_new_version_code", 0)
            val nextAck = maxOf(prevAck, target)
            val nextPending = if (pending <= target) 0 else pending
            if (nextAck == prevAck && nextPending == pending) false
            else opsPrefs.edit()
                .putInt("seen_changelog_version_code", nextAck)
                .putInt("pending_whats_new_version_code", nextPending)
                .commit()
        }
        if (changed) app.localChanged()
    }

    fun opsStateSignature(): String {
        val noticeSig = opsNoticeSignature()
        val upd = availableAppUpdate()
        val updSig = if (upd == null) "no_upd" else {
            "${upd.optInt("latestVersionCode")}:${upd.optString("latestVersionName")}:${upd.optBoolean("unread")}:${upd.optBoolean("bannerDismissed")}:${upd.optString("releaseNotes").hashCode()}:${upd.optString("downloadUrl").hashCode()}"
        }
        val log = currentReleaseChangelog()
        val logSig = "${log.optInt("versionCode")}:${log.optString("source")}:${log.optBoolean("shouldAutoPopup")}:${log.optString("releaseNotes").hashCode()}"
        val community = communityContact()
        val communitySig = "${community.optString("wechatId").hashCode()}:${community.optString("qrSrc")}"
        return "$noticeSig|$updSig|$logSig|$communitySig"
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

    suspend fun listFeaturePolls(): JSONObject = withContext(Dispatchers.IO) {
        val result = client.json(
            "/rest/v1/rpc/ledger_feature_polls_list",
            JSONObject(),
            authenticated = user() != null,
        )
        if (user() != null) {
            val items = result.optJSONArray("items")
            var votedAny = false
            if (items != null) {
                for (i in 0 until items.length()) {
                    if (items.optJSONObject(i)?.optBoolean("votedByMe", false) == true) {
                        votedAny = true
                        break
                    }
                }
            }
            if (votedAny) {
                val unlocked = net.ankio.ledger.data.MilestoneVaultStore.unlockCoCreator(
                    app.store,
                    "参与 77 共创实验室投票共建",
                )
                if (unlocked != null) {
                    schedule()
                    app.localChanged()
                }
            }
        }
        result
    }

    suspend fun toggleFeaturePollVote(pollId: String, vote: Boolean? = null): JSONObject = withContext(Dispatchers.IO) {
        val requestedAccount = requireNotNull(user()) { "请先登录账号后再参与共创投票" }
        val cleanPollId = UUID.fromString(pollId.trim()).toString()
        val body = JSONObject().put("p_poll_id", cleanPollId)
        if (vote != null) body.put("p_vote", vote)
        val result = client.json(
            "/rest/v1/rpc/ledger_feature_poll_toggle_vote",
            body,
            authenticated = true,
        )
        check(requestedAccount == user()) { "账号已切换，请重试" }
        var newlyUnlockedMilestone: JSONObject? = null
        if (result.optBoolean("voted", false)) {
            val unlocked = net.ankio.ledger.data.MilestoneVaultStore.unlockCoCreator(
                app.store,
                "参与 77 共创实验室投票共建",
            )
            if (unlocked != null) {
                newlyUnlockedMilestone = net.ankio.ledger.data.MilestoneVaultStore.toJson(unlocked)
                schedule()
                app.localChanged()
            }
        }
        result.put("newlyUnlockedMilestone", newlyUnlockedMilestone ?: JSONObject.NULL)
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

    suspend fun sendEmailVerificationCode(rawEmail: String, purpose: String): JSONObject = withContext(Dispatchers.IO) {
        val email = normalizeEmail(rawEmail)
        val cleanPurpose = purpose.trim().lowercase(java.util.Locale.ROOT)
        require(cleanPurpose in setOf("register", "reset_password")) { "验证码用途无效" }
        check(networkAvailable()) { "网络未连接，请联网后重试" }
        client.json(
            "/api/v1/auth/email/send-code",
            JSONObject()
                .put("email", email)
                .put("purpose", cleanPurpose),
            authenticated = false,
        )
    }

    suspend fun deleteCloudAccount(password: String): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            busy = true
            error = ""
            try {
                publish()
                requireNotNull(user()) { "请先登录账号" }
                require(password.length in 1..128) { "请输入当前登录密码以确认注销" }
                check(networkAvailable()) { "网络未连接，请联网后重试" }
                ensureSwitchable()
                val res = client.json(
                    "/api/v1/auth/account/delete",
                    JSONObject().put("password", password),
                    authenticated = true,
                )
                if (!res.optBoolean("ok", true)) {
                    throw IllegalStateException(res.optString("message").ifBlank { "无法注销账号，请稍后重试" })
                }
                // Preserve local offline ledger database while clearing cloud credentials & VIP seal.
                session.clear()
                session.activeUsername = ""
                login = null
                lastSynced = 0L
                pendingIssuedRecoveryCode = null
                unreadSupportCount = 0
                cloudMediaUsed = 0
                cloudMediaQuotaReached = false
                cloudMediaSkippedCount = 0
                runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(app) }
                app.localChanged()
                res
            } finally {
                busy = false
                publish()
            }
        }
    }

    suspend fun resetPasswordWithEmailCode(rawEmail: String, rawCode: String, newPassword: String): JSONObject =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                busy = true
                error = ""
                try {
                    publish()
                    val email = normalizeEmail(rawEmail)
                    val code = rawCode.trim()
                    require(SIX_DIGIT_CODE_REGEX.matches(code)) { "请输入 6 位数字验证码" }
                    require(newPassword.length in 7..128) { "新密码需为 7 至 128 位" }
                    check(networkAvailable()) { "网络未连接，请联网后重试" }
                    val result = client.json(
                        "/api/v1/auth/email/reset-password",
                        JSONObject()
                            .put("email", email)
                            .put("code", code)
                            .put("newPassword", newPassword),
                        authenticated = false,
                    )
                    if (!result.optBoolean("ok", true)) {
                        throw IllegalStateException(result.optString("message").ifBlank { "重设密码失败，请核对后重试" })
                    }
                    signInWithEmail(email, newPassword)
                    publish()
                    result
                } finally {
                    busy = false
                    publish()
                }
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
                    val trimmed = username.trim().lowercase(java.util.Locale.ROOT)
                    if ('@' in trimmed) {
                        signInWithEmail(trimmed, newPassword)
                    } else {
                        val response = client.json(
                            "/auth/v1/token?grant_type=password",
                            JSONObject().put("email", "$trimmed@users.huiming.app").put("password", newPassword),
                            false,
                        )
                        completeSignIn(response)
                    }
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
                "login" -> signInWithEmail(
                    data.optString("email").ifBlank { data.optString("username") },
                    data.getString("password"),
                )
                "register" -> registerWithEmail(
                    data.optString("email").ifBlank { data.optString("username") },
                    data.optString("code"),
                    data.getString("password"),
                )
                "connect" -> connect(data.getBoolean("importLocal"))
                "sync" -> sync()
                "logout" -> {
                    val revokeFailure=try { client.request("/auth/v1/logout?scope=local");null }
                        catch(failure:java.io.IOException) { failure }
                    // Losing the network or an expired server session must not trap
                    // the device in an account that can no longer authenticate.
                    session.clear();login=null;lastSynced=0;pendingIssuedRecoveryCode=null;unreadSupportCount=0
                    cloudMediaUsed=0;cloudMediaQuotaReached=false;cloudMediaSkippedCount=0
                    runCatching { net.ankio.ledger.ui.widget.BudgetAppWidgetProvider.notifyChanged(app) }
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
    private fun signInWithEmail(rawEmail: String, password: String) {
        val email = normalizeEmail(rawEmail)
        require(password.length in 7..128) { "密码至少需要 7 位" }
        val response = client.json(
            "/auth/v1/token?grant_type=password",
            JSONObject().put("email", email).put("password", password),
            false,
        )
        completeSignIn(response)
    }

    private fun registerWithEmail(rawEmail: String, rawCode: String, password: String) {
        val email = normalizeEmail(rawEmail)
        val code = rawCode.trim()
        require(SIX_DIGIT_CODE_REGEX.matches(code)) { "请输入 6 位数字验证码" }
        require(password.length in 7..128) { "密码至少需要 7 位" }
        val response = client.json(
            "/api/v1/auth/email/register",
            JSONObject()
                .put("email", email)
                .put("code", code)
                .put("password", password),
            false,
        )
        completeSignIn(response)
    }

    private fun completeSignIn(response: JSONObject) {
        check(response.has("access_token")) { "请完成邮箱验证后登录" }
        val userObj = response.getJSONObject("user")
        val id = userObj.getString("id")
        UUID.fromString(id)
        val displayName = displayAccountName(userObj.optString("email"))
        if(session.activeUser.isNotEmpty() && session.activeUser!=id) {
            synchronized(app.channels) {
                ensureSwitchable();app.recognitionSession.invalidate();app.importer.cancel()
                session.activeUser=id
                lastSynced=index(id).state("last_synced")?.toLong() ?: 0
            }
        }
        session.save(response);login=response;session.activeUsername=displayName;unreadSupportCount=0
        runCatching {
            val vip = client.json("/rest/v1/rpc/ledger_vip_overview", JSONObject(), authenticated = true)
            if (vip.optString("userId") == id) storeVipSnapshot(vip)
        }
        refreshUnreadSupportCount()
        app.revision.value=System.nanoTime()
        if(session.activeUser.isNotEmpty()) sync()
        else attach(importLocal=false, onlyEmpty=true)
        publish()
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
                    UNION ALL SELECT 1 FROM custom_categories UNION ALL SELECT 1 FROM custom_subcategories UNION ALL SELECT 1 FROM wishes UNION ALL SELECT 1 FROM payment_plans
                    UNION ALL SELECT 1 FROM monthly_budgets UNION ALL SELECT 1 FROM book_monthly_budgets UNION ALL SELECT 1 FROM wechat_merchant_categories
                    UNION ALL SELECT 1 FROM installment_plans UNION ALL SELECT 1 FROM credit_card_cycles
                    UNION ALL SELECT 1 FROM user_milestones)""",null).use { it.moveToFirst();it.getInt(0)==1 }) return
                if(importLocal) CloudCodec.snapshot(guest,app.channels) else null
            }
            val target=app.storeForUser(id)
            if(snapshot!=null) {
                synchronized(target) {
                    val existing=CloudCodec.snapshot(target,app.channels).items.keys
                    val items=snapshot.items.values.filter { it.id !in existing || it.kind==CloudPlans.USER_MILESTONE }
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
            session.activeUsername=displayAccountName(login!!.getJSONObject("user").optString("email"))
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
                if(item.kind==CloudPlans.USER_MILESTONE) continue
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
                    if(item.kind==CloudPlans.USER_MILESTONE) {
                        if(item.data!=null) {
                            val localItem=local[item.id]
                            val remoteAt=item.data.getLong("unlockedAt")
                            val localAt=localItem?.data?.optLong("unlockedAt", Long.MAX_VALUE) ?: Long.MAX_VALUE
                            if(localItem==null || remoteAt<=localAt) {
                                CloudCodec.apply(store,item) { mediaFile(it).readBytes() }
                                applied.add(item)
                            }
                        }
                        continue
                    }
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
        val skippedHashes=linkedSetOf<String>()
        var quotaHit=false
        for(hash in hashes) if(!known.has(hash)) {
            if(quotaHit) {
                skippedHashes.add(hash)
                continue
            }
            val bytes=snapshot.media.getValue(hash).invoke()
            val mime=requireNotNull(MerchantIconEncoding.mime(bytes)) { "账单图片格式无效" }
            try {
                client.request("/storage/v1/object/ledger-media/${user()}/$hash",body=bytes,mime=mime)
                known.put(hash,true);index.state("uploaded",known.toString())
            } catch(failure: CloudHttpException) {
                val msg = failure.message?.lowercase(java.util.Locale.ROOT).orEmpty()
                val isRlsQuota = failure.status in setOf(400, 403) &&
                    ("row-level security" in msg || "policy" in msg || "unauthorized" in msg || !isVipActive())
                if (isRlsQuota) {
                    quotaHit = true
                    skippedHashes.add(hash)
                } else {
                    throw failure
                }
            }
        }
        cloudMediaUsed = maxOf(cloudMediaUsed, known.length())
        cloudMediaQuotaReached = skippedHashes.isNotEmpty()
        cloudMediaSkippedCount = skippedHashes.size
        val effectiveChanges = if (skippedHashes.isEmpty()) changes else changes.map { stripSkippedRecordMedia(it, skippedHashes) }
        for(batch in effectiveChanges.chunked(200)+imports.map { group -> group.map { it.change(0) } }) {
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

    companion object {
        private val REAL_EMAIL_REGEX =
            Regex("^[a-z0-9.!#\$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+\$")
        private val SIX_DIGIT_CODE_REGEX = Regex("^[0-9]{6}\$")
        private val OPS_PUBLIC_QR_PATH_REGEX =
            Regex("^/storage/v1/object/public/ops-public/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*\\.(?:png|jpg|jpeg|webp)\$")
        private const val DEFAULT_COMMUNITY_TITLE = "加入 77记账开源交流群"
        private const val DEFAULT_COMMUNITY_BODY =
            "欢迎加入「77记账」开源社区交流群，反馈使用建议、排查自动记账问题或参与共建。\n请复制下方微信号添加维护者（备注：77记账）拉你进群，也可前往 GitHub Discussions 参与讨论。"
        private const val DEFAULT_COMMUNITY_COPY_LABEL = "复制微信号"
        private const val DEFAULT_COMMUNITY_WECHAT = "gzs-47"

        internal fun normalizeEmail(raw: String): String {
            val clean = raw.trim().lowercase(java.util.Locale.ROOT)
            require(clean.isNotEmpty() && clean.length <= 254 && !clean.any { it.isWhitespace() }) {
                "请输入有效的邮箱地址"
            }
            require(REAL_EMAIL_REGEX.matches(clean)) { "请输入有效的邮箱地址" }
            val local = clean.substringBefore('@')
            val domain = clean.substringAfter('@')
            require(local.length in 1..64 && !local.startsWith('.') && !local.endsWith('.') && ".." !in local) {
                "请输入有效的邮箱地址"
            }
            require(domain != "users.huiming.app" && !domain.endsWith(".users.huiming.app")) {
                "请使用真实邮箱地址"
            }
            return clean
        }

        internal fun displayAccountName(email: String?): String {
            val clean = email?.trim()?.lowercase(java.util.Locale.ROOT).orEmpty()
            if (clean.isEmpty()) return ""
            return if (clean.endsWith("@users.huiming.app")) clean.substringBefore('@') else clean
        }

        internal fun stripSkippedRecordMedia(change: JSONObject, skippedHashes: Set<String>): JSONObject {
            if (skippedHashes.isEmpty() || change.optString("kind") != "record" || change.optBoolean("deleted", false)) {
                return change
            }
            val origData = change.optJSONObject("data") ?: return change
            val cloned = JSONObject(change.toString())
            val data = cloned.getJSONObject("data")
            if (!data.isNull("icon") && data.optString("icon") in skippedHashes) {
                data.put("icon", JSONObject.NULL)
            }
            val history = data.optJSONArray("history")
            if (history != null) {
                for (i in 0 until history.length()) {
                    val entry = history.optJSONObject(i) ?: continue
                    if (!entry.isNull("asset") && entry.optString("asset") in skippedHashes) {
                        entry.put("asset", JSONObject.NULL)
                    }
                }
            }
            return if (data.toString() == origData.toString()) change else cloned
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
        val aaLocked = if (json.has("aaLocked")) json.optBoolean("aaLocked", false) else (existing?.aaLocked ?: false)
        val aaPendingJson = if (json.has("aaPendingSettlements")) {
            (json.optJSONArray("aaPendingSettlements") ?: JSONArray()).toString()
        } else {
            existing?.aaPendingJson ?: "[]"
        }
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
                aaLocked = aaLocked,
                aaPendingJson = aaPendingJson,
            ),
        )
    }

    suspend fun setSharedBookAaLock(bookUid: String, locked: Boolean): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            check(user() != null && user() == session.activeUser) { "请先登录并连接账本" }
            check(networkAvailable()) { "网络未连接，请联网后重试" }
            val result = client.json(
                "/rest/v1/rpc/ledger_shared_book_set_aa_lock",
                JSONObject()
                    .put("p_book_uid", bookUid)
                    .put("p_locked", locked),
                authenticated = true,
            )
            storeSharedBookMeta(result, resetRevision = false)
            app.localChanged()
            result
        }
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
