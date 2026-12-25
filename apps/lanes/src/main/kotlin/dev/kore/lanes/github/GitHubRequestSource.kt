package dev.kore.lanes.github

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.line.Placement
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.stationOf
import java.net.http.HttpClient
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

class GitHubRequestSource(
    private val baseUrl: String,
    private val repository: String,
    private val credential: String?,
    private val flags: FlagSource,
    private val log: (String) -> Unit,
    private val now: () -> Instant,
    private val client: HttpClient = HttpClient.newHttpClient(),
) : RequestSource {
    override fun read(): RequestRead {
        if (!isOn(FLAG, flags)) {
            return RequestRead.Refused(
                code = "not-enabled",
                message = "The request reader reads nothing while the flag $FLAG is off. Turn $FLAG on, then read again.",
            )
        }
        val readAt = now()
        val rest = GitHubRestClient(baseUrl, repository, credential, client)
        return try {
            val open = listing(rest, "state=open")
            val closed = listing(rest, "state=closed&since=${since(readAt)}")
            RequestRead.Done(placed(open + closed, readAt), readAt)
        } catch (failure: GitHubRequestFailed) {
            RequestRead.Refused(code = "github-unavailable", message = failure.message.orEmpty())
        } catch (incomplete: IncompleteIssue) {
            RequestRead.Refused(code = "issue-incomplete", message = incomplete.message.orEmpty())
        }
    }

    private fun listing(rest: GitHubRestClient, query: String): List<ListedIssue> {
        val items = mutableListOf<ListedIssue>()
        var page = 1
        do {
            val batch = rest.required("issues?labels=$REQUEST_LABEL&$query&per_page=$PAGE_SIZE&page=$page")
            batch.forEach { items.add(ListedIssue.from(it)) }
            page++
        } while (batch.size() == PAGE_SIZE)
        return items
    }

    private fun placed(issues: List<ListedIssue>, current: Instant): List<SourceRequest> {
        val requests = mutableListOf<SourceRequest>()
        for (issue in issues) {
            val record = issue.record
            if (issue.isPullRequest) {
                log(
                    "Skipped pull request \"${record.title}\" (${record.link}). " +
                        "A pull request is not on the line. Ask for an issue instead."
                )
                continue
            }
            if (issue.repository != repository) {
                log(
                    "Skipped issue \"${record.title}\" (${record.link}) belongs to " +
                        "${issue.repository ?: "no repository"}, not $repository. The reader takes only issues of $repository."
                )
                continue
            }
            when (val placement = stationOf(record, current)) {
                is Placement.Placed -> requests.add(placement.request)
                is Placement.Skipped -> log("Skipped issue ${placement.reason}")
            }
        }
        return requests
    }

    private fun since(readAt: Instant): Instant = readAt.minus(LIVE_WINDOW).truncatedTo(ChronoUnit.SECONDS)

    private companion object {
        const val FLAG = "lanes-view"
        const val REQUEST_LABEL = "lanes:request"
        const val PAGE_SIZE = 100
        val LIVE_WINDOW: Duration = Duration.ofDays(7)
    }
}
