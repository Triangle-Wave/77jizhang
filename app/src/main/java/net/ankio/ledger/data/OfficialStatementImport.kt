package net.ankio.ledger.data

import net.ankio.ledger.core.*
import org.xml.sax.Attributes
import org.xml.sax.InputSource
import org.xml.sax.helpers.DefaultHandler
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.StringReader
import java.math.BigDecimal
import java.math.RoundingMode
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction
import java.text.ParsePosition
import java.text.SimpleDateFormat
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.ResolverStyle
import java.util.Locale
import java.util.UUID
import java.util.zip.ZipException
import java.util.zip.ZipInputStream
import javax.xml.XMLConstants
import javax.xml.parsers.SAXParserFactory

/** Parses official WeChat Pay (.xlsx/.csv) and Alipay (.csv) exports without third-party dependencies. */
internal object OfficialStatementImport {
    private const val MAX_ZIP_ENTRIES = 128
    private const val MAX_UNCOMPRESSED_XML_BYTES = 32 * 1024 * 1024
    private const val MAX_DATA_ROWS = 50_000
    private const val MAX_HEADER_SCAN_ROWS = 40

    private val wechatRequired = setOf(
        "交易时间", "交易类型", "交易对方", "商品", "收/支",
        "当前状态", "交易单号", "商户单号", "备注",
    )
    private val alipayRequired = setOf(
        "交易时间", "交易分类", "交易对方", "商品说明", "收/支",
        "金额", "交易状态", "交易订单号", "商家订单号", "备注",
    )
    private val wechatNeutralTypes = setOf(
        "零钱提现", "零钱充值", "零钱通转出", "零钱通转入", "信用卡还款", "购买理财通",
    )
    private val wechatFullRefundStatuses = setOf(
        "已全额退款", "对方已退还", "已退还",
    )
    private val wechatSkippedStatuses = setOf(
        "交易关闭", "未付款", "支付失败", "解冻",
    )
    private val alipayFullRefundStatuses = setOf(
        "已全额退款",
    )
    private val alipaySkippedStatuses = setOf(
        "交易关闭", "未付款", "等待付款", "解冻成功", "冻结成功",
    )
    private val wechatPartialRefundRegex = Regex("已退款\\s*[（(][¥￥]?\\s*([0-9,]+(?:\\.[0-9]{1,2})?)[)）]")
    private val datePatterns = listOf(
        "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm",
        "yyyy/MM/dd HH:mm:ss", "yyyy/MM/dd HH:mm",
    )
    private val flexibleStrictDateFormatters = listOf(
        "uuuu-M-d H:m:s", "uuuu-M-d H:m",
        "uuuu/M/d H:m:s", "uuuu/M/d H:m",
    ).map { DateTimeFormatter.ofPattern(it, Locale.ROOT).withResolverStyle(ResolverStyle.STRICT) }
    private val excelSerialFallbackRegex = Regex("[0-9]{5}(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")

    data class OfficialActiveItem(
        val record: LedgerRecord,
        val originalCents: Long,
        val refundedCents: Long,
        val netCents: Long,
        val txId: String?,
        val merchantOrderId: String?,
        val product: String,
    )

    data class OfficialFullRefundItem(
        val provider: String,
        val originalCents: Long,
        val merchant: String,
        val product: String,
        val occurredAt: Long,
        val txId: String?,
        val merchantOrderId: String?,
    )

    data class OfficialOrphanRefundItem(
        val provider: String,
        val matchKeys: List<String>,
        val refundCents: Long,
        val occurredAt: Long,
        val merchant: String,
        val product: String,
        val refundTxId: String?,
    )

    data class StatementBundle(
        val provider: String,
        val format: String,
        val activeItems: List<OfficialActiveItem>,
        val fullRefundItems: List<OfficialFullRefundItem>,
        val orphanRefundItems: List<OfficialOrphanRefundItem>,
        val errors: List<LedgerCsvImport.RowError>,
        val totalRows: Int,
        val skippedNeutral: Int,
        val minOccurredAt: Long?,
        val maxOccurredAt: Long?,
    ) {
        fun toDocument(): LedgerCsvImport.Document = LedgerCsvImport.Document(
            format = format,
            records = activeItems.map { it.record },
            errors = errors,
            totalRows = totalRows,
            skippedNeutral = skippedNeutral,
        )

        companion object {
            fun fromDocument(document: LedgerCsvImport.Document, provider: String = "import"): StatementBundle {
                val active = document.records.mapNotNull { rec ->
                    val net = rec.bill.amountCents ?: return@mapNotNull null
                    val orig = rec.bill.refund?.originalAmountCents ?: net
                    val ref = rec.bill.refund?.refundedCents ?: 0L
                    OfficialActiveItem(
                        record = rec,
                        originalCents = orig,
                        refundedCents = ref,
                        netCents = net,
                        txId = rec.bill.transactionId,
                        merchantOrderId = null,
                        product = "",
                    )
                }
                val times = active.map { it.record.bill.occurredAt }.filter { it > 0L }
                return StatementBundle(
                    provider = provider,
                    format = document.format,
                    activeItems = active,
                    fullRefundItems = emptyList(),
                    orphanRefundItems = emptyList(),
                    errors = document.errors,
                    totalRows = document.totalRows,
                    skippedNeutral = document.skippedNeutral,
                    minOccurredAt = times.minOrNull(),
                    maxOccurredAt = times.maxOrNull(),
                )
            }
        }
    }

    private data class DraftEntry(
        val rowNumber: Int,
        val direction: Direction,
        val originalCents: Long,
        var refundedCents: Long,
        val hasEmbeddedRefund: Boolean,
        val merchant: String,
        val product: String,
        val category: String,
        val occurredAt: Long,
        val txId: String?,
        val merchantOrderId: String?,
        val note: String,
        val uid: String,
    )

    private data class PendingRefund(
        val provider: String,
        val matchKeys: List<String>,
        val amountCents: Long,
        val occurredAt: Long,
        val merchant: String,
        val product: String,
        val refundTxId: String?,
    )

    fun isZipContainer(bytes: ByteArray): Boolean = bytes.size >= 4 &&
        bytes[0] == 0x50.toByte() && bytes[1] == 0x4B.toByte() &&
        ((bytes[2] == 0x03.toByte() && bytes[3] == 0x04.toByte()) ||
            (bytes[2] == 0x05.toByte() && bytes[3] == 0x06.toByte()))

    fun readXlsx(
        bytes: ByteArray,
        customCategories: List<CustomCategory>,
        merchantRules: Map<String, String> = emptyMap(),
    ): LedgerCsvImport.Document {
        if (bytes.size >= 8 && bytes[2] == 0x03.toByte() && bytes[3] == 0x04.toByte() &&
            (bytes[6].toInt() and 0x01) != 0) {
            throw IllegalArgumentException("不支持直接导入压缩包，请先解压出账单表格（.xlsx 或 .csv）后再导入")
        }
        val rows = extractXlsxRows(bytes)
        return parseOfficialRows(rows, customCategories, merchantRules)
            ?: CompetitorStatementImport.tryReadPresetRows(rows, customCategories, merchantRules)
            ?: throw IllegalArgumentException("请选择微信支付导出的 .xlsx 账单或支持的 CSV 文件")
    }

    fun decodeCsvText(bytes: ByteArray): String {
        fun decode(charset: Charset) = charset.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(bytes))
            .toString()
        return try {
            decode(Charsets.UTF_8)
        } catch (_: CharacterCodingException) {
            try {
                decode(Charset.forName("GB18030"))
            } catch (_: CharacterCodingException) {
                throw IllegalArgumentException("CSV 编码须为 UTF-8 或 GB18030")
            }
        }
    }

    fun tryReadCsvRows(
        rows: List<List<String>>,
        customCategories: List<CustomCategory>,
        merchantRules: Map<String, String> = emptyMap(),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): LedgerCsvImport.Document? = parseOfficialRows(rows, customCategories, merchantRules, zoneId)

    fun tryReadBundleFromXlsx(
        bytes: ByteArray,
        customCategories: List<CustomCategory>,
        merchantRules: Map<String, String> = emptyMap(),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): StatementBundle? {
        if (bytes.size >= 8 && bytes[2] == 0x03.toByte() && bytes[3] == 0x04.toByte() &&
            (bytes[6].toInt() and 0x01) != 0) {
            return null
        }
        val rows = extractXlsxRows(bytes)
        return parseStatementBundle(rows, customCategories, merchantRules, zoneId)
    }

    fun tryReadBundleFromCsvBytes(
        bytes: ByteArray,
        customCategories: List<CustomCategory>,
        merchantRules: Map<String, String> = emptyMap(),
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): StatementBundle? {
        val text = decodeCsvText(bytes).removePrefix("\uFEFF")
        val rows = runCatching { parseLooseOfficialCsv(text) }.getOrNull() ?: return null
        return parseStatementBundle(rows, customCategories, merchantRules, zoneId)
    }

    fun parseLooseOfficialCsv(text: String): List<List<String>> {
        val rows = mutableListOf<List<String>>()
        var row = mutableListOf<String>()
        val cell = StringBuilder()
        var quoted = false
        var closed = false
        var i = 0
        fun addCell() {
            require(row.size < 64) { "CSV 列数过多" }
            row.add(cell.toString())
            cell.setLength(0)
            closed = false
        }
        fun addRow() {
            addCell()
            if (row.any { it.isNotEmpty() }) rows.add(row)
            row = mutableListOf()
            require(rows.size <= MAX_DATA_ROWS + 60) { "最多导入 $MAX_DATA_ROWS 笔，请分批导入" }
        }
        while (i < text.length) {
            val c = text[i++]
            if (quoted) {
                if (c == '"') {
                    if (i < text.length && text[i] == '"') {
                        cell.append('"'); i++
                    } else {
                        quoted = false; closed = true
                    }
                } else {
                    cell.append(c)
                }
            } else when (c) {
                '"' -> {
                    require(cell.isBlank() && !closed) { "CSV 引号格式错误" }
                    cell.setLength(0)
                    quoted = true
                }
                ',' -> addCell()
                '\r' -> {
                    if (i < text.length && text[i] == '\n') i++
                    addRow()
                }
                '\n' -> addRow()
                else -> {
                    if (closed) {
                        require(c == ' ' || c == '\t') { "CSV 字段格式错误" }
                    } else {
                        require(c != '\u0000') { "CSV 字段格式错误" }
                        cell.append(c)
                    }
                }
            }
            require(cell.length <= 32_768) { "CSV 单元格过长" }
        }
        require(!quoted) { "CSV 引号未闭合，文件可能不完整" }
        if (cell.isNotEmpty() || row.isNotEmpty() || closed) addRow()
        return rows
    }

    internal fun extractXlsxRows(bytes: ByteArray): List<List<String>> {
        var sharedStringsXml: ByteArray? = null
        var stylesXml: ByteArray? = null
        var workbookXml: ByteArray? = null
        val worksheets = linkedMapOf<String, ByteArray>()
        var entryCount = 0
        var totalXmlBytes = 0
        val buffer = ByteArray(8192)
        try {
            ZipInputStream(ByteArrayInputStream(bytes)).use { zip ->
                while (true) {
                    val entry = zip.nextEntry ?: break
                    entryCount++
                    require(entryCount <= MAX_ZIP_ENTRIES) { "表格文件条目过多" }
                    if (!entry.isDirectory) {
                        val name = entry.name.replace('\\', '/').trimStart('/')
                        val wanted = name == "xl/sharedStrings.xml" ||
                            name == "xl/styles.xml" ||
                            name == "xl/workbook.xml" ||
                            (name.startsWith("xl/worksheets/") && name.endsWith(".xml"))
                        if (wanted) {
                            val out = ByteArrayOutputStream()
                            while (true) {
                                val count = zip.read(buffer)
                                if (count < 0) break
                                totalXmlBytes += count
                                require(totalXmlBytes <= MAX_UNCOMPRESSED_XML_BYTES) { "表格内容过大，请分批导入" }
                                out.write(buffer, 0, count)
                            }
                            when (name) {
                                "xl/sharedStrings.xml" -> sharedStringsXml = out.toByteArray()
                                "xl/styles.xml" -> stylesXml = out.toByteArray()
                                "xl/workbook.xml" -> workbookXml = out.toByteArray()
                                else -> worksheets[name] = out.toByteArray()
                            }
                        }
                    }
                    zip.closeEntry()
                }
            }
        } catch (error: IllegalArgumentException) {
            throw error
        } catch (_: ZipException) {
            throw IllegalArgumentException("不支持直接导入压缩包，请先解压出账单表格（.xlsx 或 .csv）后再导入")
        } catch (_: Exception) {
            throw IllegalArgumentException("不支持直接导入压缩包，请先解压出账单表格（.xlsx 或 .csv）后再导入")
        }
        if (worksheets.isEmpty()) {
            throw IllegalArgumentException("不支持直接导入压缩包，请先解压出账单表格（.xlsx 或 .csv）后再导入")
        }
        val targetSheet = worksheets["xl/worksheets/sheet1.xml"]
            ?: worksheets.entries.minByOrNull { it.key }?.value
            ?: throw IllegalArgumentException("表格中没有工作表数据")
        val sharedStrings = sharedStringsXml?.let(::parseSharedStrings) ?: emptyList()
        val date1904 = workbookXml?.let(::parseWorkbookDate1904) ?: false
        val dateStyleIndices = stylesXml?.let(::parseDateStyleIndices) ?: emptySet()
        return parseWorksheet(targetSheet, sharedStrings, dateStyleIndices, date1904)
    }

    private fun parseWorkbookDate1904(xmlBytes: ByteArray): Boolean = runCatching {
        var is1904 = false
        val handler = object : DefaultHandler() {
            override fun resolveEntity(publicId: String?, systemId: String?): InputSource =
                InputSource(StringReader(""))

            override fun startElement(uri: String?, localName: String?, qName: String, attributes: Attributes) {
                val name = localName?.takeIf { it.isNotEmpty() } ?: qName.substringAfter(':')
                if (name == "workbookPr") {
                    val raw = attributes.getValue("date1904")?.trim()?.lowercase(Locale.ROOT)
                    if (raw == "1" || raw == "true") is1904 = true
                }
            }
        }
        newSecureSaxParser().parse(ByteArrayInputStream(xmlBytes), handler)
        is1904
    }.getOrDefault(false)

    private fun parseDateStyleIndices(xmlBytes: ByteArray): Set<Int> = runCatching {
        val customFormats = mutableMapOf<Int, String>()
        val cellXfEntries = mutableListOf<Pair<Int, Boolean>>()
        val handler = object : DefaultHandler() {
            private var inCellXfs = false

            override fun resolveEntity(publicId: String?, systemId: String?): InputSource =
                InputSource(StringReader(""))

            override fun startElement(uri: String?, localName: String?, qName: String, attributes: Attributes) {
                val name = localName?.takeIf { it.isNotEmpty() } ?: qName.substringAfter(':')
                when (name) {
                    "numFmt" -> {
                        val id = attributes.getValue("numFmtId")?.trim()?.toIntOrNull()
                        val code = attributes.getValue("formatCode")
                        if (id != null && code != null) customFormats[id] = code
                    }
                    "cellXfs" -> inCellXfs = true
                    "xf" -> if (inCellXfs) {
                        val numFmtId = attributes.getValue("numFmtId")?.trim()?.toIntOrNull() ?: 0
                        val applyNum = attributes.getValue("applyNumberFormat")?.trim()?.lowercase(Locale.ROOT)
                        val enabled = applyNum != "0" && applyNum != "false"
                        cellXfEntries.add(numFmtId to enabled)
                    }
                }
            }

            override fun endElement(uri: String?, localName: String?, qName: String) {
                val name = localName?.takeIf { it.isNotEmpty() } ?: qName.substringAfter(':')
                if (name == "cellXfs") inCellXfs = false
            }
        }
        newSecureSaxParser().parse(ByteArrayInputStream(xmlBytes), handler)
        buildSet {
            cellXfEntries.forEachIndexed { idx, (numFmtId, enabled) ->
                if (enabled && isExcelDateFormat(numFmtId, customFormats[numFmtId])) {
                    add(idx)
                }
            }
        }
    }.getOrDefault(emptySet())

    private fun isExcelDateFormat(numFmtId: Int, formatCode: String?): Boolean {
        if (formatCode != null) {
            val cleaned = formatCode
                .replace(Regex("\\\\."), "")
                .replace(Regex("\"[^\"]*\""), "")
                .replace(Regex("\\[[^\\]]*\\]"), "")
                .replace(Regex("[_*]."), "")
                .lowercase(Locale.ROOT)
            return !cleaned.contains('#') && cleaned.any { it == 'y' || it == 'd' || it == 'h' || it == 's' }
        }
        return numFmtId in 14..22 || numFmtId in 27..36 || numFmtId in 45..47 || numFmtId in 50..58
    }

    internal fun formatExcelSerialDate(raw: String, date1904: Boolean = false): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val serial = trimmed.toBigDecimalOrNull() ?: return null
        if (serial < BigDecimal.ONE || serial > BigDecimal(110_000)) return null
        val epochSerial = when {
            date1904 -> BigDecimal(24_107)
            serial >= BigDecimal(61) -> BigDecimal(25_569)
            else -> BigDecimal(25_568)
        }
        val epochSeconds = runCatching {
            serial
                .subtract(epochSerial)
                .multiply(BigDecimal(86_400))
                .setScale(0, RoundingMode.HALF_UP)
                .longValueExact()
        }.getOrNull() ?: return null
        val ldt = runCatching { LocalDateTime.ofEpochSecond(epochSeconds, 0, ZoneOffset.UTC) }.getOrNull() ?: return null
        if (ldt.year !in 1900..2100) return null
        return String.format(
            Locale.ROOT,
            "%04d-%02d-%02d %02d:%02d:%02d",
            ldt.year,
            ldt.monthValue,
            ldt.dayOfMonth,
            ldt.hour,
            ldt.minute,
            ldt.second,
        )
    }

    private fun newSecureSaxParser() = SAXParserFactory.newInstance().apply {
        isNamespaceAware = true
        runCatching { setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true) }
        runCatching { setFeature("http://apache.org/xml/features/disallow-doctype-decl", true) }
        runCatching { setFeature("http://xml.org/sax/features/external-general-entities", false) }
        runCatching { setFeature("http://xml.org/sax/features/external-parameter-entities", false) }
        runCatching { setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false) }
        runCatching { isXIncludeAware = false }
    }.newSAXParser()

    private fun parseSharedStrings(xmlBytes: ByteArray): List<String> {
        val result = mutableListOf<String>()
        val handler = object : DefaultHandler() {
            private var inSi = false
            private var inRPh = false
            private var inT = false
            private val siText = StringBuilder()

            override fun resolveEntity(publicId: String?, systemId: String?): InputSource =
                InputSource(StringReader(""))

            override fun startElement(uri: String?, localName: String?, qName: String, attributes: Attributes) {
                val name = localName?.takeIf { it.isNotEmpty() } ?: qName.substringAfter(':')
                when (name) {
                    "si" -> { inSi = true; siText.setLength(0) }
                    "rPh" -> if (inSi) inRPh = true
                    "t" -> if (inSi && !inRPh) inT = true
                }
            }

            override fun characters(ch: CharArray, start: Int, length: Int) {
                if (inSi && !inRPh && inT) siText.append(ch, start, length)
            }

            override fun endElement(uri: String?, localName: String?, qName: String) {
                val name = localName?.takeIf { it.isNotEmpty() } ?: qName.substringAfter(':')
                when (name) {
                    "t" -> inT = false
                    "rPh" -> inRPh = false
                    "si" -> {
                        if (inSi) {
                            result.add(siText.toString())
                            inSi = false
                        }
                    }
                }
            }
        }
        newSecureSaxParser().parse(ByteArrayInputStream(xmlBytes), handler)
        return result
    }

    private fun parseWorksheet(
        xmlBytes: ByteArray,
        sharedStrings: List<String>,
        dateStyleIndices: Set<Int> = emptySet(),
        date1904: Boolean = false,
    ): List<List<String>> {
        val rows = mutableListOf<List<String>>()
        val handler = object : DefaultHandler() {
            private var currentRow: MutableList<String>? = null
            private var colCounter = 0
            private var currentCol = -1
            private var cellType = ""
            private var cellStyleIdx = -1
            private var inV = false
            private var inIs = false
            private var inT = false
            private val valueBuffer = StringBuilder()

            override fun resolveEntity(publicId: String?, systemId: String?): InputSource =
                InputSource(StringReader(""))

            override fun startElement(uri: String?, localName: String?, qName: String, attributes: Attributes) {
                val name = localName?.takeIf { it.isNotEmpty() } ?: qName.substringAfter(':')
                when (name) {
                    "row" -> {
                        currentRow = mutableListOf()
                        colCounter = 0
                    }
                    "c" -> {
                        val row = currentRow ?: return
                        val ref = attributes.getValue("r")
                        val target = columnIndex(ref) ?: colCounter
                        require(target < 64) { "表格列数过多" }
                        while (row.size < target) row.add("")
                        currentCol = target
                        colCounter = target + 1
                        cellType = attributes.getValue("t").orEmpty()
                        cellStyleIdx = attributes.getValue("s")?.trim()?.toIntOrNull() ?: -1
                        valueBuffer.setLength(0)
                    }
                    "v" -> if (currentCol >= 0) { inV = true; valueBuffer.setLength(0) }
                    "is" -> if (currentCol >= 0) { inIs = true; valueBuffer.setLength(0) }
                    "t" -> if (inIs) inT = true
                }
            }

            override fun characters(ch: CharArray, start: Int, length: Int) {
                if (inV || (inIs && inT)) valueBuffer.append(ch, start, length)
            }

            override fun endElement(uri: String?, localName: String?, qName: String) {
                val name = localName?.takeIf { it.isNotEmpty() } ?: qName.substringAfter(':')
                when (name) {
                    "v" -> inV = false
                    "t" -> inT = false
                    "is" -> inIs = false
                    "c" -> {
                        val row = currentRow ?: return
                        val raw = valueBuffer.toString()
                        val text = when (cellType) {
                            "s" -> raw.trim().toIntOrNull()?.let { sharedStrings.getOrElse(it) { "" } } ?: ""
                            "", "n" -> if (cellStyleIdx in dateStyleIndices) formatExcelSerialDate(raw, date1904) ?: raw else raw
                            else -> raw
                        }
                        if (currentCol >= 0) {
                            while (row.size <= currentCol) row.add("")
                            row[currentCol] = text
                        }
                        currentCol = -1
                        cellType = ""
                        cellStyleIdx = -1
                        valueBuffer.setLength(0)
                    }
                    "row" -> {
                        val row = currentRow ?: return
                        currentRow = null
                        if (row.any { it.isNotBlank() }) {
                            rows.add(row)
                            require(rows.size <= MAX_DATA_ROWS + 60) { "最多导入 $MAX_DATA_ROWS 笔，请分批导入" }
                        }
                    }
                }
            }
        }
        newSecureSaxParser().parse(ByteArrayInputStream(xmlBytes), handler)
        return rows
    }

    private fun columnIndex(ref: String?): Int? {
        if (ref.isNullOrBlank()) return null
        var value = 0
        var seenLetter = false
        for (ch in ref) {
            if (ch in 'A'..'Z' || ch in 'a'..'z') {
                seenLetter = true
                value = value * 26 + (ch.uppercaseChar() - 'A' + 1)
            } else {
                break
            }
        }
        return if (seenLetter) value - 1 else null
    }

    private fun parseOfficialRows(
        rows: List<List<String>>,
        customCategories: List<CustomCategory>,
        merchantRules: Map<String, String>,
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): LedgerCsvImport.Document? = parseStatementBundle(rows, customCategories, merchantRules, zoneId)?.toDocument()

    fun parseStatementBundle(
        rows: List<List<String>>,
        customCategories: List<CustomCategory>,
        merchantRules: Map<String, String>,
        zoneId: ZoneId = ZoneId.systemDefault(),
    ): StatementBundle? {
        val headerIdx = rows.take(MAX_HEADER_SCAN_ROWS).indexOfFirst { row ->
            val names = row.mapTo(mutableSetOf()) { it.trim() }
            isWechatHeader(names) || isAlipayHeader(names)
        }
        if (headerIdx < 0) return null
        val header = rows[headerIdx].map { it.trim() }
        val headerSet = header.toSet()
        val isWechat = isWechatHeader(headerSet)
        val provider = if (isWechat) "wechat" else "alipay"
        val formatName = if (isWechat) "微信支付官方账单" else "支付宝官方账单"
        val amountKey = if (isWechat) {
            if ("金额(元)" in headerSet) "金额(元)" else "金额"
        } else {
            "金额"
        }
        val columnIndices = header.withIndex().associate { (index, name) -> name to index }

        val drafts = mutableListOf<DraftEntry>()
        val fullRefunds = mutableListOf<OfficialFullRefundItem>()
        val pendingRefunds = mutableListOf<PendingRefund>()
        val errors = mutableListOf<LedgerCsvImport.RowError>()
        val occurrences = mutableMapOf<String, Int>()
        var skippedNeutral = 0
        var dataCount = 0

        for (i in (headerIdx + 1) until rows.size) {
            val rawRow = rows[i]
            val trimmedCells = rawRow.map { it.trim() }
            if (trimmedCells.all { it.isEmpty() }) continue
            val nonBlank = trimmedCells.filter { it.isNotEmpty() }
            if (nonBlank.size == 1 && (nonBlank[0].startsWith("---") || nonBlank[0].startsWith("共") || nonBlank[0].startsWith("注："))) {
                break
            }
            dataCount++
            require(dataCount <= MAX_DATA_ROWS) { "最多导入 $MAX_DATA_ROWS 笔，请分批导入" }

            fun cell(name: String): String = columnIndices[name]?.let { idx ->
                trimmedCells.getOrElse(idx) { "" }
            }.orEmpty()

            val rowNumber = i + 1
            try {
                if (isWechat) {
                    val timeText = cell("交易时间")
                    val txType = cell("交易类型")
                    val counterparty = cell("交易对方")
                    val product = cell("商品")
                    val directionRaw = cell("收/支")
                    val amountText = cell(amountKey)
                    val status = cell("当前状态")
                    val txId = cleanOfficialId(cell("交易单号"))
                    val merchantOrderId = cleanOfficialId(cell("商户单号"))
                    val rawNote = cell("备注")

                    val embeddedMatch = wechatPartialRefundRegex.find(status)
                    val isStandaloneRefund = directionRaw == "收入" &&
                        (status.contains("退款") || txType.contains("退款") || product.startsWith("退款"))

                    if (isStandaloneRefund) {
                        val at = parseOfficialDate(timeText, zoneId)
                        val refundCents = parseOfficialMoney(amountText)
                        if (refundCents == 0L) {
                            skippedNeutral++
                        } else {
                            val keys = listOfNotNull(merchantOrderId, txId)
                            val merchant = resolveMerchant(counterparty, product, "微信退款")
                            val cleanProduct = product.takeIf { it.isNotBlank() && it != "/" }.orEmpty()
                            pendingRefunds.add(
                                PendingRefund(
                                    provider = provider,
                                    matchKeys = keys,
                                    amountCents = refundCents,
                                    occurredAt = at,
                                    merchant = merchant,
                                    product = cleanProduct,
                                    refundTxId = txId,
                                ),
                            )
                        }
                        continue
                    }

                    if (directionRaw == "支出" && status in wechatFullRefundStatuses) {
                        val at = parseOfficialDate(timeText, zoneId)
                        val amountCents = parseOfficialMoney(amountText)
                        if (amountCents > 0L) {
                            val merchant = resolveMerchant(counterparty, product, "微信账单")
                            val cleanProduct = product.takeIf { it.isNotBlank() && it != "/" }.orEmpty()
                            fullRefunds.add(
                                OfficialFullRefundItem(
                                    provider = provider,
                                    originalCents = amountCents,
                                    merchant = merchant,
                                    product = cleanProduct,
                                    occurredAt = at,
                                    txId = txId,
                                    merchantOrderId = merchantOrderId,
                                ),
                            )
                        }
                        skippedNeutral++
                        continue
                    }

                    if (directionRaw in setOf("/", "", "不计收支", "其他") ||
                        txType in wechatNeutralTypes ||
                        txType.contains("零钱通") ||
                        txType.contains("理财通") ||
                        status in wechatSkippedStatuses ||
                        status in wechatFullRefundStatuses) {
                        skippedNeutral++
                        continue
                    }

                    val direction = parseOfficialDirection(directionRaw)
                    val at = parseOfficialDate(timeText, zoneId)
                    val amountCents = parseOfficialMoney(amountText)
                    if (amountCents == 0L) {
                        skippedNeutral++
                        continue
                    }

                    val merchant = resolveMerchant(counterparty, product, "微信账单")
                    val cleanProduct = product.takeIf { it.isNotBlank() && it != "/" }.orEmpty()
                    var embeddedRefund = 0L
                    if (direction == Direction.EXPENSE && embeddedMatch != null) {
                        embeddedRefund = parseOfficialMoney(embeddedMatch.groupValues[1])
                        if (embeddedRefund >= amountCents) {
                            fullRefunds.add(
                                OfficialFullRefundItem(
                                    provider = provider,
                                    originalCents = amountCents,
                                    merchant = merchant,
                                    product = cleanProduct,
                                    occurredAt = at,
                                    txId = txId,
                                    merchantOrderId = merchantOrderId,
                                ),
                            )
                            skippedNeutral++
                            continue
                        }
                    }

                    val category = mapCategory(
                        direction,
                        listOf(txType, merchant, product),
                        customCategories,
                        merchant,
                        merchantRules,
                    )
                    val note = buildNote(merchant, product, rawNote)
                    val uid = stableOfficialUid(provider, txId, occurrences, listOf(timeText, txType, merchant, amountText))

                    drafts.add(
                        DraftEntry(
                            rowNumber = rowNumber,
                            direction = direction,
                            originalCents = amountCents,
                            refundedCents = embeddedRefund,
                            hasEmbeddedRefund = embeddedRefund > 0L,
                            merchant = merchant,
                            product = cleanProduct,
                            category = category,
                            occurredAt = at,
                            txId = txId,
                            merchantOrderId = merchantOrderId,
                            note = note,
                            uid = uid,
                        ),
                    )
                } else {
                    val timeText = cell("交易时间")
                    val categoryRaw = cell("交易分类")
                    val counterparty = cell("交易对方")
                    val product = cell("商品说明")
                    val directionRaw = cell("收/支")
                    val amountText = cell(amountKey)
                    val status = cell("交易状态")
                    val txId = cleanOfficialId(cell("交易订单号"))
                    val merchantOrderId = cleanOfficialId(cell("商家订单号"))
                    val rawNote = cell("备注")

                    val isRefundRow = status == "退款成功" || categoryRaw == "退款" || product.startsWith("退款-")
                    if (isRefundRow) {
                        val at = parseOfficialDate(timeText, zoneId)
                        val refundCents = parseOfficialMoney(amountText)
                        if (refundCents == 0L) {
                            skippedNeutral++
                        } else {
                            val keys = buildList {
                                merchantOrderId?.let { add(it); add(it.substringBefore('_').substringBefore('*')) }
                                txId?.let { add(it.substringBefore('_').substringBefore('*')) }
                            }.filter { it.length >= 4 }.distinct()
                            val merchant = resolveMerchant(counterparty, product, "支付宝退款")
                            val cleanProduct = product.takeIf { it.isNotBlank() && it != "/" }.orEmpty()
                            pendingRefunds.add(
                                PendingRefund(
                                    provider = provider,
                                    matchKeys = keys,
                                    amountCents = refundCents,
                                    occurredAt = at,
                                    merchant = merchant,
                                    product = cleanProduct,
                                    refundTxId = txId,
                                ),
                            )
                        }
                        continue
                    }

                    if (directionRaw == "支出" && status in alipayFullRefundStatuses) {
                        val at = parseOfficialDate(timeText, zoneId)
                        val amountCents = parseOfficialMoney(amountText)
                        if (amountCents > 0L) {
                            val merchant = resolveMerchant(counterparty, product, "支付宝账单")
                            val cleanProduct = product.takeIf { it.isNotBlank() && it != "/" }.orEmpty()
                            fullRefunds.add(
                                OfficialFullRefundItem(
                                    provider = provider,
                                    originalCents = amountCents,
                                    merchant = merchant,
                                    product = cleanProduct,
                                    occurredAt = at,
                                    txId = txId,
                                    merchantOrderId = merchantOrderId,
                                ),
                            )
                        }
                        skippedNeutral++
                        continue
                    }

                    if (directionRaw in setOf("/", "", "不计收支", "其他") ||
                        status in alipaySkippedStatuses ||
                        status in alipayFullRefundStatuses) {
                        skippedNeutral++
                        continue
                    }

                    val direction = parseOfficialDirection(directionRaw)
                    val at = parseOfficialDate(timeText, zoneId)
                    val amountCents = parseOfficialMoney(amountText)
                    if (amountCents == 0L) {
                        skippedNeutral++
                        continue
                    }

                    val merchant = resolveMerchant(counterparty, product, "支付宝账单")
                    val cleanProduct = product.takeIf { it.isNotBlank() && it != "/" }.orEmpty()
                    val category = mapCategory(
                        direction,
                        listOf(categoryRaw, merchant, product),
                        customCategories,
                        merchant,
                        merchantRules,
                    )
                    val note = buildNote(merchant, product, rawNote)
                    val uid = stableOfficialUid(provider, txId, occurrences, listOf(timeText, categoryRaw, merchant, amountText))

                    drafts.add(
                        DraftEntry(
                            rowNumber = rowNumber,
                            direction = direction,
                            originalCents = amountCents,
                            refundedCents = 0L,
                            hasEmbeddedRefund = false,
                            merchant = merchant,
                            product = cleanProduct,
                            category = category,
                            occurredAt = at,
                            txId = txId,
                            merchantOrderId = merchantOrderId,
                            note = note,
                            uid = uid,
                        ),
                    )
                }
            } catch (error: IllegalArgumentException) {
                errors.add(LedgerCsvImport.RowError(rowNumber, error.message ?: "字段无效"))
            }
        }

        // Reconcile same-file refund rows against matching expense rows regardless of file sort order.
        val byKey = mutableMapOf<String, MutableList<DraftEntry>>()
        for (entry in drafts) {
            if (entry.direction != Direction.EXPENSE) continue
            entry.merchantOrderId?.let { byKey.getOrPut(it) { mutableListOf() }.add(entry) }
            entry.txId?.let { byKey.getOrPut(it) { mutableListOf() }.add(entry) }
        }
        val fullByKey = mutableMapOf<String, MutableList<OfficialFullRefundItem>>()
        for (full in fullRefunds) {
            full.merchantOrderId?.let { fullByKey.getOrPut(it) { mutableListOf() }.add(full) }
            full.txId?.let { fullByKey.getOrPut(it) { mutableListOf() }.add(full) }
        }

        val orphanRefunds = mutableListOf<OfficialOrphanRefundItem>()
        for (refund in pendingRefunds) {
            val target = refund.matchKeys.asSequence()
                .flatMap { byKey[it].orEmpty().asSequence() }
                .firstOrNull { candidate ->
                    !candidate.hasEmbeddedRefund &&
                        refund.occurredAt >= candidate.occurredAt &&
                        candidate.refundedCents + refund.amountCents <= candidate.originalCents
                }
            if (target != null) {
                target.refundedCents += refund.amountCents
            } else {
                val alreadyRepresentedFullRefund = refund.matchKeys.asSequence()
                    .flatMap { fullByKey[it].orEmpty().asSequence() }
                    .any { full -> refund.occurredAt >= full.occurredAt && refund.amountCents <= full.originalCents }
                if (!alreadyRepresentedFullRefund && refund.matchKeys.isNotEmpty()) {
                    orphanRefunds.add(
                        OfficialOrphanRefundItem(
                            provider = refund.provider,
                            matchKeys = refund.matchKeys,
                            refundCents = refund.amountCents,
                            occurredAt = refund.occurredAt,
                            merchant = refund.merchant,
                            product = refund.product,
                            refundTxId = refund.refundTxId,
                        ),
                    )
                }
            }
            skippedNeutral++
        }

        val origin = if (isWechat) "微信支付" else "支付宝"
        val activeItems = mutableListOf<OfficialActiveItem>()
        for (entry in drafts) {
            val netCents = entry.originalCents - entry.refundedCents
            if (netCents <= 0L) {
                if (entry.direction == Direction.EXPENSE) {
                    fullRefunds.add(
                        OfficialFullRefundItem(
                            provider = provider,
                            originalCents = entry.originalCents,
                            merchant = entry.merchant,
                            product = entry.product,
                            occurredAt = entry.occurredAt,
                            txId = entry.txId,
                            merchantOrderId = entry.merchantOrderId,
                        ),
                    )
                }
                skippedNeutral++
                continue
            }
            val refundInfo = if (entry.refundedCents > 0L) {
                RefundInfo(provider, entry.originalCents, entry.refundedCents, "cumulative", null)
            } else {
                null
            }
            val capture = Capture(Source.MANUAL, origin, "", entry.occurredAt)
            val identities = entry.txId
                ?.let { TransactionIdentity(provider, it) }
                ?.takeIf { TransactionIdentities.valid(it) }
                ?.let(::listOf)
                ?: emptyList()
            val record = LedgerRecord(
                uid = entry.uid,
                capture = capture,
                bill = ParsedBill(
                    amountCents = netCents,
                    direction = entry.direction,
                    merchant = entry.merchant,
                    category = entry.category,
                    occurredAt = entry.occurredAt,
                    transactionId = entry.txId,
                    reliable = true,
                    reason = "",
                    timeExplicit = true,
                    refund = refundInfo,
                ),
                state = RecordState.POSTED,
                note = entry.note,
                identities = identities,
            )
            activeItems.add(
                OfficialActiveItem(
                    record = record,
                    originalCents = entry.originalCents,
                    refundedCents = entry.refundedCents,
                    netCents = netCents,
                    txId = entry.txId,
                    merchantOrderId = entry.merchantOrderId,
                    product = entry.product,
                ),
            )
        }
        val allTimes = buildList {
            activeItems.forEach { add(it.record.bill.occurredAt) }
            fullRefunds.forEach { add(it.occurredAt) }
        }.ifEmpty {
            orphanRefunds.map { it.occurredAt }
        }
        return StatementBundle(
            provider = provider,
            format = formatName,
            activeItems = activeItems,
            fullRefundItems = fullRefunds,
            orphanRefundItems = orphanRefunds,
            errors = errors,
            totalRows = dataCount,
            skippedNeutral = skippedNeutral,
            minOccurredAt = allTimes.minOrNull(),
            maxOccurredAt = allTimes.maxOrNull(),
        )
    }

    private fun isWechatHeader(names: Set<String>): Boolean =
        wechatRequired.all { it in names } && ("金额(元)" in names || "金额" in names)

    private fun isAlipayHeader(names: Set<String>): Boolean =
        alipayRequired.all { it in names }

    private fun cleanOfficialId(raw: String): String? {
        val cleaned = raw.trim().removePrefix("'").trim()
        return cleaned.takeIf { it.isNotEmpty() && it != "/" }?.take(160)
    }

    private fun parseOfficialDirection(value: String): Direction = when (value) {
        "支出" -> Direction.EXPENSE
        "收入" -> Direction.INCOME
        else -> throw IllegalArgumentException("收支类型不支持")
    }

    private fun parseOfficialMoney(raw: String): Long {
        val cleaned = raw.trim()
            .removePrefix("¥").removePrefix("￥")
            .replace(",", "")
            .trim()
        if (cleaned.matches(Regex("[0-9]+(?:\\.[0-9]{1,2})?"))) {
            val parts = cleaned.split('.')
            val whole = parts[0].toLongOrNull() ?: throw IllegalArgumentException("金额过大")
            require(whole <= Money.MAX_CENTS / 100) { "金额过大" }
            val cents = whole * 100 + (parts.getOrNull(1) ?: "").padEnd(2, '0').toLong()
            require(cents in 0L..Money.MAX_CENTS) { "金额超出支持范围" }
            return cents
        }
        val decimal = cleaned.toBigDecimalOrNull() ?: throw IllegalArgumentException("金额格式无效")
        require(decimal >= BigDecimal.ZERO) { "金额格式无效" }
        val scaledCents = decimal.multiply(BigDecimal(100))
        val roundedCents = scaledCents.setScale(0, RoundingMode.HALF_UP)
        require(scaledCents.subtract(roundedCents).abs() <= BigDecimal("0.000001")) { "金额格式无效" }
        val cents = runCatching { roundedCents.longValueExact() }.getOrElse { throw IllegalArgumentException("金额过大") }
        require(cents in 0L..Money.MAX_CENTS) { "金额超出支持范围" }
        return cents
    }

    private fun parseOfficialDate(value: String, zoneId: ZoneId): Long {
        val trimmed = value.trim().replace(Regex("\\s+"), " ")
        for (pattern in datePatterns) {
            val format = SimpleDateFormat(pattern, Locale.ROOT).apply {
                isLenient = false
                timeZone = java.util.TimeZone.getTimeZone(zoneId)
            }
            val pos = ParsePosition(0)
            val parsed = format.parse(trimmed, pos)
            if (parsed != null && pos.index == trimmed.length && format.format(parsed) == trimmed &&
                parsed.time in 1L..4_102_444_800_000L) {
                return parsed.time
            }
        }
        for (formatter in flexibleStrictDateFormatters) {
            val millis = runCatching {
                LocalDateTime.parse(trimmed, formatter).atZone(zoneId).toInstant().toEpochMilli()
            }.getOrNull()
            if (millis != null && millis in 1L..4_102_444_800_000L) {
                return millis
            }
        }
        if (excelSerialFallbackRegex.matches(trimmed)) {
            val serial = trimmed.toBigDecimalOrNull()
            if (serial != null && serial >= BigDecimal(25_569) && serial <= BigDecimal(73_050)) {
                val formatted = formatExcelSerialDate(trimmed, date1904 = false)
                if (formatted != null) {
                    val format = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT).apply {
                        isLenient = false
                        timeZone = java.util.TimeZone.getTimeZone(zoneId)
                    }
                    val parsed = format.parse(formatted, ParsePosition(0))
                    if (parsed != null && parsed.time in 1L..4_102_444_800_000L) {
                        return parsed.time
                    }
                }
            }
        }
        throw IllegalArgumentException("交易时间格式无效")
    }

    private fun resolveMerchant(counterparty: String, product: String, fallback: String): String {
        val primary = counterparty.takeIf { it.isNotBlank() && it != "/" }
            ?: product.takeIf { it.isNotBlank() && it != "/" }
            ?: fallback
        return primary.take(1024)
    }

    private fun buildNote(merchant: String, product: String, rawNote: String): String {
        val parts = buildList {
            if (product.isNotBlank() && product != "/" && product != merchant) add(product)
            if (rawNote.isNotBlank() && rawNote != "/") add(rawNote)
        }
        return parts.joinToString("；").take(500)
    }

    private fun stableOfficialUid(
        provider: String,
        txId: String?,
        occurrences: MutableMap<String, Int>,
        fallbackFields: List<String>,
    ): String {
        if (txId != null) {
            return UUID.nameUUIDFromBytes("official-$provider\u0000$txId".toByteArray()).toString()
        }
        val signature = fallbackFields.joinToString("") { "${it.length}:$it" }
        val index = occurrences.getOrDefault(signature, 0)
        occurrences[signature] = index + 1
        return UUID.nameUUIDFromBytes("official-$provider-row\u0000$signature\u0000$index".toByteArray()).toString()
    }

    private fun mapCategory(
        direction: Direction,
        hints: List<String>,
        customCategories: List<CustomCategory>,
        merchant: String = "",
        merchantRules: Map<String, String> = emptyMap(),
    ): String {
        val customForDirection = customCategories.filter { it.direction == direction }
        if (direction == Direction.EXPENSE && merchantRules.isNotEmpty()) {
            val remembered = MerchantNames.key(merchant)?.let(merchantRules::get)
            if (remembered != null &&
                (remembered in LedgerPlans.builtInExpenseCategories || customForDirection.any { it.name == remembered })
            ) {
                return remembered
            }
        }
        val nonBlankHints = hints.filter { it.isNotBlank() && it != "/" }
        for (hint in nonBlankHints) {
            customForDirection.firstOrNull { it.name == hint }?.let { return it.name }
        }
        val combined = nonBlankHints.joinToString(" ")
        customForDirection.firstOrNull { combined.contains(it.name) }?.let { return it.name }

        return if (direction == Direction.INCOME) {
            when {
                containsAny(combined, "工资", "薪资", "薪酬", "发薪") -> "工资"
                containsAny(combined, "奖金", "绩效", "年终", "补贴") -> "奖金"
                containsAny(combined, "红包", "亲友", "礼物", "转账") -> "礼物"
                else -> "其他收入"
            }
        } else {
            when {
                containsAny(combined, "餐饮", "美食", "外卖", "美团外卖", "饿了么", "咖啡", "瑞幸", "星巴克", "奶茶", "餐厅", "饭店", "麦当劳", "肯德基") -> "餐饮"
                containsAny(combined, "交通", "出行", "打车", "滴滴", "地铁", "公交", "铁路", "12306", "火车", "机票", "航空", "加油", "高速", "停车") -> "交通"
                containsAny(combined, "服饰", "服装", "鞋帽", "穿搭", "优衣库") -> "服饰"
                containsAny(combined, "日用", "百货", "超市", "便利店", "全家", "罗森", "7-Eleven", "沃尔玛", "盒马") -> "日用"
                containsAny(combined, "家居", "家装", "住房", "物业", "房租", "水费", "电费", "燃气", "供暖") -> "居住"
                containsAny(combined, "文化休闲", "娱乐", "电影", "影城", "游戏", "视频", "会员", "网易云", "腾讯视频", "爱奇艺", "B站") -> "娱乐"
                containsAny(combined, "医疗", "医院", "药房", "药店", "诊所", "体检", "运动健康") -> "医疗"
                containsAny(combined, "教育", "培训", "学校", "图书", "书店", "课程") -> "教育"
                containsAny(combined, "通讯", "话费", "流量", "宽带", "中国移动", "中国联通", "中国电信", "物流", "快递", "顺丰") -> "通讯"
                containsAny(combined, "亲友代付", "红包", "转账", "群收款", "礼金", "人情") -> "人情"
                containsAny(combined, "购物", "数码", "电器", "美容", "淘宝", "京东", "拼多多", "商户消费", "扫二维码付款") -> "购物"
                else -> "其他"
            }
        }
    }

    private fun containsAny(text: String, vararg keywords: String): Boolean =
        keywords.any { text.contains(it, ignoreCase = true) }
}
