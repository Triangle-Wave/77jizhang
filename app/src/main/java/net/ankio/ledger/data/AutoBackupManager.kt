package net.ankio.ledger.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import net.ankio.ledger.LedgerApp
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Local SAF document-tree auto-backup manager & pure-offline 14-day backup reminder evaluator.
 * Produces standard encrypted-ready local ZIP archives under the user-chosen folder and retains
 * at most the newest 5 `77ledger-auto-*.zip` archives without cloud dependency.
 */
object AutoBackupManager {
    private const val PREFS_NAME = "auto_backup_prefs"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_FREQUENCY = "frequency"
    private const val KEY_TREE_URI = "tree_uri"
    private const val KEY_LAST_AUTO_AT = "last_auto_backup_at"
    private const val KEY_LAST_MANUAL_AT = "last_manual_backup_at"
    private const val KEY_LAST_FILE = "last_backup_file_name"
    private const val KEY_LAST_ERROR = "last_error"

    const val FREQ_DAILY = "DAILY"
    const val FREQ_WEEKLY = "WEEKLY"
    private const val MAX_KEEP_ARCHIVES = 5
    private const val OVERDUE_DAYS_MS = 14L * 86_400_000L
    private const val OVERDUE_MIN_BILLS = 5
    private val AUTO_ARCHIVE_PATTERN = Regex("^77ledger-auto-.*\\.zip$", RegexOption.IGNORE_CASE)
    private val backupLock = Any()

    data class Config(
        val enabled: Boolean,
        val frequency: String,
        val treeUri: String?,
        val lastAutoBackupAt: Long,
        val lastManualBackupAt: Long,
        val lastBackupFileName: String,
        val lastError: String,
    )

    data class BackupHealthStatus(
        val dueForAutoRun: Boolean,
        val overdueReminder: Boolean,
        val daysSinceLastBackup: Int?,
        val lastAnyBackupAt: Long,
    )

    internal fun evaluateStatus(
        enabled: Boolean,
        frequency: String,
        hasFolder: Boolean,
        lastAutoAt: Long,
        lastManualAt: Long,
        isCloudLinked: Boolean,
        postedBillCount: Int,
        nowMs: Long,
    ): BackupHealthStatus {
        val lastAny = maxOf(lastAutoAt.coerceAtLeast(0L), lastManualAt.coerceAtLeast(0L))
        val intervalMs = if (frequency == FREQ_DAILY) 86_400_000L else 7L * 86_400_000L
        val dueForAutoRun = enabled && hasFolder && (lastAutoAt <= 0L || nowMs - lastAutoAt >= intervalMs)
        val overdueReminder = !isCloudLinked &&
            postedBillCount >= OVERDUE_MIN_BILLS &&
            (lastAny <= 0L || nowMs - lastAny >= OVERDUE_DAYS_MS)
        val daysSince = if (lastAny > 0L && nowMs >= lastAny) {
            ((nowMs - lastAny) / 86_400_000L).toInt()
        } else null
        return BackupHealthStatus(
            dueForAutoRun = dueForAutoRun,
            overdueReminder = overdueReminder,
            daysSinceLastBackup = daysSince,
            lastAnyBackupAt = lastAny,
        )
    }

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun readConfig(context: Context): Config {
        val sp = prefs(context)
        val freq = sp.getString(KEY_FREQUENCY, FREQ_WEEKLY)?.takeIf { it in setOf(FREQ_DAILY, FREQ_WEEKLY) } ?: FREQ_WEEKLY
        return Config(
            enabled = sp.getBoolean(KEY_ENABLED, false),
            frequency = freq,
            treeUri = sp.getString(KEY_TREE_URI, null)?.trim()?.takeIf(String::isNotEmpty),
            lastAutoBackupAt = sp.getLong(KEY_LAST_AUTO_AT, 0L),
            lastManualBackupAt = sp.getLong(KEY_LAST_MANUAL_AT, 0L),
            lastBackupFileName = sp.getString(KEY_LAST_FILE, "").orEmpty(),
            lastError = sp.getString(KEY_LAST_ERROR, "").orEmpty(),
        )
    }

    fun updateConfig(context: Context, enabled: Boolean, frequency: String): Config {
        val cleanFreq = frequency.trim().uppercase(Locale.ROOT)
        require(cleanFreq in setOf(FREQ_DAILY, FREQ_WEEKLY)) { "自动备份频率无效" }
        val sp = prefs(context)
        sp.edit()
            .putBoolean(KEY_ENABLED, enabled)
            .putString(KEY_FREQUENCY, cleanFreq)
            .apply()
        return readConfig(context)
    }

    fun saveFolderUri(context: Context, uri: Uri) {
        val sp = prefs(context)
        val current = sp.getString(KEY_TREE_URI, null)
        if (current != uri.toString()) {
            sp.edit()
                .putString(KEY_TREE_URI, uri.toString())
                .putString(KEY_LAST_ERROR, "")
                .apply()
        }
    }

    fun recordManualBackupExport(context: Context, nowMs: Long = System.currentTimeMillis()) {
        prefs(context).edit().putLong(KEY_LAST_MANUAL_AT, nowMs).apply()
    }

    private fun hasPersistedFolderPermission(context: Context, uriString: String?): Boolean {
        if (uriString.isNullOrBlank()) return false
        val target = runCatching { Uri.parse(uriString) }.getOrNull() ?: return false
        return context.contentResolver.persistedUriPermissions.any {
            it.uri == target && it.isReadPermission && it.isWritePermission
        }
    }

    private fun resolveFolderLabel(context: Context, uriString: String?): String {
        if (uriString.isNullOrBlank()) return ""
        val uri = runCatching { Uri.parse(uriString) }.getOrNull() ?: return ""
        val queried = runCatching {
            val docId = DocumentsContract.getTreeDocumentId(uri)
            val docUri = DocumentsContract.buildDocumentUriUsingTree(uri, docId)
            context.contentResolver.query(
                docUri,
                arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                null,
                null,
                null,
            )?.use { c -> if (c.moveToFirst() && !c.isNull(0)) c.getString(0) else null }
        }.getOrNull()
        if (!queried.isNullOrBlank()) return queried
        val docId = runCatching { DocumentsContract.getTreeDocumentId(uri) }.getOrNull().orEmpty()
        return docId.substringAfter(':', docId).ifEmpty { "已选备份目录" }
    }

    fun statusJson(app: LedgerApp, nowMs: Long = System.currentTimeMillis()): JSONObject {
        val cfg = readConfig(app)
        val hasFolder = hasPersistedFolderPermission(app, cfg.treeUri)
        val cloudState = app.cloud.state.value
        val isCloudLinked = cloudState.optBoolean("loggedIn", false) && !cloudState.optBoolean("needsLink", true)
        val postedCount = synchronized(app.store) {
            app.store.readableDatabase.rawQuery(
                "SELECT COUNT(*) FROM records r WHERE r.state='POSTED' AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id=r.id)",
                null,
            ).use { if (it.moveToFirst()) it.getInt(0) else 0 }
        }
        val health = evaluateStatus(
            enabled = cfg.enabled,
            frequency = cfg.frequency,
            hasFolder = hasFolder,
            lastAutoAt = cfg.lastAutoBackupAt,
            lastManualAt = cfg.lastManualBackupAt,
            isCloudLinked = isCloudLinked,
            postedBillCount = postedCount,
            nowMs = nowMs,
        )
        return JSONObject()
            .put("ok", true)
            .put("enabled", cfg.enabled)
            .put("frequency", cfg.frequency)
            .put("hasFolder", hasFolder)
            .put("folderName", if (hasFolder) resolveFolderLabel(app, cfg.treeUri) else "")
            .put("lastAutoBackupAt", cfg.lastAutoBackupAt)
            .put("lastManualBackupAt", cfg.lastManualBackupAt)
            .put("lastAnyBackupAt", health.lastAnyBackupAt)
            .put("lastBackupFileName", cfg.lastBackupFileName)
            .put("lastError", cfg.lastError)
            .put("overdueReminder", health.overdueReminder)
            .put("daysSinceLastBackup", health.daysSinceLastBackup ?: JSONObject.NULL)
            .put("isCloudLinked", isCloudLinked)
            .put("postedBillCount", postedCount)
            .put("maxKeepFiles", MAX_KEEP_ARCHIVES)
    }

    fun maybeRunScheduledBackup(app: LedgerApp, nowMs: Long = System.currentTimeMillis()) {
        val cfg = readConfig(app)
        val hasFolder = hasPersistedFolderPermission(app, cfg.treeUri)
        val health = evaluateStatus(
            enabled = cfg.enabled,
            frequency = cfg.frequency,
            hasFolder = hasFolder,
            lastAutoAt = cfg.lastAutoBackupAt,
            lastManualAt = cfg.lastManualBackupAt,
            isCloudLinked = false,
            postedBillCount = 0,
            nowMs = nowMs,
        )
        if (!health.dueForAutoRun) return
        runCatching { runBackupNow(app, nowMs) }
    }

    fun runBackupNow(app: LedgerApp, nowMs: Long = System.currentTimeMillis()): JSONObject = synchronized(backupLock) {
        val sp = prefs(app)
        val cfg = readConfig(app)
        val rawTree = cfg.treeUri ?: throw IllegalStateException("请先选择用于存放自动备份的本地文件夹")
        val treeUri = Uri.parse(rawTree)
        if (!hasPersistedFolderPermission(app, rawTree)) {
            sp.edit().putString(KEY_LAST_ERROR, "备份文件夹授权已失效，请重新选择文件夹").apply()
            throw IllegalStateException("备份文件夹授权已失效，请重新选择文件夹")
        }

        val resolver = app.contentResolver
        val treeDocId = DocumentsContract.getTreeDocumentId(treeUri)
        val parentDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId)
        val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ROOT).format(Date(nowMs))
        val fileName = "77ledger-auto-$stamp.zip"
        val temporary = File.createTempFile("auto-backup-", ".zip", app.cacheDir)
        var targetDocUri: Uri? = null
        try {
            val summary = temporary.outputStream().use { out ->
                val store = app.store
                    LedgerArchive.write(
                        store,
                        app.channels,
                        out,
                        photo = { key -> app.cloud.wishPhoto(store.databaseName, key, thumb = false) },
                        coolingPhoto = { key -> app.coolingPhotos.read(store.databaseName, key) },
                        reimburseInvoice = { key -> app.reimburseInvoices.read(store.databaseName, key) },
                    )
            }
            targetDocUri = DocumentsContract.createDocument(resolver, parentDocUri, "application/zip", fileName)
                ?: throw IllegalStateException("无法在所选目录创建备份文件")
            (resolver.openOutputStream(targetDocUri, "wt") ?: throw IllegalStateException("无法写入自动备份文件")).use { out ->
                temporary.inputStream().use { input -> input.copyTo(out) }
            }
            pruneOldArchives(resolver, treeUri, treeDocId)
            sp.edit()
                .putLong(KEY_LAST_AUTO_AT, nowMs)
                .putString(KEY_LAST_FILE, fileName)
                .putString(KEY_LAST_ERROR, "")
                .apply()
            statusJson(app, nowMs)
                .put("fileName", fileName)
                .put("recordCount", summary.records)
        } catch (error: Exception) {
            targetDocUri?.let { uri -> runCatching { DocumentsContract.deleteDocument(resolver, uri) } }
            val msg = error.message?.take(100) ?: "本地自动备份失败"
            sp.edit().putString(KEY_LAST_ERROR, msg).apply()
            throw error
        } finally {
            temporary.delete()
        }
    }

    private fun pruneOldArchives(resolver: android.content.ContentResolver, treeUri: Uri, treeDocId: String) {
        data class ArchiveEntry(val docId: String, val name: String, val modified: Long)

        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId)
        val entries = mutableListOf<ArchiveEntry>()
        resolver.query(
            childrenUri,
            arrayOf(
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED,
            ),
            null,
            null,
            null,
        )?.use { cursor ->
            while (cursor.moveToNext()) {
                val docId = cursor.getString(0) ?: continue
                val name = cursor.getString(1) ?: continue
                val modified = if (cursor.isNull(2)) 0L else cursor.getLong(2)
                if (AUTO_ARCHIVE_PATTERN.matches(name)) {
                    entries.add(ArchiveEntry(docId, name, modified))
                }
            }
        }
        val sorted = entries.sortedWith(compareByDescending<ArchiveEntry> { it.modified }.thenByDescending { it.name })
        for (stale in sorted.drop(MAX_KEEP_ARCHIVES)) {
            val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, stale.docId)
            runCatching { DocumentsContract.deleteDocument(resolver, docUri) }
        }
    }
}
