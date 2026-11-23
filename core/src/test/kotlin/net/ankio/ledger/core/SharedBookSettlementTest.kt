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
}
