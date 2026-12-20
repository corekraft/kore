package dev.kore.lanes.github

interface GitHubPort {
    fun issue(number: Int): GitHubResult<IssueView>

    fun parent(number: Int): GitHubResult<Int?>

    fun setAssignee(number: Int, login: String): GitHubResult<Unit>

    fun clearAssignee(number: Int): GitHubResult<Unit>

    fun comment(number: Int, text: String): GitHubResult<Unit>

    fun closePullRequest(number: Int): GitHubResult<Unit>
}

enum class IssueState { OPEN, CLOSED }

data class IssueView(
    val number: Int,
    val state: IssueState,
    val labels: List<String>,
    val assignees: List<String>,
    val subIssueCount: Int,
    val openBlockers: List<Int>,
)

sealed interface GitHubResult<out T> {
    data class Done<out T>(val value: T) : GitHubResult<T>

    data class Refused(val code: String, val message: String) : GitHubResult<Nothing>
}
