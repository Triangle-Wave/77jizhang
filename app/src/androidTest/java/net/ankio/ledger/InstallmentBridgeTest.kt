package net.ankio.ledger

import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.RecordState
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.ui.LedgerWebBridge
import net.ankio.ledger.ui.MainActivity
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Exercises the real bridge and SQLite store for the extended installment contract. */
@RunWith(AndroidJUnit4::class)
class InstallmentBridgeTest {
    private val app get() = ApplicationProvider.getApplicationContext<LedgerApp>()

    @Test
    fun saveProgressAndSettleFlowThroughBridgeJson() = withBridge { bridge ->
        val ts = System.currentTimeMillis()
        val record = app.store.saveEdited(
            LedgerRecord(
                capture = Capture(Source.MANUAL, "manual", "", ts),
                bill = ParsedBill(120_000L, Direction.EXPENSE, "桥接分期测试", "购物", ts, null, true, "", true),
                state = RecordState.POSTED,
            ),
        )
        try {
            val saved = JSONObject(
                bridge.saveInstallmentPlan(
                    JSONObject()
                        .put("recordUid", record.uid)
                        .put("periods", 6)
                        .put("feePerPeriodCents", 500)
                        .put("budgetAmortized", true)
                        .put("paidPeriods", 2)
                        .put("interestMode", "ANNUAL_RATE")
                        .put("annualRateBps", 1200)
                        .toString(),
                ),
            )
            assertTrue(saved.toString(), saved.getBoolean("ok"))
            val first = saved.getJSONObject("installment")
            assertEquals(2, first.getInt("paidPeriods"))
            assertEquals("ANNUAL_RATE", first.getString("interestMode"))
            assertEquals(1200, first.getInt("annualRateBps"))
            assertEquals("NONE", first.getString("overdueState"))
            assertTrue(first.has("nextDueDate"))
            assertEquals(0, first.getInt("missedPeriods"))
            assertFalse(first.getBoolean("settled"))

            val progressed = JSONObject(
                bridge.updateInstallmentProgress(JSONObject().put("recordUid", record.uid).put("paidPeriods", 4).toString()),
            )
            assertTrue(progressed.toString(), progressed.getBoolean("ok"))
            assertEquals(4, progressed.getJSONObject("installment").getInt("paidPeriods"))
            assertEquals("ANNUAL_RATE", progressed.getJSONObject("installment").getString("interestMode"))

            val settled = JSONObject(
                bridge.settleInstallmentPlan(
                    JSONObject().put("recordUid", record.uid).put("settlementFeeCents", 250).toString(),
                ),
            )
            assertTrue(settled.toString(), settled.getBoolean("ok"))
            val settledJson = settled.getJSONObject("installment")
            assertTrue(settledJson.getBoolean("settled"))
            assertEquals("SETTLED", settledJson.getString("overdueState"))
            assertEquals(250L, settledJson.getLong("settlementFeeCents"))
            assertTrue(settledJson.getLong("settledAt") > 0L)

            assertFalse(
                JSONObject(bridge.updateInstallmentProgress(JSONObject().put("recordUid", record.uid).put("paidPeriods", 61).toString()))
                    .getBoolean("ok"),
            )
            assertFalse(
                JSONObject(
                    bridge.saveInstallmentPlan(
                        JSONObject().put("recordUid", record.uid).put("periods", 6).put("interestMode", "BAD").toString(),
                    ),
                ).getBoolean("ok"),
            )
        } finally {
            app.store.delete(record.id)
        }
    }

    private fun withBridge(test: (LedgerWebBridge) -> Unit) {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            lateinit var bridge: LedgerWebBridge
            scenario.onActivity { bridge = LedgerWebBridge(it) }
            test(bridge)
        }
    }
}
