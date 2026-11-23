package net.ankio.ledger.cloud

import net.ankio.ledger.BuildConfig
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.Proxy
import java.net.URL

class CloudHttpException(val status: Int, val code: String, message: String) : IOException(message)
class CloudTransportException(cause: IOException) : IOException("无法连接账号服务，请检查网络后重试",cause)

class SupabaseClient(private val session: CloudSession) {
    private val base = BuildConfig.SUPABASE_URL.trimEnd('/')
    private val anon = BuildConfig.SUPABASE_ANON_KEY
    fun request(path: String, method: String = "POST", body: ByteArray? = null,
                authenticated: Boolean = true, mime: String = "application/json"): ByteArray =
        exchange(path, method, body, authenticated, mime) { it.inputStream.use { stream -> stream.readBytes() } }

    fun exactCount(path: String): Long =
        exchange(path, "HEAD", null, true, "application/json", "count=exact") { response ->
            requireNotNull(response.getHeaderField("Content-Range")?.substringAfterLast('/', "")?.toLongOrNull()) {
                "账号服务未返回账单笔数"
            }
        }

    private fun <T> exchange(
        path: String, method: String, body: ByteArray?, authenticated: Boolean, mime: String, prefer: String? = null,
        upsert: Boolean = false, read: (HttpURLConnection) -> T
    ): T {
        check(base.isNotEmpty() && anon.isNotEmpty()) { "账号服务未配置" }
        val token = if (authenticated) accessToken() else null
        val url = URL(base + path)
        // Debug loopback reaches the local gateway through adb reverse, not the device proxy.
        val connection = (if (BuildConfig.DEBUG && url.host in setOf("127.0.0.1", "localhost", "[::1]"))
            url.openConnection(Proxy.NO_PROXY) else url.openConnection()) as HttpURLConnection
        connection.requestMethod = method
        connection.connectTimeout = 10_000
        connection.readTimeout = 30_000
        connection.instanceFollowRedirects = false
        connection.setRequestProperty("apikey", anon)
        if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
        connection.setRequestProperty("Content-Type", mime)
        if (prefer != null) connection.setRequestProperty("Prefer", prefer)
        if (upsert || mime.startsWith("image/")) connection.setRequestProperty("x-upsert", "true")
        try {
            if (body != null) {
                connection.doOutput = true
                connection.setFixedLengthStreamingMode(body.size)
                connection.outputStream.use { it.write(body) }
            }
            val status = connection.responseCode
            if (status in 200..299) return read(connection)
            val error = connection.errorStream?.use { stream ->
                val bodyText = stream.readBytes().toString(Charsets.UTF_8)
                if (bodyText.isEmpty()) JSONObject() else JSONObject(bodyText)
            } ?: JSONObject()
            val code = error.optString("code", error.optString("error_code"))
            val message = error.optString("msg", error.optString("message", error.optString("error_description", "账号服务请求失败（$status）")))
            throw CloudHttpException(status, code, when (code) {
                "invalid_credentials" -> "用户名或密码错误"
                "email_exists", "user_already_exists" -> "用户名已注册"
                "weak_password" -> "密码至少需要 7 位"
                "email_not_confirmed" -> "账号尚未启用"
                else -> if(message=="Invalid login credentials") "用户名或密码错误" else message
            })
        } catch(error:IOException) {
            if(error is CloudHttpException) throw error
            throw CloudTransportException(error)
        } finally { connection.disconnect() }
    }
    fun json(path: String, body: JSONObject, authenticated: Boolean = true, upsert:Boolean=false): JSONObject =
        exchange(path,"POST",body.toString().toByteArray(Charsets.UTF_8),authenticated,"application/json",upsert=upsert) {
            JSONObject(it.inputStream.bufferedReader(Charsets.UTF_8).use { stream -> stream.readText() })
        }

    @Synchronized private fun accessToken(): String {
        var current = session.read() ?: error("请先登录")
        if (current.getLong("expires_at") <= System.currentTimeMillis()/1000+60) {
            current = json("/auth/v1/token?grant_type=refresh_token", JSONObject().put("refresh_token", current.getString("refresh_token")), false)
            session.save(current)
        }
        return current.getString("access_token")
    }
}
