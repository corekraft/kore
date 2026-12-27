package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.credentials.CredentialUnreadable
import dev.kore.lanes.credentials.chartVariableName
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.line.Placement
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.stationOf
import java.net.http.HttpClient
import java.net.http.HttpHeaders
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit

class GitHubRequestSource(
    private val baseUrl: String,
    private val repository: String,
    private val credentials: CredentialSource,
    private val credentialConfigured: Boolean,
    private val flags: FlagSource,
    private val log: (String) -> Unit,
    private val now: () -> Instant,
    private val client: HttpClient = HttpClient.newHttpClient(),
) : RequestSource {
    @Volatile
    private var rateLimitResetTime: Instant? = null

    override fun read(): RequestRead {
        if (!isOn(FLAG, flags)) {
            return RequestRead.Refused(
                code = "not-enabled",
                message = "The request reader reads nothing while the flag $FLAG is off. Turn $FLAG on, then read again.",
            )
        }
        if (rateLimitResetTime != null && now() < rateLimitResetTime) {
            return RequestRead.Refused(
                code = "rate-limited",
                message = "GitHub's rate limit is spent. Wait until GitHub resets the limit, then read again.",
            )
        }
        val readAt = now()
        val credential =
            try {
                credentialForRead()
            } catch (unavailable: CredentialUnavailable) {
                return RequestRead.Refused(code = "credential-unreadable", message = unavailable.message.orEmpty())
            }
        return try {
            val rest = GitHubRestClient(baseUrl, repository, credential, client)
            val pages = PageBudget(PAGE_LIMIT)
            val open = listing(rest, pages, "state=open")
            val closed = listing(rest, pages, "state=closed&since=${since(readAt)}")
            val deduplicated = deduplicateIssues(open, closed)
            RequestRead.Done(placed(deduplicated, readAt), readAt)
        } catch (failure: GitHubRequestFailed) {
            refusalFor(failure, credential)
        } catch (exhausted: PageLimitReached) {
            RequestRead.Refused(code = "page-limit", message = exhausted.message.orEmpty())
        } catch (incomplete: IncompleteIssue) {
            RequestRead.Refused(code = "issue-incomplete", message = incomplete.message.orEmpty())
        }
    }

    private fun credentialForRead(): String? {
        if (!credentialConfigured) return null
        val reference = GitHubPortSelector.REFERENCE
        val value =
            try {
                credentials.read(reference)
            } catch (unreadable: CredentialUnreadable) {
                throw CredentialUnavailable(unreadable.message.orEmpty())
            }
        return value
            ?: throw CredentialUnavailable(
                "The GitHub credential $reference is configured but gives no value. Set ${chartVariableName(reference)} " +
                    "or lanes.github.credential-file to a file with a value, then read again."
            )
    }

    private fun listing(rest: GitHubRestClient, pages: PageBudget, query: String): List<ListedIssue> {
        val items = mutableListOf<ListedIssue>()
        var page = 1
        do {
            pages.spend()
            val batch = rest.required("issues?labels=$REQUEST_LABEL&$query&per_page=$PAGE_SIZE&page=$page")
            batch.forEach { items.add(ListedIssue.from(it)) }
            page++
        } while (batch.size() == PAGE_SIZE)
        return items
    }

    private fun refusalFor(failure: GitHubRequestFailed, credential: String?): RequestRead.Refused {
        val status = failure.status
        val remaining = failure.headers?.firstValue(RATE_LIMIT_REMAINING)?.orElse(null)
        val retryAfter = failure.headers?.firstValue(RETRY_AFTER)?.orElse(null)
        return when {
            retryAfter != null && (status == 403 || status == 429) -> {
                val seconds = retryAfter.toLongOrNull() ?: 60L
                rateLimitResetTime = now().plusSeconds(seconds)
                RequestRead.Refused(
                    code = "rate-limited",
                    message = "GitHub's rate limit is spent. Wait until GitHub resets the limit, then read again.",
                )
            }
            remaining == "0" && (status == 403 || status == 429) -> {
                val reset = failure.headers?.firstValue(RATE_LIMIT_RESET)?.orElse(null)?.toLongOrNull()
                rateLimitResetTime = if (reset != null) {
                    Instant.ofEpochSecond(reset)
                } else {
                    now().plusSeconds(60)
                }
                RequestRead.Refused(
                    code = "rate-limited",
                    message = "GitHub's rate limit is spent. Wait until GitHub resets the limit, then read again.",
                )
            }
            status == 429 -> {
                rateLimitResetTime = now().plusSeconds(60)
                RequestRead.Refused(
                    code = "rate-limited",
                    message = "GitHub's rate limit is spent. Wait until GitHub resets the limit, then read again.",
                )
            }
            status == 403 && failure.body != null && failure.body.contains("rate limit", ignoreCase = true) -> {
                rateLimitResetTime = now().plusSeconds(60)
                RequestRead.Refused(
                    code = "rate-limited",
                    message = "GitHub's rate limit is spent. Wait until GitHub resets the limit, then read again.",
                )
            }
            credential != null && (status == 401 || status == 403) ->
                RequestRead.Refused(
                    code = "credential-refused",
                    message = "GitHub refused the credential with status $status. " +
                        "The read stops and does not retry without the credential. Replace the credential, then read again.",
                )
            else -> RequestRead.Refused(code = "github-unavailable", message = failure.message.orEmpty())
        }
    }

    private fun deduplicateIssues(open: List<ListedIssue>, closed: List<ListedIssue>): List<ListedIssue> {
        val closedByNumber = closed.associateBy { it.record.number }
        val result = mutableListOf<ListedIssue>()
        for (issue in open) {
            if (issue.record.number !in closedByNumber) {
                result.add(issue)
            }
        }
        result.addAll(closed)
        return result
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

    private class CredentialUnavailable(message: String) : RuntimeException(message)

    private class PageLimitReached(limit: Int) :
        RuntimeException(
            "The read needs more than $limit pages of GitHub issues, so it refuses with no list. " +
                "Close older request issues or narrow the read, then read again."
        )

    private class PageBudget(private val limit: Int) {
        private var spent = 0

        fun spend() {
            if (spent == limit) throw PageLimitReached(limit)
            spent++
        }
    }

    private companion object {
        const val FLAG = "lanes-view"
        const val REQUEST_LABEL = "lanes:request"
        const val PAGE_SIZE = 100
        const val PAGE_LIMIT = 50
        const val RATE_LIMIT_REMAINING = "x-ratelimit-remaining"
        const val RATE_LIMIT_RESET = "x-ratelimit-reset"
        const val RETRY_AFTER = "retry-after"
        val LIVE_WINDOW: Duration = Duration.ofDays(7)
    }
}
