package dev.kore.lanes.rules

import dev.kore.lanes.events.Event

data class RuleState(
    val request: String,
    val requestState: String? = null,
    val leafState: String? = null,
)

fun interface RuleStateSource {
    fun stateOf(event: Event): RuleState?
}
