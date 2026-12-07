package net.ankio.ledger.data

import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.RecordState
import java.io.OutputStream
import java.io.OutputStreamWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Exports reimbursable expense bills with a summary CSV and cleanly named payment screenshots & invoices in one ZIP. */
object ReimbursementPackExporter {
    data class InvoiceAttachment(
        val bytes: ByteArray,
        val fileNameHint: String = "",
    )

    data class Result(
        val recordCount: Int,
        val totalAmountCents: Long,
        val screenshotCount: Int,
        val invoiceCount: Int = 0,
    )

    private val header = listOf(
        "序号",
        "交易日期",
        "交易时间",
        "商户",
        "分类",
        "所属账本",
        "实付金额(元)",
        "原付款金额(元)",
        "已退款金额(元)",
        "标签",
        "交易单号",
        "备注",
        "凭证文件",
    )

    fun write(
        records: List<LedgerRecord>,
        bookNames: Map<String, String> = emptyMap(),
        screenshotLoader: (Long) -> ByteArray?,
        output: OutputStream,
        invoiceLoader: (Long) -> InvoiceAttachment? = { null },
    ): Result {
        require(records.isNotEmpty()) { "请至少选择一笔待报销账单" }
        val sorted = records.sortedWith(compareBy<LedgerRecord> { it.bill.occurredAt }.thenBy { it.id })
        sorted.forEach { record ->
            require(
                record.state == RecordState.POSTED &&
                    record.bill.direction == Direction.EXPENSE &&
                    record.bill.amountCents != null &&
                    record.bill.amountCents in 0L..Money.MAX_CENTS,
            ) { "仅支持导出已入账的有效支出账单" }
        }

        val normalizedBooks = bookNames.entries.associate { (k, v) ->
            k.trim().lowercase(Locale.ROOT) to v.trim().ifEmpty { LedgerBook.DEFAULT_NAME }
        }
        val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT)
        val timeFormat = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT)
        val usedPaths = HashSet<String>()
        var totalCents = 0L
        var screenshotCount = 0
        var invoiceCount = 0
        val rows = ArrayList<List<String>>(sorted.size)

        ZipOutputStream(output).use { zip ->
            sorted.forEachIndexed { index, record ->
                val bill = record.bill
                val amountCents = bill.amountCents!!
                totalCents = Math.addExact(totalCents, amountCents)
                val occurredDate = Date(bill.occurredAt)
                val dayText = dateFormat.format(occurredDate)
                val fullTimeText = timeFormat.format(occurredDate)
                val merchant = bill.merchant.trim().ifEmpty { "未填写商户" }
                val bookLabel = record.bookUid?.trim()?.lowercase(Locale.ROOT)
                    ?.takeIf(String::isNotEmpty)
                    ?.let { normalizedBooks[it] }
                    ?: LedgerBook.DEFAULT_NAME

                val seqPrefix = if (sorted.size >= 100) {
                    String.format(Locale.ROOT, "%03d", index + 1)
                } else {
                    String.format(Locale.ROOT, "%02d", index + 1)
                }
                val safeMerchant = sanitizeFilePart(merchant)
                val yuanText = Money.format(amountCents)
                val voucherPaths = ArrayList<String>(2)

                val imageBytes = if (record.id > 0L) screenshotLoader(record.id) else null
                if (imageBytes != null && imageBytes.isNotEmpty()) {
                    val ext = detectImageExtension(imageBytes)
                    var candidate = "凭证截图/${seqPrefix}_${dayText}_${safeMerchant}_${yuanText}元.$ext"
                    if (!usedPaths.add(candidate)) {
                        candidate = "凭证截图/${seqPrefix}_${dayText}_${safeMerchant}_${record.id}_${yuanText}元.$ext"
                        usedPaths.add(candidate)
                    }
                    zip.putNextEntry(ZipEntry(candidate))
                    zip.write(imageBytes)
                    zip.closeEntry()
                    voucherPaths.add(candidate)
                    screenshotCount++
                }

                val invoiceAtt = if (record.id > 0L) invoiceLoader(record.id) else null
                if (invoiceAtt != null && invoiceAtt.bytes.isNotEmpty()) {
                    val invExt = detectAttachmentExtension(invoiceAtt.bytes, invoiceAtt.fileNameHint)
                    var invCandidate = "电子发票/${seqPrefix}_${dayText}_${safeMerchant}_${yuanText}元_发票.$invExt"
                    if (!usedPaths.add(invCandidate)) {
                        invCandidate = "电子发票/${seqPrefix}_${dayText}_${safeMerchant}_${record.id}_${yuanText}元_发票.$invExt"
                        usedPaths.add(invCandidate)
                    }
                    zip.putNextEntry(ZipEntry(invCandidate))
                    zip.write(invoiceAtt.bytes)
                    zip.closeEntry()
                    voucherPaths.add(invCandidate)
                    invoiceCount++
                }

                val voucherPath = if (voucherPaths.isEmpty()) "无截图" else voucherPaths.joinToString("；")

                val refund = bill.refund
                val tagsText = BillTags.extract(record.note).joinToString(";")
                rows.add(
                    listOf(
                        (index + 1).toString(),
                        dayText,
                        fullTimeText,
                        merchant,
                        bill.category,
                        bookLabel,
                        Money.format(amountCents),
                        refund?.let { Money.format(it.originalAmountCents) }.orEmpty(),
                        refund?.let { Money.format(it.refundedCents) }.orEmpty(),
                        tagsText,
                        bill.transactionId.orEmpty(),
                        record.note,
                        voucherPath,
                    ),
                )
            }

            zip.putNextEntry(ZipEntry("报销明细汇总表.csv"))
            val csvBuilder = StringBuilder()
            csvBuilder.append('\uFEFF')
            csvBuilder.append(formatCsvRow(header))
            rows.forEach { cells ->
                csvBuilder.append(formatCsvRow(cells, identifierIndices = setOf(10)))
            }
            val summaryDesc = if (invoiceCount > 0) {
                "共 ${sorted.size} 笔（含凭证截图 $screenshotCount 张、电子发票 $invoiceCount 份）"
            } else {
                "共 ${sorted.size} 笔（含凭证截图 $screenshotCount 张）"
            }
            csvBuilder.append(
                formatCsvRow(
                    listOf(
                        "合计",
                        "",
                        "",
                        "",
                        "",
                        "",
                        Money.format(totalCents),
                        "",
                        "",
                        "",
                        "",
                        summaryDesc,
                        "",
                    ),
                ),
            )
            val writer = OutputStreamWriter(zip, Charsets.UTF_8)
            writer.write(csvBuilder.toString())
            writer.flush()
            zip.closeEntry()
        }

        return Result(
            recordCount = sorted.size,
            totalAmountCents = totalCents,
            screenshotCount = screenshotCount,
            invoiceCount = invoiceCount,
        )
    }

    internal fun detectAttachmentExtension(bytes: ByteArray, fileNameHint: String = ""): String = when {
        bytes.size >= 5 &&
            bytes[0] == 0x25.toByte() &&
            bytes[1] == 0x50.toByte() &&
            bytes[2] == 0x44.toByte() &&
            bytes[3] == 0x46.toByte() &&
            bytes[4] == 0x2D.toByte() -> "pdf"
        else -> detectImageExtension(bytes)
    }

    internal fun detectImageExtension(bytes: ByteArray): String = when {
        bytes.size >= 8 &&
            bytes[0] == 0x89.toByte() &&
            bytes[1] == 0x50.toByte() &&
            bytes[2] == 0x4E.toByte() &&
            bytes[3] == 0x47.toByte() -> "png"
        bytes.size >= 3 &&
            bytes[0] == 0xFF.toByte() &&
            bytes[1] == 0xD8.toByte() &&
            bytes[2] == 0xFF.toByte() -> "jpg"
        bytes.size >= 12 &&
            bytes[0] == 'R'.code.toByte() &&
            bytes[1] == 'I'.code.toByte() &&
            bytes[2] == 'F'.code.toByte() &&
            bytes[3] == 'F'.code.toByte() &&
            bytes[8] == 'W'.code.toByte() &&
            bytes[9] == 'E'.code.toByte() &&
            bytes[10] == 'B'.code.toByte() &&
            bytes[11] == 'P'.code.toByte() -> "webp"
        else -> "jpg"
    }

    internal fun sanitizeFilePart(raw: String): String {
        val cleaned = raw
            .replace(Regex("[\\\\/:*?\"<>|\\s\\u0000-\\u001F]+"), "_")
            .replace(Regex("_+"), "_")
            .trim('.', '_')
            .take(24)
            .trim('.', '_')
        return cleaned.ifEmpty { "未命名商户" }
    }

    private fun formatCsvRow(cells: List<String>, identifierIndices: Set<Int> = emptySet()): String =
        cells.mapIndexed { index, value ->
            val escaped = if (index in identifierIndices && value.length >= 15 && value.all(Char::isDigit)) {
                "'$value"
            } else {
                safeText(value)
            }
            "\"${escaped.replace("\"", "\"\"")}\""
        }.joinToString(",") + "\r\n"

    private fun safeText(value: String): String =
        if (value.startsWith("'") || value.trimStart().firstOrNull() in listOf('=', '+', '-', '@') ||
            value.startsWith('\t') || value.startsWith('\r') || value.startsWith('\n')
        ) {
            "'$value"
        } else {
            value
        }
}
