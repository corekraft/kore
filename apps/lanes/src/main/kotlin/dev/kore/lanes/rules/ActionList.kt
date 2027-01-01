package dev.kore.lanes.rules

class ActionList(private val registered: Set<String> = emptySet()) {
    fun contains(action: String): Boolean = action in registered
}
