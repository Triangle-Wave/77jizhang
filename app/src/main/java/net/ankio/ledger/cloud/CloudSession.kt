package net.ankio.ledger.cloud

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import java.time.OffsetDateTime
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Refresh tokens never enter the WebView, backup, source tree or diagnostic logs. */
class CloudSession(context: Context) {
    private val preferences = context.getSharedPreferences("ledger_cloud", Context.MODE_PRIVATE)
    private val alias = "huiming_cloud_session"
    var activeUser: String
        get() = preferences.getString("active_user", "")!!
        set(value) { check(preferences.edit().putString("active_user", value).commit()) }
    var activeUsername: String
        get() = preferences.getString("active_username", "")!!
        set(value) { check(preferences.edit().putString("active_username", value).commit()) }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (store.containsAlias(alias)) return store.getKey(alias, null) as SecretKey
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    @Synchronized fun read(): JSONObject? {
        val encrypted = preferences.getString("session", null) ?: return null
        val bytes = Base64.decode(encrypted, Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        return JSONObject(cipher.doFinal(bytes.copyOfRange(12, bytes.size)).toString(Charsets.UTF_8))
    }
    @Synchronized fun save(session: JSONObject) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val bytes = cipher.doFinal(session.toString().toByteArray(Charsets.UTF_8))
        check(preferences.edit().putString("session", Base64.encodeToString(cipher.iv + bytes, Base64.NO_WRAP)).commit())
    }
    @Synchronized fun clear() {
        check(preferences.edit()
            .remove("session")
            .remove("vip_user_id")
            .remove("vip_status")
            .remove("vip_plan_code")
            .remove("vip_expires_at")
            .remove("vip_is_trial")
            .commit())
    }

    @Synchronized fun saveVipState(
        userId: String?,
        status: String,
        planCode: String?,
        expiresAtIso: String?,
        isTrial: Boolean = false,
    ) {
        val expiresMs = expiresAtIso?.takeIf(String::isNotBlank)?.let {
            runCatching { OffsetDateTime.parse(it).toInstant().toEpochMilli() }.getOrNull()
        } ?: -1L
        check(preferences.edit()
            .putString("vip_user_id", userId ?: "")
            .putString("vip_status", status)
            .putString("vip_plan_code", planCode ?: "")
            .putLong("vip_expires_at", expiresMs)
            .putBoolean("vip_is_trial", isTrial)
            .commit())
    }

    @Synchronized fun clearVipState() {
        check(preferences.edit()
            .remove("vip_user_id")
            .remove("vip_status")
            .remove("vip_plan_code")
            .remove("vip_expires_at")
            .remove("vip_is_trial")
            .commit())
    }

    @Synchronized fun isVipTrial(currentUserId: String?): Boolean {
        if (currentUserId.isNullOrBlank()) return false
        if (preferences.getString("vip_user_id", "") != currentUserId) return false
        return preferences.getBoolean("vip_is_trial", false)
    }

    @Synchronized fun isVipActive(currentUserId: String?, nowMs: Long = System.currentTimeMillis()): Boolean {
        if (currentUserId.isNullOrBlank()) return false
        if (preferences.getString("vip_user_id", "") != currentUserId) return false
        if (preferences.getString("vip_status", "") != "active") return false
        val expiresAt = preferences.getLong("vip_expires_at", -1L)
        return expiresAt < 0L || expiresAt > nowMs
    }

    @Synchronized fun vipNoticeTier(currentUserId: String?, nowMs: Long = System.currentTimeMillis()): String {
        if (isVipActive(currentUserId, nowMs)) {
            return if (isVipTrial(currentUserId)) "non_vip_or_trial" else "active_vip"
        }
        if (!currentUserId.isNullOrBlank() && preferences.getString("vip_user_id", "") == currentUserId) {
            val status = preferences.getString("vip_status", "")
            val expiresAt = preferences.getLong("vip_expires_at", -1L)
            if (status == "expired" || (status == "active" && expiresAt in 1L..nowMs)) {
                return "expired_vip"
            }
        }
        return "non_vip_or_trial"
    }

    @Synchronized fun vipExpiresAt(currentUserId: String?): Long? {
        if (currentUserId.isNullOrBlank()) return null
        if (preferences.getString("vip_user_id", "") != currentUserId) return null
        if (preferences.getString("vip_status", "") != "active") return null
        val expiresAt = preferences.getLong("vip_expires_at", -1L)
        return expiresAt.takeIf { it > 0L }
    }
}
