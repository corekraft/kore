package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.line.IssueRecord
import dev.kore.lanes.line.Placement
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.StateReason
import dev.kore.lanes.line.stationOf
import java.net.http.HttpClient
import java.net.http.HttpHeaders
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit
import tools.jackson.databind.JsonNode

class GitHubRequestSource(
    private val baseUrl: String,
    private val repository: String,
    private val credentials: CredentialSource,
    private val flags: FlagSource,
    private val log: (String) -> Unit,
    private val now: () -> Instant,
    private val client: HttpClient = HttpClient.newHttpClient(),
) : RequestSource {
    private var blockedUntil: Instant? = null

    override fun read(): RequestRead {
        if (!isOn(FLAG, flags)) {
            return RequestRead.Refused(
                code = "not-enabled",
                message = "The request reader reads nothing while the flag $FLAG is off. Turn $FLAG on, then read again.",
            )
        }
        blockedUntil?.takeIf { now().isBefore(it) }?.let { until ->
            return RequestRead.Refused(
                code = "rate-limited",
                message = "GitHub asked the reader to wait until $until, so it makes no call before then. Read again after that time.",
            )
        }
        val rest = GitHubRestClient(baseUrl, repository, credentials.read(GitHubPortSelector.REFERENCE), client)
        return try {
            val open = listing(rest, "state=open")
            val closed = listing(rest, "state=closed&since=${since()}")
            RequestRead.Done(placed(open + closed))
        } catch (failure: GitHubRequestFailed) {
            rememberRateLimit(failure)
            RequestRead.Refused(code = "github-unavailable", message = failure.message.orEmpty())
        }
    }

    private fun listing(rest: GitHubRestClient, state: String): List<JsonNode> {
        val items = mutableListOf<JsonNode>()
        var page = 1
        do {
            val batch = rest.required("issues?labels=$REQUEST_LABEL&$state&per_page=$PAGE_SIZE&page=$page")
            batch.forEach { items.add(it) }
            page++
        } while (batch.size() == PAGE_SIZE)
        return items
    }

    private fun placed(items: List<JsonNode>): List<SourceRequest> {
        val current = now()
        val requests = mutableListOf<SourceRequest>()
        for (item in items) {
            if (item.path("pull_request").isObject) {
                log(
                    "Skipped pull request \"${item.path("title").asText()}\" (${item.path("html_url").asText()}). " +
                        "A pull request is not on the line. Ask for an issue instead."
                )
                continue
            }
            when (val placement = stationOf(recordOf(item), current)) {
                is Placement.Placed -> requests.add(placement.request)
                is Placement.Skipped -> log("Skipped issue ${placement.reason}")
            }
        }
        return requests
    }

    private fun recordOf(item: JsonNode): IssueRecord {
        val summary = item.path("sub_issues_summary")
        val completed = summary.path("completed").asInt(0)
        return IssueRecord(
            number = item.path("number").asInt(),
            title = item.path("title").asText(),
            link = item.path("html_url").asText(),
            labels = namesOf(item.path("labels")),
            state = if (item.path("state").asText() == "closed") IssueState.CLOSED else IssueState.OPEN,
            stateReason = stateReasonOf(item.path("state_reason").asText()),
            createdAt = Instant.parse(item.path("created_at").asText()),
            closedAt = item.path("closed_at").takeIf { it.isTextual }?.let { Instant.parse(it.asText()) },
            openSubIssues = summary.path("total").asInt(0) - completed,
            closedSubIssues = completed,
        )
    }

    private fun namesOf(labels: JsonNode): List<String> {
        val names = mutableListOf<String>()
        for (label in labels) names.add(label.path("name").asText())
        return names
    }

    private fun stateReasonOf(text: String): StateReason? =
        when (text) {
            "completed" -> StateReason.COMPLETED
            "not_planned" -> StateReason.NOT_PLANNED
            else -> null
        }

    private fun since(): Instant = now().minus(LIVE_WINDOW).truncatedTo(ChronoUnit.SECONDS)

    private fun rememberRateLimit(failure: GitHubRequestFailed) {
        val headers = failure.headers ?: return
        val limited = failure.status == 429 || (failure.status == 403 && headers.firstValue(REMAINING).orElse("") == "0")
        if (limited) blockedUntil = resetAt(headers)
    }

    private fun resetAt(headers: HttpHeaders): Instant {
        headers.firstValue(RESET).orElse("").toLongOrNull()?.let { return Instant.ofEpochSecond(it) }
        headers.firstValue(RETRY_AFTER).orElse("").toLongOrNull()?.let { return now().plusSeconds(it) }
        return now().plus(FALLBACK_WAIT)
    }

    private companion object {
        const val FLAG = "lanes-view"
        const val REQUEST_LABEL = "lanes:request"
        const val PAGE_SIZE = 100
        const val REMAINING = "x-ratelimit-remaining"
        const val RESET = "x-ratelimit-reset"
        const val RETRY_AFTER = "retry-after"
        val LIVE_WINDOW: Duration = Duration.ofDays(7)
        val FALLBACK_WAIT: Duration = Duration.ofMinutes(1)
    }
}
