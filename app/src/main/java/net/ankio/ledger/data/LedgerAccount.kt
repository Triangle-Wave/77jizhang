package net.ankio.ledger.data

import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.Money
import java.util.UUID

enum class AccountType { ASSET, LIABILITY }

enum class AccountBucket { LIQUID, STEADY, GROWTH, RESERVE, DEBT }

/** Manually maintained balances; transactions never silently mutate these accounts. */
data class LedgerAccount(
    val id: Long = 0,
    val uid: String = UUID.randomUUID().toString(),
    val name: String,
    val description: String = "",
    val amountCents: Long,
    val kind: String = "custom",
    val type: AccountType = AccountType.ASSET,
    val bucket: AccountBucket = defaultBucket(kind, type),
) {
    fun validate() {
        require(id >= 0) { "账户编号无效" }
        require(UUID.fromString(uid).toString() == uid) { "账户标识无效" }
        require(name.isNotBlank() && name.length <= 40 && name == name.trim()) { "账户名称需为 1 至 40 个字符" }
        require(description.length <= 80) { "账户说明最多 80 个字符" }
        require(amountCents in 0..Money.MAX_CENTS) { "账户余额无效" }
        require(kind in KINDS) { "账户类型无效" }
        require(validBucket(bucket, type)) { "账户资金分层无效" }
    }

    companion object {
        private val PLATFORM_LABELS = mapOf(
            "bank" to "银行卡",
            "wechat" to "微信",
            "alipay" to "支付宝",
            "cash" to "现金",
            "wallet" to "电子钱包",
            "pay_union" to "云闪付",
            "pay_ecny" to "数字人民币",
            "pay_jd" to "京东小金库",
            "pay_douyin" to "抖音零钱",
            "pay_meituan" to "美团零钱",
            "pay_paypal" to "PayPal",
            "pay_wise" to "Wise",
            "pay_apple" to "Apple 账户",
            "pre_transit" to "交通卡",
            "pre_shop" to "商超购物卡",
            "pre_meal" to "饭卡",
            "pre_member" to "会员储值卡",
            "crypto" to "加密资产",
            "cry_binance" to "币安 Binance",
            "cry_okx" to "欧易 OKX",
            "cry_bitget" to "Bitget",
            "cry_bybit" to "Bybit",
            "cry_coinbase" to "Coinbase",
            "cry_gate" to "Gate.io",
            "cry_kraken" to "Kraken",
            "cry_htx" to "火币 HTX",
            "cry_metamask" to "MetaMask",
            "cry_okxweb3" to "OKX Web3 钱包",
            "cry_phantom" to "Phantom 钱包",
            "cry_trust" to "Trust Wallet",
            "cry_imtoken" to "imToken 钱包",
            "cry_ledger" to "Ledger 冷钱包",
            "cry_trezor" to "硬件冷钱包",
            "cry_defi" to "链上 DeFi",
            "invest" to "投资理财",
            "inv_stock" to "A股证券",
            "inv_futu" to "富途牛牛",
            "inv_tiger" to "老虎证券",
            "inv_ibkr" to "盈透 IBKR",
            "inv_longbr" to "长桥证券",
            "inv_schwab" to "嘉信理财",
            "inv_fund" to "基金账户",
            "inv_yuebao" to "货币基金",
            "inv_wealth" to "银行理财",
            "inv_gold" to "黄金资产",
            "inv_bond" to "债券国债",
            "reserve" to "五险一金",
            "res_housing" to "住房公积金",
            "res_medical" to "医保个人账户",
            "res_pension" to "个人养老金",
            "res_annuity" to "企业年金",
            "res_insure" to "保单现金价值",
            "claim" to "应收与固产",
            "clm_loan" to "借出款",
            "clm_deposit" to "押金",
            "clm_reimb" to "待报销款",
            "clm_salary" to "应收款",
            "fix_house" to "房产",
            "fix_car" to "车辆",
            "fix_collect" to "贵重藏品",
            "credit" to "信用卡",
            "paylater" to "信用付",
            "dbt_huabei" to "蚂蚁花呗",
            "dbt_baitiao" to "京东白条",
            "dbt_fenfu" to "微信分付",
            "dbt_douyin" to "抖音月付",
            "dbt_meituan" to "美团月付",
            "loan" to "消费贷",
            "dbt_jiebei" to "蚂蚁借呗",
            "dbt_weilidai" to "微粒贷",
            "dbt_jintiao" to "京东金条",
            "dbt_bankloan" to "银行消费贷",
            "dbt_margin" to "融资杠杆负债",
            "mortgage" to "房车贷",
            "dbt_house" to "商业房贷",
            "dbt_gjjloan" to "公积金房贷",
            "dbt_car" to "车贷",
            "dbt_study" to "助学贷款",
            "payable" to "应付款项",
            "dbt_friend" to "亲友借款",
            "dbt_bill" to "待付款项",
            "dbt_tax" to "待缴税费",
            "custom" to "其他账户",
        )

        val KINDS = PLATFORM_LABELS.keys + AccountBanks.entries.map { it.kind }

        fun validBucket(bucket: AccountBucket, type: AccountType): Boolean = when (type) {
            AccountType.ASSET -> bucket in ASSET_BUCKETS
            AccountType.LIABILITY -> bucket == AccountBucket.DEBT
        }

        fun resolveBucket(rawBucket: String?, kind: String, type: AccountType): AccountBucket {
            val resolved = if (rawBucket.isNullOrEmpty()) {
                defaultBucket(kind, type)
            } else {
                AccountBucket.valueOf(rawBucket)
            }
            require(validBucket(resolved, type)) { "账户资金分层无效" }
            return resolved
        }

        fun defaultBucket(kind: String, type: AccountType = AccountType.ASSET): AccountBucket {
            if (type == AccountType.LIABILITY) return AccountBucket.DEBT
            return when {
                kind == "inv_wealth" || kind == "inv_bond" -> AccountBucket.STEADY
                kind == "crypto" || kind.startsWith("cry_") ||
                    kind in GROWTH_INVEST_KINDS -> AccountBucket.GROWTH
                kind == "reserve" || kind.startsWith("res_") ||
                    kind == "claim" || kind.startsWith("clm_") || kind.startsWith("fix_") -> AccountBucket.RESERVE
                else -> AccountBucket.LIQUID
            }
        }

        private val ASSET_BUCKETS = setOf(
            AccountBucket.LIQUID,
            AccountBucket.STEADY,
            AccountBucket.GROWTH,
            AccountBucket.RESERVE,
        )

        private val GROWTH_INVEST_KINDS = setOf(
            "invest",
            "inv_stock",
            "inv_futu",
            "inv_tiger",
            "inv_ibkr",
            "inv_longbr",
            "inv_schwab",
            "inv_fund",
            "inv_gold",
        )

        fun defaultName(kind: String, type: AccountType = AccountType.ASSET): String {
            val bank = AccountBanks.entries.firstOrNull { it.kind == kind }
            if (bank != null) {
                return if (type == AccountType.LIABILITY) "${bank.label}信用卡" else bank.label
            }
            if (type == AccountType.LIABILITY) {
                if (kind == "bank") return "信用卡"
                if (kind == "custom") return "其他负债"
            }
            return PLATFORM_LABELS[kind] ?: if (type == AccountType.LIABILITY) "其他负债" else "其他账户"
        }
    }
}

/** Stable kind values reuse the existing account/backup schema, including legacy generic cards. */
object AccountBanks {
    data class Bank(val kind: String, val label: String, val icon: String)
    val entries = listOf(
        Bank("bank_icbc", "工商银行", "banks/icbc.png"),
        Bank("bank_abc", "农业银行", "banks/abc.png"),
        Bank("bank_boc", "中国银行", "banks/boc.png"),
        Bank("bank_ccb", "建设银行", "banks/ccb.png"),
        Bank("bank_bocom", "交通银行", "banks/bocom.png"),
        Bank("bank_cmb", "招商银行", ""),
        Bank("bank_psbc", "邮储银行", ""),
        Bank("bank_citic", "中信银行", ""),
        Bank("bank_spdb", "浦发银行", ""),
        Bank("bank_cib", "兴业银行", ""),
        Bank("bank_pingan", "平安银行", ""),
        Bank("bank_cmbc", "民生银行", ""),
        Bank("bank_ceb", "光大银行", ""),
        Bank("bank_cgb", "广发银行", ""),
        Bank("bank_hxb", "华夏银行", ""),
        Bank("bank_bob", "北京银行", ""),
        Bank("bank_bos", "上海银行", ""),
        Bank("bank_nbcb", "宁波银行", ""),
        Bank("bank_mybank", "网商银行", ""),
        Bank("bank_webank", "微众银行", ""),
        Bank("bank_hsbc", "汇丰银行", ""),
        Bank("bank_bochk", "中银香港", ""),
        Bank("bank_za", "众安银行", ""),
    )
}

data class CustomCategory(val name: String, val direction: Direction) {
    fun validate() {
        require(name.isNotBlank() && name.length <= 40 && name == name.trim()) { "分类名称需为 1 至 40 个字符" }
    }
}
