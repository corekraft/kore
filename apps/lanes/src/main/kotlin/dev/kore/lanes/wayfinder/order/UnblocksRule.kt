package dev.kore.lanes.wayfinder.order

import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

@Component
@Order(RuleOrder.BY_UNBLOCKS)
class UnblocksRule : OrderRule {
    override fun order(slices: List<String>, counts: WaitCounts): List<String> =
        slices.sortedByDescending { counts.countOf(it) }
}
