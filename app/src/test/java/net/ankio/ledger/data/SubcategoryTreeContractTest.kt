package net.ankio.ledger.data

import net.ankio.ledger.cloud.CloudPlans
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.UUID

class SubcategoryTreeContractTest {

    @Test
    fun subcategoryCatalogResolvesPresetsOverridesTombstonesAndValidation() {
        val defaults = SubcategoryCatalog.resolveForParent(Direction.EXPENSE, "餐饮", emptyList())
        assertEquals(listOf("三餐", "咖啡茶饮", "外卖水果", "聚餐"), defaults)

        val customRows = listOf(
            CustomSubcategoryRow(Direction.EXPENSE, "餐饮", "咖啡茶饮", sortOrder = 10, isHidden = true),
            CustomSubcategoryRow(Direction.EXPENSE, "餐饮", "夜宵", sortOrder = 5, isHidden = false),
            CustomSubcategoryRow(Direction.EXPENSE, "宠物", "猫砂粮罐", sortOrder = 10, isHidden = false),
        )
        val resolved = SubcategoryCatalog.resolveForParent(Direction.EXPENSE, "餐饮", customRows)
        assertEquals(listOf("夜宵", "三餐", "外卖水果", "聚餐"), resolved)

        val allExpense = SubcategoryCatalog.resolveAllForDirection(
            Direction.EXPENSE,
            listOf("餐饮", "交通"),
            customRows,
        )
        assertEquals(listOf("夜宵", "三餐", "外卖水果", "聚餐"), allExpense["餐饮"])
        assertEquals(listOf("猫砂粮罐"), allExpense["宠物"])

        assertEquals("咖啡 茶饮", SubcategoryCatalog.sanitizeOptional("  咖啡/茶饮 \n "))
        assertThrows(IllegalArgumentException::class.java) {
            CustomSubcategoryRow(Direction.EXPENSE, "餐饮", "咖啡/茶饮").validate()
        }
        assertThrows(IllegalArgumentException::class.java) {
            CustomSubcategoryRow(Direction.EXPENSE, "餐饮", "").validate()
        }
    }

    @Test
    fun csvExportAndImportPreserveParentAndSubcategoryWithoutBreakingLegacyColumns() {
        val uid = UUID.randomUUID().toString()
        val bookUid = UUID.randomUUID().toString().lowercase()
        val coffeeRecord = LedgerRecord(
            uid = uid,
            capture = Capture(Source.MANUAL, "app", "manual", 1_768_435_200_000L),
            bill = ParsedBill(3850L, Direction.EXPENSE, "瑞幸咖啡", "餐饮", 1_768_435_200_000L, null, true, "", true),
            state = RecordState.POSTED,
            note = "生椰拿铁 #下午茶",
            bookUid = bookUid,
            subCategory = "咖啡茶饮",
        )

        val outGeneral = ByteArrayOutputStream()
        assertEquals(
            1,
            LedgerCsvExport.write(
                listOf(coffeeRecord),
                LedgerCsvExport.Format.GENERAL,
                outGeneral,
                bookNames = mapOf(bookUid to "日常账本"),
            ),
        )
        val generalLines = String(outGeneral.toByteArray(), Charsets.UTF_8)
            .removePrefix("\uFEFF")
            .trimEnd()
            .split("\r\n")
        val headers = generalLines[0].split(",").map { it.trim('"') }
        val values = generalLines[1].split(",").map { it.trim('"') }
        assertEquals("金额", headers[3])
        assertEquals("二级分类", headers[headers.size - 2])
        assertEquals("账本", headers.last())
        val map = headers.zip(values).toMap()
        assertEquals("餐饮", map["分类"])
        assertEquals("咖啡茶饮", map["二级分类"])
        assertEquals("日常账本", map["账本"])

        val importedGeneral = LedgerCsvImport.read(outGeneral.toByteArray().inputStream())
        assertTrue(importedGeneral.errors.isEmpty())
        assertEquals(1, importedGeneral.records.size)
        assertEquals("餐饮", importedGeneral.records[0].bill.category)
        assertEquals("咖啡茶饮", importedGeneral.records[0].subCategory)

        val outQianji = ByteArrayOutputStream()
        assertEquals(1, LedgerCsvExport.write(listOf(coffeeRecord), LedgerCsvExport.Format.QIANJI, outQianji))
        val qjLines = String(outQianji.toByteArray(), Charsets.UTF_8)
            .removePrefix("\uFEFF")
            .trimEnd()
            .split("\r\n")
        val qjHeaders = qjLines[0].split(",").map { it.trim('"') }
        val qjValues = qjLines[1].split(",").map { it.trim('"') }
        val qjMap = qjHeaders.zip(qjValues).toMap()
        assertEquals("餐饮", qjMap["分类"])
        assertEquals("咖啡茶饮", qjMap["二级分类"])

        val importedQianji = LedgerCsvImport.read(outQianji.toByteArray().inputStream())
        assertTrue(importedQianji.errors.isEmpty())
        assertEquals("餐饮", importedQianji.records[0].bill.category)
        assertEquals("咖啡茶饮", importedQianji.records[0].subCategory)
    }

    @Test
    fun competitorImportAndCloudPlansKeepSubcategoryAndLegacyBackupCompatibility() {
        val customRows = listOf(
            listOf("日期", "金额", "商户", "大类", "子类", "备注"),
            listOf("2026-11-24", "-14.00", "Manner Coffee", "餐饮", "咖啡茶饮", "热拿铁"),
        )
        val table = CompetitorStatementImport.inspectUnrecognized(customRows)!!
        val parsed = CompetitorStatementImport.parseWithMapping(
            rows = customRows,
            mapping = CompetitorStatementImport.ColumnMapping(
                headerRowIndex = table.headerRowIndex,
                timeCol = 0,
                amountCol = 1,
                directionMode = CompetitorStatementImport.DirectionMode.SIGNED_AMOUNT,
                categoryCol = 3,
                merchantCol = 2,
                noteCol = 5,
                subCategoryCol = 4,
            ),
            customCategories = emptyList(),
            merchantRules = emptyMap(),
        )
        assertEquals(1, parsed.records.size)
        assertEquals("餐饮", parsed.records[0].bill.category)
        assertEquals("咖啡茶饮", parsed.records[0].subCategory)

        val subKey1 = CloudPlans.subcategoryKey(Direction.EXPENSE, "餐饮", "咖啡茶饮")
        val subKey2 = CloudPlans.subcategoryKey(Direction.INCOME, "餐饮", "咖啡茶饮")
        assertTrue(Regex("^[0-9a-f]{32}$").matches(subKey1))
        assertFalse(subKey1 == subKey2)

        val ruleKey = CloudPlans.ruleKey("luckin_" + "a".repeat(32))
        val validatedRule = CloudPlans.validateMerchantRuleFields(
            key = ruleKey,
            merchantKey = "luckin_" + "a".repeat(32),
            merchantName = "瑞幸咖啡",
            category = "餐饮",
            updatedAt = 1_769_000_000_000L,
            subCategory = "咖啡茶饮",
        )
        assertEquals("咖啡茶饮", validatedRule.subCategory)

        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMerchantRuleFields(
                key = ruleKey,
                merchantKey = "luckin_" + "a".repeat(32),
                merchantName = "瑞幸咖啡",
                category = "餐饮",
                updatedAt = 1_769_000_000_000L,
                subCategory = " 咖啡茶饮",
            )
        }

        assertTrue(WishBackup.SUBCATEGORIES in WishBackup.names)
        assertFalse(WishBackup.SUBCATEGORIES in WishBackup.requiredNames)
        assertTrue(WishBackup.validPlanDocumentNames(WishBackup.requiredNames))
        assertTrue(WishBackup.validPlanDocumentNames(WishBackup.names))
    }
}
