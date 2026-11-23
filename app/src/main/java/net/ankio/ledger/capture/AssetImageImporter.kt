package net.ankio.ledger.capture

import android.net.Uri
import android.util.Log
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.core.Money
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.LedgerAccount
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.ocr.LocalRecognitionClient
import net.ankio.ledger.ocr.RecognitionException
import org.json.JSONArray
import org.json.JSONObject

/** An in-memory review batch. Only the confirmed account fields survive it. */
internal class AssetImageImporter(private val app: LedgerApp) {
    private class Item(val id: Long, val uri: Uri) {
        var phase = "queued"
        var file: File? = null
        var fingerprint: String? = null
        var fields = AssetImageDraft()
        var candidateChoice: Int? = null
        var selected = false
        var reason = ""
        val editable: Boolean get() = phase == "ready"
        val selectable: Boolean get() = editable && fields.complete

        fun json() = JSONObject().put("id", id)
            .put("status", if (editable && !selectable) "review" else phase)
            .put("hasImage", file != null).put("editable", editable).put("selectable", selectable)
            .put("selected", selected).put("reason", reason).put("name", fields.name)
            .put("kind", fields.kind ?: JSONObject.NULL).put("type", fields.type?.name ?: JSONObject.NULL)
            .put("amount", fields.amountCents ?: JSONObject.NULL)
            .put("candidateChoice", candidateChoice ?: JSONObject.NULL)
            .put("candidates", JSONArray(fields.candidates.map { candidate ->
                JSONObject().put("label", candidate.label).put("type", candidate.type.name)
                    .put("amount", candidate.amountCents)
            }))
    }

    val updates = MutableStateFlow(0L)
    private val files = File(app.cacheDir, "asset-image-review").apply {
        mkdirs()
        listFiles()?.filter { it.name.endsWith(".jpg") }?.forEach { it.delete() }
    }
    private val recognizer = LocalRecognitionClient(app)
    private val items = mutableListOf<Item>()
    private var store: LedgerStore? = null
    private var recognitionGeneration = 0L
    private var generation = 0L
    private var worker: Job? = null
    private var committing = false
    private var completed = emptyList<Long>()
    private var error = ""
    private var notice = ""

    private fun changed() { updates.value += 1 }
    private fun working() = items.any { it.phase == "queued" || it.phase == "working" }
    private fun sameBook() = store === app.store && recognitionGeneration == app.recognitionSession.generation
    @Synchronized private fun current(batch: Long) = generation == batch && store != null && sameBook()

    @Synchronized fun add(uris: List<Uri>, book: String) {
        val active = app.store
        check(active.databaseName == book) { "账本已切换，请重新选择图片" }
        check(!committing) { "正在导入，请稍候" }
        if (store != null && !sameBook()) clear()
        if (store == null) {
            generation++
            store = active
            recognitionGeneration = app.recognitionSession.generation
            completed = emptyList()
        }
        val fresh = uris.distinct().filter { uri -> items.none { it.uri == uri } }
        val nextId = (items.lastOrNull()?.id ?: 0L) + 1
        fresh.forEachIndexed { index, uri -> items.add(Item(nextId + index, uri)) }
        error = ""
        notice = if (fresh.isEmpty()) "所选图片已在本批" else ""
        val batch = generation
        if (working() && worker == null) worker = app.scope.launch { recognize(batch) }
        changed()
    }

    private suspend fun recognize(batch: Long) {
        while (true) {
            val item = synchronized(this) {
                if (!current(batch)) return
                val next = items.firstOrNull { it.phase == "queued" } ?: run { worker = null; return }
                next.phase = "working"
                changed()
                next
            }
            try {
                val bytes = prepareReviewImage(app, item.uri)
                val hash = reviewImageFingerprint(bytes)
                val duplicate = synchronized(this) {
                    if (!current(batch)) return
                    if (items.any { it.id < item.id && it.fingerprint == hash }) {
                        item.phase = "skipped"
                        item.reason = "同一张图片已在本批"
                        changed()
                        true
                    } else {
                        val file = File(files, "$batch-${item.id}.jpg")
                        try {
                            file.writeBytes(bytes)
                        } catch (failure: Exception) {
                            file.delete()
                            throw failure
                        }
                        item.file = file
                        item.fingerprint = hash
                        changed()
                        false
                    }
                }
                if (duplicate) continue
                val fields = AssetScreenshotReader.read(recognizer.recognizeText(bytes) { current(batch) })
                synchronized(this) {
                    if (!current(batch)) return
                    item.fields = fields
                    item.phase = "ready"
                    item.selected = fields.complete
                    item.reason = if (fields.amountCents == null) "请查看原图并填写金额" else ""
                    changed()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                synchronized(this) {
                    if (!current(batch)) return
                    item.phase = if (item.file == null) "failed" else "ready"
                    item.reason = (failure as? RecognitionException)?.userMessage
                        ?: if (item.file == null) "无法读取这张图片，请重新选择" else "识别失败，可手动填写"
                    changed()
                }
                Log.w("AssetImageReview", "Image review failed: " + failure.javaClass.simpleName)
            }
        }
    }

    @Synchronized fun snapshot(): JSONObject {
        if (store != null && !committing && !sameBook()) {
            clear()
            notice = "账本已切换，请重新选择图片"
            changed()
        }
        return JSONObject().put("ok", true).put("mode", "asset").put("active", store != null)
            .put("batch", generation).put("revision", updates.value).put("working", working())
            .put("committing", committing).put("error", error).put("notice", notice)
            .put("completed", JSONArray(completed)).put("items", JSONArray(items.map { it.json() }))
    }

    @Synchronized fun image(batch: Long, id: Long): ByteArray? =
        if (current(batch)) items.find { it.id == id }?.file?.readBytes() else null

    private fun item(data: JSONObject): Item =
        requireNotNull(items.find { it.id == data.getLong("id") }) { "图片已不在本批" }

    @Synchronized fun action(action: String, data: JSONObject): JSONObject {
        if (action == "snapshot") return snapshot()
        check(current(data.getLong("batch"))) { "本批已结束或账本已切换，请重新选择图片" }
        check(!committing) { "正在导入，请稍候" }
        when (action) {
            "select" -> {
                val item = item(data)
                val selected = data.getBoolean("selected")
                check(!selected || item.selectable) { "请先补全账户信息" }
                item.selected = selected
            }
            "edit" -> {
                val item = item(data)
                check(item.editable) { "这张图片暂不可编辑" }
                val name = data.getString("name").trim()
                require(name.length <= 40) { "账户名称最多 40 个字符" }
                val kind = data.getString("kind")
                require(kind in LedgerAccount.KINDS) { "请选择账户渠道" }
                val type = requireNotNull(AccountType.entries.find { it.name == data.getString("type") }) {
                    "请选择资产或负债"
                }
                val amount = requireNotNull(Money.parseCents(data.getString("amount"))) { "请输入有效金额，可填 0" }
                val choice = if (data.isNull("candidateChoice")) null else data.getInt("candidateChoice")
                if (choice != null) {
                    val candidate = item.fields.candidates.getOrNull(choice)
                    require(candidate != null && candidate.type == type && candidate.amountCents == amount) {
                        "金额候选已变化，请重新选择"
                    }
                }
                item.fields = item.fields.copy(name = name, kind = kind, type = type, amountCents = amount)
                item.candidateChoice = choice
                item.reason = ""
            }
            "commit" -> {
                check(!working()) { "请等待本批图片识别完成" }
                val chosen = items.filter { it.selected }.map { it.fields.account() }
                require(chosen.isNotEmpty()) { "请选择要导入的账户" }
                save(requireNotNull(store), chosen)
            }
            "discard" -> clear()
            else -> throw IllegalArgumentException("不支持的账户导入操作")
        }
        error = ""
        notice = ""
        changed()
        return snapshot()
    }

    private fun save(book: LedgerStore, chosen: List<LedgerAccount>) {
        val batch = generation
        committing = true
        app.scope.launch {
            val saved = try {
                synchronized(app.channels) {
                    check(current(batch)) { "账本已切换，请重新选择图片" }
                    val ids = book.addImportedAccounts(chosen)
                    synchronized(this) { clear(); completed = ids }
                }
                true
            } catch (failure: Exception) {
                synchronized(this) {
                    error = (failure as? IllegalStateException)?.message ?: "账户未保存，请重试"
                }
                Log.w("AssetImageReview", "Account import failed: " + failure.javaClass.simpleName)
                false
            } finally {
                synchronized(this) { committing = false; changed() }
            }
            if (saved) app.changed()
        }
    }

    private fun clear() {
        generation++
        worker?.cancel()
        worker = null
        items.forEach { it.file?.delete() }
        items.clear()
        store = null
        completed = emptyList()
    }
}
