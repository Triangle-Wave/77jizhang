package net.ankio.ledger.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.provider.OpenableColumns
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import kotlin.math.roundToInt

/** Stores electronic invoice attachments (PDF or compressed JPEG) scoped by database book name. */
internal class ReimbursementInvoices(private val context: Context) {
    data class PickedInvoice(
        val key: String,
        val displayName: String,
        val isPdf: Boolean,
        val sizeBytes: Int,
    )

    companion object {
        const val MAX_BYTES = 6 * 1024 * 1024
        val keyPattern = Regex("[a-f0-9]{64}\\.(?:pdf|jpg)")
        private val bookPattern = Regex("ledger(?:-cloud-[a-f0-9-]{36})?\\.db")

        fun isPdfKey(key: String): Boolean = key.endsWith(".pdf", ignoreCase = true)

        fun isPdfBytes(bytes: ByteArray): Boolean =
            bytes.size >= 5 &&
                bytes[0] == 0x25.toByte() &&
                bytes[1] == 0x50.toByte() &&
                bytes[2] == 0x44.toByte() &&
                bytes[3] == 0x46.toByte() &&
                bytes[4] == 0x2D.toByte()

        fun isJpegBytes(bytes: ByteArray): Boolean =
            bytes.size >= 4 &&
                bytes[0] == 0xFF.toByte() &&
                bytes[1] == 0xD8.toByte()

        fun sha256Hex(bytes: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

        fun keyFor(bytes: ByteArray, isPdf: Boolean): String =
            "${sha256Hex(bytes)}.${if (isPdf) "pdf" else "jpg"}"

        internal fun cleanDisplayName(raw: String?, fallback: String): String {
            val cleaned = (raw ?: "")
                .replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001F]+"), " ")
                .replace(Regex("\\s+"), " ")
                .trim()
                .take(60)
            return cleaned.ifEmpty { fallback }
        }
    }

    fun read(book: String, key: String): ByteArray? = file(book, key).takeIf(File::isFile)?.readBytes()

    fun exists(book: String, key: String): Boolean = file(book, key).isFile

    fun put(book: String, key: String, bytes: ByteArray) {
        require(keyPattern.matches(key) && bytes.size in 4..MAX_BYTES) { "电子发票文件大小或标识无效" }
        val expectPdf = isPdfKey(key)
        if (expectPdf) {
            require(isPdfBytes(bytes) && keyFor(bytes, isPdf = true) == key) { "PDF 电子发票校验失败" }
        } else {
            require(isJpegBytes(bytes) && keyFor(bytes, isPdf = false) == key) { "发票图片校验失败" }
        }
        val target = file(book, key)
        if (target.isFile) return
        val dir = requireNotNull(target.parentFile)
        dir.mkdirs()
        val temp = File.createTempFile("inv-", if (expectPdf) ".pdf" else ".jpg", dir)
        try {
            temp.writeBytes(bytes)
            check(temp.renameTo(target) || target.isFile) { "电子发票保存失败" }
        } finally {
            temp.delete()
        }
    }

    fun deleteIfPresent(book: String, key: String) {
        if (!keyPattern.matches(key) || !bookPattern.matches(book)) return
        runCatching { file(book, key).takeIf(File::isFile)?.delete() }
    }

    fun pickAndStore(book: String, uri: Uri): PickedInvoice {
        val resolver = context.contentResolver
        val rawName = runCatching {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        }.getOrNull()
        val mime = resolver.getType(uri).orEmpty().lowercase()
        val looksLikePdf = mime == "application/pdf" || (rawName?.endsWith(".pdf", ignoreCase = true) == true)

        val head = ByteArray(8)
        val headCount = resolver.openInputStream(uri)?.use { it.read(head) } ?: -1
        require(headCount >= 4) { "无法读取所选发票文件" }
        val actualPdf = isPdfBytes(head)

        if (actualPdf || looksLikePdf) {
            require(actualPdf) { "所选 PDF 文件已损坏或不是标准 PDF 发票" }
            val pdfBytes = resolver.openInputStream(uri)?.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(8192)
                var total = 0
                while (true) {
                    val n = input.read(buf)
                    if (n == -1) break
                    total += n
                    require(total <= MAX_BYTES) { "电子发票 PDF 不能超过 6 MB" }
                    out.write(buf, 0, n)
                }
                out.toByteArray()
            } ?: throw IllegalArgumentException("无法读取 PDF 发票")
            val key = keyFor(pdfBytes, isPdf = true)
            put(book, key, pdfBytes)
            return PickedInvoice(
                key = key,
                displayName = cleanDisplayName(rawName, "电子发票.pdf"),
                isPdf = true,
                sizeBytes = pdfBytes.size,
            )
        }

        val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val ratio = (2000.0 / maxOf(info.size.width, info.size.height)).coerceAtMost(1.0)
            val w = (info.size.width * ratio).roundToInt().coerceAtLeast(1)
            val h = (info.size.height * ratio).roundToInt().coerceAtLeast(1)
            decoder.setTargetSize(w, h)
        }
        val jpegBytes = try {
            ByteArrayOutputStream().use { out ->
                check(bitmap.compress(Bitmap.CompressFormat.JPEG, 88, out)) { "发票图片处理失败" }
                out.toByteArray()
            }
        } finally {
            bitmap.recycle()
        }
        val key = keyFor(jpegBytes, isPdf = false)
        put(book, key, jpegBytes)
        return PickedInvoice(
            key = key,
            displayName = cleanDisplayName(rawName, "电子发票.jpg"),
            isPdf = false,
            sizeBytes = jpegBytes.size,
        )
    }

    fun prepareShareFile(book: String, key: String, preferredName: String): File? {
        val bytes = read(book, key) ?: return null
        val isPdf = isPdfKey(key)
        val ext = if (isPdf) "pdf" else "jpg"
        val base = cleanDisplayName(preferredName, "电子发票")
            .removeSuffix(".pdf").removeSuffix(".PDF")
            .removeSuffix(".jpg").removeSuffix(".JPG")
            .removeSuffix(".jpeg").removeSuffix(".JPEG")
            .removeSuffix(".png").removeSuffix(".PNG")
            .replace(Regex("[\\\\/:*?\"<>|\\s]+"), "_")
            .trim('_')
            .take(40)
            .ifEmpty { "电子发票" }
        val dir = File(context.cacheDir, "share_cards").apply { mkdirs() }
        val cutoff = System.currentTimeMillis() - 86_400_000L
        dir.listFiles()?.forEach { f -> if (f.isFile && f.lastModified() < cutoff) f.delete() }
        val out = File(dir, "${base}_${key.take(8)}.$ext")
        out.writeBytes(bytes)
        return out
    }

    private fun file(book: String, key: String): File {
        require(keyPattern.matches(key) && bookPattern.matches(book)) { "电子发票标识无效" }
        return File(File(context.filesDir, "reimburse-invoices/$book"), key)
    }
}
