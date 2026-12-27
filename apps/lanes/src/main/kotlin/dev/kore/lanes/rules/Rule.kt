package dev.kore.lanes.rules

data class Rule(
    val name: String,
    val event: String,
    val guard: Guard,
    val actions: List<String>,
    val text: String,
)

sealed interface Guard {
    data object AnyState : Guard

    data class Request(val state: String) : Guard

    data class Leaf(val state: String) : Guard
}
