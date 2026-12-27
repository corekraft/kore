package dev.kore.lanes.github

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.net.http.HttpClient
import tools.jackson.databind.JsonNode

class GitHubAdapter(
    baseUrl: String,
    private val repository: String,
    credential: String,
    private val flagSource: FlagSource,
    client: HttpClient = HttpClient.newHttpClient(),
) : GitHubPort {
    private val rest = GitHubRestClient(baseUrl, repository, credential, client)

    override fun issue(number: Int): GitHubResult<IssueView> {
        if (!isOn(CLAIMS_FLAG, flagSource)) return claimsOff()
        return try {
            val issue = rest.get("issues/$number") ?: return notHeld(number)
            val blockers = rest.required("issues/$number/dependencies/blocked_by?per_page=$PAGE_SIZE")
            if (blockers.size() >= PAGE_SIZE) return tooManyBlockers(number)
            GitHubResult.Done(issueView(number, issue, blockers))
        } catch (failure: GitHubRequestFailed) {
            unavailable(failure)
        }
    }

    override fun parent(number: Int): GitHubResult<Int?> {
        if (!isOn(CLAIMS_FLAG, flagSource)) return claimsOff()
        return try {
            rest.get("issues/$number") ?: return notHeld(number)
            val parent = rest.get("issues/$number/parent")
            GitHubResult.Done(parent?.path("number")?.asInt())
        } catch (failure: GitHubRequestFailed) {
            unavailable(failure)
        }
    }

    override fun setAssignee(number: Int, login: String): GitHubResult<Unit> = notEnabled("setAssignee")

    override fun clearAssignee(number: Int): GitHubResult<Unit> = notEnabled("clearAssignee")

    override fun comment(number: Int, text: String): GitHubResult<Unit> = notEnabled("comment")

    override fun closePullRequest(number: Int): GitHubResult<Unit> = notEnabled("closePullRequest")

    override fun openPullRequests(): GitHubResult<List<PullRequestView>> =
        GitHubResult.Refused(
            code = "not-enabled",
            message = "The GitHub adapter does not read pull requests yet, so openPullRequests answers not-enabled. Use the fake GitHub port in tests until a later ticket reads pull requests.",
        )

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

    private fun unavailable(failure: GitHubRequestFailed): GitHubResult.Refused =
        GitHubResult.Refused(code = "github-unavailable", message = failure.message.orEmpty())

    private fun notEnabled(write: String): Nothing = throw NotEnabledException(write)

    private companion object {
        const val CLAIMS_FLAG = "lanes-claims"
        const val PAGE_SIZE = 100
    }
}

class NotEnabledException(write: String) :
    RuntimeException(
        "The GitHub adapter does not write yet, so $write throws not-enabled. Read with issue or parent, and use the fake GitHub port in tests."
    ) {
    val code: String = "not-enabled"
}
