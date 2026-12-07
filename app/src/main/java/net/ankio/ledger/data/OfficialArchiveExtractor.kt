package net.ankio.ledger.data

import net.lingala.zip4j.exception.ZipException
import net.lingala.zip4j.io.inputstream.ZipInputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

/**
 * Pure in-memory inspector and streaming extractor for WeChat/Alipay statement archives.
 * Never writes temporary plaintext files to disk and wipes password buffers after extraction.
 */
internal object OfficialArchiveExtractor {
    const val MAX_INPUT_BYTES = 16 * 1024 * 1024
    private const val MAX_ZIP_ENTRIES = 64
    private const val MAX_UNCOMPRESSED_BYTES = 32 * 1024 * 1024
    private const val MAX_ENTRY_BYTES = 24 * 1024 * 1024
    private const val MAX_INFLATION_RATIO = 100L
    private const val MIN_RATIO_CHECK_BYTES = 1024 * 1024L

    data class ExtractedEntry(
        val name: String,
        val bytes: ByteArray,
    ) {
        val isXlsx: Boolean get() = name.endsWith(".xlsx", ignoreCase = true)
    }

    sealed interface InspectResult {
        data class PlainCsv(val bytes: ByteArray) : InspectResult
        data class PlainXlsx(val bytes: ByteArray) : InspectResult
        data class EncryptedZip(val entryHint: String?) : InspectResult
        data class ExtractedEntries(val entries: List<ExtractedEntry>) : InspectResult
    }

    sealed interface UnlockResult {
        data class Success(val entries: List<ExtractedEntry>) : UnlockResult
        data class WrongPassword(val message: String) : UnlockResult
        data class Invalid(val message: String) : UnlockResult
    }

    private data class ZipEntryMeta(
        val name: String,
        val isDirectory: Boolean,
        val gpFlag: Int,
        val compressionMethod: Int,
        val compressedSize: Long,
        val uncompressedSize: Long,
        val utf8Name: Boolean,
        val usedGb18030Fallback: Boolean = false,
    ) {
        val isEncrypted: Boolean get() = (gpFlag and 0x0001) != 0
    }

    fun inspect(rawBytes: ByteArray, fileName: String? = null): InspectResult {
        require(rawBytes.isNotEmpty()) { "账单文件为空" }
        require(rawBytes.size <= MAX_INPUT_BYTES) {
            "账单文件超过 16 MB，请缩短导出月份范围后重试"
        }
        if (!OfficialStatementImport.isZipContainer(rawBytes)) {
            if (isOle2Binary(rawBytes)) {
                throw IllegalArgumentException("暂不支持旧版 .xls 格式表格，请先用 Excel 或 WPS 另存为 .xlsx 或 .csv 后再导入")
            }
            if (isPdfDocument(rawBytes)) {
                throw IllegalArgumentException("暂不支持导入 PDF 交易证明，请在微信/支付宝或银行导出 .xlsx 或 .csv 对账单")
            }
            return InspectResult.PlainCsv(rawBytes)
        }

        val metas = parseCentralDirectory(rawBytes)
        if (metas == null) {
            val lfh = parseLeadingLocalHeader(rawBytes)
            if (lfh?.isEncrypted == true) {
                return InspectResult.EncryptedZip(entryHint = lfh.name.takeIf { it.isNotBlank() } ?: fileName)
            }
            // Fall back to direct xlsx/zip streaming when EOCD is absent or non-standard.
            if (fileName?.endsWith(".xlsx", ignoreCase = true) == true) {
                return InspectResult.PlainXlsx(rawBytes)
            }
            val entries = extractWithPassword(rawBytes, CharArray(0), Charsets.UTF_8)
            return InspectResult.ExtractedEntries(sortCandidateEntries(entries))
        }

        require(metas.size <= MAX_ZIP_ENTRIES) { "压缩包内文件条目过多（最多支持 $MAX_ZIP_ENTRIES 项）" }
        val nonDirMetas = metas.filterNot { it.isDirectory || isIgnorableMetaEntry(it.name) }
        val looksLikeXlsx = nonDirMetas.any {
            val lower = it.name.lowercase()
            lower == "[content_types].xml" || (lower.startsWith("xl/worksheets/") && lower.endsWith(".xml"))
        }
        if (looksLikeXlsx && nonDirMetas.none { it.isEncrypted }) {
            return InspectResult.PlainXlsx(rawBytes)
        }

        val encryptedMetas = nonDirMetas.filter { it.isEncrypted }
        if (encryptedMetas.isNotEmpty()) {
            val candidateHint = sortCandidateNames(
                encryptedMetas.map { it.name }.filter(::isSupportedStatementName),
            ).firstOrNull()
            if (candidateHint == null && encryptedMetas.none { it.name.isBlank() }) {
                throw IllegalArgumentException("压缩包内未找到微信/支付宝账单文件（.xlsx 或 .csv）")
            }
            return InspectResult.EncryptedZip(entryHint = candidateHint ?: fileName)
        }

        val candidateNames = nonDirMetas.map { it.name }.filter(::isSupportedStatementName)
        if (candidateNames.isEmpty()) {
            throw IllegalArgumentException("压缩包内未找到支持的账单表格（.xlsx 或 .csv）")
        }
        val preferredCharset = if (nonDirMetas.any { it.usedGb18030Fallback }) {
            Charset.forName("GB18030")
        } else {
            Charsets.UTF_8
        }
        val entries = extractWithPassword(rawBytes, CharArray(0), preferredCharset)
        if (entries.isEmpty()) {
            throw IllegalArgumentException("压缩包内未找到支持的账单表格（.xlsx 或 .csv）")
        }
        return InspectResult.ExtractedEntries(sortCandidateEntries(entries))
    }

    fun unlock(rawBytes: ByteArray, password: CharArray): UnlockResult {
        try {
            if (rawBytes.isEmpty()) return UnlockResult.Invalid("账单文件为空")
            if (rawBytes.size > MAX_INPUT_BYTES) {
                return UnlockResult.Invalid("账单文件超过 16 MB，请缩短导出月份范围后重试")
            }
            if (password.isEmpty()) {
                return UnlockResult.WrongPassword("请输入 6 位解压密码（或切换输入自定义密码）")
            }
            if (!OfficialStatementImport.isZipContainer(rawBytes)) {
                return UnlockResult.Invalid("当前文件不是加密压缩包")
            }

            val metas = parseCentralDirectory(rawBytes)
            if (metas != null && metas.size > MAX_ZIP_ENTRIES) {
                return UnlockResult.Invalid("压缩包内文件条目过多（最多支持 $MAX_ZIP_ENTRIES 项）")
            }
            val preferredCharset = if (metas != null && metas.any { it.usedGb18030Fallback }) {
                Charset.forName("GB18030")
            } else {
                Charsets.UTF_8
            }

            return attemptUnlock(rawBytes, password, preferredCharset)
        } finally {
            password.fill('\u0000')
        }
    }

    private fun attemptUnlock(
        rawBytes: ByteArray,
        password: CharArray,
        primaryCharset: Charset,
    ): UnlockResult {
        val gb18030 = Charset.forName("GB18030")
        val charsetsToTry = if (primaryCharset == gb18030) {
            listOf(gb18030, Charsets.UTF_8)
        } else {
            listOf(Charsets.UTF_8, gb18030)
        }
        var lastCharsetError: Exception? = null
        for (charset in charsetsToTry) {
            val passwordCopy = password.copyOf()
            try {
                val entries = extractWithPassword(rawBytes, passwordCopy, charset)
                if (entries.isEmpty()) {
                    return UnlockResult.Invalid("解压成功，但压缩包内未找到 .xlsx 或 .csv 账单文件")
                }
                return UnlockResult.Success(sortCandidateEntries(entries))
            } catch (error: ZipException) {
                if (isWrongPasswordException(error)) {
                    return UnlockResult.WrongPassword("解压密码不正确，请核对微信/支付宝导出的解压码")
                }
                if (isFilenameEncodingIssue(error)) {
                    lastCharsetError = error
                    continue
                }
                return UnlockResult.Invalid(error.message?.takeIf { it.isNotBlank() } ?: "压缩包损坏或加密方式不受支持")
            } catch (error: IllegalArgumentException) {
                return UnlockResult.Invalid(error.message ?: "压缩包内容异常，已停止读取")
            } catch (error: IOException) {
                if (looksLikeCorruptDecryptStream(error)) {
                    return UnlockResult.WrongPassword("解压密码不正确或压缩包校验未通过")
                }
                lastCharsetError = error
            } finally {
                passwordCopy.fill('\u0000')
            }
        }
        return UnlockResult.Invalid(lastCharsetError?.message?.takeIf { it.isNotBlank() } ?: "无法读取加密压缩包，请确认文件完整")
    }

    private fun extractWithPassword(
        rawBytes: ByteArray,
        password: CharArray,
        charset: Charset,
    ): List<ExtractedEntry> {
        val entries = mutableListOf<ExtractedEntry>()
        var entryCount = 0
        var totalBytes = 0L
        val buffer = ByteArray(8192)
        val inputSize = rawBytes.size.toLong().coerceAtLeast(1L)

        val zipStream = if (password.isEmpty()) {
            ZipInputStream(ByteArrayInputStream(rawBytes), charset)
        } else {
            ZipInputStream(ByteArrayInputStream(rawBytes), password, charset)
        }

        zipStream.use { zip ->
            while (true) {
                val header = zip.nextEntry ?: break
                entryCount++
                require(entryCount <= MAX_ZIP_ENTRIES) { "压缩包内文件条目过多（最多支持 $MAX_ZIP_ENTRIES 项）" }

                val normalizedName = sanitizeEntryName(header.fileName.orEmpty())
                if (header.isDirectory || normalizedName.isEmpty() || isIgnorableMetaEntry(normalizedName)) {
                    drainEntryBounded(zip, buffer, totalBytes, inputSize).also { totalBytes = it }
                    continue
                }
                if (header.uncompressedSize > MAX_ENTRY_BYTES) {
                    throw IllegalArgumentException("压缩包内账单文件过大，请分批导出后再试")
                }
                if (!isSupportedStatementName(normalizedName)) {
                    drainEntryBounded(zip, buffer, totalBytes, inputSize).also { totalBytes = it }
                    continue
                }

                val out = ByteArrayOutputStream()
                var entryBytes = 0L
                while (true) {
                    val count = zip.read(buffer)
                    if (count < 0) break
                    entryBytes += count
                    totalBytes += count
                    checkArchiveLimits(entryBytes, totalBytes, inputSize)
                    out.write(buffer, 0, count)
                }
                val data = out.toByteArray()
                if (data.isNotEmpty()) {
                    entries.add(ExtractedEntry(normalizedName, data))
                }
            }
        }
        return entries
    }

    private fun drainEntryBounded(
        zip: ZipInputStream,
        buffer: ByteArray,
        currentTotal: Long,
        inputSize: Long,
    ): Long {
        var total = currentTotal
        var entryBytes = 0L
        while (true) {
            val count = zip.read(buffer)
            if (count < 0) break
            entryBytes += count
            total += count
            checkArchiveLimits(entryBytes, total, inputSize)
        }
        return total
    }

    private fun checkArchiveLimits(entryBytes: Long, totalBytes: Long, inputSize: Long) {
        require(entryBytes <= MAX_ENTRY_BYTES && totalBytes <= MAX_UNCOMPRESSED_BYTES) {
            "压缩包解压内容超过 32 MB 上限，请分月导出后再试"
        }
        if (totalBytes > MIN_RATIO_CHECK_BYTES && totalBytes > inputSize * MAX_INFLATION_RATIO) {
            throw IllegalArgumentException("压缩包膨胀比异常，已停止读取")
        }
    }

    private fun isWrongPasswordException(error: ZipException): Boolean {
        if (error.type == ZipException.Type.WRONG_PASSWORD || error.type == ZipException.Type.CHECKSUM_MISMATCH) {
            return true
        }
        val msg = error.message.orEmpty().lowercase()
        return msg.contains("wrong password") ||
            msg.contains("empty or null password") ||
            msg.contains("crc") ||
            msg.contains("checksum")
    }

    private fun isFilenameEncodingIssue(error: Exception): Boolean {
        val msg = error.message.orEmpty().lowercase()
        return msg.contains("malformed") || msg.contains("unmappable") || msg.contains("charset")
    }

    private fun looksLikeCorruptDecryptStream(error: IOException): Boolean {
        val msg = error.message.orEmpty().lowercase()
        return error is EOFException ||
            error is java.util.zip.ZipException ||
            msg.contains("invalid") ||
            msg.contains("corrupt") ||
            msg.contains("data error") ||
            msg.contains("incorrect") ||
            msg.contains("oversubscribed") ||
            msg.contains("unknown compression")
    }

    private fun sanitizeEntryName(raw: String): String {
        val normalized = raw.replace('\\', '/').trimStart('/')
        require(!normalized.contains('\u0000')) { "压缩包内文件名无效" }
        require(normalized.split('/').none { it == ".." }) { "压缩包包含不安全的路径条目" }
        return normalized
    }

    private fun isIgnorableMetaEntry(name: String): Boolean {
        val lower = name.lowercase()
        val base = lower.substringAfterLast('/')
        return lower.startsWith("__macosx/") ||
            base == ".ds_store" ||
            base == "thumbs.db" ||
            base.startsWith("._")
    }

    private fun isSupportedStatementName(name: String): Boolean {
        val lower = name.lowercase()
        return lower.endsWith(".xlsx") || lower.endsWith(".csv")
    }

    private fun isOle2Binary(bytes: ByteArray): Boolean = bytes.size >= 8 &&
        bytes[0] == 0xD0.toByte() && bytes[1] == 0xCF.toByte() &&
        bytes[2] == 0x11.toByte() && bytes[3] == 0xE0.toByte() &&
        bytes[4] == 0xA1.toByte() && bytes[5] == 0xB1.toByte() &&
        bytes[6] == 0x1A.toByte() && bytes[7] == 0xE1.toByte()

    private fun isPdfDocument(bytes: ByteArray): Boolean = bytes.size >= 5 &&
        bytes[0] == 0x25.toByte() && bytes[1] == 0x50.toByte() &&
        bytes[2] == 0x44.toByte() && bytes[3] == 0x46.toByte() &&
        bytes[4] == 0x2D.toByte()

    private fun sortCandidateNames(names: List<String>): List<String> =
        names.sortedWith(
            compareBy<String>(
                { it.contains("汇总") || it.contains("summary", ignoreCase = true) },
                { !it.endsWith(".xlsx", ignoreCase = true) },
                { it },
            ),
        )

    private fun sortCandidateEntries(entries: List<ExtractedEntry>): List<ExtractedEntry> =
        entries.sortedWith(
            compareBy<ExtractedEntry>(
                { it.name.contains("汇总") || it.name.contains("summary", ignoreCase = true) },
                { !it.isXlsx },
                { it.name },
            ),
        )

    private fun parseCentralDirectory(bytes: ByteArray): List<ZipEntryMeta>? {
        if (bytes.size < 22) return null
        val minOffset = (bytes.size - 22 - 65535).coerceAtLeast(0)
        var eocdOffset = -1
        for (i in (bytes.size - 22) downTo minOffset) {
            if (bytes[i] == 0x50.toByte() &&
                bytes[i + 1] == 0x4B.toByte() &&
                bytes[i + 2] == 0x05.toByte() &&
                bytes[i + 3] == 0x06.toByte()
            ) {
                val commentLen = u16(bytes, i + 20)
                if (i + 22 + commentLen == bytes.size) {
                    eocdOffset = i
                    break
                }
            }
        }
        if (eocdOffset < 0) return null

        val totalEntries = u16(bytes, eocdOffset + 10)
        val cdSize = u32(bytes, eocdOffset + 12)
        val cdOffset = u32(bytes, eocdOffset + 16)
        // ZIP64 sentinel values fall back to streaming inspection.
        if (totalEntries == 0xFFFF || cdSize == 0xFFFF_FFFFL || cdOffset == 0xFFFF_FFFFL) return null
        if (cdOffset < 0L || cdSize < 0L || cdOffset + cdSize > eocdOffset) return null

        val entries = mutableListOf<ZipEntryMeta>()
        var cursor = cdOffset.toInt()
        val end = (cdOffset + cdSize).toInt()
        while (cursor + 46 <= end) {
            if (bytes[cursor] != 0x50.toByte() ||
                bytes[cursor + 1] != 0x4B.toByte() ||
                bytes[cursor + 2] != 0x01.toByte() ||
                bytes[cursor + 3] != 0x02.toByte()
            ) {
                return null
            }
            val gpFlag = u16(bytes, cursor + 8)
            val method = u16(bytes, cursor + 10)
            val compSize = u32(bytes, cursor + 20)
            val uncompSize = u32(bytes, cursor + 24)
            val nameLen = u16(bytes, cursor + 28)
            val extraLen = u16(bytes, cursor + 30)
            val commentLen = u16(bytes, cursor + 32)
            val headerEnd = cursor + 46 + nameLen + extraLen + commentLen
            if (headerEnd > end) return null
            val nameBytes = bytes.copyOfRange(cursor + 46, cursor + 46 + nameLen)
            val utf8Flag = (gpFlag and 0x0800) != 0
            val (rawName, usedGb18030) = decodeEntryName(nameBytes, utf8Flag)
            val cleanName = sanitizeEntryName(rawName)
            entries.add(
                ZipEntryMeta(
                    name = cleanName,
                    isDirectory = cleanName.endsWith("/"),
                    gpFlag = gpFlag,
                    compressionMethod = method,
                    compressedSize = compSize,
                    uncompressedSize = uncompSize,
                    utf8Name = utf8Flag,
                    usedGb18030Fallback = usedGb18030,
                ),
            )
            cursor = headerEnd
            if (entries.size > MAX_ZIP_ENTRIES) break
        }
        return entries
    }

    private fun parseLeadingLocalHeader(bytes: ByteArray): ZipEntryMeta? {
        if (bytes.size < 10) return null
        if (bytes[0] != 0x50.toByte() || bytes[1] != 0x4B.toByte() ||
            bytes[2] != 0x03.toByte() || bytes[3] != 0x04.toByte()
        ) {
            return null
        }
        val gpFlag = u16(bytes, 6)
        val method = u16(bytes, 8)
        if (bytes.size < 30) {
            return ZipEntryMeta(
                name = "",
                isDirectory = false,
                gpFlag = gpFlag,
                compressionMethod = method,
                compressedSize = 0L,
                uncompressedSize = 0L,
                utf8Name = (gpFlag and 0x0800) != 0,
            )
        }
        val compSize = u32(bytes, 18)
        val uncompSize = u32(bytes, 22)
        val nameLen = u16(bytes, 26)
        val (name, usedGb18030) = if (30 + nameLen <= bytes.size) {
            val (raw, gb) = decodeEntryName(bytes.copyOfRange(30, 30 + nameLen), (gpFlag and 0x0800) != 0)
            sanitizeEntryName(raw) to gb
        } else "" to false
        return ZipEntryMeta(
            name = name,
            isDirectory = name.endsWith("/"),
            gpFlag = gpFlag,
            compressionMethod = method,
            compressedSize = compSize,
            uncompressedSize = uncompSize,
            utf8Name = (gpFlag and 0x0800) != 0,
            usedGb18030Fallback = usedGb18030,
        )
    }

    private fun decodeEntryName(bytes: ByteArray, utf8Flag: Boolean): Pair<String, Boolean> {
        if (utf8Flag) return String(bytes, Charsets.UTF_8) to false
        return try {
            Charsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes))
                .toString() to false
        } catch (_: CharacterCodingException) {
            String(bytes, Charset.forName("GB18030")) to true
        }
    }

    private fun u16(bytes: ByteArray, offset: Int): Int =
        (bytes[offset].toInt() and 0xFF) or ((bytes[offset + 1].toInt() and 0xFF) shl 8)

    private fun u32(bytes: ByteArray, offset: Int): Long =
        (bytes[offset].toLong() and 0xFFL) or
            ((bytes[offset + 1].toLong() and 0xFFL) shl 8) or
            ((bytes[offset + 2].toLong() and 0xFFL) shl 16) or
            ((bytes[offset + 3].toLong() and 0xFFL) shl 24)
}
