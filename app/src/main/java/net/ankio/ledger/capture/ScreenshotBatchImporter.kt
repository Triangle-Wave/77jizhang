package net.ankio.ledger.capture

import android.net.Uri
import android.util.Log
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import net.ankio.ledger.LedgerApp
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Duplicate
import net.ankio.ledger.core.DuplicateDetector
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.core.TransactionRejection
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.ScreenshotBatchConflict
import net.ankio.ledger.data.ScreenshotBatchLine
import net.ankio.ledger.data.ScreenshotMatch
import net.ankio.ledger.ocr.RecognitionException
import org.json.JSONArray
import org.json.JSONObject

/** Review state and temporary images are not ledger records or syncable recognition history. */
internal class ScreenshotBatchImporter(private val app: LedgerApp) {
    private class Item(val id: Long, val uri: Uri, val receivedAt: Long = System.currentTimeMillis()) {
        var phase = "queued"
        var file: File? = null
        var fingerprint: String? = null
        var capture: Capture? = null
        var detected: ParsedBill? = null
        var bill: ParsedBill? = null
        var merchantIcon: ByteArray? = null
        var reason = ""
        var note = ""
        var selected = false
        var match: Match? = null
        var acceptedMatch: String? = null
    }
    private data class Match(val key: String, val exact: Boolean, val reason: String, val comparison: JSONObject?)

    val updates = MutableStateFlow(0L)
    private val files = File(app.cacheDir, "screenshot-review").apply {
        mkdirs()
        listFiles()?.filter { it.name.endsWith(".jpg") }?.forEach { it.delete() }
    }
    private val items = mutableListOf<Item>()
    private var store: LedgerStore? = null
    private var recognitionGeneration = 0L
    private var generation = 0L
    private var worker: Job? = null
    private var keep = true
    private var committing = false
    private var error = ""
    private var completed = emptyList<Long>()
    private var notice = ""

    private fun changed() { updates.value += 1 }
    private fun working() = items.any { it.phase == "queued" || it.phase == "working" }
    private fun sameBook() = store === app.store && recognitionGeneration == app.recognitionSession.generation
    @Synchronized private fun current(batch: Long) = generation == batch && store != null && sameBook()
    private fun requireBook(): LedgerStore {
        check(sameBook()) { "账本已切换，请重新选择截图" }
        return requireNotNull(store)
    }

    @Synchronized fun add(uris: List<Uri>, book: String) {
        check(app.store.databaseName == book) { "账本已切换，请重新选择截图" }
        if (store != null && !sameBook()) clear()
        check(!committing) { "正在导入，请稍候" }
        if (store == null) {
            generation++
            store = app.store
            recognitionGeneration = app.recognitionSession.generation
            keep = true
            completed = emptyList()
        }
        val fresh = uris.distinct().filter { uri -> items.none { it.uri == uri } }
        val firstId = (items.lastOrNull()?.id ?: 0L) + 1
        fresh.forEachIndexed { index, uri -> items.add(Item(firstId + index, uri)) }
        error = ""
        notice = if (fresh.isEmpty()) "所选截图已在本批" else ""
        val batch = generation
        if (working() && worker == null) worker = app.scope.launch { recognize(batch) }
        changed()
    }

    private suspend fun recognize(batch: Long) {
        while (true) {
            val item = synchronized(this) {
                if (!current(batch)) return
                val next = items.firstOrNull { it.phase == "queued" } ?: run {
                    worker = null
                    return
                }
                next.phase = "working"
                changed()
                next
            }
            try {
                val bytes = prepareReviewImage(app, item.uri)
                val hash = reviewImageFingerprint(bytes)
                val duplicateImage = synchronized(this) {
                    if (!current(batch)) return
                    val prior = items.firstOrNull { it.id < item.id && it.fingerprint == hash }
                    if (prior != null) {
                        item.phase = "skipped"
                        item.reason = "同一张截图已在本批"
                        changed()
                        true
                    } else {
                        item.file = File(files, "$batch-${item.id}.jpg").also { it.writeBytes(bytes) }
                        item.fingerprint = hash
                        changed()
                        false
                    }
                }
                if (duplicateImage) continue
                val result = app.recognizer.recognizePrepared(bytes, stillAllowed = { current(batch) }, origin = "image")
                synchronized(this) {
                    if (!current(batch)) return
                    val capture = Capture(Source.IMAGE, "image", result.rawText.take(32_768), item.receivedAt)
                    val rememberedCategory = result.bill
                        ?.takeIf { it.direction == Direction.EXPENSE }
                        ?.let { app.store.rememberedMerchantCategory(it.merchant) }
                    val bill = result.bill?.let { raw ->
                        if (rememberedCategory != null) raw.copy(category = rememberedCategory) else raw
                    }
                    val skip = result.skipReason ?: TransactionRejection.reason(result.rawText)
                        ?: bill?.takeIf { it.refund != null && it.amountCents == 0L }?.let { "已全额退款，不予记账" }
                    item.capture = capture
                    item.detected = bill
                    item.bill = bill
                    item.merchantIcon = result.merchantIcon
                    when {
                        skip != null -> { item.phase = "skipped"; item.reason = skip }
                        bill == null -> { item.phase = "failed"; item.reason = "未识别到单笔账单，请换清晰的支付详情截图" }
                        bill.refund != null -> { item.phase = "refund"; item.reason = "核对原账单后确认退款" }
                        else -> {
                            item.phase = "ready"
                            item.match = screen(item, bytes)
                            item.selected = bill.reliable && complete(bill) && item.match == null
                        }
                    }
                    changed()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                synchronized(this) {
                    if (!current(batch)) return
                    item.phase = "failed"
                    item.reason = (failure as? RecognitionException)?.userMessage ?: "无法读取或识别这张截图，请重新选择"
                    changed()
                }
                Log.w("ScreenshotReview", "Screenshot recognition failed", failure)
            }
        }
    }

    private fun complete(bill: ParsedBill): Boolean =
        (bill.amountCents ?: 0) in 1..Money.MAX_CENTS && bill.direction != null && bill.timeExplicit &&
            bill.occurredAt > 0 && bill.merchant.isNotBlank() && bill.category.isNotBlank()

    private fun compare(record: LedgerRecord): JSONObject = JSONObject()
        .put("merchant", record.bill.merchant)
        .put("at", record.bill.occurredAt.takeIf { record.bill.timeExplicit } ?: JSONObject.NULL)
        .put("amount", record.bill.amountCents ?: JSONObject.NULL)
        .put("direction", record.bill.direction?.name ?: JSONObject.NULL)
        .put("source", record.capture.source.name)

    private fun matchFromStore(record: ScreenshotMatch): Match = Match(
        "record:${record.recordId}", record.exact, record.message,
        record.recordId?.let { requireBook().get(it) }?.let(::compare)
    )

    private fun screen(item: Item, image: ByteArray): Match? {
        val capture = requireNotNull(item.capture)
        val bill = requireNotNull(item.bill)
        val detected = requireNotNull(item.detected)
        val match = requireBook().screenshotMatch(capture, detected, bill, image)
        if (match?.exact == true) return matchFromStore(match)
        val prior = items.filter { it.id < item.id && it.phase == "ready" && it.match?.exact != true }.map {
            LedgerRecord(id = it.id, capture = requireNotNull(it.capture), bill = requireNotNull(it.bill), state = RecordState.REVIEW)
        }
        val records = prior.map(LedgerRecord::existing)
        val original = DuplicateDetector.find(capture, detected, records)
        val edited = if (bill == detected || original is Duplicate.Exact) original else DuplicateDetector.find(capture, bill, records)
        val related = if (edited is Duplicate.Exact || original == Duplicate.None) edited else original
        if (related is Duplicate.Exact) return Match("image:${related.id}", true, "本批已有同一笔交易",
            compare(prior.first { it.id == related.id }))
        if (match != null) return matchFromStore(match)
        return (related as? Duplicate.Possible)?.let { possible ->
            Match("image:${possible.id}", false, "与本批另一笔结果相似", compare(prior.first { it.id == possible.id }))
        }
    }

    private fun Item.asJson(): JSONObject {
        val current = bill
        val duplicate = match
        val ready = phase == "ready" && current != null
        val complete = current != null && complete(current)
        val state = when {
            !ready -> phase
            duplicate?.exact == true -> "duplicate"
            duplicate != null -> "possible"
            !complete || current?.reliable == false -> "review"
            else -> "ready"
        }
        val source = when (capture?.let(DuplicateDetector::identityScope)) {
            "wechat" -> "微信截图"
            "alipay" -> "支付宝截图"
            else -> "截图导入"
        }
        return JSONObject().put("id", id).put("status", state).put("selected", selected)
            .put("selectable", ready && complete && duplicate?.exact != true)
            .put("editable", ready && duplicate?.exact != true)
            .put("hasBill", current != null).put("hasImage", file != null).put("source", source)
            .put("reason", duplicate?.reason ?: reason.ifBlank { if (state == "review") current?.reason.orEmpty() else "" })
            .put("merchant", current?.merchant.orEmpty()).put("category", current?.category.orEmpty())
            .put("amount", current?.amountCents ?: JSONObject.NULL).put("note", note)
            .put("at", current?.takeIf { it.timeExplicit }?.occurredAt ?: JSONObject.NULL)
            .put("direction", current?.direction?.name ?: JSONObject.NULL)
            .put("match", duplicate?.key ?: JSONObject.NULL).put("comparison", duplicate?.comparison ?: JSONObject.NULL)
            .put("refund", current?.refund?.let {
                JSONObject().put("original", it.originalAmountCents).put("refunded", it.refundedCents)
                    .put("mode", it.mode).put("provider", it.provider)
            } ?: JSONObject.NULL)
    }

    @Synchronized fun snapshot(): JSONObject {
        if (store != null && !committing && !sameBook()) {
            clear()
            notice = "账本已切换，请重新选择截图"
            changed()
        }
        return JSONObject().put("ok", true).put("active", store != null).put("batch", generation)
            .put("revision", updates.value).put("working", working()).put("committing", committing).put("keep", keep)
            .put("error", error).put("notice", notice).put("completed", JSONArray(completed))
            .put("items", JSONArray(items.map { it.asJson() }))
    }

    @Synchronized fun image(batch: Long, id: Long): ByteArray? =
        if (current(batch)) items.find { it.id == id }?.file?.readBytes() else null

    private fun getItem(data: JSONObject): Item =
        requireNotNull(items.find { it.id == data.getLong("id") }) { "截图已不在本批" }

    @Synchronized fun action(action: String, data: JSONObject): JSONObject {
        if (action == "snapshot") return snapshot()
        val book = requireBook()
        check(data.getLong("batch") == generation) { "本批截图已结束" }
        check(!committing) { "正在导入，请稍候" }
        error = ""
        notice = ""
        when (action) {
            "keep" -> keep = data.getBoolean("keep")
            "select" -> {
                val item = getItem(data)
                val selected = data.getBoolean("selected")
                val match = item.match
                if (selected) {
                    check(item.phase == "ready" && match?.exact != true && item.bill?.let(::complete) == true) { "请核对并补全这笔账单" }
                    check(match == null || data.optString("ack") == match.key) { "请先核对疑似重复" }
                }
                item.selected = selected
                item.acceptedMatch = match?.key?.takeIf { selected }
            }
            "edit" -> {
                val item = getItem(data)
                check(item.phase == "ready" && item.match?.exact != true) { "这笔结果不可编辑" }
                val old = requireNotNull(item.bill)
                val kind = data.getString("kind")
                val updated = if (kind == "category") {
                    val category = data.getString("category").trim()
                    require(category.isNotEmpty() && category.length <= 1024) { "请选择有效分类" }
                    old.copy(category = category)
                } else {
                    require(kind == "fields") { "不支持的编辑操作" }
                    val amount = Money.parseCents(data.getString("amount"))
                    require(amount != null && amount in 1..Money.MAX_CENTS) { "请输入大于零、最多两位小数的金额" }
                    val merchant = data.getString("merchant").trim()
                    require(merchant.isNotEmpty() && merchant.length <= 120) { "请填写商户名称" }
                    val at = data.getLong("at")
                    require(at in 1..4_102_444_800_000L) { "请选择有效交易时间" }
                    val dir = Direction.entries.find { it.name == data.getString("direction") }
                    require(dir != null) { "请选择收入或支出" }
                    val category = data.getString("category").trim()
                    require(category.isNotEmpty() && category.length <= 1024) { "请选择有效分类" }
                    val note = data.getString("note").trim()
                    require(note.length <= 500) { "备注过长" }
                    item.note = note
                    old.copy(amountCents = amount, direction = dir, merchant = merchant, category = category,
                        occurredAt = at, timeExplicit = true, reliable = true)
                }
                item.bill = updated
                item.match = screen(item, requireNotNull(item.file).readBytes())
                if (!complete(updated) || item.match != null && item.match?.key != item.acceptedMatch || item.match?.exact == true) {
                    item.selected = false
                    item.acceptedMatch = null
                }
            }
            "refundTargets" -> {
                val item = getItem(data)
                check(item.phase == "refund") { "这不是待核对退款" }
                val candidates = book.screenshotRefundTargets(requireNotNull(item.capture), requireNotNull(item.bill))
                return JSONObject().put("ok", true).put("candidates", JSONArray(candidates.map {
                    compare(it).put("id", it.id)
                }))
            }
            "refund" -> {
                val item = getItem(data)
                check(item.phase == "refund") { "这不是待核对退款" }
                val target = data.getLong("target")
                val retain = keep
                save(book) {
                    book.confirmScreenshotRefund(requireNotNull(item.capture), requireNotNull(item.bill), target,
                        if (retain) requireNotNull(item.file).readBytes() else null)
                    synchronized(this) {
                        item.phase = "refunded"
                        item.reason = "退款已更新"
                        notice = "退款已更新"
                    }
                }
            }
            "commit" -> {
                check(!working()) { "请等待本批截图识别完成" }
                val chosen = items.filter { it.selected }.map {
                    ScreenshotBatchLine(it.id, requireNotNull(it.capture), requireNotNull(it.detected),
                        requireNotNull(it.bill), it.note, requireNotNull(it.file), it.merchantIcon, it.acceptedMatch)
                }
                require(chosen.isNotEmpty()) { "请选择要导入的账单" }
                val retain = keep
                save(book) {
                    val ids = book.confirmScreenshotBatch(chosen, retain, bookUid = app.targetCaptureBookUid())
                    synchronized(this) {
                        clear()
                        completed = ids
                    }
                }
            }
            "discard" -> clear()
            else -> throw IllegalArgumentException("不支持的截图操作")
        }
        changed()
        return snapshot()
    }

    private fun save(book: LedgerStore, mutate: () -> Unit) {
        val batch = generation
        committing = true
        app.scope.launch {
            try {
                synchronized(app.channels) {
                    check(current(batch) && app.store === book) { "账本已切换，请重新选择截图" }
                    mutate()
                }
                app.changed()
            } catch (conflict: ScreenshotBatchConflict) {
                synchronized(this) {
                    val item = items.first { it.id == conflict.key }
                    val earlier = conflict.earlierImage?.let { key -> items.find { it.id == key } }
                    item.match = if (earlier == null) matchFromStore(conflict.match) else Match("image:${earlier.id}",
                        conflict.match.exact, conflict.match.message, compare(LedgerRecord(capture = requireNotNull(earlier.capture),
                            bill = requireNotNull(earlier.bill), state = RecordState.REVIEW)))
                    item.selected = false
                    item.acceptedMatch = null
                    error = conflict.message.orEmpty()
                }
            } catch (failure: Exception) {
                synchronized(this) {
                    error = when (failure) {
                        is IllegalStateException, is IllegalArgumentException -> failure.message ?: "导入失败，请重试"
                        else -> "导入失败，请重试"
                    }
                }
                Log.w("ScreenshotReview", "Screenshot commit failed", failure)
            } finally {
                synchronized(this) { committing = false; changed() }
            }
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
        notice = ""
        error = ""
    }
}
