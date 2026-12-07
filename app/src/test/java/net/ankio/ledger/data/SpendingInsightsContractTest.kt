package net.ankio.ledger.data

import net.ankio.ledger.core.DenoiseFilterMode
import net.ankio.ledger.core.MerchantIdentityResolver
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SpendingInsightsContractTest {
    @Test
    fun merchantExactKeyMatchesAppMerchantNamesKey() {
        val samples = listOf(
            "瑞幸咖啡(科技园店)",
            "Luckin Coffee",
            "星巴克",
            "  美团外卖 - 鲜花店  ",
            "霸王茶姬（万象天地店）",
            "ＭｃＤｏｎａｌｄ'ｓ",
        )
        for (sample in samples) {
            assertEquals(MerchantNames.key(sample), MerchantIdentityResolver.exactMerchantKey(sample))
        }
        assertNull(MerchantNames.key("微信支付"))
        assertNull(MerchantIdentityResolver.exactMerchantKey("微信支付"))
        assertNull(MerchantNames.key("未命名商户"))
        assertNull(MerchantIdentityResolver.exactMerchantKey("未命名商户"))
    }

    @Test
    fun denoiseFilterModeParseNormalizesCaseAndUnknownInputs() {
        assertEquals(DenoiseFilterMode.THRESHOLD_500, DenoiseFilterMode.parse("threshold_500"))
        assertEquals(DenoiseFilterMode.THRESHOLD_1000, DenoiseFilterMode.parse(" THRESHOLD_1000 "))
        assertEquals(DenoiseFilterMode.THRESHOLD_2000, DenoiseFilterMode.parse("THRESHOLD_2000"))
        assertEquals(DenoiseFilterMode.BUDGET_EXCLUDED_ONLY, DenoiseFilterMode.parse("budget_excluded_only"))
        assertEquals(DenoiseFilterMode.OFF, DenoiseFilterMode.parse("UNKNOWN_VALUE"))
        assertEquals(DenoiseFilterMode.OFF, DenoiseFilterMode.parse(null))
    }
}
