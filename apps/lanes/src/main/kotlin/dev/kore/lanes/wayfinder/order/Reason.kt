package dev.kore.lanes.wayfinder.order

object Reason {
    private const val LOWEST_NUMBER = "No open slice blocks it, and it has the lowest number of the free slices."
    private const val TEXT_ORDER = "No open slice blocks it, and it comes first in text order, since no free slice has a number."
    private const val ONLY_FREE = "No open slice blocks it, and it is the only free slice of the goal."

    fun of(winner: String, open: List<String>): String = when {
        open.size == 1 -> ONLY_FREE
        winner.toLongOrNull() != null -> LOWEST_NUMBER
        else -> TEXT_ORDER
    }
}
