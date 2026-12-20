package dev.kore.lanes.github

class FakeGitHubPort : GitHubPort {
    private class Held(var view: IssueView, val parent: Int?)

    private val held = mutableMapOf<Int, Held>()
    private val recorded = mutableListOf<GitHubCall>()

    val calls: List<GitHubCall>
        get() = recorded.toList()

    fun hold(
        number: Int,
        state: IssueState = IssueState.OPEN,
        labels: List<String> = emptyList(),
        assignees: List<String> = emptyList(),
        subIssueCount: Int = 0,
        openBlockers: List<Int> = emptyList(),
        parent: Int? = null,
    ) {
        held[number] = Held(IssueView(number, state, labels, assignees, subIssueCount, openBlockers), parent)
    }

    override fun issue(number: Int): GitHubResult<IssueView> =
        held[number]?.let { GitHubResult.Done(it.view) } ?: notHeld(number)

    override fun parent(number: Int): GitHubResult<Int?> =
        held[number]?.let { GitHubResult.Done(it.parent) } ?: notHeld(number)

    override fun setAssignee(number: Int, login: String): GitHubResult<Unit> =
        write(number) { entry ->
            entry.view = entry.view.copy(assignees = listOf(login))
            recorded += GitHubCall.SetAssignee(number, login)
        }

    override fun clearAssignee(number: Int): GitHubResult<Unit> =
        write(number) { entry ->
            entry.view = entry.view.copy(assignees = emptyList())
            recorded += GitHubCall.ClearAssignee(number)
        }

    override fun comment(number: Int, text: String): GitHubResult<Unit> =
        write(number) { recorded += GitHubCall.Comment(number, text) }

    override fun closePullRequest(number: Int): GitHubResult<Unit> =
        write(number) { recorded += GitHubCall.ClosePullRequest(number) }

    private inline fun write(number: Int, change: (Held) -> Unit): GitHubResult<Unit> {
        val entry = held[number] ?: return notHeld(number)
        change(entry)
        return GitHubResult.Done(Unit)
    }

    private fun notHeld(number: Int): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "issue-not-found",
            message = "Issue $number is not held by the fake. Call hold($number) in the test before this call.",
        )
}

sealed interface GitHubCall {
    data class SetAssignee(val number: Int, val login: String) : GitHubCall

    data class ClearAssignee(val number: Int) : GitHubCall

    data class Comment(val number: Int, val text: String) : GitHubCall

    data class ClosePullRequest(val number: Int) : GitHubCall
}
