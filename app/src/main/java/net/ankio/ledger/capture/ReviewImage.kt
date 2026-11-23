package net.ankio.ledger.capture

import android.graphics.ImageDecoder
import android.net.Uri
import java.security.MessageDigest
import net.ankio.ledger.LedgerApp

internal fun prepareReviewImage(app: LedgerApp, uri: Uri): ByteArray {
    val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(app.contentResolver, uri)) { decoder, info, _ ->
        val longest = maxOf(info.size.width, info.size.height)
        if (longest > 1800) decoder.setTargetSize(maxOf(1, info.size.width * 1800 / longest), maxOf(1, info.size.height * 1800 / longest))
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
    }
    return try { app.recognizer.prepareScreenshot(bitmap) } finally { bitmap.recycle() }
}

internal fun reviewImageFingerprint(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
