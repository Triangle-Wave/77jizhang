package net.ankio.ledger.data

import net.ankio.ledger.core.BillTags
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import java.math.BigDecimal
import java.math.RoundingMode
import java.text.ParsePosition
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.UUID

/**
 * Imports exports from mainstream Chinese bookkeeping apps (一木记账 / 鲨鱼记账 / 随手记)
 * and supports interactive column mapping for arbitrary tabular CSV/XLSX statements.
 */
object CompetitorStatementImport {
    private const val MAX_HEADER_SCAN_ROWS = 15
    private const val MAX_DATA_ROWS = 50_000

    enum class DirectionMode(val key: String, val label: String) {
        COLUMN("COLUMN", "按收支类型列识别"),
        SIGNED_AMOUNT("SIGNED_AMOUNT", "按金额正负识别（负支出/正收入）"),
        EXPENSE_ONLY("EXPENSE_ONLY", "全部视为支出"),
        INCOME_ONLY("INCOME_ONLY", "全部视为收入"),
    }

    data class ColumnMapping(
        val headerRowIndex: Int,
        val timeCol: Int,
        val amountCol: Int,
        val directionMode: DirectionMode,
        val directionCol: Int = -1,
        val categoryCol: Int = -1,
        val merchantCol: Int = -1,
        val noteCol: Int = -1,
        val tagCol: Int = -1,
        val subCategoryCol: Int = -1,
    )

    data class UnmappedTable(
        val rows: List<List<String>>,
        val headerRowIndex: Int,
        val headers: List<String>,
        val sampleRows: List<List<String>>,
        val suggested: ColumnMapping,
    )

    private enum class Preset(val key: String, val displayName: String) {
        YIMU("yimu", "一木记账账单"),
        SHAYU("shayu", "鲨鱼记账账单"),
        SUISHOUJI("suishouji", "随手记账单"),
    }

    private data class PresetSchema(
        val preset: Preset,
        val headerRowIndex: Int,
        val timeCol: Int,
        val directionCol: Int,
        val amountCol: Int,
        val categoryCol: Int,
        val subCategoryCol: Int,
        val merchantCol: Int,
        val noteCol: Int,
        val tagCol: Int,
    )

    private val builtInIncomeCategories = setOf("工资", "奖金", "礼物", "退款", "其他收入")

    private val neutralKeywords = setOf(
        "转账", "内部转账", "账户互转", "余额变更", "余额调整", "信用卡还款",
        "还款", "借入", "借出", "代付", "应收", "应付", "不计收支", "资金转移",
    )

    private val tagSplitRegex = Regex("[,，、/\\s;；]+")

    private val fullDatePatterns = listOf(
        "yyyy-MM-dd HH:mm:ss",
        "yyyy-MM-dd HH:mm",
        "yyyy/MM/dd HH:mm:ss",
        "yyyy/MM/dd HH:mm",
        "yyyy.MM.dd HH:mm:ss",
        "yyyy.MM.dd HH:mm",
        "yyyy-M-d HH:mm:ss",
        "yyyy-M-d HH:mm",
        "yyyy/M/d HH:mm:ss",
        "yyyy/M/d HH:mm",
        "yyyy年M月d日 HH:mm:ss",
        "yyyy年M月d日 HH:mm",
    )

    private val dateOnlyPatterns = listOf(
        "yyyy-MM-dd",
        "yyyy/MM/dd",
        "yyyy.MM.dd",
        "yyyy-M-d",
        "yyyy/M/d",
        "yyyy年M月d日",
    )

    fun tryReadPresetRows(
        rows: List<List<String>>,
        customCategories: List<CustomCategory> = emptyList(),
        merchantRules: Map<String, String> = emptyMap(),
    ): LedgerCsvImport.Document? {
        val schema = detectPreset(rows) ?: return null
        val dataRows = rows.drop(schema.headerRowIndex + 1)
        require(dataRows.size <= MAX_DATA_ROWS) { "最多导入 $MAX_DATA_ROWS 笔，请分批导入" }
        val records = mutableListOf<LedgerRecord>()
        val errors = mutableListOf<LedgerCsvImport.RowError>()
        val occurrences = mutableMapOf<String, Int>()
        var skippedNeutral = 0

        for ((idx, rawRow) in dataRows.withIndex()) {
            val rowNumber = schema.headerRowIndex + idx + 2
            val row = rawRow.map { cleanCell(it) }
            if (row.all { it.isBlank() }) continue
            try {
                val parsed = parseRow(
                    row = row,
                    formatKey = schema.preset.key,
                    origin = "csv:${schema.preset.key}",
                    timeCol = schema.timeCol,
                    amountCol = schema.amountCol,
                    directionMode = DirectionMode.COLUMN,
                    directionCol = schema.directionCol,
                    categoryCol = schema.categoryCol,
                    subCategoryCol = schema.subCategoryCol,
                    merchantCol = schema.merchantCol,
                    noteCol = schema.noteCol,
                    tagCol = schema.tagCol,
                    customCategories = customCategories,
                    merchantRules = merchantRules,
                    occurrences = occurrences,
                )
                if (parsed == null) skippedNeutral++ else records.add(parsed)
            } catch (error: IllegalArgumentException) {
                errors.add(LedgerCsvImport.RowError(rowNumber, error.message ?: "字段无效"))
            }
        }

        return LedgerCsvImport.Document(
            format = schema.preset.displayName,
            records = records,
            errors = errors,
            totalRows = dataRows.count { line -> line.any { it.isNotBlank() } },
            skippedNeutral = skippedNeutral,
        )
    }

    fun inspectUnrecognized(rows: List<List<String>>): UnmappedTable? {
        if (rows.size < 2) return null
        var headerRowIndex = -1
        var fallbackIndex = -1
        val scanLimit = minOf(rows.size - 1, MAX_HEADER_SCAN_ROWS)
        for (i in 0 until scanLimit) {
            val cleaned = rows[i].map { cleanCell(it) }
            val nonBlankCount = cleaned.count { it.isNotEmpty() }
            if (cleaned.size in 2..32 && nonBlankCount >= 3) {
                headerRowIndex = i
                break
            }
            if (fallbackIndex < 0 && cleaned.size in 2..32 && nonBlankCount >= 2) {
                fallbackIndex = i
            }
        }
        if (headerRowIndex < 0) headerRowIndex = fallbackIndex
        if (headerRowIndex < 0 || headerRowIndex >= rows.size - 1) return null

        val headers = rows[headerRowIndex].mapIndexed { index, raw ->
            cleanCell(raw).ifEmpty { "第 ${index + 1} 列" }
        }
        val sampleRows = rows.drop(headerRowIndex + 1)
            .filter { row -> row.any { it.isNotBlank() } }
            .take(3)
            .map { row -> headers.indices.map { col -> cleanCell(row.getOrElse(col) { "" }) } }
        if (sampleRows.isEmpty()) return null

        val usedCols = mutableSetOf<Int>()
        val timeCol = guessColumn(headers, usedCols, "时间", "日期", "time", "date")
            .takeIf { it >= 0 } ?: 0
        usedCols.add(timeCol)
        val amountCol = guessColumn(headers, usedCols, "金额", "实付", "amount", "money", "price", "费用")
            .takeIf { it >= 0 }
            ?: headers.indices.firstOrNull { it !in usedCols }
            ?: 0
        usedCols.add(amountCol)
        val directionCol = guessColumn(headers, usedCols, "收支类型", "交易类型", "收支", "方向", "类型", "type")
            .also { if (it >= 0) usedCols.add(it) }
        val categoryCol = guessColumn(headers, usedCols, "分类", "类别", "类目", "category")
            .also { if (it >= 0) usedCols.add(it) }
        val subCategoryCol = guessColumn(headers, usedCols, "二级分类", "二级类别", "子分类", "子类", "subcategory")
            .also { if (it >= 0) usedCols.add(it) }
        val merchantCol = guessColumn(headers, usedCols, "商户", "商家", "交易对方", "对方", "店铺", "消费场所", "场所", "merchant", "payee")
            .also { if (it >= 0) usedCols.add(it) }
        val noteCol = guessColumn(headers, usedCols, "备注", "说明", "摘要", "商品", "note", "memo")
            .also { if (it >= 0) usedCols.add(it) }
        val tagCol = guessColumn(headers, usedCols, "标签", "tag")

        val directionMode = when {
            directionCol >= 0 -> DirectionMode.COLUMN
            sampleRows.any { row -> row.getOrNull(amountCol)?.trim()?.startsWith("-") == true } ->
                DirectionMode.SIGNED_AMOUNT
            else -> DirectionMode.EXPENSE_ONLY
        }

        return UnmappedTable(
            rows = rows,
            headerRowIndex = headerRowIndex,
            headers = headers,
            sampleRows = sampleRows,
            suggested = ColumnMapping(
                headerRowIndex = headerRowIndex,
                timeCol = timeCol,
                amountCol = amountCol,
                directionMode = directionMode,
                directionCol = directionCol,
                categoryCol = categoryCol,
                merchantCol = merchantCol,
                noteCol = noteCol,
                tagCol = tagCol,
                subCategoryCol = subCategoryCol,
            ),
        )
    }

    fun parseWithMapping(
        rows: List<List<String>>,
        mapping: ColumnMapping,
        customCategories: List<CustomCategory> = emptyList(),
        merchantRules: Map<String, String> = emptyMap(),
    ): LedgerCsvImport.Document {
        require(mapping.headerRowIndex in 0 until rows.size) { "表头行位置无效" }
        val headers = rows[mapping.headerRowIndex]
        require(mapping.timeCol in headers.indices && mapping.amountCol in headers.indices) {
            "请选择有效的时间列与金额列"
        }
        require(mapping.timeCol != mapping.amountCol) { "时间列与金额列不能相同" }
        if (mapping.directionMode == DirectionMode.COLUMN) {
            require(mapping.directionCol in headers.indices) { "请选择有效的收支类型列" }
        }
        val dataRows = rows.drop(mapping.headerRowIndex + 1)
        require(dataRows.size <= MAX_DATA_ROWS) { "最多导入 $MAX_DATA_ROWS 笔，请分批导入" }

        val records = mutableListOf<LedgerRecord>()
        val errors = mutableListOf<LedgerCsvImport.RowError>()
        val occurrences = mutableMapOf<String, Int>()
        var skippedNeutral = 0
        var totalRows = 0

        for ((idx, rawRow) in dataRows.withIndex()) {
            val rowNumber = mapping.headerRowIndex + idx + 2
            val row = rawRow.map { cleanCell(it) }
            if (row.all { it.isBlank() }) continue
            totalRows++
            try {
                val parsed = parseRow(
                    row = row,
                    formatKey = "mapped",
                    origin = "csv:custom",
                    timeCol = mapping.timeCol,
                    amountCol = mapping.amountCol,
                    directionMode = mapping.directionMode,
                    directionCol = mapping.directionCol,
                    categoryCol = mapping.categoryCol,
                    subCategoryCol = mapping.subCategoryCol,
                    merchantCol = mapping.merchantCol,
                    noteCol = mapping.noteCol,
                    tagCol = mapping.tagCol,
                    customCategories = customCategories,
                    merchantRules = merchantRules,
                    occurrences = occurrences,
                )
                if (parsed == null) skippedNeutral++ else records.add(parsed)
            } catch (error: IllegalArgumentException) {
                errors.add(LedgerCsvImport.RowError(rowNumber, error.message ?: "字段无效"))
            }
        }

        return LedgerCsvImport.Document(
            format = "自定义列映射导入",
            records = records,
            errors = errors,
            totalRows = totalRows,
            skippedNeutral = skippedNeutral,
        )
    }

    private fun detectPreset(rows: List<List<String>>): PresetSchema? {
        val scanLimit = minOf(rows.size - 1, MAX_HEADER_SCAN_ROWS)
        for (i in 0 until scanLimit) {
            val header = rows[i].map { cleanCell(it) }
            if (header.size < 4) continue
            val map = buildMap {
                header.forEachIndexed { idx, name ->
                    if (name.isNotEmpty() && name !in this) put(name, idx)
                }
            }
            val names = map.keys

            // Exclude 77记账通用 CSV and 钱迹 V10 which are handled strictly by LedgerCsvImport
            val isQianji = setOf("时间", "分类", "二级分类", "类型", "金额", "账户1").all { it in names }
            val isOwn = setOf("时间", "分类", "类型", "金额", "币种", "账单UID").all { it in names }
            if (isQianji || isOwn) return null

            // 1. 随手记
            val ssjTime = map["日期"] ?: map["交易时间"]
            val ssjDir = map["交易类型"]
            val ssjCat = map["分类"] ?: map["类别"]
            val ssjAmt = map["金额"] ?: map["金额(元)"]
            if (ssjTime != null && ssjDir != null && ssjCat != null && ssjAmt != null &&
                ("账户" in names || "账户1" in names)
            ) {
                return PresetSchema(
                    preset = Preset.SUISHOUJI,
                    headerRowIndex = i,
                    timeCol = ssjTime,
                    directionCol = ssjDir,
                    amountCol = ssjAmt,
                    categoryCol = ssjCat,
                    subCategoryCol = map["子分类"] ?: map["二级分类"] ?: -1,
                    merchantCol = map["商家"] ?: map["商户"] ?: -1,
                    noteCol = map["备注"] ?: -1,
                    tagCol = map["标签"] ?: -1,
                )
            }

            // 2. 一木记账
            val ymTime = map["日期"] ?: map["记账时间"] ?: map["时间"]
            val ymDir = map["收支类型"] ?: map["收支"]
            val ymAmt = map["金额"] ?: map["金额(元)"]
            val ymCat = map["类别"] ?: map["分类"]
            if (ymTime != null && ymDir != null && ymAmt != null && ymCat != null &&
                anyHeaderIn(names, "二级类别", "子类", "账户", "商家", "标签", "账单来源")
            ) {
                return PresetSchema(
                    preset = Preset.YIMU,
                    headerRowIndex = i,
                    timeCol = ymTime,
                    directionCol = ymDir,
                    amountCol = ymAmt,
                    categoryCol = ymCat,
                    subCategoryCol = map["二级类别"] ?: map["子类"] ?: -1,
                    merchantCol = map["商家"] ?: map["商户"] ?: -1,
                    noteCol = map["备注"] ?: -1,
                    tagCol = map["标签"] ?: -1,
                )
            }

            // 3. 鲨鱼记账
            val syTime = map["日期"] ?: map["时间"] ?: map["记账日期"]
            val syDir = map["收支类型"] ?: map["收支"] ?: map["类型"]
            val syCat = map["类别"] ?: map["分类"]
            val syAmt = map["金额"] ?: map["金额(元)"]
            val syNote = map["备注"]
            if (syTime != null && syDir != null && syCat != null && syAmt != null &&
                syNote != null && header.size in 4..8
            ) {
                return PresetSchema(
                    preset = Preset.SHAYU,
                    headerRowIndex = i,
                    timeCol = syTime,
                    directionCol = syDir,
                    amountCol = syAmt,
                    categoryCol = syCat,
                    subCategoryCol = map["二级分类"] ?: map["子类"] ?: -1,
                    merchantCol = map["商家"] ?: map["商户"] ?: -1,
                    noteCol = syNote,
                    tagCol = map["标签"] ?: -1,
                )
            }
        }
        return null
    }

    private fun parseRow(
        row: List<String>,
        formatKey: String,
        origin: String,
        timeCol: Int,
        amountCol: Int,
        directionMode: DirectionMode,
        directionCol: Int,
        categoryCol: Int,
        subCategoryCol: Int,
        merchantCol: Int,
        noteCol: Int,
        tagCol: Int,
        customCategories: List<CustomCategory>,
        merchantRules: Map<String, String>,
        occurrences: MutableMap<String, Int>,
    ): LedgerRecord? {
        fun col(index: Int): String = if (index in row.indices) row[index].trim() else ""

        val rawTime = col(timeCol)
        val rawAmount = col(amountCol)
        val rawDir = col(directionCol)
        val rawCategory = col(categoryCol)
        val rawSubCategory = col(subCategoryCol)
        val rawMerchant = col(merchantCol)
        val rawNote = col(noteCol)
        val rawTags = col(tagCol)

        if (isNeutralRow(rawDir, rawCategory, directionMode)) return null

        val (direction, absAmountCents) = resolveDirectionAndAmount(rawDir, rawAmount, directionMode)
            ?: return null

        val (occurredAt, timeExplicit) = parseFlexibleDate(rawTime)
        val merchant = rawMerchant.takeIf { it.isNotEmpty() && it != "/" }
            ?: rawSubCategory.takeIf { it.isNotEmpty() && it != "/" }
            ?: rawCategory.takeIf { it.isNotEmpty() && it != "/" }
            ?: "导入账单"

        val isRefundHint = rawDir.contains("退款") || rawDir.contains("退货")
        val resolvedCategory = if (isRefundHint && direction == Direction.INCOME) {
            "退款"
        } else {
            resolveCategory(
                direction = direction,
                hints = listOf(rawCategory, rawSubCategory),
                customCategories = customCategories,
                merchant = merchant,
                merchantRules = merchantRules,
            )
        }

        val resolvedSubCategory = if (
            rawSubCategory.isNotEmpty() && rawSubCategory != "/" &&
            rawSubCategory != resolvedCategory && rawSubCategory != merchant
        ) {
            SubcategoryCatalog.sanitizeOptional(rawSubCategory)
        } else ""

        val noteParts = buildList {
            if (rawNote.isNotEmpty() && rawNote != "/") add(rawNote)
        }
        val baseNote = noteParts.joinToString("；")
        val tagList = if (rawTags.isNotEmpty() && rawTags != "/") {
            rawTags.split(tagSplitRegex).filter { it.isNotBlank() }
        } else {
            emptyList()
        }
        val finalNote = BillTags.appendImportedTags(baseNote, tagList, maxLength = 500)

        val signature = listOf(
            formatKey,
            occurredAt.toString(),
            direction.name,
            absAmountCents.toString(),
            resolvedCategory,
            resolvedSubCategory,
            merchant,
            finalNote,
        ).joinToString("") { "${it.length}:$it" }
        val occurrence = occurrences.getOrDefault(signature, 0)
        occurrences[signature] = occurrence + 1
        val uid = UUID.nameUUIDFromBytes(
            "$formatKey-import\u0000$signature\u0000$occurrence".toByteArray(),
        ).toString()

        return LedgerRecord(
            uid = uid,
            capture = Capture(Source.MANUAL, origin, "", occurredAt),
            bill = ParsedBill(
                amountCents = absAmountCents,
                direction = direction,
                merchant = merchant.take(1024),
                category = resolvedCategory,
                occurredAt = occurredAt,
                transactionId = null,
                reliable = true,
                reason = "",
                timeExplicit = timeExplicit,
            ),
            state = RecordState.POSTED,
            note = finalNote,
            subCategory = resolvedSubCategory,
        )
    }

    private fun isNeutralRow(rawDir: String, rawCategory: String, mode: DirectionMode): Boolean {
        val dir = rawDir.trim()
        val cat = rawCategory.trim()
        if (mode == DirectionMode.COLUMN) {
            if (neutralKeywords.any { dir.contains(it, ignoreCase = true) }) return true
            if (dir.isEmpty() && neutralKeywords.any { cat.contains(it, ignoreCase = true) }) return true
        } else if (neutralKeywords.any { dir.equals(it, ignoreCase = true) || cat.equals(it, ignoreCase = true) }) {
            return true
        }
        return false
    }

    private fun resolveDirectionAndAmount(
        rawDir: String,
        rawAmount: String,
        mode: DirectionMode,
    ): Pair<Direction, Long>? {
        val cleaned = rawAmount.trim()
            .removePrefix("¥").removePrefix("￥")
            .removePrefix("RMB").removePrefix("CNY")
            .replace(",", "").trim()
        val sign = when {
            cleaned.startsWith("-") -> -1
            cleaned.startsWith("+") -> 1
            else -> 0
        }
        val unsigned = cleaned.removePrefix("-").removePrefix("+").trim()
        val cents = if (unsigned.matches(Regex("[0-9]+(?:\\.[0-9]{1,2})?"))) {
            val parts = unsigned.split('.')
            val whole = parts[0].toLongOrNull() ?: throw IllegalArgumentException("金额过大")
            require(whole <= Money.MAX_CENTS / 100) { "金额过大" }
            whole * 100 + (parts.getOrNull(1) ?: "").padEnd(2, '0').toLong()
        } else {
            val decimal = unsigned.toBigDecimalOrNull() ?: throw IllegalArgumentException("金额格式无效：$rawAmount")
            require(decimal >= BigDecimal.ZERO) { "金额格式无效：$rawAmount" }
            val scaled = decimal.multiply(BigDecimal(100))
            val rounded = scaled.setScale(0, RoundingMode.HALF_UP)
            require(scaled.subtract(rounded).abs() <= BigDecimal("0.000001")) { "金额格式无效：$rawAmount" }
            runCatching { rounded.longValueExact() }.getOrElse { throw IllegalArgumentException("金额过大") }
        }
        require(cents in 1L..Money.MAX_CENTS) { "金额须大于零" }

        val dir = when (mode) {
            DirectionMode.EXPENSE_ONLY -> Direction.EXPENSE
            DirectionMode.INCOME_ONLY -> Direction.INCOME
            DirectionMode.SIGNED_AMOUNT -> if (sign < 0) Direction.EXPENSE else Direction.INCOME
            DirectionMode.COLUMN -> {
                val text = rawDir.trim()
                when {
                    text in setOf("支出", "消费", "付款", "出账", "EXPENSE") ||
                        text.contains("支出") -> Direction.EXPENSE
                    text in setOf("收入", "入账", "收款", "退款", "退货", "退款收入", "INCOME") ||
                        text.contains("收入") || text.contains("退款") || text.contains("退货") -> Direction.INCOME
                    text.isEmpty() && sign != 0 -> if (sign < 0) Direction.EXPENSE else Direction.INCOME
                    else -> throw IllegalArgumentException("收支类型不支持：$text")
                }
            }
        }
        return dir to cents
    }

    private fun parseFlexibleDate(raw: String): Pair<Long, Boolean> {
        val trimmed = raw.trim().replace(Regex("\\s+"), " ")
        require(trimmed.isNotEmpty()) { "交易时间不能为空" }
        for (pattern in fullDatePatterns) {
            parseWithPattern(trimmed, pattern)?.let { return it to true }
        }
        for (pattern in dateOnlyPatterns) {
            parseWithPattern(trimmed, pattern)?.let { parsedMillis ->
                // Place date-only records at local noon so timezone offsets never drift the calendar day
                return (parsedMillis + 12L * 3600_000L) to false
            }
        }
        if (trimmed.matches(Regex("[0-9]{5}(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?"))) {
            val serial = trimmed.toBigDecimalOrNull()
            if (serial != null && serial >= BigDecimal(25_569) && serial <= BigDecimal(73_050)) {
                val hasClockFraction = serial.stripTrailingZeros().scale() > 0
                OfficialStatementImport.formatExcelSerialDate(trimmed)?.let { formatted ->
                    parseWithPattern(formatted, "yyyy-MM-dd HH:mm:ss")?.let { millis ->
                        return if (hasClockFraction) millis to true else (millis + 12L * 3600_000L) to false
                    }
                }
            }
        }
        throw IllegalArgumentException("交易时间格式无法识别：$raw")
    }

    private fun parseWithPattern(value: String, pattern: String): Long? {
        val format = SimpleDateFormat(pattern, Locale.ROOT).apply { isLenient = false }
        val pos = ParsePosition(0)
        val parsed = format.parse(value, pos) ?: return null
        if (pos.index != value.length) return null
        val millis = parsed.time
        return millis.takeIf { it in 1L..4_102_444_800_000L }
    }

    private fun resolveCategory(
        direction: Direction,
        hints: List<String>,
        customCategories: List<CustomCategory>,
        merchant: String,
        merchantRules: Map<String, String>,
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
        val cleanHints = hints.filter { it.isNotBlank() && it != "/" }
        for (hint in cleanHints) {
            customForDirection.firstOrNull { it.name == hint }?.let { return it.name }
            if (direction == Direction.EXPENSE && hint in LedgerPlans.builtInExpenseCategories) return hint
            if (direction == Direction.INCOME && hint in builtInIncomeCategories) return hint
        }
        val combined = cleanHints.joinToString(" ")
        customForDirection.firstOrNull { combined.contains(it.name) }?.let { return it.name }

        return if (direction == Direction.INCOME) {
            when {
                hasAny(combined, "工资", "薪资", "薪水", "兼职", "发薪") -> "工资"
                hasAny(combined, "奖金", "绩效", "补贴", "分红", "利息", "理财", "收益") -> "奖金"
                hasAny(combined, "红包", "礼物", "礼金", "亲友") -> "礼物"
                hasAny(combined, "退款", "退货", "退费", "返现") -> "退款"
                else -> "其他收入"
            }
        } else {
            when {
                hasAny(combined, "餐饮", "三餐", "早", "午", "晚", "外卖", "美食", "零食", "饮料", "咖啡", "奶茶", "水果", "买菜", "烟酒") -> "餐饮"
                hasAny(combined, "交通", "打车", "出行", "公交", "地铁", "加油", "停车", "火车", "机票", "高铁", "单车") -> "交通"
                hasAny(combined, "服饰", "衣服", "鞋帽", "穿搭", "鞋包") -> "服饰"
                hasAny(combined, "日用", "生活用品", "居家", "百货", "超市", "家居") -> "日用"
                hasAny(combined, "住房", "房租", "水电", "物业", "宽带", "装修", "燃气", "住宿") -> "居住"
                hasAny(combined, "娱乐", "电影", "游戏", "旅游", "旅行", "社交", "聚会", "运动", "健身", "会员") -> "娱乐"
                hasAny(combined, "医疗", "看病", "药品", "药店", "医院", "体检") -> "医疗"
                hasAny(combined, "教育", "学习", "书籍", "培训", "课程") -> "教育"
                hasAny(combined, "通讯", "话费", "流量", "快递", "邮寄") -> "通讯"
                hasAny(combined, "人情", "礼金", "红包", "孝敬", "长辈", "送礼") -> "人情"
                hasAny(combined, "购物", "数码", "美妆", "护肤", "淘宝", "京东", "拼多多", "家电", "办公") -> "购物"
                else -> "其他"
            }
        }
    }

    private fun guessColumn(headers: List<String>, excluded: Set<Int>, vararg keywords: String): Int {
        for (keyword in keywords) {
            val exact = headers.indices.firstOrNull { it !in excluded && headers[it].equals(keyword, ignoreCase = true) }
            if (exact != null) return exact
        }
        for (keyword in keywords) {
            val partial = headers.indices.firstOrNull { it !in excluded && headers[it].contains(keyword, ignoreCase = true) }
            if (partial != null) return partial
        }
        return -1
    }

    private fun anyHeaderIn(names: Set<String>, vararg candidates: String): Boolean =
        candidates.any { it in names }

    private fun hasAny(text: String, vararg keywords: String): Boolean =
        keywords.any { text.contains(it, ignoreCase = true) }

    private fun cleanCell(raw: String): String {
        val trimmed = raw.trim().removePrefix("\uFEFF")
        return if (trimmed.startsWith("'")) {
            val rest = trimmed.substring(1)
            if (rest.startsWith("'") || (rest.length >= 15 && rest.all(Char::isDigit)) ||
                rest.trimStart().firstOrNull() in listOf('=', '+', '-', '@')
            ) rest else trimmed
        } else {
            trimmed
        }
    }
}
