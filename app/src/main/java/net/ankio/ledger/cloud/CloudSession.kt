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

/**
 * Refresh tokens and VIP entitlement snapshots are sealed under AndroidKeyStore AES-GCM
 * and never stored in plaintext SharedPreferences, WebView, backups or diagnostic logs.
 */
class CloudSession(context: Context) {
    private val appPackage = context.packageName
    private val preferences = context.getSharedPreferences("ledger_cloud", Context.MODE_PRIVATE)
    private val alias = "huiming_cloud_session"
    private val vipAad = "77L-VIP-V1:$appPackage".toByteArray(Charsets.UTF_8)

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
        return runCatching {
            val bytes = Base64.decode(encrypted, Base64.NO_WRAP)
            if (bytes.size <= 12) return null
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
            JSONObject(cipher.doFinal(bytes.copyOfRange(12, bytes.size)).toString(Charsets.UTF_8))
        }.getOrElse {
            preferences.edit().remove("session").commit()
            null
        }
    }

    @Synchronized fun save(session: JSONObject) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val bytes = cipher.doFinal(session.toString().toByteArray(Charsets.UTF_8))
        check(preferences.edit().putString("session", Base64.encodeToString(cipher.iv + bytes, Base64.NO_WRAP)).commit())
    }

    private fun readVipSeal(): JSONObject? {
        val encrypted = preferences.getString("vip_seal", null) ?: return null
        return runCatching {
            val bytes = Base64.decode(encrypted, Base64.NO_WRAP)
            if (bytes.size <= 12) return null
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
            cipher.updateAAD(vipAad)
            JSONObject(cipher.doFinal(bytes.copyOfRange(12, bytes.size)).toString(Charsets.UTF_8))
        }.getOrElse {
            preferences.edit().remove("vip_seal").commit()
            null
        }
    }

    @Synchronized fun clear() {
        check(preferences.edit()
            .remove("session")
            .remove("vip_seal")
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
        val payload = JSONObject()
            .put("u", userId ?: "")
            .put("s", status)
            .put("p", planCode ?: "")
            .put("e", expiresMs)
            .put("t", isTrial)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        cipher.updateAAD(vipAad)
        val sealedBytes = cipher.doFinal(payload.toString().toByteArray(Charsets.UTF_8))
        val encoded = Base64.encodeToString(cipher.iv + sealedBytes, Base64.NO_WRAP)
        check(preferences.edit()
            .putString("vip_seal", encoded)
            .remove("vip_user_id")
            .remove("vip_status")
            .remove("vip_plan_code")
            .remove("vip_expires_at")
            .remove("vip_is_trial")
            .commit())
    }

    @Synchronized fun clearVipState() {
        check(preferences.edit()
            .remove("vip_seal")
            .remove("vip_user_id")
            .remove("vip_status")
            .remove("vip_plan_code")
            .remove("vip_expires_at")
            .remove("vip_is_trial")
            .commit())
    }

    @Synchronized fun isVipTrial(currentUserId: String?): Boolean {
        if (currentUserId.isNullOrBlank()) return false
        val vip = readVipSeal() ?: return false
        if (vip.optString("u", "") != currentUserId) return false
        return vip.optBoolean("t", false)
    }

    @Synchronized fun isVipActive(currentUserId: String?, nowMs: Long = System.currentTimeMillis()): Boolean {
        if (currentUserId.isNullOrBlank()) return false
        val vip = readVipSeal() ?: return false
        if (vip.optString("u", "") != currentUserId) return false
        if (vip.optString("s", "") != "active") return false
        val expiresAt = vip.optLong("e", -1L)
        return expiresAt < 0L || expiresAt > nowMs
    }

    @Synchronized fun vipNoticeTier(currentUserId: String?, nowMs: Long = System.currentTimeMillis()): String {
        if (isVipActive(currentUserId, nowMs)) {
            return if (isVipTrial(currentUserId)) "non_vip_or_trial" else "active_vip"
        }
        if (!currentUserId.isNullOrBlank()) {
            val vip = readVipSeal()
            if (vip != null && vip.optString("u", "") == currentUserId) {
                val status = vip.optString("s", "")
                val expiresAt = vip.optLong("e", -1L)
                if (status == "expired" || (status == "active" && expiresAt in 1L..nowMs)) {
                    return "expired_vip"
                }
            }
        }
        return "non_vip_or_trial"
    }

    @Synchronized fun vipExpiresAt(currentUserId: String?): Long? {
        if (currentUserId.isNullOrBlank()) return null
        val vip = readVipSeal() ?: return null
        if (vip.optString("u", "") != currentUserId) return null
        if (vip.optString("s", "") != "active") return null
        val expiresAt = vip.optLong("e", -1L)
        return expiresAt.takeIf { it > 0L }
    }
}
