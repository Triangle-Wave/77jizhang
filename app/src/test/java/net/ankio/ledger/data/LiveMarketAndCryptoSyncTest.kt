package net.ankio.ledger.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.math.BigDecimal
import java.math.BigInteger

class LiveMarketAndCryptoSyncTest {
    @Test
    fun sanityBoundsAcceptValidLivePricesAndRejectOutliers() {
        assertTrue(LiveMarketService.isSaneRate("USDT", 6.66))
        assertTrue(LiveMarketService.isSaneRate("USD", 7.24))
        assertTrue(LiveMarketService.isSaneRate("HKD", 0.85))
        assertTrue(LiveMarketService.isSaneRate("JPY", 0.042))
        assertTrue(LiveMarketService.isSaneRate("BTC", 1_500_000.0))
        assertTrue(LiveMarketService.isSaneRate("AU", 635.5))

        assertFalse(LiveMarketService.isSaneRate("USDT", 0.0))
        assertFalse(LiveMarketService.isSaneRate("USDT", -7.2))
        assertFalse(LiveMarketService.isSaneRate("USDT", 999.0))
        assertFalse(LiveMarketService.isSaneRate("JPY", 10.0))
        assertFalse(LiveMarketService.isSaneRate("AU", 5.0))
        assertFalse(LiveMarketService.isSaneRate("UNKNOWN_COIN", 10.0))
    }

    @Test
    fun roundRatePreservesAppropriatePrecisionAcrossMagnitudes() {
        assertEquals(394389.16, LiveMarketService.roundRate("BTC", 394389.156), 0.001)
        assertEquals(28.456, LiveMarketService.roundRate("TON", 28.4564), 0.0001)
        assertEquals(6.6595, LiveMarketService.roundRate("USDT", 6.65952), 0.00001)
        assertEquals(0.041923, LiveMarketService.roundRate("JPY", 0.0419234), 0.0000001)
    }

    @Test
    fun addressSplitterAndHexBigIntegerParsingHandleMultiChainInputs() {
        val addrs = CryptoPortfolioSyncService.parseAddressList(
            " 0x71C7656EC7ab88b098defB751B7401B5f6d8976F,\nTR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t ; bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq ",
        )
        assertEquals(3, addrs.size)
        assertEquals("0x71C7656EC7ab88b098defB751B7401B5f6d8976F", addrs[0])
        assertEquals("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", addrs[1])
        assertEquals("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", addrs[2])

        assertEquals(BigInteger.ZERO, CryptoPortfolioSyncService.parseHexBigInteger("0x0"))
        assertEquals(BigInteger.ZERO, CryptoPortfolioSyncService.parseHexBigInteger("0x"))
        assertEquals(BigInteger("1000000000000000000"), CryptoPortfolioSyncService.parseHexBigInteger("0xde0b6b3a7640000"))
        assertNull(CryptoPortfolioSyncService.parseHexBigInteger("0xZZZZ"))
    }

    @Test
    fun hmacSigningProducesDeterministicVectors() {
        val sigHex = CryptoPortfolioSyncService.hmacSha256Hex("test_secret", "recvWindow=15000&timestamp=1700000000000")
        assertEquals(64, sigHex.length)
        assertNotNull(CryptoPortfolioSyncService.hmacSha512Hex("gate_secret", "GET\n/api/v4/wallet/total_balance"))
        assertEquals("12.345", CryptoPortfolioSyncService.formatTrimmedDecimal(BigDecimal("12.34500000"), 6))
        assertEquals("1000", CryptoPortfolioSyncService.formatTrimmedDecimal(BigDecimal("1000.0000"), 6))
    }
}
