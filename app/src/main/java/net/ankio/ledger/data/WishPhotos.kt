package net.ankio.ledger.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import kotlin.math.roundToInt

internal class WishPhotos(private val context: Context) {
    companion object {
        const val MAX_BYTES = 6 * 1024 * 1024
        val keyPattern = Regex("[a-f0-9]{64}\\.jpg")
        fun key(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) } + ".jpg"
    }

    fun exists(book: String, key: String): Boolean =
        keyPattern.matches(key) && runCatching { file(book, key).isFile }.getOrDefault(false)

    fun read(book: String, key: String): ByteArray? = file(book,key).takeIf(File::isFile)?.readBytes()

    fun put(book: String, key: String, bytes: ByteArray) {
        require(bytes.size in 4..MAX_BYTES && bytes[0]==0xff.toByte() && bytes[1]==0xd8.toByte() && key(bytes)==key) { "留念照校验失败" }
        val file = file(book,key)
        if (file.isFile) return
        val dir = requireNotNull(file.parentFile)
        dir.mkdirs()
        val temporary = File.createTempFile("upload-", ".jpg", dir)
        try {
            temporary.writeBytes(bytes)
            check(temporary.renameTo(file) || file.isFile) { "留念照保存失败" }
        } finally { temporary.delete() }
    }

    fun pick(book: String, uri: Uri): String {
        val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver,uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val ratio = (1600.0 / maxOf(info.size.width,info.size.height)).coerceAtMost(1.0)
            decoder.setTargetSize((info.size.width*ratio).roundToInt().coerceAtLeast(1),(info.size.height*ratio).roundToInt().coerceAtLeast(1))
        }
        val bytes = try {
            ByteArrayOutputStream().use { out ->
                check(bitmap.compress(Bitmap.CompressFormat.JPEG,85,out)) { "留念照处理失败" }
                out.toByteArray()
            }
        } finally { bitmap.recycle() }
        return key(bytes).also { put(book,it,bytes) }
    }

    private fun file(book: String, key: String): File {
        require(keyPattern.matches(key) && book.matches(Regex("ledger(?:-cloud-[a-f0-9-]{36})?\\.db"))) { "留念照标识无效" }
        return File(File(context.filesDir,"wish-photos/$book"),key)
    }
}
