package net.ankio.ledger.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import net.ankio.ledger.core.Money
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.math.BigDecimal
import java.math.BigInteger
import java.math.RoundingMode
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.security.MessageDigest
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * On-chain wallet address valuation (EVM multi-chain, TRON, Bitcoin, Solana)
 * and read-only exchange API valuation (OKX, Binance, Gate.io, Bitget).
 * Saved bindings are encrypted with Android Keystore AES-GCM and stay strictly local.
 */
class CryptoPortfolioSyncService(
    context: Context,
    private val liveMarket: LiveMarketService,
) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    data class HoldingLine(
        val symbol: String,
        val qty: BigDecimal,
        val cnyCents: Long,
        val chainOrAccount: String,
    )

    suspend fun queryValuation(input: JSONObject): JSONObject {
        val mode = input.optString("mode", "wallet").trim().lowercase(Locale.ROOT)
        // Ensure we have fresh live market rates first
        runCatching { liveMarket.refreshRates(force = false) }
        val rates = liveMarket.effectiveRatesMap()

        val result = when (mode) {
            "wallet" -> {
                val rawAddresses = input.optString("address", "").trim()
                val addresses = parseAddressList(rawAddresses)
                require(addresses.isNotEmpty()) { "请输入有效的链上钱包地址（支持 0x / T开头波场 / BTC / Solana）" }
                require(addresses.size <= 5) { "单次最多同时查询 5 个钱包地址" }
                queryWalletAddresses(addresses, rates)
            }
            "exchange" -> {
                val exchange = input.optString("exchange", "").trim().lowercase(Locale.ROOT)
                val apiKey = input.optString("apiKey", "").trim()
                val secretKey = input.optString("secretKey", "").trim()
                val passphrase = input.optString("passphrase", "").trim()
                val customHost = input.optString("apiHost", "").trim()
                require(apiKey.length in 8..160 && secretKey.length in 8..256) { "请填写完整的只读 API Key 与 Secret Key" }
                when (exchange) {
                    "okx" -> {
                        require(passphrase.isNotEmpty() && passphrase.length <= 80) { "欧易 OKX 接口需要填写 API Passphrase（口令）" }
                        queryOkxValuation(apiKey, secretKey, passphrase, rates)
                    }
                    "binance" -> queryBinanceValuation(apiKey, secretKey, customHost, rates)
                    "gate" -> queryGateValuation(apiKey, secretKey, rates)
                    "bitget" -> {
                        require(passphrase.isNotEmpty() && passphrase.length <= 80) { "Bitget 接口需要填写 API Passphrase（口令）" }
                        queryBitgetValuation(apiKey, secretKey, passphrase, rates)
                    }
                    else -> throw IllegalArgumentException("暂不支持该交易所只读接口，可改用链上钱包地址或实时币价折算")
                }
            }
            else -> throw IllegalArgumentException("同步模式无效")
        }

        val bindUid = input.optString("bindAccountUid", "").trim()
        val remember = input.optBoolean("remember", false)
        if (bindUid.isNotEmpty() && remember) {
            saveBindingInternal(bindUid, input)
        }
        return result
    }

    suspend fun syncBoundAccount(accountUid: String): JSONObject {
        val cleanUid = accountUid.trim()
        require(cleanUid.isNotEmpty() && cleanUid.length <= 64) { "账户标识无效" }
        val saved = readBindingInternal(cleanUid)
            ?: throw IllegalArgumentException("该账户尚未绑定钱包地址或只读 API")
        return queryValuation(saved.put("remember", false).put("bindAccountUid", ""))
    }

    fun saveBindingForAccount(accountUid: String, config: JSONObject) {
        val cleanUid = accountUid.trim()
        if (cleanUid.isEmpty() || cleanUid.length > 64) return
        saveBindingInternal(cleanUid, config)
    }

    fun clearBinding(accountUid: String): JSONObject {
        val cleanUid = accountUid.trim()
        if (cleanUid.isNotEmpty()) {
            prefs.edit().remove(bindingPrefKey(cleanUid)).apply()
        }
        return JSONObject().put("ok", true).put("bound", false)
    }

    fun getBindingMeta(accountUid: String): JSONObject {
        val cleanUid = accountUid.trim()
        if (cleanUid.isEmpty()) return JSONObject().put("ok", true).put("bound", false)
        val saved = readBindingInternal(cleanUid) ?: return JSONObject().put("ok", true).put("bound", false)
        val mode = saved.optString("mode", "wallet")
        val exchange = saved.optString("exchange", "")
        val label = if (mode == "wallet") {
            val firstAddr = parseAddressList(saved.optString("address", "")).firstOrNull() ?: ""
            maskMiddle(firstAddr, 6, 4)
        } else {
            val exName = when (exchange) {
                "okx" -> "欧易 OKX"
                "binance" -> "币安 Binance"
                "gate" -> "Gate.io"
                "bitget" -> "Bitget"
                else -> exchange.uppercase(Locale.ROOT)
            }
            "$exName 只读 API (${maskMiddle(saved.optString("apiKey", ""), 4, 3)})"
        }
        return JSONObject()
            .put("ok", true)
            .put("bound", true)
            .put("mode", mode)
            .put("exchange", exchange)
            .put("label", label)
    }

    // -------------------------------------------------------------------------
    // On-Chain Wallet Valuation (EVM Multi-Chain, TRON, Bitcoin, Solana)
    // -------------------------------------------------------------------------

    private suspend fun queryWalletAddresses(
        addresses: List<String>,
        rates: Map<String, Double>,
    ): JSONObject = coroutineScope {
        val allHoldings = mutableListOf<HoldingLine>()
        val sourceLabels = linkedSetOf<String>()
        val errors = mutableListOf<String>()

        val jobs = addresses.map { addr ->
            async {
                val kind = detectChainKind(addr)
                    ?: throw IllegalArgumentException("无法识别地址格式：${maskMiddle(addr, 6, 4)}")
                when (kind) {
                    ChainKind.EVM -> "EVM 多链" to queryEvmAddress(addr, rates)
                    ChainKind.TRON -> "TRON 波场" to queryTronAddress(addr, rates)
                    ChainKind.BITCOIN -> "Bitcoin" to queryBitcoinAddress(addr, rates)
                    ChainKind.SOLANA -> "Solana" to querySolanaAddress(addr, rates)
                }
            }
        }

        for (job in jobs) {
            runCatching { job.await() }
                .onSuccess { (label, list) ->
                    sourceLabels += label
                    allHoldings += list
                }
                .onFailure { errors += (it.message ?: "链上查询失败") }
        }

        if (sourceLabels.isEmpty() && errors.isNotEmpty()) {
            throw IOException(errors.first())
        }

        buildValuationResponse(
            holdings = mergeHoldings(allHoldings),
            explicitTotalCents = null,
            sourceLabel = sourceLabels.joinToString(" · ").ifEmpty { "链上查询" },
            rates = rates,
        )
    }

    internal enum class ChainKind { EVM, TRON, BITCOIN, SOLANA }

    internal fun detectChainKind(address: String): ChainKind? {
        val s = address.trim()
        return when {
            EVM_ADDR_RE.matches(s) -> ChainKind.EVM
            TRON_ADDR_RE.matches(s) -> ChainKind.TRON
            BTC_LEGACY_RE.matches(s) || BTC_BECH32_RE.matches(s) -> ChainKind.BITCOIN
            SOLANA_ADDR_RE.matches(s) -> ChainKind.SOLANA
            else -> null
        }
    }

    private data class EvmChainSpec(
        val name: String,
        val rpcUrl: String,
        val nativeSymbol: String,
        val tokens: List<EvmTokenSpec>,
    )

    private data class EvmTokenSpec(
        val symbol: String,
        val contract: String,
        val decimals: Int,
    )

    private suspend fun queryEvmAddress(address: String, rates: Map<String, Double>): List<HoldingLine> = coroutineScope {
        val cleanHex = address.removePrefix("0x").removePrefix("0X").lowercase(Locale.ROOT)
        val balanceOfData = "0x70a08231" + cleanHex.padStart(64, '0')

        val chainResults = EVM_CHAINS.map { chain ->
            async {
                runCatching {
                    val batch = JSONArray()
                    batch.put(
                        JSONObject()
                            .put("jsonrpc", "2.0")
                            .put("id", 0)
                            .put("method", "eth_getBalance")
                            .put("params", JSONArray().put(address).put("latest")),
                    )
                    chain.tokens.forEachIndexed { idx, token ->
                        batch.put(
                            JSONObject()
                                .put("jsonrpc", "2.0")
                                .put("id", idx + 1)
                                .put("method", "eth_call")
                                .put(
                                    "params",
                                    JSONArray()
                                        .put(JSONObject().put("to", token.contract).put("data", balanceOfData))
                                        .put("latest"),
                                ),
                        )
                    }
                    val respArr = JSONArray(httpPostText(chain.rpcUrl, batch.toString()))
                    val lines = mutableListOf<HoldingLine>()
                    for (i in 0 until respArr.length()) {
                        val item = respArr.optJSONObject(i) ?: continue
                        val id = item.optInt("id", -1)
                        val hexRes = item.optString("result", "")
                        val rawInt = parseHexBigInteger(hexRes) ?: continue
                        if (rawInt <= BigInteger.ZERO) continue
                        if (id == 0) {
                            val qty = BigDecimal(rawInt).divide(BigDecimal.TEN.pow(18), 8, RoundingMode.DOWN)
                            toHoldingLine(chain.nativeSymbol, qty, chain.name, rates)?.let { lines += it }
                        } else {
                            val token = chain.tokens.getOrNull(id - 1) ?: continue
                            val qty = BigDecimal(rawInt).divide(BigDecimal.TEN.pow(token.decimals), 6, RoundingMode.DOWN)
                            toHoldingLine(token.symbol, qty, chain.name, rates)?.let { lines += it }
                        }
                    }
                    lines
                }.getOrDefault(emptyList())
            }
        }.awaitAll()

        chainResults.flatten()
    }

    private fun queryTronAddress(address: String, rates: Map<String, Double>): List<HoldingLine> {
        return runCatching {
            val root = LiveMarketService.httpGetJson("https://apilist.tronscanapi.com/api/accountv2?address=$address")
            val lines = mutableListOf<HoldingLine>()
            val sunBal = root.optLong("balance", 0L) + root.optLong("totalFrozenV2", 0L)
            if (sunBal > 0L) {
                val trxQty = BigDecimal.valueOf(sunBal).divide(BigDecimal.TEN.pow(6), 6, RoundingMode.DOWN)
                toHoldingLine("TRX", trxQty, "TRON", rates)?.let { lines += it }
            }
            val tokens = root.optJSONArray("withPriceTokens") ?: JSONArray()
            for (i in 0 until tokens.length()) {
                val t = tokens.optJSONObject(i) ?: continue
                val abbr = t.optString("tokenAbbr", "").uppercase(Locale.ROOT)
                val tokenId = t.optString("tokenId", "")
                val dec = t.optInt("tokenDecimal", 6).coerceIn(0, 18)
                val rawBal = t.optString("balance", "0").toBigIntegerOrNull() ?: continue
                if (rawBal <= BigInteger.ZERO) continue
                val sym = when {
                    tokenId == TRON_USDT_CONTRACT || abbr == "USDT" -> "USDT"
                    abbr == "USDC" -> "USDC"
                    else -> continue
                }
                val qty = BigDecimal(rawBal).divide(BigDecimal.TEN.pow(dec), 6, RoundingMode.DOWN)
                toHoldingLine(sym, qty, "TRC20", rates)?.let { lines += it }
            }
            lines
        }.recoverCatching {
            val root = LiveMarketService.httpGetJson("https://api.trongrid.io/v1/accounts/$address")
            val data = root.optJSONArray("data")?.optJSONObject(0) ?: return@recoverCatching emptyList()
            val lines = mutableListOf<HoldingLine>()
            val sunBal = data.optLong("balance", 0L)
            if (sunBal > 0L) {
                val trxQty = BigDecimal.valueOf(sunBal).divide(BigDecimal.TEN.pow(6), 6, RoundingMode.DOWN)
                toHoldingLine("TRX", trxQty, "TRON", rates)?.let { lines += it }
            }
            val trc20 = data.optJSONArray("trc20") ?: JSONArray()
            for (i in 0 until trc20.length()) {
                val entry = trc20.optJSONObject(i) ?: continue
                val usdtStr = entry.optString(TRON_USDT_CONTRACT, "")
                if (usdtStr.isNotEmpty()) {
                    val raw = usdtStr.toBigIntegerOrNull() ?: continue
                    if (raw > BigInteger.ZERO) {
                        val qty = BigDecimal(raw).divide(BigDecimal.TEN.pow(6), 6, RoundingMode.DOWN)
                        toHoldingLine("USDT", qty, "TRC20", rates)?.let { lines += it }
                    }
                }
            }
            lines
        }.getOrThrow()
    }

    private fun queryBitcoinAddress(address: String, rates: Map<String, Double>): List<HoldingLine> {
        val root = runCatching {
            LiveMarketService.httpGetJson("https://mempool.space/api/address/$address")
        }.recoverCatching {
            LiveMarketService.httpGetJson("https://blockstream.info/api/address/$address")
        }.getOrElse {
            throw IOException("无法连接比特币区块浏览器，请检查网络后重试")
        }
        val chain = root.optJSONObject("chain_stats") ?: JSONObject()
        val mempool = root.optJSONObject("mempool_stats") ?: JSONObject()
        val sats = (chain.optLong("funded_txo_sum", 0L) - chain.optLong("spent_txo_sum", 0L)) +
            (mempool.optLong("funded_txo_sum", 0L) - mempool.optLong("spent_txo_sum", 0L))
        if (sats <= 0L) return emptyList()
        val btcQty = BigDecimal.valueOf(sats).divide(BigDecimal.TEN.pow(8), 8, RoundingMode.DOWN)
        return listOfNotNull(toHoldingLine("BTC", btcQty, "Bitcoin", rates))
    }

    private fun querySolanaAddress(address: String, rates: Map<String, Double>): List<HoldingLine> {
        val rpcUrl = "https://solana-rpc.publicnode.com"
        val lines = mutableListOf<HoldingLine>()

        val balReq = JSONObject()
            .put("jsonrpc", "2.0")
            .put("id", 1)
            .put("method", "getBalance")
            .put("params", JSONArray().put(address))
        val balResp = JSONObject(httpPostText(rpcUrl, balReq.toString()))
        if (balResp.has("error")) {
            throw IllegalArgumentException("Solana 钱包地址无效或网络暂不可达")
        }
        val lamports = balResp.optJSONObject("result")?.optLong("value", 0L) ?: 0L
        if (lamports > 0L) {
            val solQty = BigDecimal.valueOf(lamports).divide(BigDecimal.TEN.pow(9), 8, RoundingMode.DOWN)
            toHoldingLine("SOL", solQty, "Solana", rates)?.let { lines += it }
        }

        runCatching {
            val tokReq = JSONObject()
                .put("jsonrpc", "2.0")
                .put("id", 2)
                .put("method", "getTokenAccountsByOwner")
                .put(
                    "params",
                    JSONArray()
                        .put(address)
                        .put(JSONObject().put("programId", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"))
                        .put(JSONObject().put("encoding", "jsonParsed")),
                )
            val tokResp = JSONObject(httpPostText(rpcUrl, tokReq.toString()))
            val arr = tokResp.optJSONObject("result")?.optJSONArray("value") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val info = arr.optJSONObject(i)
                    ?.optJSONObject("account")
                    ?.optJSONObject("data")
                    ?.optJSONObject("parsed")
                    ?.optJSONObject("info") ?: continue
                val mint = info.optString("mint", "")
                val sym = when (mint) {
                    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" -> "USDT"
                    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" -> "USDC"
                    else -> continue
                }
                val uiAmt = info.optJSONObject("tokenAmount")?.optString("uiAmountString", "0")?.toBigDecimalOrNull() ?: continue
                if (uiAmt > BigDecimal.ZERO) {
                    toHoldingLine(sym, uiAmt, "SPL", rates)?.let { lines += it }
                }
            }
        }
        return lines
    }

    // -------------------------------------------------------------------------
    // Exchange Read-Only API Valuation (OKX, Binance, Gate.io, Bitget)
    // -------------------------------------------------------------------------

    private fun queryOkxValuation(
        apiKey: String,
        secretKey: String,
        passphrase: String,
        rates: Map<String, Double>,
    ): JSONObject {
        fun okxGet(pathWithQuery: String): JSONObject {
            val ts = Instant.now().truncatedTo(ChronoUnit.MILLIS).toString()
            val signPayload = ts + "GET" + pathWithQuery
            val sign = Base64.encodeToString(hmacSha256(secretKey, signPayload), Base64.NO_WRAP)
            val headers = mapOf(
                "OK-ACCESS-KEY" to apiKey,
                "OK-ACCESS-SIGN" to sign,
                "OK-ACCESS-TIMESTAMP" to ts,
                "OK-ACCESS-PASSPHRASE" to passphrase,
            )
            val root = httpExchangeJson("https://www.okx.com$pathWithQuery", "GET", null, headers)
            val code = root.optString("code", "0")
            if (code != "0") {
                val msg = root.optString("msg", "OKX 接口返回错误 ($code)")
                throw IllegalArgumentException("欧易 OKX 鉴权或查询失败：$msg")
            }
            return root
        }

        val holdings = mutableListOf<HoldingLine>()
        var explicitTotalCents: Long? = null

        // 1. Whole-account CNY valuation (covers Funding + Trading + Earn)
        runCatching {
            val valRoot = okxGet("/api/v5/asset/asset-valuation?ccy=CNY")
            val first = valRoot.optJSONArray("data")?.optJSONObject(0)
            val totalBalCny = first?.optString("totalBal", "")?.toBigDecimalOrNull()
            if (totalBalCny != null && totalBalCny >= BigDecimal.ZERO) {
                explicitTotalCents = totalBalCny.multiply(BigDecimal(100))
                    .setScale(0, RoundingMode.HALF_UP)
                    .toLong()
                    .coerceIn(0L, Money.MAX_CENTS)
            }
        }

        // 2. Trading account details
        runCatching {
            val tradeRoot = okxGet("/api/v5/account/balance")
            val first = tradeRoot.optJSONArray("data")?.optJSONObject(0)
            if (explicitTotalCents == null) {
                val totalEqUsd = first?.optString("totalEq", "")?.toBigDecimalOrNull()
                val usdCny = rates["USD"] ?: 7.24
                if (totalEqUsd != null && totalEqUsd >= BigDecimal.ZERO) {
                    explicitTotalCents = totalEqUsd.multiply(BigDecimal.valueOf(usdCny))
                        .multiply(BigDecimal(100))
                        .setScale(0, RoundingMode.HALF_UP)
                        .toLong()
                        .coerceIn(0L, Money.MAX_CENTS)
                }
            }
            val details = first?.optJSONArray("details") ?: JSONArray()
            val usdCny = rates["USD"] ?: 7.24
            for (i in 0 until details.length()) {
                val d = details.optJSONObject(i) ?: continue
                val ccy = d.optString("ccy", "").uppercase(Locale.ROOT)
                val eq = d.optString("eq", "0").toBigDecimalOrNull() ?: continue
                if (eq <= BigDecimal.ZERO) continue
                val eqUsd = d.optString("eqUsd", "").toBigDecimalOrNull()
                if (eqUsd != null && eqUsd > BigDecimal.ZERO) {
                    val cents = eqUsd.multiply(BigDecimal.valueOf(usdCny)).multiply(BigDecimal(100))
                        .setScale(0, RoundingMode.HALF_UP).toLong()
                    if (cents > 0L) holdings += HoldingLine(ccy, eq, cents, "交易账户")
                } else {
                    toHoldingLine(ccy, eq, "交易账户", rates)?.let { holdings += it }
                }
            }
        }

        // 3. Funding account details
        runCatching {
            val fundRoot = okxGet("/api/v5/asset/balances")
            val arr = fundRoot.optJSONArray("data") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val d = arr.optJSONObject(i) ?: continue
                val ccy = d.optString("ccy", "").uppercase(Locale.ROOT)
                val bal = d.optString("bal", "0").toBigDecimalOrNull() ?: continue
                if (bal <= BigDecimal.ZERO) continue
                toHoldingLine(ccy, bal, "资金账户", rates)?.let { holdings += it }
            }
        }

        if (explicitTotalCents == null && holdings.isEmpty()) {
            throw IllegalArgumentException("未能读取欧易 OKX 持仓，请确认 API Key 已勾选「读取」权限且口令正确")
        }

        return buildValuationResponse(
            holdings = mergeHoldings(holdings),
            explicitTotalCents = explicitTotalCents,
            sourceLabel = "欧易 OKX 只读接口",
            rates = rates,
        )
    }

    private fun queryBinanceValuation(
        apiKey: String,
        secretKey: String,
        customHost: String,
        rates: Map<String, Double>,
    ): JSONObject {
        val candidateHosts = buildList {
            if (customHost.isNotBlank()) {
                val normalized = if (customHost.startsWith("http")) customHost.trimEnd('/') else "https://${customHost.trimEnd('/')}"
                add(normalized)
            }
            add("https://api.binance.com")
            add("https://api1.binance.com")
            add("https://api3.binance.com")
        }.distinct()

        var workingHost: String? = null
        var serverTimeMs = System.currentTimeMillis()
        var sawGeoBlock = false

        for (host in candidateHosts) {
            try {
                val timeObj = httpExchangeJson("$host/api/v3/time", "GET", null, emptyMap())
                val st = timeObj.optLong("serverTime", 0L)
                if (st > 0L) {
                    workingHost = host
                    serverTimeMs = st
                    break
                }
            } catch (e: HttpStatusException) {
                if (e.status == 451) sawGeoBlock = true
            } catch (_: Exception) {
            }
        }

        if (workingHost == null) {
            if (sawGeoBlock) {
                throw IllegalArgumentException("当前网络 IP 受币安官方地区限制（HTTP 451），请开启合规网络环境后重试，或改用链上钱包地址 / 欧易 OKX")
            }
            throw IOException("无法连接币安 API 服务，请检查网络连接后重试")
        }

        val timeOffset = serverTimeMs - System.currentTimeMillis()
        fun signedRequest(path: String, method: String = "GET", extraQuery: String = ""): String {
            val ts = System.currentTimeMillis() + timeOffset
            val baseQuery = buildString {
                if (extraQuery.isNotEmpty()) {
                    append(extraQuery)
                    append('&')
                }
                append("recvWindow=15000&timestamp=")
                append(ts)
            }
            val sig = hmacSha256Hex(secretKey, baseQuery)
            val url = "$workingHost$path?$baseQuery&signature=$sig"
            return httpExchangeRaw(url, method, if (method == "POST") "" else null, mapOf("X-MBX-APIKEY" to apiKey))
        }

        val rawQtyBySymbol = LinkedHashMap<String, BigDecimal>()
        fun addAssetQty(symRaw: String, qty: BigDecimal) {
            if (qty <= BigDecimal.ZERO) return
            val sym = symRaw.uppercase(Locale.ROOT).removePrefix("LD") // Simple earn LD* prefix
            rawQtyBySymbol[sym] = (rawQtyBySymbol[sym] ?: BigDecimal.ZERO).add(qty)
        }

        // 1. Spot account
        val spotText = try {
            signedRequest("/api/v3/account", "GET", "omitZeroBalances=true")
        } catch (e: HttpStatusException) {
            if (e.status == 451) {
                throw IllegalArgumentException("当前网络 IP 受币安地区限制（HTTP 451），请切换网络或使用链上地址")
            }
            val errMsg = runCatching { JSONObject(e.body).optString("msg", "") }.getOrDefault("")
            throw IllegalArgumentException("币安 API 鉴权失败：${errMsg.ifEmpty { "请核对只读 API Key / Secret 是否正确" }}")
        }
        val spotJson = JSONObject(spotText)
        val balances = spotJson.optJSONArray("balances") ?: JSONArray()
        for (i in 0 until balances.length()) {
            val b = balances.optJSONObject(i) ?: continue
            val asset = b.optString("asset", "")
            val free = b.optString("free", "0").toBigDecimalOrNull() ?: BigDecimal.ZERO
            val locked = b.optString("locked", "0").toBigDecimalOrNull() ?: BigDecimal.ZERO
            addAssetQty(asset, free.add(locked))
        }

        // 2. Funding wallet (optional if key has SAPI permission)
        runCatching {
            val fundArr = JSONArray(signedRequest("/sapi/v1/asset/get-funding-asset", "POST"))
            for (i in 0 until fundArr.length()) {
                val f = fundArr.optJSONObject(i) ?: continue
                val asset = f.optString("asset", "")
                val free = f.optString("free", "0").toBigDecimalOrNull() ?: BigDecimal.ZERO
                val locked = f.optString("locked", "0").toBigDecimalOrNull() ?: BigDecimal.ZERO
                val freeze = f.optString("freeze", "0").toBigDecimalOrNull() ?: BigDecimal.ZERO
                addAssetQty(asset, free.add(locked).add(freeze))
            }
        }

        // 3. Simple Earn Flexible (optional)
        runCatching {
            val earnObj = JSONObject(signedRequest("/sapi/v1/simple-earn/flexible/position", "GET", "size=100"))
            val rows = earnObj.optJSONArray("rows") ?: JSONArray()
            for (i in 0 until rows.length()) {
                val r = rows.optJSONObject(i) ?: continue
                val asset = r.optString("asset", "")
                val amt = r.optString("totalAmount", "0").toBigDecimalOrNull() ?: BigDecimal.ZERO
                addAssetQty(asset, amt)
            }
        }

        // Resolve prices for any altcoins via data-api.binance.vision (no geo-block!)
        val extraUsdtPrices = if (rawQtyBySymbol.keys.any { it !in rates && it !in USD_PEGGED_STABLES }) {
            fetchBinancePublicUsdtPrices()
        } else {
            emptyMap()
        }
        val usdtCny = rates["USDT"] ?: rates["USD"] ?: 7.24

        val holdings = mutableListOf<HoldingLine>()
        for ((sym, qty) in rawQtyBySymbol) {
            val unitCny = when {
                sym == "CNY" -> 1.0
                sym in USD_PEGGED_STABLES -> usdtCny
                rates[sym] != null -> rates[sym]!!
                extraUsdtPrices[sym] != null -> extraUsdtPrices[sym]!! * usdtCny
                else -> continue
            }
            val cents = qty.multiply(BigDecimal.valueOf(unitCny)).multiply(BigDecimal(100))
                .setScale(0, RoundingMode.HALF_UP).toLong()
            if (cents > 0L) {
                holdings += HoldingLine(sym, qty, cents, "币安账户")
            }
        }

        return buildValuationResponse(
            holdings = holdings.sortedByDescending { it.cnyCents },
            explicitTotalCents = null,
            sourceLabel = "币安 Binance 只读接口",
            rates = rates,
        )
    }

    private fun queryGateValuation(
        apiKey: String,
        secretKey: String,
        rates: Map<String, Double>,
    ): JSONObject {
        val ts = (System.currentTimeMillis() / 1000L).toString()
        val path = "/api/v4/wallet/total_balance"
        val query = "currency=CNY"
        val emptySha512 = sha512Hex("")
        val signPayload = "GET\n$path\n$query\n$emptySha512\n$ts"
        val sign = hmacSha512Hex(secretKey, signPayload)
        val headers = mapOf(
            "KEY" to apiKey,
            "Timestamp" to ts,
            "SIGN" to sign,
        )
        val root = try {
            httpExchangeJson("https://api.gateio.ws$path?$query", "GET", null, headers)
        } catch (e: HttpStatusException) {
            val msg = runCatching { JSONObject(e.body).optString("message", "") }.getOrDefault("")
            throw IllegalArgumentException("Gate.io 鉴权失败：${msg.ifEmpty { "请检查只读 API Key 与 Secret" }}")
        }
        val totalCny = root.optJSONObject("total")?.optString("amount", "0")?.toBigDecimalOrNull()
            ?: throw IllegalArgumentException("Gate.io 未返回总资产数据")
        val totalCents = totalCny.multiply(BigDecimal(100)).setScale(0, RoundingMode.HALF_UP).toLong().coerceIn(0L, Money.MAX_CENTS)
        val holdings = mutableListOf<HoldingLine>()
        val details = root.optJSONObject("details")
        if (details != null) {
            val keys = details.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val sub = details.optJSONObject(k) ?: continue
                val amt = sub.optString("amount", "0").toBigDecimalOrNull() ?: continue
                val c = amt.multiply(BigDecimal(100)).setScale(0, RoundingMode.HALF_UP).toLong()
                if (c > 0L) holdings += HoldingLine(k.uppercase(Locale.ROOT), amt, c, "Gate.io")
            }
        }
        return buildValuationResponse(
            holdings = holdings.sortedByDescending { it.cnyCents },
            explicitTotalCents = totalCents,
            sourceLabel = "Gate.io 只读接口",
            rates = rates,
        )
    }

    private fun queryBitgetValuation(
        apiKey: String,
        secretKey: String,
        passphrase: String,
        rates: Map<String, Double>,
    ): JSONObject {
        val ts = System.currentTimeMillis().toString()
        val path = "/api/v2/account/all-account-balance"
        val sign = Base64.encodeToString(hmacSha256(secretKey, ts + "GET" + path), Base64.NO_WRAP)
        val headers = mapOf(
            "ACCESS-KEY" to apiKey,
            "ACCESS-SIGN" to sign,
            "ACCESS-TIMESTAMP" to ts,
            "ACCESS-PASSPHRASE" to passphrase,
            "locale" to "zh-CN",
        )
        val root = try {
            httpExchangeJson("https://api.bitget.com$path", "GET", null, headers)
        } catch (e: HttpStatusException) {
            val msg = runCatching { JSONObject(e.body).optString("msg", "") }.getOrDefault("")
            throw IllegalArgumentException("Bitget 鉴权失败：${msg.ifEmpty { "请检查只读 API Key / Secret / 口令" }}")
        }
        if (root.optString("code", "") != "00000") {
            throw IllegalArgumentException("Bitget 查询失败：${root.optString("msg", "未知错误")}")
        }
        val usdtCny = rates["USDT"] ?: rates["USD"] ?: 7.24
        val arr = root.optJSONArray("data") ?: JSONArray()
        var sumUsdt = BigDecimal.ZERO
        val holdings = mutableListOf<HoldingLine>()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val acctType = item.optString("accountType", "账户")
            val usdtBal = item.optString("usdtBalance", "0").toBigDecimalOrNull() ?: continue
            if (usdtBal > BigDecimal.ZERO) {
                sumUsdt = sumUsdt.add(usdtBal)
                val cents = usdtBal.multiply(BigDecimal.valueOf(usdtCny)).multiply(BigDecimal(100))
                    .setScale(0, RoundingMode.HALF_UP).toLong()
                if (cents > 0L) holdings += HoldingLine("USDT估值($acctType)", usdtBal, cents, "Bitget")
            }
        }
        val totalCents = sumUsdt.multiply(BigDecimal.valueOf(usdtCny)).multiply(BigDecimal(100))
            .setScale(0, RoundingMode.HALF_UP).toLong().coerceIn(0L, Money.MAX_CENTS)
        return buildValuationResponse(
            holdings = holdings.sortedByDescending { it.cnyCents },
            explicitTotalCents = totalCents,
            sourceLabel = "Bitget 只读接口",
            rates = rates,
        )
    }

    private fun fetchBinancePublicUsdtPrices(): Map<String, Double> = runCatching {
        val conn = (URL("https://data-api.binance.vision/api/v3/ticker/price").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 4_500
            readTimeout = 5_500
            setRequestProperty("Accept", "application/json")
        }
        val text = try {
            if (conn.responseCode !in 200..299) return@runCatching emptyMap()
            conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
        val arr = JSONArray(text)
        val out = HashMap<String, Double>(arr.length())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val sym = item.optString("symbol", "")
            if (sym.endsWith("USDT") && sym.length > 4) {
                val base = sym.removeSuffix("USDT")
                val p = item.optString("price", "").toDoubleOrNull() ?: continue
                if (p > 0.0 && p.isFinite()) out[base] = p
            }
        }
        out
    }.getOrDefault(emptyMap())

    // -------------------------------------------------------------------------
    // Formatting, Aggregation & Keystore Local Encryption
    // -------------------------------------------------------------------------

    private fun toHoldingLine(
        symbol: String,
        qty: BigDecimal,
        chainLabel: String,
        rates: Map<String, Double>,
    ): HoldingLine? {
        if (qty <= BigDecimal.ZERO) return null
        val unitCny = rates[symbol] ?: return null
        val cents = qty.multiply(BigDecimal.valueOf(unitCny))
            .multiply(BigDecimal(100))
            .setScale(0, RoundingMode.HALF_UP)
            .toLong()
        if (cents <= 0L) return null
        return HoldingLine(symbol, qty, cents, chainLabel)
    }

    private fun mergeHoldings(raw: List<HoldingLine>): List<HoldingLine> {
        val grouped = LinkedHashMap<String, HoldingLine>()
        for (h in raw) {
            val prev = grouped[h.symbol]
            if (prev == null) {
                grouped[h.symbol] = h
            } else {
                val mergedChain = if (prev.chainOrAccount.contains(h.chainOrAccount)) {
                    prev.chainOrAccount
                } else {
                    "${prev.chainOrAccount}+${h.chainOrAccount}"
                }
                grouped[h.symbol] = HoldingLine(
                    symbol = h.symbol,
                    qty = prev.qty.add(h.qty),
                    cnyCents = (prev.cnyCents + h.cnyCents).coerceAtMost(Money.MAX_CENTS),
                    chainOrAccount = mergedChain,
                )
            }
        }
        return grouped.values.sortedByDescending { it.cnyCents }
    }

    private fun buildValuationResponse(
        holdings: List<HoldingLine>,
        explicitTotalCents: Long?,
        sourceLabel: String,
        rates: Map<String, Double>,
    ): JSONObject {
        val computedSum = holdings.fold(0L) { acc, h -> (acc + h.cnyCents).coerceAtMost(Money.MAX_CENTS) }
        val totalCents = (explicitTotalCents ?: computedSum).coerceIn(0L, Money.MAX_CENTS)
        val usdtRate = rates["USDT"] ?: rates["USD"] ?: 7.24
        val approxUsdt = if (usdtRate > 0.0) (totalCents / 100.0) / usdtRate else 0.0

        val holdingsJson = JSONArray()
        for (h in holdings.take(12)) {
            holdingsJson.put(
                JSONObject()
                    .put("symbol", h.symbol)
                    .put("qty", formatTrimmedDecimal(h.qty, 6))
                    .put("cnyCents", h.cnyCents)
                    .put("cnyFormatted", Money.format(h.cnyCents))
                    .put("chain", h.chainOrAccount),
            )
        }

        val summaryNote = when {
            holdings.size == 1 && holdings[0].symbol in rates -> {
                val h = holdings[0]
                val r = LiveMarketService.roundRate(h.symbol, rates[h.symbol]!!)
                "${formatTrimmedDecimal(h.qty, 6)} ${h.symbol} @ $r"
            }
            holdings.isNotEmpty() -> {
                val parts = holdings.take(3).map { "${formatTrimmedDecimal(it.qty, 4)} ${it.symbol}" }
                val tail = if (holdings.size > 3) " 等${holdings.size}项" else ""
                "实时同步: ${parts.joinToString(" + ")}$tail".take(76)
            }
            totalCents > 0L -> {
                val usdtStr = BigDecimal.valueOf(approxUsdt).setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()
                "$usdtStr USDT @ ${LiveMarketService.roundRate("USDT", usdtRate)}"
            }
            else -> ""
        }

        val singleFx = if (holdings.size == 1 && holdings[0].symbol in rates) {
            val h = holdings[0]
            JSONObject()
                .put("code", h.symbol)
                .put("qty", formatTrimmedDecimal(h.qty, 6))
                .put("rate", LiveMarketService.roundRate(h.symbol, rates[h.symbol]!!))
        } else {
            null
        }

        return JSONObject()
            .put("ok", true)
            .put("totalCnyCents", totalCents)
            .put("totalAmount", String.format(Locale.US, "%.2f", totalCents / 100.0))
            .put("totalFormatted", Money.format(totalCents))
            .put("approxUsdt", BigDecimal.valueOf(approxUsdt).setScale(2, RoundingMode.HALF_UP).toPlainString())
            .put("holdings", holdingsJson)
            .put("holdingCount", holdings.size)
            .put("summaryNote", summaryNote)
            .put("singleFx", singleFx ?: JSONObject.NULL)
            .put("sourceLabel", sourceLabel)
            .put("updatedAt", System.currentTimeMillis())
    }

    private fun saveBindingInternal(accountUid: String, input: JSONObject) {
        val mode = input.optString("mode", "wallet").trim().lowercase(Locale.ROOT)
        val clean = JSONObject().put("mode", mode)
        if (mode == "wallet") {
            val addr = parseAddressList(input.optString("address", "")).joinToString(",")
            if (addr.isEmpty()) return
            clean.put("address", addr)
        } else {
            clean.put("exchange", input.optString("exchange", "").trim().lowercase(Locale.ROOT))
            clean.put("apiKey", input.optString("apiKey", "").trim())
            clean.put("secretKey", input.optString("secretKey", "").trim())
            clean.put("passphrase", input.optString("passphrase", "").trim())
            clean.put("apiHost", input.optString("apiHost", "").trim())
        }
        val encrypted = encryptLocalText(clean.toString()) ?: return
        prefs.edit().putString(bindingPrefKey(accountUid), encrypted).apply()
    }

    private fun readBindingInternal(accountUid: String): JSONObject? {
        val raw = prefs.getString(bindingPrefKey(accountUid), null) ?: return null
        val plain = decryptLocalText(raw) ?: return null
        return runCatching { JSONObject(plain) }.getOrNull()
    }

    private fun bindingPrefKey(accountUid: String): String = "acct_$accountUid"

    private fun getOrCreateAesKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(KEYSTORE_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            KEYSTORE_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    private fun encryptLocalText(plain: String): String? = runCatching {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateAesKey())
        val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
        val enc = Base64.encodeToString(cipher.doFinal(plain.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        "$iv:$enc"
    }.getOrNull()

    private fun decryptLocalText(packed: String): String? = runCatching {
        val idx = packed.indexOf(':')
        if (idx <= 0) return null
        val iv = Base64.decode(packed.substring(0, idx), Base64.NO_WRAP)
        val data = Base64.decode(packed.substring(idx + 1), Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateAesKey(), GCMParameterSpec(128, iv))
        String(cipher.doFinal(data), Charsets.UTF_8)
    }.getOrNull()

    companion object {
        private const val PREFS_NAME = "ledger_crypto_bindings"
        private const val KEYSTORE_ALIAS = "ledger_crypto_sync_v1"
        private const val TRON_USDT_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"

        private val EVM_ADDR_RE = Regex("^0x[0-9a-fA-F]{40}$")
        private val TRON_ADDR_RE = Regex("^T[1-9A-HJ-NP-Za-km-z]{33}$")
        private val BTC_LEGACY_RE = Regex("^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$")
        private val BTC_BECH32_RE = Regex("^bc1[ac-hj-np-z02-9]{11,71}$", RegexOption.IGNORE_CASE)
        private val SOLANA_ADDR_RE = Regex("^[1-9A-HJ-NP-Za-km-z]{32,44}$")

        private val USD_PEGGED_STABLES = setOf("USDT", "USDC", "FDUSD", "DAI", "BUSD", "USDE", "TUSD", "PYUSD")

        private val EVM_CHAINS = listOf(
            EvmChainSpec(
                name = "ETH",
                rpcUrl = "https://ethereum-rpc.publicnode.com",
                nativeSymbol = "ETH",
                tokens = listOf(
                    EvmTokenSpec("USDT", "0xdAC17F958D2ee523a2206206994597C13D831ec7", 6),
                    EvmTokenSpec("USDC", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 6),
                ),
            ),
            EvmChainSpec(
                name = "BSC",
                rpcUrl = "https://bsc-rpc.publicnode.com",
                nativeSymbol = "BNB",
                tokens = listOf(
                    EvmTokenSpec("USDT", "0x55d398326f99059fF775485246999027B3197955", 18),
                    EvmTokenSpec("USDC", "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", 18),
                ),
            ),
            EvmChainSpec(
                name = "Arbitrum",
                rpcUrl = "https://arbitrum-one-rpc.publicnode.com",
                nativeSymbol = "ETH",
                tokens = listOf(
                    EvmTokenSpec("USDT", "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", 6),
                    EvmTokenSpec("USDC", "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", 6),
                ),
            ),
            EvmChainSpec(
                name = "Base",
                rpcUrl = "https://base-rpc.publicnode.com",
                nativeSymbol = "ETH",
                tokens = listOf(
                    EvmTokenSpec("USDC", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", 6),
                ),
            ),
            EvmChainSpec(
                name = "Optimism",
                rpcUrl = "https://optimism-rpc.publicnode.com",
                nativeSymbol = "ETH",
                tokens = listOf(
                    EvmTokenSpec("USDT", "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", 6),
                    EvmTokenSpec("USDC", "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", 6),
                ),
            ),
        )

        internal fun parseAddressList(raw: String): List<String> =
            raw.split(Regex("[\\s,，;；]+"))
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .distinct()

        internal fun parseHexBigInteger(hexRaw: String): BigInteger? {
            val clean = hexRaw.trim().removePrefix("0x").removePrefix("0X").trimStart('0')
            if (clean.isEmpty()) return BigInteger.ZERO
            return runCatching { BigInteger(clean, 16) }.getOrNull()
        }

        internal fun formatTrimmedDecimal(value: BigDecimal, maxScale: Int): String =
            value.setScale(maxScale, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()

        private fun maskMiddle(raw: String, head: Int, tail: Int): String {
            if (raw.length <= head + tail + 2) return raw
            return "${raw.take(head)}…${raw.takeLast(tail)}"
        }

        internal fun hmacSha256(secret: String, message: String): ByteArray {
            val mac = Mac.getInstance("HmacSHA256")
            mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
            return mac.doFinal(message.toByteArray(Charsets.UTF_8))
        }

        internal fun hmacSha256Hex(secret: String, message: String): String =
            hmacSha256(secret, message).joinToString("") { "%02x".format(it) }

        internal fun hmacSha512Hex(secret: String, message: String): String {
            val mac = Mac.getInstance("HmacSHA512")
            mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA512"))
            return mac.doFinal(message.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
        }

        internal fun sha512Hex(text: String): String =
            MessageDigest.getInstance("SHA-512")
                .digest(text.toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }

        private class HttpStatusException(val status: Int, val body: String) : IOException("HTTP $status")

        private fun httpPostText(urlString: String, jsonBody: String): String =
            httpExchangeRaw(urlString, "POST", jsonBody, mapOf("Content-Type" to "application/json"))

        private fun httpExchangeJson(
            urlString: String,
            method: String,
            body: String?,
            headers: Map<String, String>,
        ): JSONObject = JSONObject(httpExchangeRaw(urlString, method, body, headers))

        private fun httpExchangeRaw(
            urlString: String,
            method: String,
            body: String?,
            headers: Map<String, String>,
        ): String {
            val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 6_000
                readTimeout = 8_000
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "HuimingLedger/0.6")
                for ((k, v) in headers) setRequestProperty(k, v)
            }
            return try {
                if (body != null) {
                    val bytes = body.toByteArray(Charsets.UTF_8)
                    conn.doOutput = true
                    conn.setFixedLengthStreamingMode(bytes.size)
                    conn.outputStream.use { it.write(bytes) }
                }
                val status = conn.responseCode
                if (status in 200..299) {
                    conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                } else {
                    val errText = conn.errorStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                    throw HttpStatusException(status, errText)
                }
            } finally {
                conn.disconnect()
            }
        }
    }
}
