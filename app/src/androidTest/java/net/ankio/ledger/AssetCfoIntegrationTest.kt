package net.ankio.ledger

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.capture.ChannelSettings
import net.ankio.ledger.data.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

@RunWith(AndroidJUnit4::class)
class AssetCfoIntegrationTest {
    private val context: Context get() = ApplicationProvider.getApplicationContext()

    @Test
    fun upgradesFromV15WithWechatMerchantCategoriesAndBackfillsAccountBaselines() {
        val dbName = "upgrade-v15-${UUID.randomUUID()}.db"
        val accountUid = UUID.randomUUID().toString()
        try {
            // Build a v15 database via LedgerStore's schema minus account_snapshots, including wechat_merchant_categories.
            val seedStore = LedgerStore(context, dbName)
            try {
                val db = seedStore.writableDatabase
                db.insertOrThrow("accounts", null, ContentValues().apply {
                    put("uid", accountUid)
                    put("name", "合成工商卡")
                    put("description", "存量账户")
                    put("amount", 680_000L)
                    put("kind", "bank_icbc")
                    put("type", "ASSET")
                })
                db.insertOrThrow("wechat_merchant_categories", null, ContentValues().apply {
                    put("merchant_key", "synthetic_coffee")
                    put("category", "餐饮")
                })
                db.execSQL("DROP TABLE account_snapshots")
                db.version = 15
            } finally {
                seedStore.close()
            }

            // Reopen with v16 LedgerStore: must not fail on existing wechat_merchant_categories, and must backfill CREATED snapshot.
            val upgraded = LedgerStore(context, dbName)
            try {
                val snapshots = upgraded.accountSnapshots()
                assertEquals(1, snapshots.size)
                assertEquals(accountUid, snapshots.single().accountUid)
                assertEquals(AccountSnapshot.EVENT_CREATED, snapshots.single().eventType)
                assertNull(snapshots.single().previousCents)
                assertEquals(680_000L, snapshots.single().amountCents)
            } finally {
                upgraded.close()
            }
        } finally {
            context.deleteDatabase(dbName)
        }
    }

    @Test
    fun sqliteLifecycleAndArchiveRestorePreserveHistoricalCurveAndOldZipCompatibility() {
        val sourceDb = "asset-src-${UUID.randomUUID()}.db"
        val restoredNewDb = "asset-new-${UUID.randomUUID()}.db"
        val restoredOldDb = "asset-old-${UUID.randomUUID()}.db"
        val cacheDir = File(context.cacheDir, "asset-cfo-test-${UUID.randomUUID()}").apply { mkdirs() }
        val channels = ChannelSettings(context)
        try {
            val store = LedgerStore(context, sourceDb)
            val t1 = 1_780_000_000_000L
            val t2 = t1 + 10 * 86_400_000L
            val t3 = t2 + 10 * 86_400_000L
            val t4 = t3 + 10 * 86_400_000L
            try {
                val card = store.saveAccount(
                    LedgerAccount(name = "合成招商卡", description = "储蓄", amountCents = 5_000_000L, kind = "bank_cmb", type = AccountType.ASSET),
                    recordedAt = t1,
                )
                val crypto = store.saveAccount(
                    LedgerAccount(name = "合成加密仓", description = "10,000 USDT @ 7.20", amountCents = 7_200_000L, kind = "cry_binance", type = AccountType.ASSET),
                    recordedAt = t1 + 1_000,
                )
                assertTrue(store.updateAccountBalance(card.id, card.uid, 5_000_000L, 5_500_000L, recordedAt = t2))
                val summary = store.commitAccountCheckup(
                    items = listOf(
                        AccountCheckupItem(card.id, card.uid, 5_500_000L, 5_500_000L),
                        AccountCheckupItem(crypto.id, crypto.uid, 7_200_000L, 7_300_000L, "10,000 USDT @ 7.30"),
                    ),
                    recordedAt = t3,
                )
                assertEquals(12_700_000L, summary.beforeNetCents)
                assertEquals(12_800_000L, summary.afterNetCents)

                // Delete card at t4; net worth at t3 + 1000 must still include card (12,800,000), while t4 + 1000 is 7,300,000.
                store.deleteAccount(card.id, recordedAt = t4)
                assertEquals(12_800_000L, store.netWorthAt(t3 + 1_000).netCents)
                assertEquals(7_300_000L, store.netWorthAt(t4 + 1_000).netCents)

                val archiveBytes = ByteArrayOutputStream().also { out ->
                    LedgerArchive.write(store, channels, out)
                }.toByteArray()

                // 1. Restore full v2 ZIP containing account_snapshots.json
                LedgerStore(context, restoredNewDb).use { target ->
                    LedgerArchive.read(ByteArrayInputStream(archiveBytes), cacheDir).use { prepared ->
                        LedgerArchive.restore(target, prepared)
                    }
                    assertEquals(12_800_000L, target.netWorthAt(t3 + 1_000).netCents)
                    assertEquals(7_300_000L, target.netWorthAt(t4 + 1_000).netCents)
                }

                // 2. Strip account_snapshots.json to simulate pre-P0 v2 ZIP archive -> must restore cleanly and backfill baseline
                val legacyZipBytes = stripZipEntry(archiveBytes, WishBackup.ACCOUNT_SNAPSHOTS)
                LedgerStore(context, restoredOldDb).use { target ->
                    LedgerArchive.read(ByteArrayInputStream(legacyZipBytes), cacheDir).use { prepared ->
                        LedgerArchive.restore(target, prepared)
                    }
                    assertEquals(1, target.accounts().size)
                    assertEquals(1, target.accountSnapshots().size)
                    assertEquals(AccountSnapshot.EVENT_CREATED, target.accountSnapshots().single().eventType)
                    assertEquals(7_300_000L, target.accountSnapshots().single().amountCents)
                }
            } finally {
                store.close()
            }
        } finally {
            context.deleteDatabase(sourceDb)
            context.deleteDatabase(restoredNewDb)
            context.deleteDatabase(restoredOldDb)
            cacheDir.deleteRecursively()
        }
    }

    @Test
    fun upgradesFromGenuineV16AndV1ToV17BackfillingAccountBucketsAndReminders() {
        val v16DbName = "upgrade-v16-${UUID.randomUUID()}.db"
        val v1DbName = "upgrade-v1-${UUID.randomUUID()}.db"
        val uidLiquid = UUID.randomUUID().toString()
        val uidSteady = UUID.randomUUID().toString()
        val uidGrowth = UUID.randomUUID().toString()
        val uidReserve = UUID.randomUUID().toString()
        val uidDebt = UUID.randomUUID().toString()
        try {
            // 1. Build a v16 SQLite database whose `accounts` table does NOT have the `bucket` column
            val seed = LedgerStore(context, v16DbName)
            try {
                val db = seed.writableDatabase
                db.execSQL("DROP TABLE IF EXISTS asset_checkup_reminder")
                db.execSQL("DROP TABLE accounts")
                db.execSQL(
                    """CREATE TABLE accounts (
                        id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL UNIQUE,
                        name TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount >= 0),
                        kind TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('ASSET', 'LIABILITY')))"""
                )
                fun insertLegacy(uid: String, name: String, kind: String, type: String, amount: Long) {
                    db.insertOrThrow("accounts", null, ContentValues().apply {
                        put("uid", uid)
                        put("name", name)
                        put("description", "")
                        put("amount", amount)
                        put("kind", kind)
                        put("type", type)
                    })
                }
                insertLegacy(uidLiquid, "合成工资卡", "bank_cmb", "ASSET", 5_000_000L)
                insertLegacy(uidSteady, "合成稳健理财", "inv_wealth", "ASSET", 3_000_000L)
                insertLegacy(uidGrowth, "合成加密现货", "cry_binance", "ASSET", 4_000_000L)
                insertLegacy(uidReserve, "合成公积金", "res_housing", "ASSET", 6_000_000L)
                insertLegacy(uidDebt, "合成信用卡", "credit", "LIABILITY", 500_000L)
                db.version = 16
            } finally {
                seed.close()
            }

            LedgerStore(context, v16DbName).use { upgraded ->
                assertEquals(18, upgraded.readableDatabase.version)
                val byUid = upgraded.accounts().associateBy { it.uid }
                assertEquals(AccountBucket.LIQUID, byUid.getValue(uidLiquid).bucket)
                assertEquals(AccountBucket.STEADY, byUid.getValue(uidSteady).bucket)
                assertEquals(AccountBucket.GROWTH, byUid.getValue(uidGrowth).bucket)
                assertEquals(AccountBucket.RESERVE, byUid.getValue(uidReserve).bucket)
                assertEquals(AccountBucket.DEBT, byUid.getValue(uidDebt).bucket)

                assertEquals(CheckupFrequency.OFF, upgraded.checkupReminder().frequency)
                val savedReminder = upgraded.saveCheckupReminder(CheckupFrequency.MONTHLY, dayOfMonth = 15)
                assertEquals(CheckupFrequency.MONTHLY, savedReminder.frequency)
                assertEquals(15, upgraded.checkupReminder().dayOfMonth)
                assertTrue(upgraded.checkupReminder().nextTriggerAt > 0L)
            }

            // 2. Verify oldVersion == 1 upgrade does not crash with duplicate `bucket` column
            context.openOrCreateDatabase(v1DbName, Context.MODE_PRIVATE, null).use { db ->
                db.execSQL(
                    """CREATE TABLE records (
                        id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL UNIQUE,
                        source TEXT NOT NULL, origin TEXT NOT NULL, raw_text TEXT NOT NULL,
                        received_at INTEGER NOT NULL, amount INTEGER, direction TEXT,
                        merchant TEXT NOT NULL, category TEXT NOT NULL, occurred_at INTEGER NOT NULL,
                        transaction_id TEXT, reliable INTEGER NOT NULL, time_explicit INTEGER NOT NULL,
                        state TEXT NOT NULL, reason TEXT NOT NULL, duplicate_id INTEGER, note TEXT NOT NULL)"""
                )
                db.execSQL("CREATE TABLE capture_events (event_key TEXT PRIMARY KEY NOT NULL, received_at INTEGER NOT NULL)")
                db.version = 1
            }
            LedgerStore(context, v1DbName).use { upgradedFromV1 ->
                assertEquals(18, upgradedFromV1.readableDatabase.version)
                val saved = upgradedFromV1.saveAccount(
                    LedgerAccount(name = "迁移后基金", amountCents = 2_000_000L, kind = "inv_fund", type = AccountType.ASSET)
                )
                assertEquals(AccountBucket.GROWTH, saved.bucket)
            }
        } finally {
            context.deleteDatabase(v16DbName)
            context.deleteDatabase(v1DbName)
        }
    }

    @Test
    fun legacyBackupWithoutBucketAndRunwayMonthlyReviewQueriesRoundTripCleanly() {
        val dbName = "p1-cfo-query-${UUID.randomUUID()}.db"
        val shanghai = java.time.ZoneId.of("Asia/Shanghai")
        val channels = ChannelSettings(context)
        try {
            LedgerStore(context, dbName).use { store ->
                val oct10 = java.time.LocalDate.of(2026, 10, 10).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()
                val nov18 = java.time.LocalDate.of(2026, 11, 18).atTime(12, 0).atZone(shanghai).toInstant().toEpochMilli()
                val card = store.saveAccount(
                    LedgerAccount(
                        name = "招行活钱",
                        amountCents = 9_000_000L,
                        kind = "bank_cmb",
                        type = AccountType.ASSET,
                        bucket = AccountBucket.LIQUID,
                    ),
                    recordedAt = oct10,
                )
                val bond = store.saveAccount(
                    LedgerAccount(
                        name = "稳健国债",
                        amountCents = 4_000_000L,
                        kind = "inv_bond",
                        type = AccountType.ASSET,
                        bucket = AccountBucket.STEADY,
                    ),
                    recordedAt = oct10 + 1_000,
                )
                store.updateAccountBalance(card.id, card.uid, 9_000_000L, 10_000_000L, recordedAt = nov18)

                // Record October expense (¥6,000), November income (¥20,000) and November expense (¥8,000)
                store.saveEdited(
                    LedgerRecord(
                        capture = net.ankio.ledger.core.Capture(net.ankio.ledger.core.Source.MANUAL, "manual", "", oct10),
                        bill = net.ankio.ledger.core.ParsedBill(600_000L, net.ankio.ledger.core.Direction.EXPENSE, "合成房租", "居住", oct10, null, true, "", true),
                        state = net.ankio.ledger.core.RecordState.POSTED,
                    )
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = net.ankio.ledger.core.Capture(net.ankio.ledger.core.Source.MANUAL, "manual", "", nov18),
                        bill = net.ankio.ledger.core.ParsedBill(2_000_000L, net.ankio.ledger.core.Direction.INCOME, "合成薪资", "工资", nov18, null, true, "", true),
                        state = net.ankio.ledger.core.RecordState.POSTED,
                    )
                )
                store.saveEdited(
                    LedgerRecord(
                        capture = net.ankio.ledger.core.Capture(net.ankio.ledger.core.Source.MANUAL, "manual", "", nov18),
                        bill = net.ankio.ledger.core.ParsedBill(800_000L, net.ankio.ledger.core.Direction.EXPENSE, "合成餐饮", "餐饮", nov18, null, true, "", true),
                        state = net.ankio.ledger.core.RecordState.POSTED,
                    )
                )

                val runway = store.assetRunway(nowMs = nov18 + 60_000L, zone = shanghai)
                assertEquals(14_000_000L, runway.safetyCents)
                assertEquals(600_000L, runway.monthlyBurnCents)
                assertEquals(AssetRunway.BASIS_PAST_3M, runway.basis)
                assertEquals(23.3, runway.months!!, 0.001)

                val review = store.monthlyFinancialReview("2026-11", nowMs = nov18 + 60_000L, zone = shanghai)
                assertEquals(2_000_000L, review.incomeCents)
                assertEquals(800_000L, review.expenseCents)
                assertEquals(1_200_000L, review.surplusCents)
                assertEquals(60.0, review.savingsRatePct!!, 0.001)
                assertEquals(13_000_000L, review.startNetWorthCents)
                assertEquals(14_000_000L, review.endNetWorthCents)
                assertEquals(1_000_000L, review.netWorthDeltaCents)

                // Strip `bucket` from encoded JSON backup to simulate pre-P1 backup -> must decode with smart default buckets!
                val rootJson = org.json.JSONObject(LedgerBackup.encode(store, channels))
                val accountsJson = rootJson.getJSONArray("accounts")
                for (i in 0 until accountsJson.length()) {
                    accountsJson.getJSONObject(i).remove("bucket")
                }
                val decoded = ByteArrayInputStream(rootJson.toString().toByteArray(Charsets.UTF_8)).use(LedgerBackup::decode)
                val restoredByUid = decoded.accounts.associateBy { it.uid }
                assertEquals(AccountBucket.LIQUID, restoredByUid.getValue(card.uid).bucket)
                assertEquals(AccountBucket.STEADY, restoredByUid.getValue(bond.uid).bucket)
            }
        } finally {
            context.deleteDatabase(dbName)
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
