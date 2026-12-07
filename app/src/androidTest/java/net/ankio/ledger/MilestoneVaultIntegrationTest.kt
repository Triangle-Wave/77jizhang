package net.ankio.ledger

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.data.AccountBucket
import net.ankio.ledger.data.AccountCheckupItem
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.LedgerAccount
import net.ankio.ledger.data.LedgerArchive
import net.ankio.ledger.data.LedgerPlans
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.MilestoneVaultStore
import net.ankio.ledger.data.SubscriptionAndCoolingSentinel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

@RunWith(AndroidJUnit4::class)
class MilestoneVaultIntegrationTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val shanghai = ZoneId.of("Asia/Shanghai")

    @Test
    fun upgradesFromV21AndHandlesIdempotentTableEnsure() {
        val dbName = "ms-upgrade-${UUID.randomUUID()}.db"
        try {
            // Seed a full DB first, drop user_milestones and downgrade version to 21 to exercise real onUpgrade(21 -> 22)
            LedgerStore(context, dbName).use { seed ->
                seed.writableDatabase.apply {
                    execSQL("DROP TABLE IF EXISTS ${MilestoneVaultStore.TABLE_NAME}")
                    version = 21
                }
            }

            LedgerStore(context, dbName).use { upgraded ->
                val db = upgraded.writableDatabase
                assertTrue("DB version must upgrade to at least 22 (actual=${db.version})", db.version >= 22)
                val exists = db.rawQuery(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
                    arrayOf(MilestoneVaultStore.TABLE_NAME),
                ).use { it.moveToFirst() }
                assertTrue("user_milestones must exist after v21 -> v22 upgrade", exists)

                // Re-running ensureTables must stay idempotent without throwing
                MilestoneVaultStore.ensureTables(db)
                assertEquals(0, MilestoneVaultStore.listUnlocked(db).size)
            }
        } finally {
            context.deleteDatabase(dbName)
        }
    }

    @Test
    fun evaluatesAllNinePositiveMilestonesIdempotentlyWithoutDuplicateTriggers() {
        val dbName = "ms-eval-${UUID.randomUUID()}.db"
        val oct10 = LocalDate.of(2026, 10, 10).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()
        val nov24 = LocalDate.of(2026, 11, 24).atTime(15, 30).atZone(shanghai).toInstant().toEpochMilli()
        try {
            LedgerStore(context, dbName).use { store ->
                assertTrue(MilestoneVaultStore.evaluateAndUnlock(store, nov24, shanghai).isEmpty())

                fun addExpense(at: Long, cents: Long = 10_000L, merchant: String = "食堂") {
                    store.saveEdited(
                        LedgerRecord(
                            capture = Capture(Source.MANUAL, "manual", "", at),
                            bill = ParsedBill(cents, Direction.EXPENSE, merchant, "餐饮", at, null, true, "", true),
                            state = RecordState.POSTED,
                        ),
                    )
                }

                // 1. Add 9 expenses in Oct 2026 + Oct budget ¥5,000 -> FIRST_RECORD unlocks, BUDGET_SURPLUS waits for >=10 bills
                LedgerPlans(store).setBudget(
                    "2026-10",
                    500_000L,
                    LedgerPlans.BudgetSettings(carryForward = false, warnAt80 = true, limits = emptyMap()),
                )
                repeat(9) { idx -> addExpense(oct10 + idx * 60_000L, 10_000L, "餐饮$idx") }

                val step1 = MilestoneVaultStore.evaluateAndUnlock(store, nov24, shanghai)
                assertEquals(listOf(MilestoneVaultStore.CODE_FIRST_RECORD), step1.map { it.code })
                // Re-evaluation returns empty immediately (idempotent)
                assertTrue(MilestoneVaultStore.evaluateAndUnlock(store, nov24 + 5_000L, shanghai).isEmpty())

                // 2. Add 10th bill in Oct 2026 (¥1,000 total vs ¥5,000 budget => 80% surplus >= 15%) -> BUDGET_SURPLUS unlocks
                addExpense(oct10 + 600_000L, 10_000L, "餐饮10")
                val step2 = MilestoneVaultStore.evaluateAndUnlock(store, nov24 + 10_000L, shanghai)
                assertEquals(listOf(MilestoneVaultStore.CODE_BUDGET_SURPLUS), step2.map { it.code })

                // 3. Cooling saver threshold: ¥300 ABANDONED must NOT unlock; +¥328 ABANDONED (>= ¥500) unlocks COOLING_SAVER
                val c1 = SubscriptionAndCoolingSentinel.addCoolingItem(store, "耳机", 30_000L, nowMs = nov24 - 900_000L)
                SubscriptionAndCoolingSentinel.resolveCoolingItem(store, c1, "ABANDONED", nowMs = nov24)
                assertTrue(MilestoneVaultStore.evaluateAndUnlock(store, nov24, shanghai).isEmpty())

                val c2 = SubscriptionAndCoolingSentinel.addCoolingItem(store, "机械键盘", 32_800L, nowMs = nov24 - 800_000L)
                SubscriptionAndCoolingSentinel.resolveCoolingItem(store, c2, "ABANDONED", nowMs = nov24)
                val step3 = MilestoneVaultStore.evaluateAndUnlock(store, nov24, shanghai)
                assertEquals(listOf(MilestoneVaultStore.CODE_COOLING_SAVER), step3.map { it.code })
                assertTrue(step3[0].snapshotSummary.contains("¥628"))
                val safeCooling = MilestoneVaultStore.desensitizeSummary(step3[0].code, step3[0].snapshotSummary)
                assertTrue(!safeCooling.contains("¥"))

                // 4. Liquid safety cushion ¥120,000 + asset checkup -> FIRST_CHECKUP + RUNWAY_HALF_YEAR + RUNWAY_ONE_YEAR
                val card = store.saveAccount(
                    LedgerAccount(
                        name = "活钱主卡",
                        amountCents = 12_000_000L,
                        kind = "bank_cmb",
                        type = AccountType.ASSET,
                        bucket = AccountBucket.LIQUID,
                    ),
                    recordedAt = oct10,
                )
                store.commitAccountCheckup(
                    listOf(AccountCheckupItem(id = card.id, uid = card.uid, expectedCents = 12_000_000L, amountCents = 12_000_000L)),
                    recordedAt = nov24,
                )
                val step4 = MilestoneVaultStore.evaluateAndUnlock(store, nov24, shanghai).map { it.code }.toSet()
                assertEquals(
                    setOf(
                        MilestoneVaultStore.CODE_FIRST_CHECKUP,
                        MilestoneVaultStore.CODE_RUNWAY_HALF_YEAR,
                        MilestoneVaultStore.CODE_RUNWAY_ONE_YEAR,
                    ),
                    step4,
                )

                // 5. Span 5 more distinct natural months (May..Sep) & reach 100 valid bills -> SIX_MONTHS + HUNDRED_BILLS
                for (m in 5..9) {
                    val dayMs = LocalDate.of(2026, m, 5).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()
                    addExpense(dayMs, 2_000L, "月度账单$m")
                }
                for (i in 1..85) {
                    addExpense(nov24 - i * 10_000L, 1_500L, "日常小账$i")
                }
                val step5 = MilestoneVaultStore.evaluateAndUnlock(store, nov24, shanghai).map { it.code }.toSet()
                assertEquals(
                    setOf(MilestoneVaultStore.CODE_HUNDRED_BILLS, MilestoneVaultStore.CODE_SIX_MONTHS),
                    step5,
                )

                // 6. Fulfill a wish -> WISH_FULFILLED
                store.writableDatabase.insertOrThrow(
                    "wishes",
                    null,
                    ContentValues().apply {
                        put("uid", UUID.randomUUID().toString())
                        put("name", "日本樱花旅行")
                        put("target", 200_000L)
                        put("icon", "travel")
                        put("mode", "MANUAL")
                        put("remind", 0)
                        put("status", "FULFILLED")
                        put("saved_cents", 200_000L)
                        put("created_at", oct10)
                        put("updated_at", nov24)
                        put("fulfilled_at", nov24)
                    },
                )
                val step6 = MilestoneVaultStore.evaluateAndUnlock(store, nov24, shanghai)
                assertEquals(listOf(MilestoneVaultStore.CODE_WISH_FULFILLED), step6.map { it.code })

                // 7. Co-Creator unlock + idempotency
                val co1 = MilestoneVaultStore.unlockCoCreator(store, "参与 77 共创实验室投票共建", nowMs = nov24)
                assertNotNull(co1)
                assertEquals(MilestoneVaultStore.CODE_CO_CREATOR, co1!!.code)
                val co2 = MilestoneVaultStore.unlockCoCreator(store, "重复点亮测试", nowMs = nov24 + 10_000L)
                assertNull("Second unlockCoCreator must return null", co2)

                val overview = MilestoneVaultStore.overviewJson(store, nov24, shanghai)
                assertEquals(10, overview.getInt("unlockedCount"))
                assertEquals(24, overview.getInt("totalCount"))
                assertTrue(MilestoneVaultStore.evaluateAndUnlock(store, nov24 + 50_000L, shanghai).isEmpty())

                // 8. Verify expanded collector milestones (THREE_BUCKETS, COOLING_MASTER, VAULT_GUARDIAN)
                store.saveAccount(
                    LedgerAccount(
                        name = "稳健理财仓",
                        amountCents = 2_000_000L,
                        kind = "inv_wealth",
                        type = AccountType.ASSET,
                        bucket = AccountBucket.STEADY,
                    ),
                    recordedAt = nov24,
                )
                store.saveAccount(
                    LedgerAccount(
                        name = "长期指数仓",
                        amountCents = 3_000_000L,
                        kind = "inv_fund",
                        type = AccountType.ASSET,
                        bucket = AccountBucket.GROWTH,
                    ),
                    recordedAt = nov24,
                )
                val c3 = SubscriptionAndCoolingSentinel.addCoolingItem(store, "平板电脑", 160_000L, nowMs = nov24 - 500_000L)
                SubscriptionAndCoolingSentinel.resolveCoolingItem(store, c3, "ABANDONED", nowMs = nov24)
                val step8 = MilestoneVaultStore.evaluateAndUnlock(
                    store,
                    nov24 + 60_000L,
                    shanghai,
                    vaultProtected = true,
                ).map { it.code }.toSet()
                assertEquals(
                    setOf(
                        MilestoneVaultStore.CODE_COOLING_MASTER,
                        MilestoneVaultStore.CODE_THREE_BUCKETS,
                        MilestoneVaultStore.CODE_VAULT_GUARDIAN,
                    ),
                    step8,
                )
            }
        } finally {
            context.deleteDatabase(dbName)
        }
    }

    @Test
    fun zipBackupExportRestorePreservesEarliestTimestampAndLegacyCompatibility() {
        val dbA = "ms-zip-a-${UUID.randomUUID()}.db"
        val dbB = "ms-zip-b-${UUID.randomUUID()}.db"
        val dbC = "ms-zip-c-${UUID.randomUUID()}.db"
        val dbLegacy = "ms-zip-legacy-${UUID.randomUUID()}.db"
        val channels = ChannelSettings(context)
        val tEarly = 1_760_000_000_000L
        val tMid = 1_761_000_000_000L
        val tNewer = 1_763_000_000_000L

        try {
            val zipBytes = LedgerStore(context, dbA).use { storeA ->
                val rec = MilestoneVaultStore.UnlockedMilestone(
                    code = MilestoneVaultStore.CODE_FIRST_RECORD,
                    uid = UUID.randomUUID().toString().lowercase(),
                    unlockedAt = tEarly,
                    snapshotSummary = "最早记下第 1 笔账",
                )
                MilestoneVaultStore.mergeMilestone(storeA.writableDatabase, rec)
                MilestoneVaultStore.unlockCoCreator(storeA, "参与 77 共创投票", nowMs = tMid)

                ByteArrayOutputStream().use { out ->
                    LedgerArchive.write(storeA, channels, out)
                    out.toByteArray()
                }
            }

            // 1. Fresh DB restore recovers all unlocked milestones cleanly
            LedgerStore(context, dbB).use { storeB ->
                LedgerArchive.read(ByteArrayInputStream(zipBytes), context.cacheDir).use { prepared ->
                    LedgerArchive.restore(storeB, prepared)
                }
                val restored = MilestoneVaultStore.listUnlocked(storeB.readableDatabase).associateBy { it.code }
                assertEquals(2, restored.size)
                assertEquals(tEarly, restored.getValue(MilestoneVaultStore.CODE_FIRST_RECORD).unlockedAt)
                assertEquals(tMid, restored.getValue(MilestoneVaultStore.CODE_CO_CREATOR).unlockedAt)
            }

            // 2. Merging earlier backup into a store that unlocked later overwrites to earliest timestamp; newer must NOT push forward
            LedgerStore(context, dbC).use { storeC ->
                MilestoneVaultStore.mergeMilestone(
                    storeC.writableDatabase,
                    MilestoneVaultStore.UnlockedMilestone(
                        code = MilestoneVaultStore.CODE_FIRST_RECORD,
                        uid = UUID.randomUUID().toString().lowercase(),
                        unlockedAt = tNewer,
                        snapshotSummary = "较晚重新记录",
                    ),
                )
                LedgerArchive.read(ByteArrayInputStream(zipBytes), context.cacheDir).use { prepared ->
                    LedgerArchive.restore(storeC, prepared)
                }
                val merged = MilestoneVaultStore.listUnlocked(storeC.readableDatabase).associateBy { it.code }
                assertEquals(tEarly, merged.getValue(MilestoneVaultStore.CODE_FIRST_RECORD).unlockedAt)

                // Attempting to merge an even later timestamp directly keeps tEarly
                val changed = MilestoneVaultStore.mergeMilestone(
                    storeC.writableDatabase,
                    MilestoneVaultStore.UnlockedMilestone(
                        code = MilestoneVaultStore.CODE_FIRST_RECORD,
                        uid = UUID.randomUUID().toString().lowercase(),
                        unlockedAt = tNewer + 1_000L,
                        snapshotSummary = "更晚时间",
                    ),
                )
                assertEquals(false, changed)
                assertEquals(
                    tEarly,
                    MilestoneVaultStore.listUnlocked(storeC.readableDatabase)
                        .first { it.code == MilestoneVaultStore.CODE_FIRST_RECORD }.unlockedAt,
                )
            }

            // 3. Legacy ZIP without user_milestones.json restores cleanly with zero crashes
            val legacyZip = stripZipEntry(zipBytes, "user_milestones.json")
            LedgerStore(context, dbLegacy).use { storeLegacy ->
                LedgerArchive.read(ByteArrayInputStream(legacyZip), context.cacheDir).use { prepared ->
                    LedgerArchive.restore(storeLegacy, prepared)
                }
                assertEquals(0, MilestoneVaultStore.listUnlocked(storeLegacy.readableDatabase).size)
            }
        } finally {
            context.deleteDatabase(dbA)
            context.deleteDatabase(dbB)
            context.deleteDatabase(dbC)
            context.deleteDatabase(dbLegacy)
        }
    }

    private fun stripZipEntry(zipBytes: ByteArray, skipName: String): ByteArray {
        val out = ByteArrayOutputStream()
        ZipInputStream(ByteArrayInputStream(zipBytes)).use { zis ->
            ZipOutputStream(out).use { zos ->
                while (true) {
                    val entry = zis.nextEntry ?: break
                    if (entry.name != skipName) {
                        zos.putNextEntry(ZipEntry(entry.name))
                        zis.copyTo(zos)
                        zos.closeEntry()
                    }
                }
            }
        }
        return out.toByteArray()
    }
}
