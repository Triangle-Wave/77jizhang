package net.ankio.ledger.data

import android.content.Context
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import net.ankio.ledger.core.FxRateTable
import org.json.JSONObject
import java.io.IOException
import java.math.BigDecimal
import java.math.RoundingMode
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

/**
 * Multi-source live FX & cryptocurrency CNY price resolver with local persistence,
 * sanity bounds, silent background warmup, and optional per-currency manual overrides.
 */
class LiveMarketService(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val refreshMutex = Mutex()
    private val stateLock = Any()

    @Volatile
    private var cachedLiveRates: Map<String, Double> = emptyMap()

    @Volatile
    private var cachedOverrides: Map<String, Double> = emptyMap()

    @Volatile
    private var cachedUpdatedAtMs: Long = 0L

    @Volatile
    private var cachedSource: String = ""

    init {
        loadFromPrefs()
    }

    private fun loadFromPrefs() {
        synchronized(stateLock) {
            cachedLiveRates = parseRatesJson(prefs.getString(KEY_LIVE_RATES, null))
            cachedOverrides = parseRatesJson(prefs.getString(KEY_OVERRIDES, null))
            cachedUpdatedAtMs = prefs.getLong(KEY_UPDATED_AT, 0L)
            cachedSource = prefs.getString(KEY_SOURCE, "") ?: ""
        }
    }

    fun effectiveRatesMap(): Map<String, Double> {
        val merged = LinkedHashMap<String, Double>(FxRateTable.DEFAULT_RATES)
        for ((k, v) in cachedLiveRates) {
            if (isSaneRate(k, v)) merged[k] = v
        }
        for ((k, v) in cachedOverrides) {
            if (isSaneRate(k, v)) merged[k] = v
        }
        return merged
    }

    fun liveOrDefaultRatesMap(): Map<String, Double> {
        val merged = LinkedHashMap<String, Double>(FxRateTable.DEFAULT_RATES)
        for ((k, v) in cachedLiveRates) {
            if (isSaneRate(k, v)) merged[k] = v
        }
        return merged
    }

    fun snapshotJson(nowMs: Long = System.currentTimeMillis()): JSONObject {
        val effective = effectiveRatesMap()
        val live = cachedLiveRates
        val overrides = cachedOverrides
        val updatedAt = cachedUpdatedAtMs
        val hasLive = updatedAt > 0L && live.isNotEmpty()
        val stale = !hasLive || (nowMs - updatedAt) > STALE_THRESHOLD_MS
        return JSONObject()
            .put("ok", true)
            .put("rates", mapToJson(effective))
            .put("liveRates", mapToJson(live))
            .put("overrides", mapToJson(overrides))
            .put("updatedAt", updatedAt)
            .put("source", cachedSource.ifBlank { if (hasLive) "实时行情" else "内置基准汇率" })
            .put("hasLive", hasLive)
            .put("stale", stale)
    }

    fun setRateOverride(codeRaw: String, rate: Double?): JSONObject {
        val code = codeRaw.trim().uppercase(Locale.ROOT)
        require(code in FxRateTable.SUPPORTED_CURRENCIES) { "不支持的币种：$code" }
        synchronized(stateLock) {
            val next = LinkedHashMap(cachedOverrides)
            if (rate == null || rate <= 0.0 || !rate.isFinite()) {
                next.remove(code)
            } else {
                require(isSaneRate(code, rate)) { "输入的单价/汇率超出合理范围" }
                next[code] = roundRate(code, rate)
            }
            cachedOverrides = next
            prefs.edit().putString(KEY_OVERRIDES, mapToJson(next).toString()).apply()
        }
        return snapshotJson()
    }

    fun clearAllOverrides(): JSONObject {
        synchronized(stateLock) {
            cachedOverrides = emptyMap()
            prefs.edit().remove(KEY_OVERRIDES).apply()
        }
        return snapshotJson()
    }

    suspend fun refreshRates(force: Boolean = false, nowMs: Long = System.currentTimeMillis()): JSONObject =
        refreshMutex.withLock {
            if (!force && cachedUpdatedAtMs > 0L && (nowMs - cachedUpdatedAtMs) < FRESH_TTL_MS && cachedLiveRates.size >= 10) {
                return@withLock snapshotJson(nowMs)
            }
            val fetched = fetchMultiSourceRates()
            if (fetched.rates.isEmpty()) {
                val snap = snapshotJson(nowMs)
                if (!snap.optBoolean("hasLive", false)) {
                    return@withLock snap
                        .put("ok", false)
                        .put("error", fetched.lastError ?: "实时行情暂不可用，已使用本地参考汇率")
                }
                return@withLock snap
                    .put("refreshWarning", fetched.lastError ?: "网络波动，当前展示上次缓存行情")
            }
            val mergedLive = LinkedHashMap(cachedLiveRates)
            for ((k, v) in fetched.rates) {
                if (isSaneRate(k, v)) {
                    mergedLive[k] = roundRate(k, v)
                }
            }
            val stamp = System.currentTimeMillis()
            synchronized(stateLock) {
                cachedLiveRates = mergedLive
                cachedUpdatedAtMs = stamp
                cachedSource = fetched.sourceLabel
                prefs.edit()
                    .putString(KEY_LIVE_RATES, mapToJson(mergedLive).toString())
                    .putLong(KEY_UPDATED_AT, stamp)
                    .putString(KEY_SOURCE, fetched.sourceLabel)
                    .apply()
            }
            snapshotJson(stamp)
        }

    private data class FetchOutcome(
        val rates: Map<String, Double>,
        val sourceLabel: String,
        val lastError: String? = null,
    )

    private fun fetchMultiSourceRates(): FetchOutcome {
        val collected = LinkedHashMap<String, Double>()
        val sources = mutableListOf<String>()
        var lastError: String? = null

        // 1. Primary unified Fiat + Crypto endpoint (Coinbase /v2/exchange-rates?currency=CNY)
        runCatching { fetchFromCoinbase() }
            .onSuccess { map ->
                if (map.isNotEmpty()) {
                    collected.putAll(map)
                    sources += "Coinbase"
                }
            }
            .onFailure { lastError = it.message }

        // 2. Authoritative Fiat rates (Open ER-API / Frankfurter ECB) to ensure crisp bank FX precision
        if (!FIAT_CODES.all { it in collected }) {
            runCatching { fetchFromOpenErApi() }
                .recoverCatching { fetchFromFrankfurter() }
                .onSuccess { fiatMap ->
                    if (fiatMap.isNotEmpty()) {
                        for ((k, v) in fiatMap) collected.putIfAbsent(k, v)
                        sources += "FX"
                    }
                }
                .onFailure { if (lastError == null) lastError = it.message }
        }

        // 3. Crypto spot supplement (OKX public spot tickers -> CoinGecko -> jsDelivr CDN fallback)
        if (!CRYPTO_CODES.all { it in collected } || "AU" !in collected) {
            val usdtCny = collected["USDT"] ?: collected["USD"] ?: cachedLiveRates["USDT"]
            if (usdtCny != null && isSaneRate("USDT", usdtCny)) {
                runCatching { fetchCryptoFromOkxSpot(usdtCny) }
                    .onSuccess { okxMap ->
                        if (okxMap.isNotEmpty()) {
                            for ((k, v) in okxMap) collected.putIfAbsent(k, v)
                            if ("OKX" !in sources) sources += "OKX"
                        }
                    }
                    .onFailure { if (lastError == null) lastError = it.message }
            }
        }

        if (!CRYPTO_CODES.all { it in collected } || "AU" !in collected) {
            runCatching { fetchFromCoinGecko() }
                .onSuccess { cgMap ->
                    if (cgMap.isNotEmpty()) {
                        for ((k, v) in cgMap) collected.putIfAbsent(k, v)
                        sources += "CoinGecko"
                    }
                }
                .onFailure { if (lastError == null) lastError = it.message }
        }

        // 4. Worldwide CDN fallback (jsDelivr currency-api) when primary APIs are unreachable
        if (collected.size < 8 || "AU" !in collected) {
            runCatching { fetchFromCurrencyCdn() }
                .onSuccess { cdnMap ->
                    if (cdnMap.isNotEmpty()) {
                        for ((k, v) in cdnMap) collected.putIfAbsent(k, v)
                        if (sources.isEmpty()) sources += "Global FX"
                    }
                }
                .onFailure { if (lastError == null) lastError = it.message }
        }

        val label = if (sources.isEmpty()) "实时行情" else "实时行情 · ${sources.take(2).joinToString("+")}"
        return FetchOutcome(collected, label, lastError)
    }

    private fun fetchFromCoinbase(): Map<String, Double> {
        val root = httpGetJson("https://api.coinbase.com/v2/exchange-rates?currency=CNY")
        val ratesObj = root.optJSONObject("data")?.optJSONObject("rates") ?: return emptyMap()
        val out = LinkedHashMap<String, Double>()
        for (code in FxRateTable.SUPPORTED_CURRENCIES) {
            if (code == "AU") continue
            val inv = ratesObj.optString(code, "").toDoubleOrNull() ?: continue
            if (inv > 0.0 && inv.isFinite()) {
                val cny = 1.0 / inv
                if (isSaneRate(code, cny)) out[code] = cny
            }
        }
        val xauInv = ratesObj.optString("XAU", "").toDoubleOrNull()
            ?: ratesObj.optString("PAXG", "").toDoubleOrNull()
        if (xauInv != null && xauInv > 0.0 && xauInv.isFinite()) {
            val gramCny = (1.0 / xauInv) / FxRateTable.TROY_OUNCE_GRAMS
            if (isSaneRate("AU", gramCny)) out["AU"] = gramCny
        }
        return out
    }

    private fun fetchFromOpenErApi(): Map<String, Double> {
        val root = httpGetJson("https://open.er-api.com/v6/latest/USD")
        val rates = root.optJSONObject("rates") ?: return emptyMap()
        val usdToCny = rates.optDouble("CNY", Double.NaN)
        if (!usdToCny.isFinite() || usdToCny <= 0.0) return emptyMap()
        val out = LinkedHashMap<String, Double>()
        out["USD"] = usdToCny
        out["USDT"] = usdToCny
        out["USDC"] = usdToCny
        for (code in listOf("HKD", "EUR", "JPY", "GBP", "SGD", "AUD", "CAD")) {
            val perUsd = rates.optDouble(code, Double.NaN)
            if (perUsd.isFinite() && perUsd > 0.0) {
                val cny = usdToCny / perUsd
                if (isSaneRate(code, cny)) out[code] = cny
            }
        }
        return out
    }

    private fun fetchFromFrankfurter(): Map<String, Double> {
        val root = httpGetJson("https://api.frankfurter.dev/v1/latest?from=USD&to=CNY,HKD,EUR,JPY,GBP,SGD,AUD,CAD")
        val rates = root.optJSONObject("rates") ?: return emptyMap()
        val usdToCny = rates.optDouble("CNY", Double.NaN)
        if (!usdToCny.isFinite() || usdToCny <= 0.0) return emptyMap()
        val out = LinkedHashMap<String, Double>()
        out["USD"] = usdToCny
        for (code in listOf("HKD", "EUR", "JPY", "GBP", "SGD", "AUD", "CAD")) {
            val perUsd = rates.optDouble(code, Double.NaN)
            if (perUsd.isFinite() && perUsd > 0.0) {
                val cny = usdToCny / perUsd
                if (isSaneRate(code, cny)) out[code] = cny
            }
        }
        return out
    }

    private fun fetchCryptoFromOkxSpot(usdtToCny: Double): Map<String, Double> {
        val root = httpGetJson("https://www.okx.com/api/v5/market/tickers?instType=SPOT")
        val data = root.optJSONArray("data") ?: return emptyMap()
        val wantedPairs = mapOf(
            "USDC-USDT" to "USDC",
            "BTC-USDT" to "BTC",
            "ETH-USDT" to "ETH",
            "BNB-USDT" to "BNB",
            "SOL-USDT" to "SOL",
            "TRX-USDT" to "TRX",
            "DOGE-USDT" to "DOGE",
            "TON-USDT" to "TON",
            "XRP-USDT" to "XRP",
            "PAXG-USDT" to "XAU_OZ",
        )
        val out = LinkedHashMap<String, Double>()
        out["USDT"] = usdtToCny
        for (i in 0 until data.length()) {
            val item = data.optJSONObject(i) ?: continue
            val instId = item.optString("instId", "")
            val target = wantedPairs[instId] ?: continue
            val last = item.optString("last", "").toDoubleOrNull() ?: continue
            if (!last.isFinite() || last <= 0.0) continue
            if (target == "XAU_OZ") {
                val gram = (last * usdtToCny) / FxRateTable.TROY_OUNCE_GRAMS
                if (isSaneRate("AU", gram)) out["AU"] = gram
            } else {
                val cny = last * usdtToCny
                if (isSaneRate(target, cny)) out[target] = cny
            }
        }
        return out
    }

    private fun fetchFromCoinGecko(): Map<String, Double> {
        val ids = mapOf(
            "tether" to "USDT",
            "usd-coin" to "USDC",
            "bitcoin" to "BTC",
            "ethereum" to "ETH",
            "binancecoin" to "BNB",
            "solana" to "SOL",
            "tron" to "TRX",
            "dogecoin" to "DOGE",
            "the-open-network" to "TON",
            "ripple" to "XRP",
            "pax-gold" to "XAU_OZ",
        )
        val query = ids.keys.joinToString(",")
        val root = httpGetJson("https://api.coingecko.com/api/v3/simple/price?ids=$query&vs_currencies=cny")
        val out = LinkedHashMap<String, Double>()
        for ((cgId, code) in ids) {
            val cny = root.optJSONObject(cgId)?.optDouble("cny", Double.NaN) ?: continue
            if (!cny.isFinite() || cny <= 0.0) continue
            if (code == "XAU_OZ") {
                val gram = cny / FxRateTable.TROY_OUNCE_GRAMS
                if (isSaneRate("AU", gram)) out["AU"] = gram
            } else if (isSaneRate(code, cny)) {
                out[code] = cny
            }
        }
        return out
    }

    private fun fetchFromCurrencyCdn(): Map<String, Double> {
        val root = httpGetJson("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.min.json")
        val cnyObj = root.optJSONObject("cny") ?: return emptyMap()
        val out = LinkedHashMap<String, Double>()
        for (code in FxRateTable.SUPPORTED_CURRENCIES) {
            if (code == "AU") continue
            val inv = cnyObj.optDouble(code.lowercase(Locale.ROOT), Double.NaN)
            if (inv.isFinite() && inv > 0.0) {
                val cny = 1.0 / inv
                if (isSaneRate(code, cny)) out[code] = cny
            }
        }
        val xauInv = cnyObj.optDouble("xau", Double.NaN)
        if (xauInv.isFinite() && xauInv > 0.0) {
            val gram = (1.0 / xauInv) / FxRateTable.TROY_OUNCE_GRAMS
            if (isSaneRate("AU", gram)) out["AU"] = gram
        }
        return out
    }

    companion object {
        private const val PREFS_NAME = "ledger_live_market"
        private const val KEY_LIVE_RATES = "live_rates_json"
        private const val KEY_OVERRIDES = "override_rates_json"
        private const val KEY_UPDATED_AT = "updated_at_ms"
        private const val KEY_SOURCE = "source_label"

        const val FRESH_TTL_MS: Long = 90_000L
        const val STALE_THRESHOLD_MS: Long = 3_600_000L

        private val FIAT_CODES = setOf("USD", "HKD", "EUR", "JPY", "GBP", "SGD", "AUD", "CAD")
        private val CRYPTO_CODES = setOf("USDT", "USDC", "BTC", "ETH", "BNB", "SOL", "TRX", "DOGE", "TON", "XRP")

        internal fun isSaneRate(code: String, rate: Double): Boolean {
            if (!rate.isFinite() || rate <= 0.0) return false
            return when (code.uppercase(Locale.ROOT)) {
                "JPY" -> rate in 0.005..1.5
                "HKD" -> rate in 0.2..5.0
                "USD", "USDT", "USDC", "EUR", "GBP", "SGD", "AUD", "CAD" -> rate in 0.5..50.0
                "AU" -> rate in 50.0..20_000.0
                "BTC", "ETH", "BNB", "SOL", "TRX", "DOGE", "TON", "XRP" -> rate in 0.0001..FxRateTable.MAX_UNIT_RATE_CNY
                else -> false
            }
        }

        internal fun roundRate(code: String, value: Double): Double {
            val scale = when {
                value >= 1000.0 -> 2
                value >= 10.0 -> 3
                value >= 0.5 -> 4
                else -> 6
            }
            return BigDecimal.valueOf(value).setScale(scale, RoundingMode.HALF_UP).toDouble()
        }

        internal fun parseRatesJson(raw: String?): Map<String, Double> {
            if (raw.isNullOrBlank()) return emptyMap()
            return try {
                val obj = JSONObject(raw)
                val out = LinkedHashMap<String, Double>()
                val keys = obj.keys()
                while (keys.hasNext()) {
                    val k = keys.next().trim().uppercase(Locale.ROOT)
                    val v = obj.optDouble(k, Double.NaN)
                    if (k in FxRateTable.SUPPORTED_CURRENCIES && isSaneRate(k, v)) {
                        out[k] = v
                    }
                }
                out
            } catch (_: Exception) {
                emptyMap()
            }
        }

        internal fun mapToJson(map: Map<String, Double>): JSONObject {
            val obj = JSONObject()
            for ((k, v) in map) {
                if (v.isFinite() && v > 0.0) obj.put(k, v)
            }
            return obj
        }

        internal fun httpGetJson(urlString: String, headers: Map<String, String> = emptyMap()): JSONObject {
            val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 4_500
                readTimeout = 5_500
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "HuimingLedger/0.6")
                for ((k, v) in headers) setRequestProperty(k, v)
            }
            return try {
                val status = conn.responseCode
                if (status !in 200..299) {
                    throw IOException("HTTP $status")
                }
                val text = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                JSONObject(text)
            } finally {
                conn.disconnect()
            }
        }
    }
}
