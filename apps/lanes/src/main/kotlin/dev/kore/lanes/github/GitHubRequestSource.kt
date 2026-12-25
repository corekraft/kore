package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.credentials.CredentialUnreadable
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
    private val pause: (Duration) -> Unit,
    private val client: HttpClient = HttpClient.newHttpClient(),
) : RequestSource {
    private var blockedUntil: Instant? = null
    private var lastCallAt: Instant? = null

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
        val credential =
            try {
                credentials.read(GitHubPortSelector.REFERENCE)
            } catch (failure: CredentialUnreadable) {
                return RequestRead.Refused(code = "credential-unreadable", message = failure.message.orEmpty())
            }
        if (credential == null && credentialConfigured) {
            return RequestRead.Refused(
                code = "credential-unreadable",
                message = "The credential ${GitHubPortSelector.REFERENCE} is configured, but it holds no value. Set its value, then read again. The reader makes no call without it.",
            )
        }
        val rest = GitHubRestClient(baseUrl, repository, credential, client)
        val budget = PageBudget(PAGE_LIMIT)
        return try {
            val open = listing(rest, credential, "state=open", budget)
            val closed = listing(rest, credential, "state=closed&since=${since()}", budget)
            RequestRead.Done(placed(open + closed))
        } catch (failure: GitHubRequestFailed) {
            refusalOf(failure, credentialed = credential != null)
        } catch (limit: PageLimitReached) {
            RequestRead.Refused(code = "page-limit", message = limit.message.orEmpty())
        }
    }

    private fun listing(
        rest: GitHubRestClient,
        credential: String?,
        query: String,
        budget: PageBudget,
    ): List<ListedIssue> {
        val items = mutableListOf<ListedIssue>()
        var page = 1
        do {
            budget.takePage()
            pace(credentialed = credential != null)
            val batch = rest.required("issues?labels=$REQUEST_LABEL&$query&per_page=$PAGE_SIZE&page=$page")
            batch.forEach { items.add(ListedIssue.from(it)) }
            page++
        } while (batch.size() == PAGE_SIZE)
        return items
    }

    private fun pace(credentialed: Boolean) {
        if (credentialed) return
        lastCallAt?.let { last ->
            val wait = Duration.between(now(), last.plus(UNAUTHENTICATED_GAP))
            if (wait > Duration.ZERO) pause(wait)
        }
        lastCallAt = now()
    }

    private fun placed(issues: List<ListedIssue>): List<SourceRequest> {
        val current = now()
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

    private fun refusalOf(failure: GitHubRequestFailed, credentialed: Boolean): RequestRead.Refused {
        if (isRateLimited(failure)) {
            val until = resetAt(failure.headers)
            blockedUntil = until
            return RequestRead.Refused(
                code = "rate-limited",
                message = "GitHub asked the reader to wait until $until, so it makes no call before then. Read again after that time.",
            )
        }
        if (credentialed && (failure.status == 401 || failure.status == 403)) {
            return RequestRead.Refused(
                code = "credential-refused",
                message = "GitHub refused the credential ${GitHubPortSelector.REFERENCE} with status ${failure.status}. " +
                    "The credential is refused or expired. Set a credential that can read $repository, then read again. " +
                    "The reader makes no call without it.",
            )
        }
        return RequestRead.Refused(code = "github-unavailable", message = failure.message.orEmpty())
    }

    private fun isRateLimited(failure: GitHubRequestFailed): Boolean {
        if (failure.status == 429) return true
        val remaining = failure.headers?.firstValue(REMAINING)?.orElse("") ?: return false
        return failure.status == 403 && remaining == "0"
    }

    private fun since(): Instant = now().minus(LIVE_WINDOW).truncatedTo(ChronoUnit.SECONDS)

    private fun resetAt(headers: HttpHeaders?): Instant {
        headers?.firstValue(RESET)?.orElse("")?.toLongOrNull()?.let { return Instant.ofEpochSecond(it) }
        headers?.firstValue(RETRY_AFTER)?.orElse("")?.toLongOrNull()?.let { return now().plusSeconds(it) }
        return now().plus(FALLBACK_WAIT)
    }

    private companion object {
        const val FLAG = "lanes-view"
        const val REQUEST_LABEL = "lanes:request"
        const val PAGE_SIZE = 100
        const val PAGE_LIMIT = 50
        const val REMAINING = "x-ratelimit-remaining"
        const val RESET = "x-ratelimit-reset"
        const val RETRY_AFTER = "retry-after"
        val LIVE_WINDOW: Duration = Duration.ofDays(7)
        val FALLBACK_WAIT: Duration = Duration.ofMinutes(1)
        val UNAUTHENTICATED_GAP: Duration = Duration.ofMinutes(1)
    }
}

private class PageBudget(private val limit: Int) {
    private var fetched = 0

    fun takePage() {
        if (fetched >= limit) {
            throw PageLimitReached(limit)
        }
        fetched++
    }
}

private class PageLimitReached(limit: Int) :
    RuntimeException(
        "The read needs more than $limit pages of issues, so it returns no list rather than a short one. " +
            "Raise the page limit in the reader, then read again."
    )
