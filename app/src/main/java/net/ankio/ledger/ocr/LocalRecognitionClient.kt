package net.ankio.ledger.ocr

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import net.ankio.ledger.ocr.RecognitionException
import net.ankio.ledger.ocr.MerchantIconCropper
import net.ankio.ledger.ocr.MerchantIconRegion
import net.ankio.ledger.ocr.RecognitionResult
import net.ankio.ledger.core.LocalOcrBillParser
import net.ankio.ledger.core.LocalOcrLine
import net.ankio.ledger.core.ReceiptLineItemParser
import net.ankio.ledger.core.ReceiptPageLines
import java.nio.ByteBuffer
import kotlin.math.roundToInt

/** Bundled recognition of the exact stored screenshot. This client has no network dependency. */
class LocalRecognitionClient(context: android.content.Context) {
    private val context = context.applicationContext
    suspend fun recognizePrepared(
        submitted: ByteArray,
        receivedAt: Long = System.currentTimeMillis(),
        onPrepared: (ByteArray) -> Unit = {},
        stillAllowed: () -> Boolean = { true },
        livePaymentAt: Long? = null,
        expenseOnly: Boolean = false,
        origin: String = "",
    ): RecognitionResult = readPrepared(submitted, onPrepared, stillAllowed) { bitmap, ocr, checkAllowed ->
        val allowIncome = (context as? net.ankio.ledger.LedgerApp)?.channels?.incomeAutoCaptureEnabled() != false
        val bill = LocalOcrBillParser.parse(ocr.textLines(), ocr.width, ocr.height, receivedAt, livePaymentAt, expenseOnly, origin, allowLiveIncome = allowIncome)
        net.ankio.ledger.core.TransactionRejection.reason(ocr.rawText)?.let { reason ->
            return@readPrepared RecognitionResult(ocr.rawText.take(16_384), null, screenshot = submitted, skipReason = reason)
        }
        if (bill == null) return@readPrepared RecognitionResult(ocr.rawText.take(16_384), null, screenshot = submitted)
        checkAllowed()
        val icon = LocalIconLocator.locate(bitmap, ocr, bill.merchant)
        // A plausible image near unrelated text must not become this merchant's shared icon.
        val selected = icon.selected?.takeIf { LocalIconLocator.merchantAnchorMatches(it.anchor, bill.merchant) }
        val box = selected?.box
        val region = box?.let { MerchantIconRegion(it.left * 1000.0 / bitmap.width, it.top * 1000.0 / bitmap.height,
            it.right * 1000.0 / bitmap.width, it.bottom * 1000.0 / bitmap.height) }
        val crop = region?.let { MerchantIconCropper.evaluate(bitmap, it, verifiedBox = true) }
        checkAllowed()
        RecognitionResult(ocr.rawText.take(16_384), bill, submitted, region, crop?.bytes,
            if (crop?.bytes != null) "saved" else if (crop != null) "crop_rejected" else "not_located",
            "method=local_geometry_and_ocr_v1; reason=${if (icon.selected != null && selected == null) "merchant_anchor_mismatch" else icon.reason}; ${crop?.details.orEmpty()}")
    }

    internal suspend fun recognizeText(submitted: ByteArray, stillAllowed: () -> Boolean): List<LocalOcrLine> =
        readPrepared(submitted, {}, stillAllowed) { _, ocr, _ -> ocr.textLines() }

    /**
     * Width-preserving tiled OCR for long receipts and multi-screenshot order pages.
     * Reuses [LocalInferenceGate.shared] and one transient [LocalOcr] session for the batch,
     * immediately recycling each tile/page bitmap and releasing the engine afterwards.
     */
    internal suspend fun recognizeReceiptBytes(
        pages: List<ByteArray>,
        stillAllowed: () -> Boolean,
    ): List<ReceiptPageLines> {
        if (pages.isEmpty() || pages.size > MAX_RECEIPT_PAGES) {
            throw RecognitionException("每次最多识别 $MAX_RECEIPT_PAGES 张小票或订单截图")
        }
        return recognizeReceiptSources(
            sources = pages.map { bytes ->
                if (bytes.isEmpty() || bytes.size > 12 * 1024 * 1024) {
                    throw RecognitionException("图片过大或已失效，请重新选择")
                }
                ImageDecoder.createSource(ByteBuffer.wrap(bytes))
            },
            stillAllowed = stillAllowed,
        )
    }

    internal suspend fun recognizeReceiptUris(
        uris: List<Uri>,
        stillAllowed: () -> Boolean,
    ): List<ReceiptPageLines> {
        if (uris.isEmpty() || uris.size > MAX_RECEIPT_PAGES) {
            throw RecognitionException("每次最多识别 $MAX_RECEIPT_PAGES 张小票或订单截图")
        }
        return recognizeReceiptSources(
            sources = uris.map { uri -> ImageDecoder.createSource(context.contentResolver, uri) },
            stillAllowed = stillAllowed,
        )
    }

    private suspend fun recognizeReceiptSources(
        sources: List<ImageDecoder.Source>,
        stillAllowed: () -> Boolean,
    ): List<ReceiptPageLines> = withContext(Dispatchers.IO) {
        val taskContext = currentCoroutineContext()
        fun checkAllowed() {
            taskContext.ensureActive()
            if (!stillAllowed()) throw CancellationException("识别已停止")
        }
        checkAllowed()
        LocalInferenceGate.shared.run {
            checkAllowed()
            LocalOcr(context).use { ocrEngine ->
                sources.map { source ->
                    checkAllowed()
                    val pageBitmap = runCatching {
                        ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                            val origW = info.size.width
                            val origH = info.size.height
                            if (origW < 1 || origH < 1) {
                                throw RecognitionException("图片尺寸无效，请重新选择")
                            }
                            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                            var targetW = minOf(origW, MAX_RECEIPT_WIDTH)
                            var scale = targetW.toDouble() / origW.toDouble()
                            var targetH = (origH * scale).roundToInt().coerceAtLeast(1)
                            if (targetH > MAX_RECEIPT_HEIGHT) {
                                scale = MAX_RECEIPT_HEIGHT.toDouble() / origH.toDouble()
                                targetW = (origW * scale).roundToInt().coerceAtLeast(1)
                                targetH = MAX_RECEIPT_HEIGHT
                            }
                            if (targetW != origW || targetH != origH) {
                                decoder.setTargetSize(targetW, targetH)
                            }
                        }
                    }.getOrElse { error ->
                        if (error is RecognitionException) throw error
                        throw RecognitionException("图片无法读取，请换一张清晰小票或截图重试")
                    }
                    try {
                        val windows = ReceiptLineItemParser.computeTileWindows(pageBitmap.height)
                        val lines = if (windows.size == 1) {
                            checkAllowed()
                            ocrEngine.recognize(pageBitmap).textLines()
                        } else {
                            val rawTiled = ArrayList<LocalOcrLine>()
                            for (win in windows) {
                                checkAllowed()
                                val tileH = (win.bottom - win.top).coerceAtLeast(1)
                                val tile = Bitmap.createBitmap(pageBitmap, 0, win.top, pageBitmap.width, tileH)
                                val tileResult = try {
                                    ocrEngine.recognize(tile)
                                } finally {
                                    tile.recycle()
                                }
                                for (line in tileResult.lines) {
                                    val b = line.box
                                    if (b != null) {
                                        rawTiled.add(
                                            LocalOcrLine(
                                                text = line.text,
                                                left = b.left,
                                                top = b.top + win.top,
                                                right = b.right,
                                                bottom = b.bottom + win.top,
                                            ),
                                        )
                                    } else {
                                        rawTiled.add(LocalOcrLine(line.text, 0, win.top, 0, win.top))
                                    }
                                }
                            }
                            ReceiptLineItemParser.deduplicateTiledLines(rawTiled)
                        }
                        ReceiptPageLines(lines, pageBitmap.width, pageBitmap.height)
                    } finally {
                        pageBitmap.recycle()
                    }
                }
            }
        }
    }

    private companion object {
        const val MAX_RECEIPT_PAGES = 4
        const val MAX_RECEIPT_WIDTH = 1440
        const val MAX_RECEIPT_HEIGHT = 9600
    }

    private fun LocalOcrResult.textLines(): List<LocalOcrLine> = lines.map { line ->
        val box = line.box
        LocalOcrLine(line.text, box?.left ?: 0, box?.top ?: 0, box?.right ?: 0, box?.bottom ?: 0)
    }

    private suspend fun <T> readPrepared(
        submitted: ByteArray,
        onPrepared: (ByteArray) -> Unit,
        stillAllowed: () -> Boolean,
        read: (Bitmap, LocalOcrResult, () -> Unit) -> T,
    ): T = withContext(Dispatchers.IO) {
        val taskContext=currentCoroutineContext()
        fun checkAllowed() {
            taskContext.ensureActive()
            if (!stillAllowed()) throw CancellationException("识别已停止")
        }
        checkAllowed()
        if (submitted.isEmpty() || submitted.size > 5 * 1024 * 1024) throw RecognitionException("图片过大或已失效，请重新截图")
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(submitted, 0, submitted.size, bounds)
        if (bounds.outWidth !in 1..1800 || bounds.outHeight !in 1..1800) throw RecognitionException("图片尺寸无效，请重新截图")
        onPrepared(submitted)
        checkAllowed()
        // Waiting requests retain compressed bytes only, not decoded full-size bitmaps.
        LocalInferenceGate.shared.run {
            checkAllowed()
            val bitmap = BitmapFactory.decodeByteArray(submitted, 0, submitted.size)
                ?: throw RecognitionException("图片无法读取，请重新截图")
            try {
                // A cancelled task never reaches persistence; the backend owns resources until inference ends.
                val ocr = LocalOcr(context).use { it.recognize(bitmap) }
                checkAllowed()
                read(bitmap, ocr, ::checkAllowed)
            } finally {
                bitmap.recycle()
            }
        }
    }

}
