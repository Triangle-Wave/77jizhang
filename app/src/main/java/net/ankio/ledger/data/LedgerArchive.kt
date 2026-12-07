package net.ankio.ledger.data

import android.graphics.BitmapFactory
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.cloud.CloudItem
import org.json.JSONArray
import org.json.JSONObject
import java.io.*
import java.security.MessageDigest
import java.util.zip.ZipEntry
import java.util.zip.CRC32
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream

/** Portable full backup. Large image bytes are streamed one at a time, never Base64 in JSON. */
object LedgerArchive {
    const val MAX_IMAGE_BYTES = 5 * 1024 * 1024
    const val MAX_MANIFEST_BYTES = 128 * 1024 * 1024
    const val MAX_TOTAL_BYTES = 512L * 1024 * 1024
    private const val MAX_ZIP_BYTES = 544L * 1024 * 1024
    const val MAX_ATTACHMENTS = 100_000
    private val hashPattern = Regex("[0-9a-f]{64}")
    private val attachmentPattern = Regex("images/([0-9a-f]{64})\\.bin")
    private val photoPattern = Regex("wish_photos/([0-9a-f]{64}\\.jpg)")
    private val coolingPhotoPattern = Regex("cooling_photos/([0-9a-f]{64}\\.jpg)")
    private val reimburseInvoicePattern = Regex("reimburse_invoices/([0-9a-f]{64}\\.(?:pdf|jpg))")

    data class Summary(val records: Int, val attachments: Int, val attachmentBytes: Long)

    /** Call close after restore or cancellation. No database is changed during preparation. */
    class PreparedBackup internal constructor(
        internal val backup: ValidatedBackup,
        internal val directory: File?,
        internal val files: Map<String, File> = emptyMap(),
        internal val historyAssets: Map<String, Map<Int, String>> = emptyMap(),
        internal val iconAssets: Map<String, String> = emptyMap(),
        internal val plans: List<CloudItem> = emptyList(),
        internal val photos: Map<String,File> = emptyMap(),
        internal val coolingPhotos: Map<String, File> = emptyMap(),
        internal val reimburseInvoices: Map<String, File> = emptyMap(),
        internal val personalFinance: JSONObject? = null,
        val legacy: Boolean = false,
    ) : Closeable {
        val recordCount get() = backup.records.size
        private var closed = false
        internal fun ensureOpen() = check(!closed) { "备份读取已结束，请重新选择文件" }
        override fun close() {
            if (closed) return
            closed = true
            // This directory contains only flat files created here, never archive-supplied paths.
            directory?.listFiles()?.forEach { it.delete() }
            directory?.delete()
        }
    }

    /** The caller owns output. A complete manifest is written only after all images succeed. */
    fun write(
        store: LedgerStore,
        channels: ChannelSettings,
        output: OutputStream,
        photo: (String) -> ByteArray = { error("找不到留念照") },
        coolingPhoto: (String) -> ByteArray? = { null },
        reimburseInvoice: (String) -> ByteArray? = { null },
    ): Summary = synchronized(store) {
        val records = store.all()
        val ledger = JSONObject(LedgerBackup.encode(records, channels, store.accounts(), store.customCategories()))
        val histories = JSONObject()
        val icons = JSONObject()
        val stored = mutableSetOf<String>()
        var bytes = 0L
        ZipOutputStream(object : FilterOutputStream(output) {
            override fun close() { flush() }
        }).use { zip ->
            fun attachment(image: ByteArray): String {
                require(image.isNotEmpty() && image.size <= MAX_IMAGE_BYTES) { "账单图片大小无效" }
                val hash = hash(image)
                if (stored.add(hash)) {
                    require(stored.size <= MAX_ATTACHMENTS) { "备份图片数量过多" }
                    bytes += image.size
                    require(bytes <= MAX_TOTAL_BYTES) { "备份图片超过 512 MB" }
                    zip.putNextEntry(ZipEntry("images/$hash.bin"))
                    zip.write(image)
                    zip.closeEntry()
                }
                return hash
            }
            val grouped = store.captureHistories()
            for (record in records) {
                var history = grouped[record.id].orEmpty()
                // Older imports may have a primary screenshot without an evidence-history row.
                val legacyImage = if (history.isEmpty()) store.screenshot(record.id) else null
                if (legacyImage != null) {
                    val refund = record.bill.refund
                    history = listOf(RecordCaptureHistory(1, record.capture.receivedAt,
                        if (refund == null) "payment" else if (record.bill.amountCents == 0L) "full_refund" else "partial_refund",
                        record.bill.amountCents, refund?.refundedCents ?: 0L, record.capture.text, true,
                        "cumulative"))
                }
                val entries = JSONArray()
                for (entry in history) {
                    val image = if (legacyImage != null) legacyImage else store.historyScreenshot(record.id, entry.sequence)
                    entries.put(LedgerBackup.historyJson(entry).put("asset", image?.let(::attachment) ?: JSONObject.NULL))
                }
                if (entries.length() > 0) histories.put(record.uid, entries)
                store.merchantIcon(record.id)?.let { icons.put(record.uid, attachment(it)) }
            }
            ledger.put("histories", histories)
            val writtenInvoices = mutableSetOf<String>()
            val ledgerRecords = ledger.optJSONArray("records")
            if (ledgerRecords != null) {
                for (i in 0 until ledgerRecords.length()) {
                    val recObj = ledgerRecords.optJSONObject(i) ?: continue
                    val invKey = recObj.optString("reimburseInvoiceKey", "").trim()
                    if (invKey.isEmpty()) continue
                    if (invKey in writtenInvoices) continue
                    val invBytes = if (ReimbursementInvoices.keyPattern.matches(invKey)) reimburseInvoice(invKey) else null
                    val validInv = invBytes != null && invBytes.size in 4..ReimbursementInvoices.MAX_BYTES &&
                        ReimbursementInvoices.keyFor(invBytes, ReimbursementInvoices.isPdfKey(invKey)) == invKey &&
                        (!ReimbursementInvoices.isPdfKey(invKey) || ReimbursementInvoices.isPdfBytes(invBytes))
                    if (validInv) {
                        bytes += invBytes!!.size
                        require(bytes <= MAX_TOTAL_BYTES) { "备份内容超过容量限制" }
                        zip.putNextEntry(ZipEntry("reimburse_invoices/$invKey"))
                        zip.write(invBytes)
                        zip.closeEntry()
                        writtenInvoices.add(invKey)
                    } else {
                        recObj.remove("reimburseInvoiceKey")
                        recObj.remove("reimburseInvoiceName")
                    }
                }
                for (i in 0 until ledgerRecords.length()) {
                    val recObj = ledgerRecords.optJSONObject(i) ?: continue
                    val invKey = recObj.optString("reimburseInvoiceKey", "").trim()
                    if (invKey.isNotEmpty() && invKey !in writtenInvoices) {
                        recObj.remove("reimburseInvoiceKey")
                        recObj.remove("reimburseInvoiceName")
                    }
                }
            }
            val plans=WishBackup.items(store.readableDatabase).values
            for ((name,text) in WishBackup.encode(plans)) {
                val data=text.toByteArray(Charsets.UTF_8)
                bytes+=data.size
                require(data.size<=MAX_MANIFEST_BYTES && bytes<=MAX_TOTAL_BYTES) { "备份内容超过容量限制" }
                zip.putNextEntry(ZipEntry(name));zip.write(data);zip.closeEntry()
            }
            for (key in WishBackup.photoKeys(plans)) {
                val data=photo(key)
                require(data.size in 1..WishPhotos.MAX_BYTES && WishPhotos.key(data)==key) { "留念照已损坏" }
                bytes+=data.size
                require(bytes<=MAX_TOTAL_BYTES) { "备份内容超过容量限制" }
                zip.putNextEntry(ZipEntry("wish_photos/$key"));zip.write(data);zip.closeEntry()
            }
            val personalFinance = PersonalFinanceStore.exportBackupJson(store.readableDatabase)
            val writtenCoolingPhotos = mutableSetOf<String>()
            val coolingItems = personalFinance.optJSONArray("coolingItems")
            if (coolingItems != null) {
                for (i in 0 until coolingItems.length()) {
                    val item = coolingItems.optJSONObject(i) ?: continue
                    val key = item.optString("photoKey", "").trim()
                    if (key.isEmpty()) continue
                    if (key in writtenCoolingPhotos) continue
                    val data = if (CoolingPhotos.keyPattern.matches(key)) coolingPhoto(key) else null
                    if (data != null && data.size in 1..CoolingPhotos.MAX_BYTES && CoolingPhotos.key(data) == key) {
                        bytes += data.size
                        require(bytes <= MAX_TOTAL_BYTES) { "备份内容超过容量限制" }
                        zip.putNextEntry(ZipEntry("cooling_photos/$key"))
                        zip.write(data)
                        zip.closeEntry()
                        writtenCoolingPhotos.add(key)
                    } else {
                        item.put("photoKey", "")
                    }
                }
                for (i in 0 until coolingItems.length()) {
                    val item = coolingItems.optJSONObject(i) ?: continue
                    val key = item.optString("photoKey", "").trim()
                    if (key.isNotEmpty() && key !in writtenCoolingPhotos) {
                        item.put("photoKey", "")
                    }
                }
            }
            val manifest = JSONObject().put("format", "simple-ledger-archive").put("version", 2)
                .put("schema_version",2).put("includes_wishes",true).put("includes_payment_plans",true)
                .put("ledger", ledger).put("merchantIcons", icons)
                .put("personalFinance", personalFinance)
                .toString().toByteArray(Charsets.UTF_8)
            require(manifest.size <= MAX_MANIFEST_BYTES && bytes + manifest.size <= MAX_TOTAL_BYTES) { "备份内容超过容量限制" }
            zip.putNextEntry(ZipEntry("manifest.json"))
            zip.write(manifest)
            zip.closeEntry()
        }
        Summary(records.size, stored.size, bytes)
    }

    /** ZIP is staged and checked before restore; old JSON backups keep their original validation. */
    fun read(input: InputStream, cacheDir: File): PreparedBackup {
        val stream = PushbackInputStream(BufferedInputStream(input), 4)
        val prefix = ByteArray(4)
        var count = 0
        while (count < prefix.size) {
            val n = stream.read(prefix, count, prefix.size - count)
            if (n == -1) break
            count += n
        }
        stream.unread(prefix, 0, count)
        if (count < 4 || !prefix.contentEquals(byteArrayOf(0x50, 0x4b, 0x03, 0x04))) {
            return stream.use { PreparedBackup(LedgerBackup.decode(it), null, legacy = true) }
        }
        require(cacheDir.isDirectory || cacheDir.mkdirs()) { "无法创建备份缓存" }
        val directory = File.createTempFile("ledger-archive-", ".tmp", cacheDir)
        check(directory.delete() && directory.mkdir()) { "无法创建备份缓存" }
        val files = linkedMapOf<String, File>()
        val photos = linkedMapOf<String, File>()
        val coolingPhotos = linkedMapOf<String, File>()
        val reimburseInvoices = linkedMapOf<String, File>()
        val planDocuments = linkedMapOf<String,String>()
        try {
            var total = 0L
            var manifest: JSONObject? = null
            val names = mutableSetOf<String>()
            // ZipFile requires a complete central directory; ZipInputStream alone accepts
            // truncation after the last local entry and cannot prove a complete backup.
            val archive = File(directory, "archive.zip")
            stream.use { source -> FileOutputStream(archive).use { destination ->
                val buffer = ByteArray(8192)
                var compressed = 0L
                while (true) {
                    val n = source.read(buffer)
                    if (n == -1) break
                    compressed += n
                    require(compressed <= MAX_ZIP_BYTES) { "备份文件超过容量限制" }
                    destination.write(buffer, 0, n)
                }
            } }
            ZipFile(archive).use { zip ->
                val entries = zip.entries()
                while (entries.hasMoreElements()) {
                    val entry = entries.nextElement()
                    require(!entry.isDirectory && names.add(entry.name) && names.size <= MAX_ATTACHMENTS + 4001 + WishBackup.names.size) { "备份包含重复或无效文件" }
                    val match = attachmentPattern.matchEntire(entry.name)
                    val wishPhoto = photoPattern.matchEntire(entry.name)?.groupValues?.get(1)
                    val coolingPhoto = coolingPhotoPattern.matchEntire(entry.name)?.groupValues?.get(1)
                    val invoiceFile = reimburseInvoicePattern.matchEntire(entry.name)?.groupValues?.get(1)
                    require(entry.name == "manifest.json" || match != null || wishPhoto != null || coolingPhoto != null || invoiceFile != null || entry.name in WishBackup.names) { "备份包含不支持的文件" }
                    val limit = when {
                        wishPhoto != null -> WishPhotos.MAX_BYTES
                        coolingPhoto != null -> CoolingPhotos.MAX_BYTES
                        invoiceFile != null -> ReimbursementInvoices.MAX_BYTES
                        match == null -> MAX_MANIFEST_BYTES
                        else -> MAX_IMAGE_BYTES
                    }
                    require(entry.size < 0 || entry.size <= limit) { "备份文件超过容量限制" }
                    val target = File(directory, invoiceFile?.let { "inv_$it" } ?: coolingPhoto?.let { "cool_$it" } ?: wishPhoto ?: match?.groupValues?.get(1) ?: entry.name)
                    val digest = MessageDigest.getInstance("SHA-256")
                    val crc = CRC32()
                    var size = 0L
                    zip.getInputStream(entry).use { source -> FileOutputStream(target).use { output ->
                        val buffer = ByteArray(8192)
                        while (true) {
                            val n = source.read(buffer)
                            if (n == -1) break
                            size += n
                            total += n
                            require(size <= limit && total <= MAX_TOTAL_BYTES) { "备份解压内容超过容量限制" }
                            digest.update(buffer, 0, n)
                            crc.update(buffer, 0, n)
                            output.write(buffer, 0, n)
                        }
                    } }
                    require(size == entry.size && crc.value == entry.crc) { "备份文件已损坏" }
                    if (wishPhoto!=null) {
                        require(hex(digest.digest())+".jpg"==wishPhoto) { "留念照已损坏" }
                        validateImage(target);photos[wishPhoto]=target
                    } else if (coolingPhoto != null) {
                        require(hex(digest.digest()) + ".jpg" == coolingPhoto) { "冷静池商品图已损坏" }
                        validateImage(target); coolingPhotos[coolingPhoto] = target
                    } else if (invoiceFile != null) {
                        val isPdf = ReimbursementInvoices.isPdfKey(invoiceFile)
                        require(hex(digest.digest()) + (if (isPdf) ".pdf" else ".jpg") == invoiceFile) { "报销电子发票已损坏" }
                        if (isPdf) {
                            val head = ByteArray(5)
                            val readHead = target.inputStream().use { it.read(head) }
                            require(readHead == 5 && ReimbursementInvoices.isPdfBytes(head)) { "报销 PDF 发票已损坏" }
                        } else {
                            validateImage(target)
                        }
                        reimburseInvoices[invoiceFile] = target
                    } else if (entry.name in WishBackup.names) planDocuments[entry.name]=target.readText(Charsets.UTF_8)
                    else if (match == null) manifest = JSONObject(target.readText(Charsets.UTF_8))
                    else {
                        val hash = match.groupValues[1]
                        require(size > 0 && hex(digest.digest()) == hash) { "账单图片已损坏" }
                        validateImage(target)
                        files[hash] = target
                    }
                }
            }
            archive.delete()
            val root = requireNotNull(manifest) { "备份缺少账本清单" }
            val version=root.getInt("version")
            require(root.get("format") == "simple-ledger-archive" && version in 1..2) { "备份格式或版本不支持" }
            val plans=if (version==2) {
                require(root.getInt("schema_version")==2 && root.getBoolean("includes_wishes") &&
                    root.getBoolean("includes_payment_plans") && WishBackup.validPlanDocumentNames(planDocuments.keys)) { "备份计划文件不完整" }
                WishBackup.decode(planDocuments).also { require(WishBackup.photoKeys(it)==photos.keys) { "备份留念照不完整" } }
            } else {
                require(planDocuments.isEmpty() && photos.isEmpty() && coolingPhotos.isEmpty()) { "备份版本与内容不一致" }
                emptyList()
            }
            val ledger = root.getJSONObject("ledger")
            // ZIP metadata must not smuggle a second, unbounded Base64 image representation.
            val historyAssets = linkedMapOf<String, Map<Int, String>>()
            val histories = ledger.optJSONObject("histories") ?: JSONObject()
            for (uid in histories.keys()) {
                val entries = histories.getJSONArray(uid)
                val references = linkedMapOf<Int, String>()
                for (i in 0 until entries.length()) {
                    val e = entries.getJSONObject(i)
                    require(e.isNull("image")) { "备份截图格式无效" }
                    if (!e.isNull("asset")) references[e.getInt("sequence")] = checkedReference(e.get("asset"), files)
                }
                historyAssets[uid] = references
            }
            val backup = LedgerBackup.decodeMetadata(ledger)
            for (record in backup.records) backup.histories[record.uid]?.let { LedgerBackup.validateHistory(record, it) }
            val uids = backup.records.map { it.uid }.toSet()
            val iconAssets = linkedMapOf<String, String>()
            val icons = root.getJSONObject("merchantIcons")
            require(icons.length() <= uids.size) { "商户图标数量无效" }
            for (uid in icons.keys()) {
                require(uid in uids) { "商户图标没有关联账单" }
                iconAssets[uid] = checkedReference(icons.get(uid), files)
            }
            val references = historyAssets.values.flatMap { it.values }.toSet() + iconAssets.values
            require(references == files.keys) { "备份包含未关联的图片" }
            val personalFinance = root.optJSONObject("personalFinance")
            val referencedCoolingKeys = linkedSetOf<String>()
            personalFinance?.optJSONArray("coolingItems")?.let { arr ->
                for (i in 0 until arr.length()) {
                    val key = arr.optJSONObject(i)?.optString("photoKey", "")?.trim().orEmpty()
                    if (key.isNotEmpty()) {
                        require(CoolingPhotos.keyPattern.matches(key)) { "备份冷静池图片标识无效" }
                        referencedCoolingKeys.add(key)
                    }
                }
            }
            require(referencedCoolingKeys == coolingPhotos.keys) { "备份冷静池商品图不完整" }
            val referencedInvoiceKeys = backup.records.mapNotNull { it.reimburseInvoiceKey?.trim()?.takeIf(String::isNotEmpty) }.toSet()
            require(referencedInvoiceKeys == reimburseInvoices.keys) { "备份电子发票不完整" }
            return PreparedBackup(backup, directory, files, historyAssets, iconAssets, plans, photos, coolingPhotos, reimburseInvoices, personalFinance)
        } catch (error: Throwable) {
            directory.listFiles()?.forEach { it.delete() }
            directory.delete()
            throw error
        }
    }

    /** Repeated imports are idempotent. Existing edits, evidence and capture permissions survive. */
    fun restore(
        store: LedgerStore,
        prepared: PreparedBackup,
        photo: (String, ByteArray) -> Unit = { _, _ -> error("无法恢复留念照") },
        coolingPhoto: (String, ByteArray) -> Unit = { _, _ -> },
        reimburseInvoice: (String, ByteArray) -> Unit = { _, _ -> },
    ): Int = synchronized(store) {
        prepared.ensureOpen()
        if (prepared.legacy) return@synchronized LedgerBackup.restore(store, prepared.backup)
        LedgerBackup.restore(store, prepared.backup, restorePlans={
            if (prepared.plans.isNotEmpty()) WishBackup.merge(store.writableDatabase,prepared.plans)
            prepared.personalFinance?.let { PersonalFinanceStore.mergeBackupJson(store.writableDatabase, it) }
            prepared.photos.forEach { (key,file) -> photo(key,file.readBytes()) }
            prepared.coolingPhotos.forEach { (key, file) -> coolingPhoto(key, file.readBytes()) }
            prepared.reimburseInvoices.forEach { (key, file) -> reimburseInvoice(key, file.readBytes()) }
        }) { record ->
            prepared.backup.histories[record.uid]?.let { entries ->
                store.restoreHistory(record.id, entries) { restored ->
                    prepared.historyAssets[record.uid]?.get(restored.entry.sequence)?.let { hash ->
                        attachmentBytes(prepared, hash)
                    }
                }
            }
            prepared.iconAssets[record.uid]?.let { store.restoreMerchantIcon(record.id, attachmentBytes(prepared, it)) }
        }
    }

    private fun attachmentBytes(prepared: PreparedBackup, assetHash: String): ByteArray {
        val file = prepared.files.getValue(assetHash)
        require(file.length() in 1..MAX_IMAGE_BYTES.toLong()) { "备份图片已损坏" }
        return file.readBytes().also { require(hash(it) == assetHash) { "备份图片已损坏" } }
    }

    private fun checkedReference(value: Any, files: Map<String, File>): String {
        val hash = value as? String ?: error("图片引用格式错误")
        require(hashPattern.matches(hash) && hash in files) { "备份缺少关联图片" }
        return hash
    }

    private fun validateImage(file: File) {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, options)
        require(options.outWidth > 0 && options.outHeight > 0 && options.outWidth.toLong() * options.outHeight <= 50_000_000L) { "账单图片无法读取" }
        var sample = 1
        while (options.outWidth / sample > 1024 || options.outHeight / sample > 1024) sample *= 2
        val decoded = BitmapFactory.decodeFile(file.absolutePath, BitmapFactory.Options().apply { inSampleSize = sample })
        requireNotNull(decoded) { "账单图片无法读取" }.recycle()
    }

    private fun hash(bytes: ByteArray) = hex(MessageDigest.getInstance("SHA-256").digest(bytes))
    private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
}
