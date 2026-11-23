package net.ankio.ledger.capture

import java.text.Normalizer
import net.ankio.ledger.core.LocalOcrLine
import net.ankio.ledger.core.Money
import net.ankio.ledger.data.AccountBanks
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.LedgerAccount

internal data class AssetAmountCandidate(val label: String, val type: AccountType, val amountCents: Long)

internal data class AssetImageDraft(
    val name: String = "",
    val kind: String? = null,
    val type: AccountType? = null,
    val amountCents: Long? = null,
    val candidates: List<AssetAmountCandidate> = emptyList(),
) {
    val complete: Boolean get() = kind != null && type != null && amountCents != null

    fun account(): LedgerAccount {
        val accountKind = requireNotNull(kind)
        val accountType = requireNotNull(type)
        return LedgerAccount(name = name.ifBlank { LedgerAccount.defaultName(accountKind, accountType) },
            kind = accountKind, type = accountType, amountCents = requireNotNull(amountCents))
    }
}

/** Only an amount next to a balance or debt label may prefill an account. */
internal object AssetScreenshotReader {
    private val balances = "当前账户余额|当前余额|账户余额|可用余额|微信零钱余额|零钱余额|我的零钱|微信零钱|余额宝余额|公积金余额|持仓市值|余额"
    private val debts = "当前欠款金额|当前欠款|欠款金额|当前应还金额|当前应还|本期应还金额|本期应还|剩余应还金额|剩余应还|待还款金额|待还金额|应还金额"
    private val debtLabel = Regex(debts)
    private val amountLabel = Regex("^(" + balances + "|" + debts + ")(?=\\s|:|[¥0-9]|$)\\s*:?\\s*(.*)$")
    private val mixedOrPayment = Regex("总资产|资产总额|资产合计|总余额|余额合计|账户总览|资产总览|所有账户|全部账户|多币种|支付成功|付款成功|转账成功|交易成功|交易详情|支付详情|订单编号|实付金额")
    private val nonYuan = Regex("美元|港币|港元|欧元|日元|英镑|\\b(USD|USDT|USDC|BTC|ETH|HKD|EUR|JPY|GBP|AUD|CAD|SGD)\\b", RegexOption.IGNORE_CASE)
    private val accountCount = Regex("(?:活期账户|定期账户|银行卡|信用卡|账户)\\s*\\(\\s*(\\d+)\\s*\\)")
    private val accountNumber = Regex("^(?:账户号码|银行账号|账号|卡号|尾号)[:\\s*0-9]")

    private data class Identity(val kind: String, val name: String, val defaultType: AccountType? = null)
    private data class Reading(val type: AccountType, val label: String, val line: Int, val amount: Long?)

    fun read(ocr: List<LocalOcrLine>): AssetImageDraft {
        val lines = ocr.map { it.copy(text = Normalizer.normalize(it.text, Normalizer.Form.NFKC).trim()) }
            .filter { it.text.isNotEmpty() }.sortedWith(compareBy({ it.top }, { it.left }))
        val text = lines.joinToString("\n") { it.text }
        if (mixedOrPayment.containsMatchIn(text) ||
            accountCount.findAll(text).sumOf { it.groupValues[1].toIntOrNull() ?: 0 } > 1 ||
            lines.count { accountNumber.containsMatchIn(it.text) } > 1) {
            return AssetImageDraft()
        }
        val identities = detectIdentities(text)
        if (identities.size > 1) return AssetImageDraft()
        val identity = identities.singleOrNull() ?: if (listOf("银行卡", "储蓄卡", "信用卡").any { it in text }) {
            val debtCard = "信用卡" in text
            Identity(if (debtCard) "credit" else "bank", if (debtCard) "信用卡" else "", if (debtCard) AccountType.LIABILITY else null)
        } else null
        if (nonYuan.containsMatchIn(text) || '$' in text || '€' in text || '£' in text) {
            return if (identity != null) AssetImageDraft(identity.name, identity.kind, identity.defaultType) else AssetImageDraft()
        }

        val readings = lines.mapIndexedNotNull { index, line ->
            val match = amountLabel.matchEntire(line.text) ?: return@mapIndexedNotNull null
            val (label, tail) = match.destructured
            val type = if (debtLabel.matches(label)) AccountType.LIABILITY else AccountType.ASSET
            val valueLine = if (tail.isEmpty()) adjacentAmountLine(lines, index) else index
            val value = if (tail.isNotEmpty()) Money.parseCents(tail)
                else lines.getOrNull(valueLine)?.let { Money.parseCents(it.text) }
            Reading(type, amountName(label, type), valueLine, value)
        }
        val readingTypes = readings.map { it.type }.distinct()
        val type = if (readingTypes.isEmpty()) identity?.defaultType else readingTypes.singleOrNull()
        val byLine = readings.filter { it.amount != null }.groupBy { it.line }
        val unshared = byLine.values.mapNotNull { it.singleOrNull() }
        val value = unshared.singleOrNull()?.amount.takeIf { type != null && byLine.values.all { it.size == 1 } }
        val candidates = if (identity != null && type != null && byLine.size >= 2 && unshared.size == byLine.size &&
            unshared.map { it.label }.distinct().size == unshared.size) {
            unshared.sortedBy { it.label == "可用余额" }
                .map { AssetAmountCandidate(it.label, it.type, requireNotNull(it.amount)) }
        } else emptyList()
        return AssetImageDraft(identity?.name.orEmpty(), identity?.kind, type, value, candidates)
    }

    private fun detectIdentities(text: String): List<Identity> = buildList {
        AccountBanks.entries.filter { it.label in text || (it.kind == "bank_psbc" && "邮政储蓄" in text) }
            .forEach { add(Identity(it.kind, it.label, if ("信用卡" in text) AccountType.LIABILITY else null)) }
        when {
            "微粒贷" in text -> add(Identity("dbt_weilidai", "微粒贷", AccountType.LIABILITY))
            "微信分付" in text || "分付" in text -> add(Identity("dbt_fenfu", "微信分付", AccountType.LIABILITY))
            "微信" in text || "我的零钱" in text -> add(Identity("wechat",
                when { "零钱通" in text -> "零钱通"; "零钱" in text -> "微信零钱"; else -> "微信" }))
        }
        if ("支付宝" in text || "余额宝" in text || "花呗" in text || "借呗" in text) {
            val sub = listOf(
                Triple("余额宝", "alipay", AccountType.ASSET),
                Triple("花呗", "dbt_huabei", AccountType.LIABILITY),
                Triple("借呗", "dbt_jiebei", AccountType.LIABILITY),
            ).filter { it.first in text }
            if (sub.isEmpty()) add(Identity("alipay", "支付宝"))
            else sub.forEach { (label, kind, defaultType) -> add(Identity(kind, label, defaultType)) }
        }
        when {
            "京东白条" in text -> add(Identity("dbt_baitiao", "京东白条", AccountType.LIABILITY))
            "京东金条" in text -> add(Identity("dbt_jintiao", "京东金条", AccountType.LIABILITY))
            "京东小金库" in text -> add(Identity("pay_jd", "京东小金库", AccountType.ASSET))
        }
        if ("云闪付" in text) add(Identity("pay_union", "云闪付", AccountType.ASSET))
        if ("数字人民币" in text) add(Identity("pay_ecny", "数字人民币", AccountType.ASSET))
        if ("抖音月付" in text) add(Identity("dbt_douyin", "抖音月付", AccountType.LIABILITY))
        if ("美团月付" in text) add(Identity("dbt_meituan", "美团月付", AccountType.LIABILITY))
        if ("住房公积金" in text || "公积金账户" in text) add(Identity("res_housing", "住房公积金", AccountType.ASSET))
        if ("天天基金" in text) add(Identity("inv_fund", "天天基金", AccountType.ASSET))
        if ("同花顺" in text || "东方财富" in text) {
            add(Identity("inv_stock", if ("同花顺" in text) "同花顺" else "东方财富", AccountType.ASSET))
        }
        if ("富途" in text || Regex("\\bFutu\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("inv_futu", "富途牛牛", AccountType.ASSET))
        }
        if ("老虎证券" in text) add(Identity("inv_tiger", "老虎证券", AccountType.ASSET))
        if ("盈透" in text || Regex("\\bIBKR\\b|Interactive Brokers", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("inv_ibkr", "盈透 IBKR", AccountType.ASSET))
        }
        if ("币安" in text || Regex("\\bBinance\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("cry_binance", "币安 Binance", AccountType.ASSET))
        }
        if ("欧易" in text || Regex("\\bOKX\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("cry_okx", "欧易 OKX", AccountType.ASSET))
        }
        if (Regex("\\bBitget\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("cry_bitget", "Bitget", AccountType.ASSET))
        }
        if (Regex("\\bBybit\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("cry_bybit", "Bybit", AccountType.ASSET))
        }
        if (Regex("\\bCoinbase\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("cry_coinbase", "Coinbase", AccountType.ASSET))
        }
        if (Regex("\\bMetaMask\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("cry_metamask", "MetaMask", AccountType.ASSET))
        }
        if (Regex("\\bPayPal\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("pay_paypal", "PayPal", AccountType.ASSET))
        }
        if (Regex("\\bWise\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            add(Identity("pay_wise", "Wise", AccountType.ASSET))
        }
    }

    private fun amountName(label: String, type: AccountType): String =
        if (type == AccountType.ASSET) {
            if (label == "可用余额") label else "当前余额"
        } else when {
            label.startsWith("本期") -> "本期应还"
            label.startsWith("剩余") || label.startsWith("待还") -> "剩余应还"
            else -> "当前欠款"
        }

    private fun adjacentAmountLine(lines: List<LocalOcrLine>, index: Int): Int {
        val label = lines[index]
        val height = label.bottom - label.top
        if (height <= 0) return -1
        // The amount's larger type can put its OCR box before its own label in top-to-bottom order.
        val right = lines.indices.filter { i ->
            val value = lines[i]
            val overlap = minOf(value.bottom, label.bottom) - maxOf(value.top, label.top)
            i != index && value.left >= label.right && overlap > 0 &&
                overlap * 2 >= minOf(height, value.bottom - value.top)
        }.minByOrNull { lines[it].left }
        if (right != null) return right
        val value = lines.getOrNull(index + 1) ?: return -1
        val nearBelow = value.top - label.bottom in 0..maxOf(height, value.bottom - value.top) * 2 &&
            value.bottom > value.top && value.right >= label.left - height && value.left <= label.right + height
        return if (nearBelow) index + 1 else -1
    }
}
