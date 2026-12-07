package net.ankio.ledger.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SharedBookSettlementTest {
    @Test
    fun `equal split across three members distributes remainders cleanly`() {
        val plan = SharedBookSettlement.calculate(
            members = listOf("alice", "bob", "carol"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry("b1", 1000L, "alice"),
                SharedBookSettlement.ExpenseEntry("b2", 1000L, "alice"),
                SharedBookSettlement.ExpenseEntry("b3", 1000L, "alice"),
            ),
        )

        assertEquals(3000L, plan.totalExpenseCents)
        assertEquals(3, plan.billCount)
        assertEquals(0L, plan.balances.sumOf { it.netCents })

        val byMember = plan.balances.associateBy { it.member }
        assertEquals(1000L, byMember.getValue("alice").shouldPayCents)
        assertEquals(1000L, byMember.getValue("bob").shouldPayCents)
        assertEquals(1000L, byMember.getValue("carol").shouldPayCents)
        assertEquals(2000L, byMember.getValue("alice").netCents)
        assertEquals(-1000L, byMember.getValue("bob").netCents)
        assertEquals(-1000L, byMember.getValue("carol").netCents)
        assertEquals(2, plan.transfers.size)
        assertEquals(2000L, plan.transfers.sumOf { it.amountCents })
        assertTrue(plan.transfers.all { it.toMember == "alice" })
    }

    @Test
    fun `partial splitMembers and exact pair matching minimize transfers`() {
        val plan = SharedBookSettlement.calculate(
            members = listOf("alice", "bob", "carol", "dave"),
            expenses = listOf(
                // alice pays 1000 for alice & bob -> alice +500, bob -500
                SharedBookSettlement.ExpenseEntry("b1", 1000L, "alice", listOf("alice", "bob")),
                // carol pays 600 for carol & dave -> carol +300, dave -300
                SharedBookSettlement.ExpenseEntry("b2", 600L, "carol", listOf("carol", "dave")),
            ),
        )

        assertEquals(1600L, plan.totalExpenseCents)
        assertEquals(2, plan.transfers.size)
        assertEquals(
            listOf(
                SharedBookSettlement.Transfer("bob", "alice", 500L),
                SharedBookSettlement.Transfer("dave", "carol", 300L),
            ),
            plan.transfers,
        )
    }

    @Test
    fun `single expense with indivisible cents conserves total cents`() {
        val plan = SharedBookSettlement.calculate(
            members = listOf("alice", "bob", "carol"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry("b1", 100L, "bob"),
            ),
        )

        assertEquals(100L, plan.totalExpenseCents)
        assertEquals(100L, plan.balances.sumOf { it.paidCents })
        assertEquals(100L, plan.balances.sumOf { it.shouldPayCents })
        assertEquals(0L, plan.balances.sumOf { it.netCents })
        assertEquals(plan.balances.filter { it.netCents > 0 }.sumOf { it.netCents }, plan.transfers.sumOf { it.amountCents })
    }

    @Test
    fun `already balanced members yield no transfers`() {
        val plan = SharedBookSettlement.calculate(
            members = listOf("alice", "bob"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry("b1", 5000L, "alice"),
                SharedBookSettlement.ExpenseEntry("b2", 5000L, "bob"),
            ),
        )

        assertEquals(10_000L, plan.totalExpenseCents)
        assertTrue(plan.transfers.isEmpty())
    }

    @Test
    fun `share weights in tenths distribute unequal shares with zero cent loss`() {
        // Rent 350.00 split master bedroom 1.5 (15) vs two roommates 1.0 (10) each => ratios 15:10:10
        val plan = SharedBookSettlement.calculate(
            members = listOf("小铭", "阿奇", "林夕"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry(
                    uid = "rent-1",
                    amountCents = 35_000L,
                    payer = "小铭",
                    splitMode = SharedBookSettlement.SplitMode.SHARES,
                    shareWeights = mapOf("小铭" to 15, "阿奇" to 10, "林夕" to 10),
                ),
            ),
        )
        val byMember = plan.balances.associateBy { it.member }
        assertEquals(15_000L, byMember.getValue("小铭").shouldPayCents)
        assertEquals(10_000L, byMember.getValue("阿奇").shouldPayCents)
        assertEquals(10_000L, byMember.getValue("林夕").shouldPayCents)
        assertEquals(20_000L, byMember.getValue("小铭").netCents)
        assertEquals(0L, plan.balances.sumOf { it.netCents })

        // Odd cents check: 100 cents across weights 15:10 (3:2 => 60 and 40)
        val oddPlan = SharedBookSettlement.calculate(
            members = listOf("a", "b"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry(
                    uid = "odd-1",
                    amountCents = 101L,
                    payer = "a",
                    splitMode = SharedBookSettlement.SplitMode.SHARES,
                    shareWeights = mapOf("a" to 15, "b" to 10),
                ),
            ),
        )
        val oddMap = oddPlan.balances.associateBy { it.member }
        assertEquals(61L, oddMap.getValue("a").shouldPayCents)
        assertEquals(40L, oddMap.getValue("b").shouldPayCents)
        assertEquals(0L, oddPlan.balances.sumOf { it.netCents })
    }

    @Test
    fun `exact amounts and rescaled exact amounts conserve total cents`() {
        val exact = SharedBookSettlement.calculate(
            members = listOf("alice", "bob", "carol"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry(
                    uid = "dinner-1",
                    amountCents = 24_000L,
                    payer = "alice",
                    splitMode = SharedBookSettlement.SplitMode.AMOUNTS,
                    exactAmounts = mapOf("alice" to 6_000L, "bob" to 12_000L, "carol" to 6_000L),
                ),
            ),
        )
        assertEquals(18_000L, exact.balances.first { it.member == "alice" }.netCents)
        assertEquals(-12_000L, exact.balances.first { it.member == "bob" }.netCents)

        // Edited amount after exact allocation rescales cleanly without cent leak
        val rescaled = SharedBookSettlement.calculate(
            members = listOf("alice", "bob"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry(
                    uid = "dinner-2",
                    amountCents = 30_000L,
                    payer = "alice",
                    splitMode = SharedBookSettlement.SplitMode.AMOUNTS,
                    exactAmounts = mapOf("alice" to 10_000L, "bob" to 5_000L),
                ),
            ),
        )
        assertEquals(20_000L, rescaled.balances.first { it.member == "alice" }.shouldPayCents)
        assertEquals(10_000L, rescaled.balances.first { it.member == "bob" }.shouldPayCents)
        assertEquals(0L, rescaled.balances.sumOf { it.netCents })
    }

    @Test
    fun `refund offsets expenses, excluded items are skipped, and settlements clear balances`() {
        val plan = SharedBookSettlement.calculate(
            members = listOf("alice", "bob"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry("e1", 10_000L, "alice"),
                SharedBookSettlement.ExpenseEntry("e-priv", 8_800L, "bob", kind = SharedBookSettlement.EntryKind.EXCLUDED),
                SharedBookSettlement.ExpenseEntry("r1", 2_000L, "alice", kind = SharedBookSettlement.EntryKind.REFUND),
                SharedBookSettlement.ExpenseEntry("s1", 2_500L, "bob", settleTo = "alice", kind = SharedBookSettlement.EntryKind.SETTLEMENT),
            ),
        )
        // Net expense = 100 - 20 = 80 (40 each). Alice net paid = 100 - 20 - 25 = 55 => net +15. Bob paid 25, should 40 => net -15.
        assertEquals(8_000L, plan.totalExpenseCents)
        assertEquals(2_000L, plan.refundTotalCents)
        assertEquals(2_500L, plan.settledTotalCents)
        assertEquals(1, plan.settlementCount)
        assertEquals(2, plan.billCount)
        assertEquals(
            listOf(SharedBookSettlement.Transfer("bob", "alice", 1_500L)),
            plan.transfers,
        )

        val fullySettled = SharedBookSettlement.calculate(
            members = listOf("alice", "bob"),
            expenses = listOf(
                SharedBookSettlement.ExpenseEntry("e1", 10_000L, "alice"),
                SharedBookSettlement.ExpenseEntry("r1", 2_000L, "alice", kind = SharedBookSettlement.EntryKind.REFUND),
                SharedBookSettlement.ExpenseEntry("s1", 4_000L, "bob", settleTo = "alice", kind = SharedBookSettlement.EntryKind.SETTLEMENT),
            ),
        )
        assertTrue(fullySettled.transfers.isEmpty())
        assertEquals(0L, fullySettled.balances.sumOf { it.netCents })
    }
}
