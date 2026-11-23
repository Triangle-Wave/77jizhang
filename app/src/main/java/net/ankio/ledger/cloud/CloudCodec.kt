package net.ankio.ledger.cloud

import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.core.Direction
import net.ankio.ledger.data.*
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

internal fun sha256(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
internal fun canonical(value: Any?): String = when(value) {
    null, JSONObject.NULL -> "null"
    is JSONObject -> value.keys().asSequence().toList().sorted().joinToString(",","{","}") { JSONObject.quote(it)+":"+canonical(value.get(it)) }
    is JSONArray -> (0 until value.length()).joinToString(",","[","]") { canonical(value.get(it)) }
    is String -> JSONObject.quote(value)
    else -> value.toString()
}

data class CloudItem(val kind: String, val key: String, val data: JSONObject?, val version: Long = 0) {
    val id get() = "$kind:$key"
    val hash get() = data?.let { sha256(canonical(it).toByteArray(Charsets.UTF_8)) } ?: "-"
    fun change(expected: Long) = JSONObject().put("kind",kind).put("key",key).put("expectedVersion",expected)
        .put("deleted",data==null).put("data",data ?: JSONObject.NULL)
    companion object {
        fun read(json: JSONObject) = CloudItem(json.getString("kind"),json.getString("key"),
            if(json.getBoolean("deleted")) null else json.getJSONObject("data"),json.getLong("version"))
    }
}
data class CloudSnapshot(val items: Map<String,CloudItem>, val media: Map<String,()->ByteArray>)

object CloudCodec {
    fun snapshot(store: LedgerStore, channels: ChannelSettings): CloudSnapshot = synchronized(store) {
        val guestSharedBooks = store.sharedBookMetas()
            .filter { !it.isOwner }
            .mapTo(hashSetOf()) { it.bookUid }
        val records = store.all().filter { record ->
            val bUid = record.bookUid
            bUid == null || bUid !in guestSharedBooks
        }
        val ids = records.associate { it.id to it.uid }
        val encoded = JSONObject(LedgerBackup.encode(records,channels,store.accounts(),store.customCategories()))
        val media = linkedMapOf<String,()->ByteArray>()
        val items = linkedMapOf<String,CloudItem>()
        fun asset(bytes: ByteArray?, read: ()->ByteArray?): Any {
            if(bytes==null) return JSONObject.NULL
            val hash=sha256(bytes)
            media[hash]={ requireNotNull(read()) { "账单图片已清理，请重试同步" }.also { check(sha256(it)==hash) { "账单图片已变化，请重试同步" } } }
            return hash
        }
        val rows=encoded.getJSONArray("records")
        records.forEachIndexed { index, record ->
            val history=JSONArray()
            for(entry in store.captureHistory(record.id)) {
                val json=LedgerBackup.historyJson(entry)
                json.remove("image")
                json.put("asset",asset(store.historyScreenshot(record.id,entry.sequence)) { store.historyScreenshot(record.id,entry.sequence) })
                history.put(json)
            }
            val data=JSONObject().put("record",rows.getJSONObject(index)).put("history",history)
                .put("duplicateUid",record.duplicateId?.let(ids::get) ?: JSONObject.NULL)
                .put("icon",asset(store.merchantIcon(record.id)) { store.merchantIcon(record.id) })
            val item=CloudItem("record",record.uid,data);items[item.id]=item
        }
        val accounts=encoded.getJSONArray("accounts")
        repeat(accounts.length()) {
            val data=accounts.getJSONObject(it);val item=CloudItem("account",data.getString("uid"),data);items[item.id]=item
        }
        for(category in store.customCategories()) {
            val data=JSONObject().put("name",category.name).put("direction",category.direction.name)
            val item=CloudItem("category","${category.direction.name}:${category.name}",data);items[item.id]=item
        }
        CloudPlans.addSnapshot(store.readableDatabase,items)
        if (guestSharedBooks.isNotEmpty()) {
            items.entries.removeAll { (_, item) ->
                when (item.kind) {
                    CloudPlans.LEDGER_BOOK -> item.key in guestSharedBooks
                    CloudPlans.MONTHLY_BUDGET, CloudPlans.INSTALLMENT_PLAN -> item.data?.optString("bookUid") in guestSharedBooks
                    else -> false
                }
            }
        }
        CloudSnapshot(items,media)
    }

    fun hashes(item: CloudItem): Set<String> {
        if(item.kind!="record" || item.data==null) return emptySet()
        val data=item.data
        return buildSet {
            if(!data.isNull("icon")) add(data.getString("icon"))
            val history=data.getJSONArray("history")
            repeat(history.length()) { val entry=history.getJSONObject(it);if(!entry.isNull("asset"))add(entry.getString("asset")) }
        }
    }

    fun apply(store: LedgerStore, item: CloudItem, image: (String)->ByteArray) = synchronized(store) {
        val data=item.data
        when(item.kind) {
            "record" -> {
                if(data==null) { store.activeRecordIdsByUid()[item.key]?.let(store::delete);return@synchronized }
                val history=JSONArray()
                val source=data.getJSONArray("history")
                repeat(source.length()) { history.put(JSONObject(source.getJSONObject(it).toString()).put("image",JSONObject.NULL)) }
                val root=JSONObject().put("format","simple-ledger").put("version",3)
                    .put("channels",JSONObject().put("ocr",false)).put("records",JSONArray().put(data.getJSONObject("record")))
                    .put("accounts",JSONArray()).put("customCategories",JSONObject().put("expense",JSONArray()).put("income",JSONArray()))
                    .put("histories",JSONObject().put(item.key,history))
                val decoded=LedgerBackup.decodeMetadata(root)
                val record=decoded.records.single()
                check(record.uid==item.key) { "账单标识不一致" }
                val entries=decoded.histories.getValue(item.key)
                LedgerBackup.validateHistory(record,entries)
                store.applySyncedRecord(record,entries,if(data.isNull("icon"))null else image(data.getString("icon"))) { entry ->
                    val json=source.getJSONObject(entry.entry.sequence-1)
                    if(json.isNull("asset"))null else image(json.getString("asset"))
                }
            }
            "account" -> {
                if(data==null) { store.applySyncedAccountDeletion(item.key);return@synchronized }
                val kind = data.getString("kind")
                val type = AccountType.valueOf(data.getString("type"))
                val rawBucket = if (data.has("bucket") && !data.isNull("bucket")) data.getString("bucket") else null
                val bucket = LedgerAccount.resolveBucket(rawBucket, kind, type)
                val account = LedgerAccount(0, data.getString("uid"), data.getString("name"), data.getString("description"),
                    data.getLong("amountCents"), kind, type, bucket)
                check(account.uid==item.key) { "账户标识不一致" };store.applySyncedAccount(account)
            }
            "category" -> {
                val direction=Direction.valueOf(item.key.substringBefore(':'))
                val category=CustomCategory(item.key.substringAfter(':'),direction)
                if(data==null)store.deleteCategory(category) else {
                    check(data.getString("name")==category.name && data.getString("direction")==direction.name) { "分类标识不一致" }
                    store.addCategory(category)
                }
            }
            CloudPlans.LEDGER_BOOK -> {
                if (data == null) {
                    store.applySyncedBookDeletion(item.key)
                    return@synchronized
                }
                store.applySyncedBook(CloudPlans.decodeLedgerBook(item.key, data))
            }
            else -> CloudPlans.apply(store.writableDatabase,item)
        }
    }
}
