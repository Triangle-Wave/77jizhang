package net.ankio.ledger.capture

import net.ankio.ledger.core.LocalOcrLine
import net.ankio.ledger.data.AccountType
import net.ankio.ledger.data.LedgerAccount
import org.junit.Assert.*
import org.junit.Test

class AssetScreenshotReaderTest {
    private fun read(vararg lines: String) = AssetScreenshotReader.read(lines.map { LocalOcrLine(it) })

    @Test fun readsNamedBankBalanceAndExplicitZero() {
        val bank = read("中国工商银行", "账户余额：¥1,234.50")
        assertEquals("bank_icbc", bank.kind)
        assertEquals(AccountType.ASSET, bank.type)
        assertEquals(123450L, bank.amountCents)
        assertTrue(bank.complete)
        assertEquals(0L, read("支付宝", "余额 ¥0.00").amountCents)
    }

    @Test fun pairsASeparateAmountWithItsVisuallyAdjacentLabel() {
        val wallet = AssetScreenshotReader.read(listOf(
            LocalOcrLine("¥15.60", 58, 132, 171, 164),
            LocalOcrLine("我的零钱", 60, 100, 161, 123),
        ))
        assertEquals("wechat", wallet.kind)
        assertEquals(1560L, wallet.amountCents)
        assertNull(AssetScreenshotReader.read(listOf(
            LocalOcrLine("当前余额", 10, 80, 100, 106),
            LocalOcrLine("¥34.00", 150, 415, 228, 441),
        )).amountCents)
    }

    @Test fun readsDebtButNotCreditLimit() {
        val debt = read("支付宝花呗", "当前欠款：90.20元", "可用额度 2,000.00")
        assertEquals("花呗", debt.name)
        assertEquals(AccountType.LIABILITY, debt.type)
        assertEquals(9020L, debt.amountCents)
        assertNull(read("信用卡", "信用额度 8,000.00").amountCents)
    }

    @Test fun readsRightAlignedDebtEvenWhenTheAmountBoxStartsHigher() {
        val debt = AssetScreenshotReader.read(listOf(
            LocalOcrLine("交通银行信用卡", 60, 60, 290, 100),
            LocalOcrLine("¥ 620.15", 480, 217, 740, 277),
            LocalOcrLine("本期应还", 60, 239, 224, 281),
            LocalOcrLine("信用额度", 64, 427, 209, 462),
            LocalOcrLine("¥ 12,000.00", 470, 425, 748, 466),
        ))
        assertEquals("bank_bocom", debt.kind)
        assertEquals(AccountType.LIABILITY, debt.type)
        assertEquals(62015L, debt.amountCents)
        assertTrue(debt.candidates.isEmpty())
    }

    @Test fun offersNamedAlternativesWithoutPreselectingAnAmount() {
        val draft = AssetScreenshotReader.read(listOf(
            LocalOcrLine("支付宝", 300, 55, 440, 95),
            LocalOcrLine("可用余额", 60, 210, 216, 250),
            LocalOcrLine("¥1,645.43", 470, 202, 692, 257),
            LocalOcrLine("当前余额", 60, 342, 214, 383),
            LocalOcrLine("¥1,765.43", 471, 337, 694, 392),
            LocalOcrLine("冻结金额", 62, 467, 215, 505),
            LocalOcrLine("¥120.00", 472, 458, 694, 510),
        ))
        assertNull(draft.amountCents)
        assertEquals(listOf(
            AssetAmountCandidate("当前余额", AccountType.ASSET, 176543L),
            AssetAmountCandidate("可用余额", AccountType.ASSET, 164543L),
        ), draft.candidates)
    }

    @Test fun doesNotTurnAnOverviewOrSharedReadingIntoCandidates() {
        val overview = read("建设银行", "活期账户（2）", "账户余额 278.01", "可用余额 0.00")
        assertNull(overview.amountCents)
        assertTrue(overview.candidates.isEmpty())
        val duplicateLabels = read("支付宝", "当前余额 10.00", "账户余额 20.00")
        assertNull(duplicateLabels.amountCents)
        assertTrue(duplicateLabels.candidates.isEmpty())
        val shared = AssetScreenshotReader.read(listOf(
            LocalOcrLine("支付宝"),
            LocalOcrLine("当前余额", 60, 120, 210, 152),
            LocalOcrLine("可用余额", 60, 155, 210, 187),
            LocalOcrLine("¥10.00", 475, 120, 662, 187),
        ))
        assertNull(shared.amountCents)
        assertTrue(shared.candidates.isEmpty())
        assertTrue(read("微信支付成功", "当前余额 10.00", "可用余额 5.00").candidates.isEmpty())
        assertTrue(read("建设银行", "币种：港币", "当前余额 10.00", "可用余额 5.00").candidates.isEmpty())
    }

    @Test fun doesNotGuessFromTransactionsSummariesOrAmbiguousBalances() {
        assertNull(read("微信支付成功", "交易金额 12.00", "余额 10.00").amountCents)
        assertNull(read("总资产 1000", "支付宝", "账户余额 12.00").amountCents)
        assertNull(read("支付宝", "账户余额 50.00", "可用余额 49.00").amountCents)
        assertNull(read("工商银行", "建设银行", "账户余额 100.00").amountCents)
        assertNull(read("银行卡", "币种 USD", "账户余额 268.00").amountCents)
        assertNull(read("微信零钱", "当前余额 -10.00").amountCents)
    }

    @Test fun recognizesExpandedBanksWealthAndCryptoPlatformsSafely() {
        val cmb = read("招商银行", "当前余额 ¥52,800.00")
        assertEquals("bank_cmb", cmb.kind)
        assertEquals(5280000L, cmb.amountCents)

        val baitiao = read("京东白条", "待还金额：1,280.50")
        assertEquals("dbt_baitiao", baitiao.kind)
        assertEquals(AccountType.LIABILITY, baitiao.type)
        assertEquals(128050L, baitiao.amountCents)

        val binance = read("币安 Binance", "可用余额 12,500.00 USDT")
        assertEquals("cry_binance", binance.kind)
        assertEquals("币安 Binance", binance.name)
        assertEquals(AccountType.ASSET, binance.type)
        assertNull(binance.amountCents)
        assertTrue(binance.candidates.isEmpty())

        val okx = read("欧易 OKX", "账户余额 $3,400.00")
        assertEquals("cry_okx", okx.kind)
        assertNull(okx.amountCents)

        assertTrue(LedgerAccount.KINDS.all { it.length in 1..16 })
        assertEquals("招商银行信用卡", LedgerAccount.defaultName("bank_cmb", AccountType.LIABILITY))
        assertEquals("币安 Binance", LedgerAccount.defaultName("cry_binance", AccountType.ASSET))
    }
}
