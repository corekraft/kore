package dev.kore.lanes.wayfinder.order

import org.springframework.stereotype.Component

interface OrderRule {
    fun order(slices: List<String>): List<String>
}

@Component
class LowestIssueFirst : OrderRule {
    override fun order(slices: List<String>): List<String> =
        slices.sortedWith(compareBy<String>({ it.toLongOrNull() == null }, { it.toLongOrNull() ?: 0L }, { it }))
}
