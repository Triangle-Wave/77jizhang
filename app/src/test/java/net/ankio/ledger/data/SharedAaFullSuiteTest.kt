package net.ankio.ledger.data

import net.ankio.ledger.core.SharedBookSettlement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SharedAaFullSuiteTest {
    @Test
    fun memberNameNormalizationHandlesUnicodeVirtualNamesAndRejectsUnsafeChars() {
        assertEquals("阿奇", AaModels.normalizeMemberName(" @阿奇 "))
        assertEquals("室友 陈", AaModels.normalizeMemberName("室友 陈"))
        assertNull(AaModels.normalizeMemberName("   "))
        assertNull(AaModels.normalizeMemberName("@"))
        assertNull(AaModels.normalizeMemberName("a,b"))
        assertNull(AaModels.normalizeMemberName("bad\"name"))
        assertNull(AaModels.normalizeMemberName("x".repeat(21)))
    }

    @Test
    fun encodeAndPureParseRoundtripPreservesModesPayerAndCompactSettlementFlag() {
        assertEquals("", AaModels.encode(AaRecordMeta()))

        val sharesMeta = AaRecordMeta(
            kind = AaRecordMeta.KIND_EXPENSE,
            payer = "阿奇",
            mode = AaRecordMeta.MODE_SHARES,
            shares = mapOf("阿奇" to 15, "小林" to 10),
        )
        val encodedShares = AaModels.encode(sharesMeta)
        val decodedShares = AaModels.parseOrDefault(encodedShares)
        assertEquals("阿奇", decodedShares.payer)
        assertEquals(AaRecordMeta.MODE_SHARES, decodedShares.mode)
        assertEquals(mapOf("阿奇" to 15, "小林" to 10), decodedShares.shares)
        assertEquals(listOf("阿奇", "小林"), decodedShares.members)

        val settlementMeta = AaRecordMeta(
            kind = AaRecordMeta.KIND_SETTLEMENT,
            payer = "小林",
            settleTo = "阿奇",
        )
        val encodedSettlement = AaModels.encode(settlementMeta)
        assertTrue(encodedSettlement.contains("\"kind\":\"SETTLEMENT\""))
        val decodedSettlement = AaModels.parseOrDefault(encodedSettlement)
        assertEquals(AaRecordMeta.KIND_SETTLEMENT, decodedSettlement.kind)
        assertEquals("小林", decodedSettlement.payer)
        assertEquals("阿奇", decodedSettlement.settleTo)
    }

    @Test
    fun replaceMemberInMetaMergesSharesAndAmountsWhenVirtualMemberClaimed() {
        val raw = AaModels.encode(
            AaRecordMeta(
                payer = "阿奇",
                mode = AaRecordMeta.MODE_AMOUNTS,
                amounts = mapOf("阿奇" to 12_000L, "aqi_real" to 8_000L, "林夕" to 4_000L),
            ),
        )
        val replaced = AaModels.replaceMemberInMeta(raw, "阿奇", "aqi_real")
        val parsed = AaModels.parseOrDefault(replaced)
        assertEquals("aqi_real", parsed.payer)
        assertEquals(20_000L, parsed.amounts["aqi_real"])
        assertEquals(4_000L, parsed.amounts["林夕"])

        val plan = SharedBookSettlement.calculate(
            members = listOf("aqi_real", "林夕"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry(
                    uid = "claimed-1",
                    amountCents = 24_000L,
                    payer = parsed.payer!!,
                    splitMode = SharedBookSettlement.SplitMode.AMOUNTS,
                    exactAmounts = parsed.amounts,
                ),
            ),
        )
        assertEquals(4_000L, plan.balances.first { it.member == "aqi_real" }.netCents)
        assertEquals(-4_000L, plan.balances.first { it.member == "林夕" }.netCents)
    }

    @Test
    fun encodeAndDecodeStringListHandlesEscapedMemberNames() {
        val list = listOf("阿奇", "Lin Xi", "我")
        val json = AaModels.encodeStringList(list)
        assertEquals(list, AaModels.decodeStringList(json))
        assertEquals(emptyList<String>(), AaModels.decodeStringList(""))
    }
}
