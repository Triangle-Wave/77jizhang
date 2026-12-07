package net.ankio.ledger.ui

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.speech.RecognizerIntent
import net.ankio.ledger.data.QuickSmartEntryStore
import net.ankio.ledger.ledger
import org.json.JSONObject

/**
 * Invokes the Android system speech recognizer via [RecognizerIntent.ACTION_RECOGNIZE_SPEECH]
 * with [RecognizerIntent.EXTRA_PREFER_OFFLINE] enabled.
 *
 * Requires zero microphone permissions in AndroidManifest.xml and never uploads audio to third-party servers.
 */
internal object OfflineSpeechHelper {
    const val REQUEST_CODE_VOICE_ENTRY = 9417

    private fun buildIntent(): Intent =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            putExtra(RecognizerIntent.EXTRA_PROMPT, "请说出账单，例如：昨天晚饭火锅二百三十八块五，地铁四块")
        }

    fun isAvailable(context: Context): Boolean =
        runCatching {
            context.packageManager.queryIntentActivities(buildIntent(), 0).isNotEmpty()
        }.getOrDefault(false)

    fun startVoiceEntry(activity: MainActivity, targetContext: String): JSONObject {
        val cleanTarget = targetContext.trim().take(24).ifBlank { "smart" }
        if (!isAvailable(activity)) {
            return JSONObject()
                .put("ok", false)
                .put("error", "当前系统未安装本地语音输入服务，请使用键盘语音键或文字速记")
        }
        return try {
            activity.pendingVoiceTarget = cleanTarget
            activity.privacyLock.markTransientSystemPicker()
            @Suppress("DEPRECATION")
            activity.startActivityForResult(buildIntent(), REQUEST_CODE_VOICE_ENTRY)
            JSONObject().put("ok", true).put("started", true)
        } catch (_: Throwable) {
            activity.pendingVoiceTarget = null
            JSONObject()
                .put("ok", false)
                .put("error", "无法拉起系统离线语音识别，请检查系统语音服务设置")
        }
    }

    fun handleActivityResult(
        activity: MainActivity,
        requestCode: Int,
        resultCode: Int,
        data: Intent?,
    ): Boolean {
        if (requestCode != REQUEST_CODE_VOICE_ENTRY) return false
        val target = activity.pendingVoiceTarget ?: "smart"
        activity.pendingVoiceTarget = null

        if (resultCode != Activity.RESULT_OK || data == null) {
            val cancelled = JSONObject()
                .put("ok", false)
                .put("cancelled", true)
                .put("target", target)
            dispatchToWeb(activity, cancelled)
            return true
        }

        val matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS).orEmpty()
        val transcript = matches.firstOrNull { it.isNotBlank() }?.trim()?.take(240).orEmpty()
        if (transcript.isEmpty()) {
            dispatchToWeb(
                activity,
                JSONObject()
                    .put("ok", false)
                    .put("error", "未听清语音内容，请重试")
                    .put("target", target),
            )
            return true
        }

        val preview = runCatching {
            QuickSmartEntryStore.previewParse(activity.ledger.store, transcript, activity.ledger.liveMarket.effectiveRatesMap())
        }.getOrNull()

        val payload = JSONObject()
            .put("ok", true)
            .put("target", target)
            .put("transcript", transcript)
            .put("parsed", preview ?: JSONObject.NULL)
        dispatchToWeb(activity, payload)
        return true
    }

    private fun dispatchToWeb(activity: MainActivity, payload: JSONObject) {
        val encoded = JSONObject.quote(payload.toString())
        activity.runOnUiThread {
            if (!activity.isFinishing && !activity.isDestroyed) {
                runCatching {
                    activity.webView.evaluateJavascript(
                        "window.PersonalFinanceSuite&&window.PersonalFinanceSuite.onVoiceResult(JSON.parse($encoded))",
                        null,
                    )
                }
            }
        }
    }
}
