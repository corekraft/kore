package dev.kore.lanes.queues

import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.OpenLeaf
import java.time.Duration
import java.time.Instant

data class MissingLabel(val issue: Int, val missing: List<String>)

data class QueueAnswer(
    val product: String,
    val leaves: List<Int>,
    val missingLabels: List<MissingLabel>,
    val roundAgeSeconds: Long,
)

class QueueView(
    private val queueOrder: QueueOrder,
    private val port: GitHubPort,
    private val now: () -> Instant = Instant::now,
) {
    private val slots = object : LinkedHashMap<String, ProductSlot>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, ProductSlot>?): Boolean =
            size > MAX_KEPT_ROUNDS
    }

    fun read(product: String, orderedLeaves: List<Int>? = null): GitHubResult<QueueAnswer> {
        val ordered = orderedLeaves ?: queueOrder.orderedLeaves(product)
        val slot = slotOf(product)
        val (round, current) = synchronized(slot) {
            val current = now()
            val held = slot.round?.takeIf { Duration.between(it.readAt, current) < ROUND_LENGTH }
            val round = held ?: when (val result = readRound(product, current)) {
                is GitHubResult.Done -> result.value.also { slot.round = it }
                is GitHubResult.Refused -> return result
            }
            round to current
        }
        val openNumbers = round.open.map { it.number }
        val leaves = ordered + openNumbers.filterNot { it in ordered }
        val age = Duration.between(round.readAt, current).seconds
        return GitHubResult.Done(QueueAnswer(product, leaves, round.missingLabels, age))
    }

    private fun readRound(product: String, readAt: Instant): GitHubResult<Round> {
        val open = when (val result = port.openLeaves(product)) {
            is GitHubResult.Done -> result.value
            is GitHubResult.Refused -> return result
        }
        val missingLabels = mutableListOf<MissingLabel>()
        for (leaf in open) {
            val missing = missingOf(leaf.labels)
            if (missing.isNotEmpty()) missingLabels += MissingLabel(leaf.number, missing)
        }
        return GitHubResult.Done(Round(open, missingLabels, readAt))
    }

    private fun missingOf(labels: List<String>): List<String> {
        val missing = mutableListOf<String>()
        if (labels.none { it.startsWith(SHAPE_PREFIX) }) missing += "shape"
        val needsNoRank = labels.any { it in NO_RANK_KINDS }
        if (!needsNoRank && labels.none { it.startsWith(RANK_PREFIX) }) missing += "rank"
        return missing
    }

    private fun slotOf(product: String): ProductSlot = synchronized(slots) {
        slots.getOrPut(product) { ProductSlot() }
    }

    private class Round(val open: List<OpenLeaf>, val missingLabels: List<MissingLabel>, val readAt: Instant)

    private class ProductSlot {
        var round: Round? = null
    }

    companion object {
        internal const val MAX_KEPT_ROUNDS = 32
        private const val SHAPE_PREFIX = "shape:"
        private const val RANK_PREFIX = "rank:"
        private val NO_RANK_KINDS = setOf("wayfinder:map", "spec", "tracking")
        private val ROUND_LENGTH: Duration = Duration.ofMinutes(5)
    }
}
