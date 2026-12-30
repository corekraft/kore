package dev.kore.lanes.queues

import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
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
    private val rounds = mutableMapOf<String, Round>()

    @Synchronized
    fun read(product: String, orderedLeaves: List<Int>? = null): GitHubResult<QueueAnswer> {
        val ordered = orderedLeaves ?: queueOrder.orderedLeaves(product)
        val current = now()
        val held = rounds[product]?.takeIf { Duration.between(it.readAt, current) < ROUND_LENGTH }
        val round = held ?: when (val result = readRound(product, current)) {
            is GitHubResult.Done -> result.value.also { rounds[product] = it }
            is GitHubResult.Refused -> return result
        }
        val leaves = ordered + round.open.filterNot { it in ordered }
        val age = Duration.between(round.readAt, current).seconds
        return GitHubResult.Done(QueueAnswer(product, leaves, round.missingLabels, age))
    }

    private fun readRound(product: String, readAt: Instant): GitHubResult<Round> {
        val open = when (val result = port.openLeaves(product)) {
            is GitHubResult.Done -> result.value
            is GitHubResult.Refused -> return result
        }
        val missingLabels = mutableListOf<MissingLabel>()
        for (number in open) {
            val labels = when (val result = port.issue(number)) {
                is GitHubResult.Done -> result.value.labels
                is GitHubResult.Refused -> return result
            }
            val missing = missingOf(labels)
            if (missing.isNotEmpty()) missingLabels += MissingLabel(number, missing)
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

    private class Round(val open: List<Int>, val missingLabels: List<MissingLabel>, val readAt: Instant)

    private companion object {
        const val SHAPE_PREFIX = "shape:"
        const val RANK_PREFIX = "rank:"
        val NO_RANK_KINDS = setOf("wayfinder:map", "spec", "tracking")
        val ROUND_LENGTH: Duration = Duration.ofMinutes(5)
    }
}
