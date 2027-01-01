package dev.kore.lanes.line

import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.push.SourceBlocker
import java.time.Duration
import java.time.Instant
import tools.jackson.databind.JsonNode

class BlockedByReader(
    private val rest: LineRest,
    private val log: (String) -> Unit = {},
) {
    private data class BlockerIssue(
        val title: String,
        val link: String,
        val state: IssueState,
        val labels: Set<String>,
    )

    private data class CachedBlockers(
        val blockedBy: Int,
        val totalBlockedBy: Int,
        val blockers: List<BlockerIssue>,
        val readAt: Instant,
    )

    private data class Candidate(
        val product: String,
        val subIssue: LineSubIssue,
    )

    private val cache = linkedMapOf<Int, CachedBlockers>()
    private val callTimes = mutableListOf<Instant>()
    private var lastTried: Int? = null

    @Synchronized
    fun read(
        at: Instant,
        subIssuesByProduct: Map<String, List<LineSubIssue>>,
    ): Map<String, List<SourceBlocker>?> {
        val products = subIssuesByProduct.keys.toList()
        val orderedProducts = products.sortedBy { priorityOf(it) }
        val required = mutableListOf<Candidate>()
        val spare = mutableListOf<Candidate>()
        val ordered = mutableListOf<Candidate>()
        for (product in orderedProducts) {
            for (subIssue in subIssuesByProduct[product].orEmpty()) {
                if (subIssue.state != IssueState.OPEN || subIssue.blockedBy <= 0) continue
                val cached = cache[subIssue.number]
                val candidate = Candidate(product, subIssue)
                ordered += candidate
                if (cached == null || cached.blockedBy != subIssue.blockedBy || cached.totalBlockedBy != subIssue.totalBlockedBy) {
                    required += candidate
                } else {
                    spare += candidate
                }
            }
        }
        val positions = ordered.withIndex().associate { (index, candidate) -> candidate.subIssue.number to index }
        val anchor = lastTried?.let { positions[it] } ?: -1
        val requiredOrdered =
            if (anchor < 0) {
                required
            } else {
                val (after, before) = required.partition { positions.getValue(it.subIssue.number) > anchor }
                after + before
            }
        val spareOrdered =
            spare.sortedWith(
                compareBy<Candidate> { priorityOf(it.product) }
                    .thenBy { cache[it.subIssue.number]?.readAt ?: Instant.MIN },
            )
        callTimes.removeAll { Duration.between(it, at) >= HOUR }
        for (candidate in requiredOrdered + spareOrdered) {
            if (callTimes.size >= CALL_LIMIT) break
            callTimes += at
            lastTried = candidate.subIssue.number
            when (val answer = readBlockers(candidate.subIssue.number)) {
                is GitHubResult.Done ->
                    cache[candidate.subIssue.number] =
                        CachedBlockers(
                            blockedBy = candidate.subIssue.blockedBy,
                            totalBlockedBy = candidate.subIssue.totalBlockedBy,
                            blockers = answer.value,
                            readAt = at,
                        )
                is GitHubResult.Refused -> log("line-blockers-refused ${answer.code}: ${answer.message}")
            }
        }
        return products.associateWith { product ->
            blockersOf(product, subIssuesByProduct.getValue(product))
        }
    }

    private fun blockersOf(product: String, subIssues: List<LineSubIssue>): List<SourceBlocker>? {
        val blockers = mutableListOf<SourceBlocker>()
        for (subIssue in subIssues) {
            if (subIssue.state != IssueState.OPEN || subIssue.blockedBy <= 0) continue
            val cached = cache[subIssue.number] ?: return null
            if (cached.blockedBy != subIssue.blockedBy || cached.totalBlockedBy != subIssue.totalBlockedBy) return null
            for (blocker in cached.blockers) {
                if (blocker.state != IssueState.OPEN) continue
                val blockerProduct = productOf(blocker.labels, product) ?: continue
                blockers += SourceBlocker(subIssue.title, subIssue.link, blocker.link, blockerProduct)
            }
        }
        return blockers.distinctBy { Triple(it.link, it.blockerLink, it.blockerProduct) }
    }

    private fun productOf(labels: Set<String>, ownerProduct: String): String? =
        labels
            .asSequence()
            .filter { it.startsWith(PRODUCT_PREFIX) }
            .map { it.removePrefix(PRODUCT_PREFIX) }
            .firstOrNull { it.isNotEmpty() && it != NO_PRODUCT && it != ownerProduct }

    private fun readBlockers(number: Int): GitHubResult<List<BlockerIssue>> {
        val path = "issues/$number/dependencies/blocked_by?per_page=$PAGE_SIZE"
        return try {
            when (val answer = rest.get(path)) {
                is GitHubResult.Refused -> answer
                is GitHubResult.Done -> {
                    val body = answer.value
                    if (!body.isArray) {
                        return GitHubResult.Refused(
                            "line-answer-incomplete",
                            "GitHub answered GET $path with no JSON list. Check the base address and the GitHub API version, then read again.",
                        )
                    }
                    if (body.size() >= PAGE_SIZE) {
                        return GitHubResult.Refused(
                            "too-many-blockers",
                            "Issue $number has $PAGE_SIZE blockers, the most one page holds, so the list may be cut short. Close blockers on GitHub, then read again.",
                        )
                    }
                    val blockers = mutableListOf<BlockerIssue>()
                    for (item in body) blockers += blockerOf(item, path)
                    GitHubResult.Done(blockers)
                }
            }
        } catch (failure: IncompleteBlocker) {
            GitHubResult.Refused("line-answer-incomplete", failure.message.orEmpty())
        }
    }

    private fun blockerOf(item: JsonNode, path: String): BlockerIssue =
        BlockerIssue(
            title = textField(item, "title", path),
            link = textField(item, "html_url", path),
            state = if (textField(item, "state", path) == "open") IssueState.OPEN else IssueState.CLOSED,
            labels = labelsOf(item, path),
        )

    private fun textField(item: JsonNode, field: String, path: String): String {
        val value = item.get(field)
        if (value == null || !value.isString) throw IncompleteBlocker(field, path)
        return value.asString()
    }

    private fun labelsOf(item: JsonNode, path: String): Set<String> {
        val labels = item.get("labels")
        if (labels == null || !labels.isArray) throw IncompleteBlocker("labels", path)
        val names = linkedSetOf<String>()
        for (label in labels) {
            val name = label.get("name")
            if (name == null || !name.isString) throw IncompleteBlocker("name", path)
            names += name.asString()
        }
        return names
    }

    private fun priorityOf(product: String): Int = if (product == LANES_PRODUCT) 0 else 1

    private class IncompleteBlocker(val field: String, val path: String) :
        RuntimeException(
            "GitHub answered GET $path with no `$field`, so Lanes keeps its last blocker answer and reads again later. " +
                "Check that endpoint on GitHub.",
        )

    private companion object {
        const val PAGE_SIZE = 100
        const val CALL_LIMIT = 15
        const val PRODUCT_PREFIX = "product-"
        const val NO_PRODUCT = "none"
        const val LANES_PRODUCT = "lanes"
        val HOUR: Duration = Duration.ofMinutes(60)
    }
}
