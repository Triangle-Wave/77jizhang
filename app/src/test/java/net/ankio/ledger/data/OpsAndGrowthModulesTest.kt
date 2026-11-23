package net.ankio.ledger.data

import net.ankio.ledger.cloud.CloudPlans
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.InstallmentPlan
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

class OpsAndGrowthModulesTest {

    @Test
    fun autoBackupHealthEvaluatesOfflineReminderAndFrequency() {
        val now = 1_769_000_000_000L
        val dayMs = 86_400_000L

        // Pure-offline user with >= 5 bills and no backup ever -> overdue reminder triggers.
        val neverBackedUp = AutoBackupManager.evaluateStatus(
            enabled = false,
            frequency = AutoBackupManager.FREQ_WEEKLY,
            hasFolder = false,
            lastAutoAt = 0L,
            lastManualAt = 0L,
            isCloudLinked = false,
            postedBillCount = 8,
            nowMs = now,
        )
        assertTrue(neverBackedUp.overdueReminder)
        assertFalse(neverBackedUp.dueForAutoRun)

        // Cloud-linked users do not see the pure-offline 14-day backup warning.
        val cloudUser = AutoBackupManager.evaluateStatus(
            enabled = false,
            frequency = AutoBackupManager.FREQ_WEEKLY,
            hasFolder = false,
            lastAutoAt = 0L,
            lastManualAt = 0L,
            isCloudLinked = true,
            postedBillCount = 50,
            nowMs = now,
        )
        assertFalse(cloudUser.overdueReminder)

        // Manual ZIP export 3 days ago clears the offline reminder; 15 days ago re-triggers it.
        val recentManual = AutoBackupManager.evaluateStatus(
            enabled = false,
            frequency = AutoBackupManager.FREQ_WEEKLY,
            hasFolder = false,
            lastAutoAt = 0L,
            lastManualAt = now - 3L * dayMs,
            isCloudLinked = false,
            postedBillCount = 20,
            nowMs = now,
        )
        assertFalse(recentManual.overdueReminder)
        assertEquals(3, recentManual.daysSinceLastBackup)

        val staleManual = AutoBackupManager.evaluateStatus(
            enabled = true,
            frequency = AutoBackupManager.FREQ_DAILY,
            hasFolder = true,
            lastAutoAt = now - 2L * dayMs,
            lastManualAt = now - 15L * dayMs,
            isCloudLinked = false,
            postedBillCount = 20,
            nowMs = now,
        )
        assertTrue(staleManual.dueForAutoRun)
        assertFalse(staleManual.overdueReminder) // auto backup was 2 days ago

        val overdueAuto = AutoBackupManager.evaluateStatus(
            enabled = true,
            frequency = AutoBackupManager.FREQ_WEEKLY,
            hasFolder = true,
            lastAutoAt = now - 15L * dayMs,
            lastManualAt = 0L,
            isCloudLinked = false,
            postedBillCount = 20,
            nowMs = now,
        )
        assertTrue(overdueAuto.dueForAutoRun)
        assertTrue(overdueAuto.overdueReminder)
    }

    @Test
    fun csvExportAndImportRoundTripTagsReimburseAuthorAndInstallments() {
        val t1 = 1_768_435_200_000L
        val bookUid = UUID.randomUUID().toString()
        val uid1 = UUID.randomUUID().toString()
        val uid2 = UUID.randomUUID().toString()
        val rPending = LedgerRecord(
            uid = uid1,
            capture = Capture(Source.MANUAL, "app", "", t1),
            bill = ParsedBill(19900L, Direction.EXPENSE, "携程酒店", "居住", t1, null, true, "", true),
            state = RecordState.POSTED,
            note = "上海出差住宿 #出差 #报销",
            bookUid = bookUid,
            reimburseStatus = "PENDING",
            excludeFromBudget = true,
            authorName = "alice",
        )
        val rNormal = LedgerRecord(
            uid = uid2,
            capture = Capture(Source.MANUAL, "app", "", t1 + 3600_000L),
            bill = ParsedBill(3500L, Direction.EXPENSE, "星巴克", "餐饮", t1 + 3600_000L, null, true, "", true),
            state = RecordState.POSTED,
            note = "日常咖啡",
            bookUid = null,
            reimburseStatus = "NONE",
            authorName = "bob",
        )
        val plan = InstallmentPlan(
            recordUid = uid1,
            bookUid = bookUid,
            totalCents = 19900L,
            periods = 12,
            feePerPeriodCents = 0L,
            startMonth = "2026-01",
            budgetAmortized = true,
            updatedAt = t1,
        )

        val pendingSelected = LedgerCsvExport.selectRecordsForScope(
            listOf(rPending, rNormal),
            LedgerCsvExport.Scope.REIMBURSE_PENDING,
            null,
        )
        assertEquals(listOf(rPending), pendingSelected)

        val outGeneral = ByteArrayOutputStream()
        val count = LedgerCsvExport.write(
            records = listOf(rPending),
            format = LedgerCsvExport.Format.GENERAL,
            output = outGeneral,
            bookNames = mapOf(bookUid to "差旅账本"),
            installments = mapOf(uid1 to plan),
        )
        assertEquals(1, count)
        val csvText = String(outGeneral.toByteArray(), Charsets.UTF_8).removePrefix("\uFEFF")
        val lines = csvText.trimEnd().split("\r\n")
        val headers = lines[0].split(",").map { it.trim('"') }
        val row = lines[1].split(",").map { it.trim('"') }
        assertEquals("账本", headers.last())
        val map = headers.zip(row).toMap()
        assertEquals("出差;报销", map["标签"])
        assertEquals("待报销", map["报销状态"])
        assertEquals("alice", map["记录成员"])
        assertEquals("12期", map["分期期数"])
        assertEquals("差旅账本", map["账本"])

        val imported = LedgerCsvImport.read(outGeneral.toByteArray().inputStream())
        assertTrue(imported.errors.isEmpty())
        assertEquals(1, imported.records.size)
        val restored = imported.records.single()
        assertEquals("PENDING", restored.reimburseStatus)
        assertTrue(restored.excludeFromBudget)
        assertEquals("alice", restored.authorName)
        assertEquals("上海出差住宿 #出差 #报销", restored.note)

        val outQianji = ByteArrayOutputStream()
        LedgerCsvExport.write(listOf(rPending), LedgerCsvExport.Format.QIANJI, outQianji)
        val qjLines = String(outQianji.toByteArray(), Charsets.UTF_8).removePrefix("\uFEFF").trimEnd().split("\r\n")
        val qjMap = qjLines[0].split(",").map { it.trim('"') }.zip(qjLines[1].split(",").map { it.trim('"') }).toMap()
        assertEquals("出差;报销", qjMap["标签"])
    }

    @Test
    fun cloudRules2AndWishBackupPlanValidation() {
        val rawKey = "contains:" + "0".repeat(32)
        val itemKey = CloudPlans.ruleKey(rawKey)
        val bookUid = UUID.randomUUID().toString().lowercase()
        val payload = CloudPlans.validateMerchantRuleFields(
            key = itemKey,
            merchantKey = rawKey,
            merchantName = "滴滴",
            category = "交通",
            updatedAt = 1_769_000_000_000L,
            matchMode = "CONTAINS",
            targetBookUid = bookUid,
            autoTag = "差旅",
            autoReimburse = true,
            minAmountCents = 2_000L,
            afterHour = 21,
        )
        assertEquals("CONTAINS", payload.matchMode)
        assertEquals("差旅", payload.autoTag)
        assertTrue(payload.autoReimburse)
        assertEquals(2_000L, payload.minAmountCents)
        assertEquals(21, payload.afterHour)

        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMerchantRuleFields(itemKey, rawKey, "滴滴", "交通", 10L, matchMode = "REGEX")
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMerchantRuleFields(itemKey, rawKey, "滴滴", "交通", 10L, autoTag = "#bad")
        }
        assertThrows(IllegalArgumentException::class.java) {
            CloudPlans.validateMerchantRuleFields(itemKey, rawKey, "滴滴", "交通", 10L, afterHour = 24)
        }

        assertTrue(WishBackup.INSTALLMENT_PLANS in WishBackup.names)
        assertTrue(WishBackup.CREDIT_CARD_CYCLES in WishBackup.names)
        assertTrue(WishBackup.validPlanDocumentNames(WishBackup.names))

        assertEquals(
            listOf("alice", "bob"),
            LedgerStore.normalizeSplitMembers(listOf(" alice ", "alice", "invalid name!", "bob")),
        )
    }
}
