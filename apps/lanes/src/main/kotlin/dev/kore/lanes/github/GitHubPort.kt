package dev.kore.lanes.github

interface GitHubPort {
    fun issue(number: Int): GitHubResult<IssueView>

    fun parent(number: Int): GitHubResult<Int?>

    fun setAssignee(number: Int, login: String): GitHubResult<Unit>

    fun clearAssignee(number: Int): GitHubResult<Unit>

    fun comment(number: Int, text: String): GitHubResult<Unit>

    fun closePullRequest(number: Int): GitHubResult<Unit>

    fun openPullRequests(): GitHubResult<List<PullRequestView>>

    fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>>
}

data class OpenLeaf(val number: Int, val labels: List<String>)

data class PullRequestView(val number: Int, val title: String, val link: String, val issues: List<LinkedIssue>, val unreadable: Boolean = false)

data class LinkedIssue(val number: Int, val title: String, val link: String, val labels: List<String>)

enum class IssueState { OPEN, CLOSED }

data class IssueView(
    val number: Int,
    val state: IssueState,
    val labels: List<String>,
    val assignees: List<String>,
    val subIssueCount: Int,
    val openBlockers: List<Int>,
    val title: String = "",
    val text: String = "",
    val authorLogin: String? = null,
    val authorType: String? = null,
)

sealed interface GitHubResult<out T> {
    data class Done<out T>(val value: T) : GitHubResult<T>

    data class Refused(val code: String, val message: String, val leaf: Int? = null) : GitHubResult<Nothing>
}
