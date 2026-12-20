package dev.kore.lanes.github

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class GitHubAdapter(
    private val baseUrl: String,
    private val repository: String,
    private val credential: String,
    private val flagSource: FlagSource,
    private val client: HttpClient = HttpClient.newHttpClient(),
) : GitHubPort {
    override fun issue(number: Int): GitHubResult<IssueView> {
        if (!isOn(CLAIMS_FLAG, flagSource)) return claimsOff()
        return try {
            val issue = read("issues/$number") ?: return notHeld(number)
            val blockers = required("issues/$number/dependencies/blocked_by?per_page=$PAGE_SIZE")
            if (blockers.size() >= PAGE_SIZE) return tooManyBlockers(number)
            GitHubResult.Done(issueView(number, issue, blockers))
        } catch (unavailable: GitHubUnavailable) {
            unavailable.refusal
        }
    }

    override fun parent(number: Int): GitHubResult<Int?> {
        if (!isOn(CLAIMS_FLAG, flagSource)) return claimsOff()
        return try {
            read("issues/$number") ?: return notHeld(number)
            val parent = read("issues/$number/parent")
            GitHubResult.Done(parent?.path("number")?.asInt())
        } catch (unavailable: GitHubUnavailable) {
            unavailable.refusal
        }
    }

    override fun setAssignee(number: Int, login: String): GitHubResult<Unit> = notEnabled("setAssignee")

    override fun clearAssignee(number: Int): GitHubResult<Unit> = notEnabled("clearAssignee")

    override fun comment(number: Int, text: String): GitHubResult<Unit> = notEnabled("comment")

    override fun closePullRequest(number: Int): GitHubResult<Unit> = notEnabled("closePullRequest")

    private fun read(path: String): JsonNode? {
        val response = send(path)
        return when (response.statusCode()) {
            404 -> null
            in 200..299 -> parse(path, response.body())
            else -> throw GitHubUnavailable(fullPath(path), response.statusCode())
        }
    }

    private fun send(path: String): HttpResponse<String> {
        val request =
            HttpRequest.newBuilder(URI.create(baseUrl + fullPath(path)))
                .header("Accept", "application/vnd.github+json")
                .header("Authorization", "Bearer $credential")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .GET()
                .build()
        return try {
            client.send(request, HttpResponse.BodyHandlers.ofString())
        } catch (failure: IOException) {
            throw GitHubUnavailable(fullPath(path), null)
        } catch (failure: InterruptedException) {
            Thread.currentThread().interrupt()
            throw GitHubUnavailable(fullPath(path), null)
        }
    }

    private fun parse(path: String, body: String): JsonNode =
        try {
            MAPPER.readTree(body)
        } catch (failure: JacksonException) {
            throw GitHubUnavailable(fullPath(path), null)
        }

    private fun fullPath(path: String): String = "/repos/$repository/$path"

    private fun required(path: String): JsonNode = read(path) ?: throw GitHubUnavailable(fullPath(path), 404)

    private fun tooManyBlockers(number: Int): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "too-many-blockers",
            message = "Issue $number has $PAGE_SIZE blockers, the most one page holds, so the list may be cut short. Count the open blockers on GitHub before you trust the list.",
        )

    private fun issueView(number: Int, issue: JsonNode, blockers: JsonNode): IssueView =
        IssueView(
            number = number,
            state = if (issue.path("state").asText() == "closed") IssueState.CLOSED else IssueState.OPEN,
            labels = fieldsOf(issue, "labels", "name"),
            assignees = fieldsOf(issue, "assignees", "login"),
            subIssueCount = issue.path("sub_issues_summary").path("total").asInt(0),
            openBlockers =
                blockers.filter { it.path("state").asText() == "open" }.map { it.path("number").asInt() },
        )

    private fun fieldsOf(issue: JsonNode, arrayName: String, field: String): List<String> {
        val values = mutableListOf<String>()
        for (item in issue.path(arrayName)) {
            values += item.path(field).asText()
        }
        return values
    }

    private fun notHeld(number: Int): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "issue-not-found",
            message = "Issue $number is not on $repository. Check the number, and check that the credential can read $repository.",
        )

    private fun claimsOff(): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "not-enabled",
            message = "The GitHub adapter reads nothing while the flag $CLAIMS_FLAG is off. Turn $CLAIMS_FLAG on, then read again.",
        )

    private fun notEnabled(write: String): Nothing = throw NotEnabledException(write)

    private class GitHubUnavailable(private val path: String, private val status: Int?) : RuntimeException() {
        val refusal: GitHubResult.Refused
            get() =
                GitHubResult.Refused(
                    code = "github-unavailable",
                    message =
                        if (status == null) {
                            "GitHub did not answer GET $path. Check that the base address is reachable, then read again."
                        } else {
                            "GitHub answered status $status to GET $path. Read again later. A 401 or 403 means the credential lacks read access."
                        },
                )
    }

    private companion object {
        const val CLAIMS_FLAG = "lanes-claims"
        const val PAGE_SIZE = 100
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}

class NotEnabledException(write: String) :
    RuntimeException(
        "The GitHub adapter does not write yet, so $write throws not-enabled. Read with issue or parent, and use the fake GitHub port in tests."
    ) {
    val code: String = "not-enabled"
}
