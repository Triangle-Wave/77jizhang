package net.ankio.ledger.data

import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.core.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.InputStream
import java.io.ByteArrayOutputStream
import java.util.UUID

data class ValidatedBackup(val records: List<LedgerRecord>, val channels: Map<ChannelSettings.Channel, Boolean>,
    val accounts: List<LedgerAccount> = emptyList(), val categories: List<CustomCategory> = emptyList(),
    val histories:Map<String,List<RestoredCaptureHistory>> = emptyMap(),
    val subcategories: List<CustomSubcategoryRow> = emptyList())

object LedgerBackup {
    const val MAX_BYTES = 16 * 1024 * 1024

    /** Shared by archive preflight and database restore; no database mutation is needed. */
    internal fun validateHistory(record:LedgerRecord, entries:List<RestoredCaptureHistory>) {
        require(entries.map { it.entry.sequence } == (1..entries.size).toList()) { "识别记录序号不连续" }
        var previousRefund=0L
        val ids=mutableSetOf<String>()
        val modes=mutableSetOf<String>()
        entries.forEachIndexed { index, restored ->
            val entry=restored.entry
            require(entry.at>0 && entry.rawText.length<=32_768 && (restored.image==null || restored.image.isNotEmpty() && restored.image.size<=5*1024*1024))
            require(entry.amountCents==null || entry.amountCents in 0..Money.MAX_CENTS)
            require(entry.refundedCents>=previousRefund)
            if(index==0)require(entry.kind in setOf("payment","refund_pending","partial_refund","full_refund"))
            if(index==0 && entry.kind in setOf("payment","refund_pending")) Unit
            else if(entry.kind in setOf("payment_supplement","refund_supplement")) {
                require(entry.refundedCents==previousRefund && entry.refundId==null && entry.refundAmountCents==null) { "补充截图不能改变退款金额" }
                if(previousRefund>0) {
                    val summary=requireNotNull(record.bill.refund)
                    require(entry.amountCents==summary.originalAmountCents-previousRefund) { "补充截图净额不一致" }
                }
            } else {
                val summary=requireNotNull(record.bill.refund)
                require(entry.kind in setOf("partial_refund","full_refund") && entry.amountCents==summary.originalAmountCents-entry.refundedCents)
                require(entry.refundedCents<=summary.refundedCents && entry.refundMode in setOf("single","cumulative"))
                if(index==0)require(entry.refundMode=="cumulative") { "首次入账需要完整累计退款信息" }
                modes.add(entry.refundMode);require(modes.size==1) { "退款口径冲突" }
                if(entry.refundMode=="single") {
                    require(!entry.refundId.isNullOrBlank() && ids.add(entry.refundId))
                    require(entry.refundAmountCents==entry.refundedCents-previousRefund && entry.refundAmountCents!!>0)
                }
            }
            previousRefund=entry.refundedCents
        }
        if(entries.size>1 || entries.firstOrNull()?.entry?.kind in setOf("partial_refund","full_refund"))
            require(previousRefund==(record.bill.refund?.refundedCents ?: 0L)) { "退款历史与汇总不一致" }
    }
    fun encode(store: LedgerStore, channels: ChannelSettings): String = synchronized(store) {
        val records=store.all()
        val root=JSONObject(encode(records, channels, store.accounts(), store.customCategories(), store.customSubcategoryRows()))
        val histories=JSONObject()
        val grouped=store.captureHistories()
        var imageBytes=0L
        for(record in records) {
            val entries=JSONArray()
            for(entry in grouped[record.id].orEmpty()) {
                val image=store.historyScreenshot(record.id,entry.sequence)
                imageBytes+=(image?.size?:0)
                require(imageBytes*4/3<MAX_BYTES) { "截图超过备份容量，请先调整截图保留范围" }
                entries.put(historyJson(entry)
                    .put("image",image?.let { android.util.Base64.encodeToString(it,android.util.Base64.NO_WRAP) }?:JSONObject.NULL))
            }
            if(entries.length()>0)histories.put(record.uid,entries)
        }
        root.put("histories",histories)
        root.toString().also { require(it.toByteArray(Charsets.UTF_8).size<=MAX_BYTES) { "备份及截图超过 16 MB" } }
    }

    /** Only newly imported UUIDs receive history; restoring must not overwrite later local edits. */
    fun restore(store:LedgerStore,backup:ValidatedBackup,restorePlans:()->Unit={},restoreMedia:(LedgerRecord)->Unit={ record ->
        backup.histories[record.uid]?.let { store.restoreHistory(record.id,it) }
    }):Int=synchronized(store) {
        val old=store.activeRecordIdsByUid()
        val db=store.writableDatabase
        db.beginTransaction()
        try {
            val count=store.merge(
                backup.records,
                backup.accounts,
                backup.categories,
                createAccountBaselines=false,
                subcategories=backup.subcategories,
            )
            for((uid,id) in store.activeRecordIdsByUid())if(uid !in old)restoreMedia(requireNotNull(store.get(id)))
            restorePlans()
            store.ensureAccountBaselines()
            db.setTransactionSuccessful();count
        } catch(error:Throwable) {
            // ScreenshotStore uses a separate database. Release all imported owners while
            // the uncommitted history rows still identify them, before rolling back the batch.
            store.activeRecordIdsByUid().filterKeys { it !in old }.values.forEach(store::delete)
            throw error
        } finally { db.endTransaction() }
    }

    internal fun historyJson(e:RecordCaptureHistory)=JSONObject().put("sequence",e.sequence).put("at",e.at)
        .put("kind",e.kind).put("amountCents",e.amountCents?:JSONObject.NULL).put("refundedCents",e.refundedCents)
        .put("rawText",e.rawText).put("refundMode",e.refundMode).put("refundId",e.refundId?:JSONObject.NULL)
        .put("refundAmountCents",e.refundAmountCents?:JSONObject.NULL).put("image",JSONObject.NULL)

    fun encode(records: List<LedgerRecord>, channels: ChannelSettings,
               accounts: List<LedgerAccount> = emptyList(), categories: List<CustomCategory> = emptyList(),
               subcategories: List<CustomSubcategoryRow> = emptyList()): String {
        val settings = JSONObject()
        ChannelSettings.Channel.entries.forEach { settings.put(it.key, channels.enabled(it)) }
        val array = JSONArray()
        records.forEach { r -> array.put(JSONObject().apply {
            put("uid", r.uid); put("source", r.capture.source.name); put("origin", r.capture.origin)
            put("text", r.capture.text); put("receivedAt", r.capture.receivedAt)
            put("amount", r.bill.amountCents ?: JSONObject.NULL)
            put("direction", r.bill.direction?.name ?: JSONObject.NULL)
            put("merchant", r.bill.merchant); put("category", r.bill.category)
            if (r.subCategory.isNotBlank()) put("subCategory", SubcategoryCatalog.sanitizeOptional(r.subCategory))
            put("occurredAt", r.bill.occurredAt); put("transactionId", r.bill.transactionId ?: JSONObject.NULL)
            put("reliable", r.bill.reliable); put("timeExplicit", r.bill.timeExplicit)
            put("state", r.state.name); put("reason", r.reason)
            put("note", r.note)
            if (r.bookUid != null) put("bookUid", r.bookUid)
            if (r.reimburseStatus != "NONE") put("reimburseStatus", r.reimburseStatus)
            if (r.excludeFromBudget) put("excludeFromBudget", true)
            if (r.reimbursedAt != null) put("reimbursedAt", r.reimbursedAt)
            if (!r.reimbursedNote.isNullOrBlank()) put("reimbursedNote", r.reimbursedNote)
            if (r.reimburseSubmittedAt != null) put("reimburseSubmittedAt", r.reimburseSubmittedAt)
            if (!r.reimburseSubmitNote.isNullOrBlank()) put("reimburseSubmitNote", r.reimburseSubmitNote)
            if (!r.reimburseSettlementUid.isNullOrBlank()) put("reimburseSettlementUid", r.reimburseSettlementUid)
            if (!r.reimburseOffsetBatchUid.isNullOrBlank()) put("reimburseOffsetBatchUid", r.reimburseOffsetBatchUid)
            if (!r.reimburseInvoiceKey.isNullOrBlank()) put("reimburseInvoiceKey", r.reimburseInvoiceKey)
            if (!r.reimburseInvoiceName.isNullOrBlank()) put("reimburseInvoiceName", r.reimburseInvoiceName)
            if (!r.authorName.isNullOrBlank()) put("authorName", r.authorName)
            if (r.splitMembers.isNotEmpty()) put("splitMembers", JSONArray(r.splitMembers))
            if (r.aaMeta.isNotBlank()) put("aaMeta", JSONObject(r.aaMeta))
            if (r.sourceType != null) {
                put("sourceType",r.sourceType); put("sourceRefId",r.sourceRefId); put("idempotencyKey",r.idempotencyKey)
            }
            put("identities",JSONArray(TransactionIdentities.encode(r.identities)))
            r.bill.refund?.let { refund -> put("refund",JSONObject().put("provider",refund.provider)
                .put("originalAmountCents",refund.originalAmountCents).put("refundedCents",refund.refundedCents)
                .put("mode",refund.mode).put("refundId",refund.refundId?:JSONObject.NULL)) }
        }) }
        val accountArray = JSONArray()
        accounts.forEach { account ->
            account.validate()
            accountArray.put(JSONObject().put("uid", account.uid).put("name", account.name)
                .put("description", account.description).put("amountCents", account.amountCents)
                .put("kind", account.kind).put("type", account.type.name)
                .put("bucket", account.bucket.name))
        }
        val custom = JSONObject()
        Direction.entries.forEach { direction ->
            val names = JSONArray()
            categories.filter { it.direction == direction }.forEach { it.validate(); names.put(it.name) }
            custom.put(if (direction == Direction.EXPENSE) "expense" else "income", names)
        }
        val root = JSONObject().put("format", "simple-ledger").put("version", 3)
            .put("channels", settings).put("records", array).put("accounts", accountArray)
            .put("customCategories", custom)
        if (subcategories.isNotEmpty()) {
            val subArray = JSONArray()
            subcategories.forEach { row ->
                row.validate()
                subArray.put(
                    JSONObject()
                        .put("direction", row.direction.name)
                        .put("parentCategory", row.parentCategory)
                        .put("name", row.name)
                        .put("sortOrder", row.sortOrder)
                        .put("isHidden", row.isHidden)
                        .put("updatedAt", row.updatedAt),
                )
            }
            root.put("customSubcategories", subArray)
        }
        return root.toString(2)
    }

    fun decode(stream: InputStream): ValidatedBackup {
        val buffer = ByteArray(8192)
        val collected = ByteArrayOutputStream()
        while (true) {
            val count = stream.read(buffer)
            if (count == -1) break
            require(collected.size() + count <= MAX_BYTES) { "备份文件超过 16 MB" }
            collected.write(buffer, 0, count)
        }
        val bytes = collected.toByteArray()
        return decodeMetadata(JSONObject(bytes.toString(Charsets.UTF_8)))
    }

    /** Reuse the legacy schema validation for ZIP metadata, whose image bytes live separately. */
    internal fun decodeMetadata(root: JSONObject): ValidatedBackup {
        val version = root.get("version")
        require(root.get("format") == "simple-ledger" && version is Int && version in 1..3) { "备份格式或版本不支持" }
        val array = root.getJSONArray("records")
        require(array.length() <= 100_000) { "备份记录过多" }
        val uids = mutableSetOf<String>()
        val records = (0 until array.length()).map { index ->
            val obj = array.getJSONObject(index)
            fun text(key: String, max: Int = 1024): String = ((obj.get(key) as? String)
                ?: error("字段类型错误：$key")).also { require(it.length <= max) { "字段过长：$key" } }
            fun integer(key: String): Long {
                val value = obj.get(key)
                require(value is Int || value is Long) { "字段必须是整数：$key" }
                return (value as Number).toLong()
            }
            fun positiveTime(key: String) = integer(key).also { require(it in 1..4_102_444_800_000L) { "时间格式错误" } }
            fun bool(key: String) = (obj.get(key) as? Boolean) ?: error("开关格式错误：$key")
            val uid = text("uid", 36)
            require(UUID.fromString(uid).toString() == uid && uids.add(uid)) { "账单标识错误或重复" }
            val amount = if (obj.isNull("amount")) null else integer("amount")
            val refund=obj.optJSONObject("refund")?.let { r ->
                fun cents(key:String):Long { val v=r.get(key);require(v is Long || v is Int);return (v as Number).toLong() }
                RefundInfo(r.getString("provider"),cents("originalAmountCents"),cents("refundedCents"),
                    r.optString("mode","cumulative"),if(r.isNull("refundId"))null else r.getString("refundId")).also {
                    require(it.provider in setOf("wechat","alipay") && it.originalAmountCents in 1..Money.MAX_CENTS &&
                        it.refundedCents in 1..it.originalAmountCents && it.mode in setOf("cumulative","single")) { "退款信息无效" }
                    require(it.mode!="single" || !it.refundId.isNullOrBlank()) { "退款单号缺失" }
                    require((it.refundId?.length?:0)<=160) { "退款单号过长" }
                }
            }
            require(amount == null || amount in 1..Money.MAX_CENTS || amount==0L && refund!=null && refund.refundedCents==refund.originalAmountCents) { "账单金额无效" }
            val direction = if (obj.isNull("direction")) null else Direction.valueOf(text("direction"))
            val state = RecordState.valueOf(text("state"))
            if(refund!=null)require(direction==Direction.EXPENSE && (state!=RecordState.POSTED || amount==refund.originalAmountCents-refund.refundedCents)) { "退款净额不一致" }
            require(state != RecordState.POSTED || amount != null && direction != null) { "已入账记录缺少金额或收支类型" }
            val wishSource = if (obj.has("sourceType")) text("sourceType",40).also {
                require(it=="WISH_FULFILL" && direction==Direction.EXPENSE) { "账单来源无效" }
                UUID.fromString(text("sourceRefId",36)); UUID.fromString(text("idempotencyKey",36))
            } else null
            val bookUid = if (obj.has("bookUid") && !obj.isNull("bookUid")) {
                text("bookUid", 36).trim().lowercase().also {
                    require(Regex("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$").matches(it)) { "所属账本标识无效" }
                }
            } else null
            val reimburseStatus = if (obj.has("reimburseStatus") && !obj.isNull("reimburseStatus")) {
                text("reimburseStatus", 16).also {
                    require(it in setOf("NONE", "PENDING", "REIMBURSED")) { "报销状态无效" }
                }
            } else "NONE"
            val excludeFromBudget = if (obj.has("excludeFromBudget") && !obj.isNull("excludeFromBudget")) {
                bool("excludeFromBudget")
            } else false
            val reimbursedAt = if (obj.has("reimbursedAt") && !obj.isNull("reimbursedAt")) {
                integer("reimbursedAt").also { require(it in 0..4_102_444_800_000L) { "核销时间无效" } }
            } else null
            val reimbursedNote = if (obj.has("reimbursedNote") && !obj.isNull("reimbursedNote")) {
                text("reimbursedNote", 120)
            } else null
            val reimburseSubmittedAt = if (obj.has("reimburseSubmittedAt") && !obj.isNull("reimburseSubmittedAt")) {
                integer("reimburseSubmittedAt").also { require(it in 0..4_102_444_800_000L) { "提单时间无效" } }
            } else null
            val reimburseSubmitNote = if (obj.has("reimburseSubmitNote") && !obj.isNull("reimburseSubmitNote")) {
                text("reimburseSubmitNote", 120)
            } else null
            val reimburseSettlementUid = if (obj.has("reimburseSettlementUid") && !obj.isNull("reimburseSettlementUid")) {
                text("reimburseSettlementUid", 64)
            } else null
            val reimburseOffsetBatchUid = if (obj.has("reimburseOffsetBatchUid") && !obj.isNull("reimburseOffsetBatchUid")) {
                text("reimburseOffsetBatchUid", 64)
            } else null
            val reimburseInvoiceKey = if (obj.has("reimburseInvoiceKey") && !obj.isNull("reimburseInvoiceKey")) {
                text("reimburseInvoiceKey", 80).also {
                    require(ReimbursementInvoices.keyPattern.matches(it)) { "电子发票标识无效" }
                }
            } else null
            val reimburseInvoiceName = if (obj.has("reimburseInvoiceName") && !obj.isNull("reimburseInvoiceName")) {
                text("reimburseInvoiceName", 60)
            } else null
            val authorName = if (obj.has("authorName") && !obj.isNull("authorName")) {
                text("authorName", 40)
            } else null
            val splitMembers = if (obj.has("splitMembers") && !obj.isNull("splitMembers")) {
                val arr = obj.optJSONArray("splitMembers") ?: error("分摊成员格式无效")
                require(arr.length() in 1..10) { "分摊成员数量无效" }
                val memberPattern = Regex("^[A-Za-z0-9_]{1,32}$")
                (0 until arr.length()).map { idx ->
                    ((arr.get(idx) as? String) ?: error("分摊成员名称无效")).also {
                        require(memberPattern.matches(it)) { "分摊成员名称无效" }
                    }
                }.distinct()
            } else emptyList()
            val aaMeta = if (obj.has("aaMeta") && !obj.isNull("aaMeta")) {
                val aaObj = obj.optJSONObject("aaMeta") ?: error("AA 元数据格式无效")
                AaModels.encode(AaModels.fromJson(aaObj))
            } else ""
            val subCategory = if (obj.has("subCategory") && !obj.isNull("subCategory")) {
                SubcategoryCatalog.sanitizeOptional(text("subCategory", 40))
            } else ""
            LedgerRecord(uid = uid,
                capture = Capture(Source.valueOf(text("source")), text("origin"), text("text", 32_768), positiveTime("receivedAt")),
                bill = ParsedBill(amount, direction, text("merchant"), text("category"), positiveTime("occurredAt"),
                    if (obj.isNull("transactionId")) null else text("transactionId"), bool("reliable"), text("reason"), bool("timeExplicit"),refund),
                state = state, reason = text("reason"), note = text("note", 500),
                identities=obj.optJSONArray("identities")?.let { TransactionIdentities.decode(it.toString()) } ?: emptyList(),
                sourceType=wishSource, sourceRefId=wishSource?.let { text("sourceRefId",36) },
                idempotencyKey=wishSource?.let { text("idempotencyKey",36) },
                bookUid=bookUid,
                reimburseStatus=reimburseStatus,
                excludeFromBudget=excludeFromBudget,
                reimbursedAt=reimbursedAt,
                reimbursedNote=reimbursedNote,
                authorName=authorName,
                splitMembers=splitMembers,
                reimburseSubmittedAt=reimburseSubmittedAt,
                reimburseSubmitNote=reimburseSubmitNote,
                reimburseSettlementUid=reimburseSettlementUid,
                reimburseOffsetBatchUid=reimburseOffsetBatchUid,
                reimburseInvoiceKey=reimburseInvoiceKey,
                reimburseInvoiceName=reimburseInvoiceName,
                aaMeta=aaMeta,
                subCategory=subCategory)
        }
        val settings = root.getJSONObject("channels")
        val channels = ChannelSettings.Channel.entries.associateWith { channel ->
            if(channel!=ChannelSettings.Channel.OCR) false
            else (settings.get(channel.key) as? Boolean) ?: error("渠道设置格式错误")
        }
        val accounts = if (version == 1) emptyList() else {
            val arrayOfAccounts = root.getJSONArray("accounts")
            require(arrayOfAccounts.length() <= 10_000) { "备份账户过多" }
            val accountUids = mutableSetOf<String>()
            (0 until arrayOfAccounts.length()).map { index ->
                val obj = arrayOfAccounts.getJSONObject(index)
                fun text(key: String, max: Int): String = ((obj.get(key) as? String)
                    ?: error("账户字段类型错误：$key")).also { require(it.length <= max) { "账户字段过长：$key" } }
                val amount = obj.get("amountCents")
                require(amount is Int || amount is Long) { "账户余额必须为整数分" }
                val kind = text("kind", 16)
                val type = AccountType.valueOf(text("type", 16))
                val rawBucket = if (obj.has("bucket") && !obj.isNull("bucket")) text("bucket", 16) else null
                val bucket = LedgerAccount.resolveBucket(rawBucket, kind, type)
                val account = LedgerAccount(uid = text("uid", 36), name = text("name", 40),
                    description = text("description", 80), amountCents = (amount as Number).toLong(),
                    kind = kind, type = type, bucket = bucket)
                account.validate()
                require(accountUids.add(account.uid)) { "账户标识重复" }
                account
            }
        }
        val categories = if (version == 1) emptyList() else {
            val custom = root.getJSONObject("customCategories")
            Direction.entries.flatMap { direction ->
                val key = if (direction == Direction.EXPENSE) "expense" else "income"
                val names = custom.getJSONArray(key)
                require(names.length() <= 1_000) { "备份分类过多" }
                val unique = mutableSetOf<String>()
                (0 until names.length()).map { index ->
                    val name = names.get(index) as? String ?: error("分类名称格式错误")
                    CustomCategory(name, direction).also {
                        it.validate()
                        require(unique.add(name)) { "分类名称重复" }
                    }
                }
            }
        }
        val histories=mutableMapOf<String,List<RestoredCaptureHistory>>()
        root.optJSONObject("histories")?.let { all ->
            require(all.length()<=records.size)
            for(uid in all.keys()) {
                require(uid in uids) { "截图没有关联账单" }
                val entries=all.getJSONArray(uid);require(entries.length()<=1000)
                var previous=0
                histories[uid]=(0 until entries.length()).map { index ->
                    val e=entries.getJSONObject(index)
                    fun num(key:String):Long { val v=e.get(key);require(v is Int || v is Long);return (v as Number).toLong() }
                    val sequence=num("sequence");require(sequence>previous && sequence<=Int.MAX_VALUE);previous=sequence.toInt()
                    val at=num("at");require(at in 1..4_102_444_800_000L)
                    val kind=e.getString("kind");require(kind.length<=40)
                    val amount=if(e.isNull("amountCents"))null else num("amountCents");require(amount==null || amount in 0..Money.MAX_CENTS)
                    val refunded=num("refundedCents");require(refunded in 0..Money.MAX_CENTS)
                    val raw=e.getString("rawText");require(raw.length<=32_768)
                    val mode=e.optString("refundMode","cumulative");require(mode in setOf("cumulative","single"))
                    val refundId=if(e.isNull("refundId"))null else e.getString("refundId");require(refundId==null || refundId.length in 1..160)
                    val refundAmount=if(e.isNull("refundAmountCents"))null else num("refundAmountCents");require(refundAmount==null || refundAmount in 1..Money.MAX_CENTS)
                    val image=if(e.isNull("image"))null else {
                        val encoded=e.getString("image");require(encoded.length<=7_000_000)
                        android.util.Base64.decode(encoded,android.util.Base64.NO_WRAP).also { require(it.isNotEmpty() && it.size<=5*1024*1024) }
                    }
                    RestoredCaptureHistory(RecordCaptureHistory(sequence.toInt(),at,kind,amount,refunded,raw,image!=null,mode,refundId,refundAmount),image)
                }
            }
        }
        val subcategories = root.optJSONArray("customSubcategories")?.let { arr ->
            require(arr.length() <= 5_000) { "备份二级分类过多" }
            (0 until arr.length()).map { idx ->
                val obj = arr.getJSONObject(idx)
                val dir = Direction.valueOf((obj.get("direction") as? String) ?: error("二级分类方向无效"))
                val parent = (obj.get("parentCategory") as? String) ?: error("二级分类所属大类无效")
                val name = (obj.get("name") as? String) ?: error("二级分类名称无效")
                val sortOrder = ((obj.opt("sortOrder") as? Number)?.toInt() ?: 0).coerceAtLeast(0)
                val isHidden = obj.optBoolean("isHidden", false)
                val updatedAt = ((obj.opt("updatedAt") as? Number)?.toLong() ?: 0L).coerceAtLeast(0L)
                CustomSubcategoryRow(
                    direction = dir,
                    parentCategory = parent,
                    name = name,
                    sortOrder = sortOrder,
                    isHidden = isHidden,
                    updatedAt = updatedAt,
                ).also { it.validate() }
            }
        } ?: emptyList()
        return ValidatedBackup(records, channels, accounts, categories, histories, subcategories)
    }
}
