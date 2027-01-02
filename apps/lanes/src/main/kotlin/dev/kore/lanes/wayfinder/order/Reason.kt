package dev.kore.lanes.wayfinder.order

object Reason {
    private const val LOWEST_NUMBER = "No open slice blocks it, and it has the lowest number among the free slices that unblock the most work."
    private const val TEXT_ORDER = "No open slice blocks it, and it comes first in text order among the free slices that unblock the most work."
    private const val ONLY_FREE = "No open slice blocks it, and it is the only free slice of the goal."

    fun of(ordered: List<String>, counts: WaitCounts): String {
        val runnerUp = ordered.getOrNull(1) ?: return ONLY_FREE
        val winnerWaits = counts.countOf(ordered.first())
        return when {
            winnerWaits > counts.countOf(runnerUp) -> waitSentence(winnerWaits)
            ordered.first().toLongOrNull() != null -> LOWEST_NUMBER
            else -> TEXT_ORDER
        }
    }

    private fun waitSentence(waiting: Int): String {
        val subject = if (waiting == 1) "1 open slice waits" else "$waiting open slices wait"
        return "No open slice blocks it, and $subject for it, more than the next free slice."
    }
}
