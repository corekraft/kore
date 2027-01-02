package dev.kore.lanes.wayfinder.order

import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

fun interface WaitCounts {
    fun countOf(slice: String): Int
}

interface OrderRule {
    fun order(slices: List<String>, counts: WaitCounts): List<String>
}

object RuleOrder {
    const val BY_NUMBER = 1
    const val BY_UNBLOCKS = 2
}

@Component
@Order(RuleOrder.BY_NUMBER)
class LowestIssueFirst : OrderRule {
    override fun order(slices: List<String>, counts: WaitCounts): List<String> =
        slices.sortedWith(compareBy<String>({ it.toLongOrNull() == null }, { it.toLongOrNull() ?: 0L }, { it }))
}
