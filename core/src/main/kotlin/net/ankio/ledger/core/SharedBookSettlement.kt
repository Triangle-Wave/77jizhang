package net.ankio.ledger.core

import java.math.BigInteger

/**
 * Pure integer-cents AA settlement calculator for shared and local AA books.
 *
 * Supports equal splits, proportional shares (tenths), exact member amounts,
 * refunds (offsetting paid/shouldPay), direct member-to-member settlements, and
 * excluded items without floating-point rounding drift.
 */
object SharedBookSettlement {
    enum class EntryKind { EXPENSE, REFUND, SETTLEMENT, EXCLUDED }
    enum class SplitMode { EQUAL, SHARES, AMOUNTS }

    data class ExpenseEntry(
        val uid: String,
        val amountCents: Long,
        val payer: String,
        val splitMembers: List<String> = emptyList(),
        val kind: EntryKind = EntryKind.EXPENSE,
        val splitMode: SplitMode = SplitMode.EQUAL,
        val shareWeights: Map<String, Int> = emptyMap(),
        val exactAmounts: Map<String, Long> = emptyMap(),
        val settleTo: String? = null,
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
        val refundTotalCents: Long = 0L,
        val settledTotalCents: Long = 0L,
        val settlementCount: Int = 0,
    )

    fun calculate(
        members: List<String>,
        expenses: List<ExpenseEntry>,
    ): Plan {
        val participants = linkedSetOf<String>()
        fun addName(raw: String?) {
            val trimmed = raw?.trim().orEmpty()
            if (trimmed.isNotEmpty()) participants.add(trimmed)
        }
        members.forEach(::addName)
        expenses.forEach { entry ->
            if (entry.kind == EntryKind.EXCLUDED) return@forEach
            addName(entry.payer)
            addName(entry.settleTo)
            entry.splitMembers.forEach(::addName)
            entry.shareWeights.keys.forEach(::addName)
            entry.exactAmounts.keys.forEach(::addName)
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
        var grossExpenseCents = 0L
        var refundTotalCents = 0L
        var settledTotalCents = 0L
        var validBills = 0
        var settlementCount = 0

        expenses.forEachIndexed { index, raw ->
            if (raw.amountCents <= 0L || raw.kind == EntryKind.EXCLUDED) return@forEachIndexed
            val payer = raw.payer.trim()
            if (payer.isEmpty() || payer !in orderedMembers) return@forEachIndexed

            if (raw.kind == EntryKind.SETTLEMENT) {
                val target = raw.settleTo?.trim().orEmpty()
                if (target.isEmpty() || target == payer || target !in orderedMembers) return@forEachIndexed
                settlementCount += 1
                settledTotalCents += raw.amountCents
                paid[payer] = (paid[payer] ?: 0L) + raw.amountCents
                paid[target] = (paid[target] ?: 0L) - raw.amountCents
                return@forEachIndexed
            }

            val splitIndex = validBills
            val allocated = allocateCents(raw, orderedMembers, defaultTargets, splitIndex, index)
            if (allocated.isEmpty()) return@forEachIndexed

            validBills += 1
            if (raw.kind == EntryKind.REFUND) {
                refundTotalCents += raw.amountCents
                paid[payer] = (paid[payer] ?: 0L) - raw.amountCents
                allocated.forEach { (member, share) ->
                    shouldPay[member] = (shouldPay[member] ?: 0L) - share
                }
            } else {
                grossExpenseCents += raw.amountCents
                paid[payer] = (paid[payer] ?: 0L) + raw.amountCents
                allocated.forEach { (member, share) ->
                    shouldPay[member] = (shouldPay[member] ?: 0L) + share
                }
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
            totalExpenseCents = (grossExpenseCents - refundTotalCents).coerceAtLeast(0L),
            billCount = validBills,
            balances = balances,
            transfers = transfers,
            refundTotalCents = refundTotalCents,
            settledTotalCents = settledTotalCents,
            settlementCount = settlementCount,
        )
    }

    private fun allocateCents(
        raw: ExpenseEntry,
        orderedMembers: List<String>,
        defaultTargets: List<String>,
        priorValidBills: Int,
        entryIndex: Int,
    ): Map<String, Long> {
        return when (raw.splitMode) {
            SplitMode.SHARES -> {
                val trimmedWeights = raw.shareWeights.entries
                    .mapNotNull { (k, v) -> k.trim().takeIf(String::isNotEmpty)?.let { it to v } }
                    .toMap()
                val weighted = orderedMembers.mapNotNull { m ->
                    trimmedWeights[m]?.takeIf { it > 0 }?.let { m to it.toLong() }
                }
                if (weighted.isEmpty()) {
                    allocateEqual(raw.amountCents, raw.splitMembers, orderedMembers, defaultTargets, priorValidBills, entryIndex)
                } else {
                    allocateByWeights(raw.amountCents, weighted)
                }
            }
            SplitMode.AMOUNTS -> {
                val trimmedAmounts = raw.exactAmounts.entries
                    .mapNotNull { (k, v) -> k.trim().takeIf(String::isNotEmpty)?.let { it to v } }
                    .toMap()
                val positive = orderedMembers.mapNotNull { m ->
                    trimmedAmounts[m]?.takeIf { it > 0L }?.let { m to it }
                }
                if (positive.isEmpty()) {
                    allocateEqual(raw.amountCents, raw.splitMembers, orderedMembers, defaultTargets, priorValidBills, entryIndex)
                } else {
                    val sum = positive.sumOf { it.second }
                    if (sum == raw.amountCents) positive.toMap() else allocateByWeights(raw.amountCents, positive)
                }
            }
            SplitMode.EQUAL -> {
                allocateEqual(raw.amountCents, raw.splitMembers, orderedMembers, defaultTargets, priorValidBills, entryIndex)
            }
        }
    }

    private fun allocateEqual(
        amountCents: Long,
        splitMembers: List<String>,
        orderedMembers: List<String>,
        defaultTargets: List<String>,
        priorValidBills: Int,
        entryIndex: Int,
    ): Map<String, Long> {
        val requested = splitMembers.mapNotNull { it.trim().takeIf(String::isNotEmpty) }.toSet()
        val targets = if (requested.isEmpty()) {
            defaultTargets
        } else {
            orderedMembers.filter { it in requested }.ifEmpty { defaultTargets }
        }
        if (targets.isEmpty()) return emptyMap()
        val count = targets.size
        val base = amountCents / count
        val remainder = (amountCents % count).toInt()
        val startOffset = (priorValidBills + entryIndex) % count
        val result = LinkedHashMap<String, Long>(count)
        targets.forEachIndexed { targetIdx, member ->
            val relative = (targetIdx - startOffset + count) % count
            val extra = if (relative < remainder) 1L else 0L
            result[member] = base + extra
        }
        return result
    }

    private fun allocateByWeights(amountCents: Long, weighted: List<Pair<String, Long>>): Map<String, Long> {
        val totalWeight = weighted.fold(BigInteger.ZERO) { acc, (_, w) -> acc.add(BigInteger.valueOf(w)) }
        if (totalWeight <= BigInteger.ZERO) return emptyMap()
        val amtBig = BigInteger.valueOf(amountCents)
        data class Part(val member: String, val order: Int, val base: Long, val rem: BigInteger)
        val parts = weighted.mapIndexed { idx, (member, weight) ->
            val (quotient, remainder) = amtBig.multiply(BigInteger.valueOf(weight)).divideAndRemainder(totalWeight)
            Part(member, idx, quotient.longValueExact(), remainder)
        }
        val extraCount = (amountCents - parts.sumOf { it.base }).toInt().coerceAtLeast(0)
        val extras = parts
            .sortedWith(compareByDescending<Part> { it.rem }.thenBy { it.order })
            .take(extraCount)
            .mapTo(hashSetOf()) { it.order }
        val result = LinkedHashMap<String, Long>(parts.size)
        parts.forEach { part ->
            result[part.member] = part.base + if (part.order in extras) 1L else 0L
        }
        return result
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
