package net.ankio.ledger.core

/**
 * Pure integer-cents AA settlement calculator for shared books.
 *
 * Computes member paid vs. share obligations from expense entries and produces a
 * minimal settlement transfer plan without floating-point rounding drift.
 */
object SharedBookSettlement {
    data class ExpenseEntry(
        val uid: String,
        val amountCents: Long,
        val payer: String,
        val splitMembers: List<String> = emptyList(),
    )

    data class MemberBalance(
        val member: String,
        val paidCents: Long,
        val shouldPayCents: Long,
        val netCents: Long,
    )

    data class Transfer(
        val fromMember: String,
        val toMember: String,
        val amountCents: Long,
    )

    data class Plan(
        val members: List<String>,
        val totalExpenseCents: Long,
        val billCount: Int,
        val balances: List<MemberBalance>,
        val transfers: List<Transfer>,
    )

    fun calculate(
        members: List<String>,
        expenses: List<ExpenseEntry>,
    ): Plan {
        val participants = linkedSetOf<String>()
        members.mapNotNull { it.trim().takeIf(String::isNotEmpty) }.forEach(participants::add)
        expenses.forEach { entry ->
            entry.payer.trim().takeIf(String::isNotEmpty)?.let(participants::add)
            entry.splitMembers.mapNotNull { it.trim().takeIf(String::isNotEmpty) }.forEach(participants::add)
        }
        val orderedMembers = participants.toList()
        if (orderedMembers.isEmpty()) {
            return Plan(
                members = emptyList(),
                totalExpenseCents = 0L,
                billCount = 0,
                balances = emptyList(),
                transfers = emptyList(),
            )
        }

        val activeMemberSet = members.mapNotNull { it.trim().takeIf(String::isNotEmpty) }.toSet()
        val defaultTargets = orderedMembers.filter { it in activeMemberSet }.ifEmpty { orderedMembers }
        val paid = orderedMembers.associateWith { 0L }.toMutableMap()
        val shouldPay = orderedMembers.associateWith { 0L }.toMutableMap()
        var totalExpenseCents = 0L
        var validBills = 0

        expenses.forEachIndexed { index, raw ->
            if (raw.amountCents <= 0L) return@forEachIndexed
            val payer = raw.payer.trim()
            if (payer.isEmpty() || payer !in orderedMembers) return@forEachIndexed

            val requested = raw.splitMembers.mapNotNull { it.trim().takeIf(String::isNotEmpty) }.toSet()
            val targets = if (requested.isEmpty()) {
                defaultTargets
            } else {
                orderedMembers.filter { it in requested }.ifEmpty { defaultTargets }
            }
            if (targets.isEmpty()) return@forEachIndexed

            validBills += 1
            totalExpenseCents += raw.amountCents
            paid[payer] = (paid[payer] ?: 0L) + raw.amountCents

            val count = targets.size
            val base = raw.amountCents / count
            val remainder = (raw.amountCents % count).toInt()
            val startOffset = (validBills - 1 + index) % count
            targets.forEachIndexed { targetIdx, member ->
                val relative = (targetIdx - startOffset + count) % count
                val extra = if (relative < remainder) 1L else 0L
                shouldPay[member] = (shouldPay[member] ?: 0L) + base + extra
            }
        }

        val balances = orderedMembers.map { member ->
            val p = paid[member] ?: 0L
            val s = shouldPay[member] ?: 0L
            MemberBalance(
                member = member,
                paidCents = p,
                shouldPayCents = s,
                netCents = p - s,
            )
        }

        val transfers = settleMinimumTransfers(balances)
        return Plan(
            members = orderedMembers,
            totalExpenseCents = totalExpenseCents,
            billCount = validBills,
            balances = balances,
            transfers = transfers,
        )
    }

    private fun settleMinimumTransfers(balances: List<MemberBalance>): List<Transfer> {
        data class MutableNode(val member: String, var amount: Long)

        val debtors = balances
            .filter { it.netCents < 0L }
            .map { MutableNode(it.member, -it.netCents) }
            .sortedWith(compareByDescending<MutableNode> { it.amount }.thenBy { it.member })
            .toMutableList()
        val creditors = balances
            .filter { it.netCents > 0L }
            .map { MutableNode(it.member, it.netCents) }
            .sortedWith(compareByDescending<MutableNode> { it.amount }.thenBy { it.member })
            .toMutableList()

        val transfers = mutableListOf<Transfer>()

        // Match exact debt/credit pairs first to eliminate unnecessary multi-hop transfers.
        val creditorIterator = creditors.iterator()
        while (creditorIterator.hasNext()) {
            val creditor = creditorIterator.next()
            val exactDebtorIndex = debtors.indexOfFirst { it.amount == creditor.amount && it.amount > 0L }
            if (exactDebtorIndex >= 0) {
                val debtor = debtors.removeAt(exactDebtorIndex)
                transfers.add(Transfer(debtor.member, creditor.member, creditor.amount))
                creditor.amount = 0L
                creditorIterator.remove()
            }
        }

        debtors.sortWith(compareByDescending<MutableNode> { it.amount }.thenBy { it.member })
        creditors.sortWith(compareByDescending<MutableNode> { it.amount }.thenBy { it.member })

        var dIdx = 0
        var cIdx = 0
        while (dIdx < debtors.size && cIdx < creditors.size) {
            val debtor = debtors[dIdx]
            val creditor = creditors[cIdx]
            val amount = minOf(debtor.amount, creditor.amount)
            if (amount > 0L) {
                transfers.add(Transfer(debtor.member, creditor.member, amount))
                debtor.amount -= amount
                creditor.amount -= amount
            }
            if (debtor.amount == 0L) dIdx++
            if (creditor.amount == 0L) cIdx++
        }
        return transfers
    }
}
