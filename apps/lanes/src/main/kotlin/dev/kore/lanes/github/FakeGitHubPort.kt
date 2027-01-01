package dev.kore.lanes.github

class FakeGitHubPort : GitHubPort {
    private class Held(var view: IssueView, val parent: Int?, val title: String)

    private class HeldPullRequest(val number: Int, val title: String, val linkedIssues: List<Int>)

    private val held = mutableMapOf<Int, Held>()
    private val heldPullRequests = mutableListOf<HeldPullRequest>()
    private val recorded = mutableListOf<GitHubCall>()
    private var refuseOpenPullRequests = false
    private var refuseIssueCode: String? = null
    private var refuseOpenLeavesCode: String? = null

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
        title: String = "Issue $number",
    ) {
        held[number] = Held(IssueView(number, state, labels, assignees, subIssueCount, openBlockers), parent, title)
    }

    fun holdPullRequest(number: Int, title: String, linkedIssues: List<Int>) {
        heldPullRequests += HeldPullRequest(number, title, linkedIssues)
    }

    fun refuseOpenPullRequests() {
        refuseOpenPullRequests = true
    }

    fun refuseIssue(code: String) {
        refuseIssueCode = code
    }

    fun refuseOpenLeaves(code: String) {
        refuseOpenLeavesCode = code
    }

    fun reset() {
        held.clear()
        refuseIssueCode = null
        refuseOpenLeavesCode = null
    }

    override fun openPullRequests(): GitHubResult<List<PullRequestView>> {
        if (refuseOpenPullRequests) {
            return GitHubResult.Refused(
                code = "pull-requests-refused",
                message = "The test called refuseOpenPullRequests. Remove that call to read the pull requests.",
            )
        }
        return GitHubResult.Done(
            heldPullRequests.map { pullRequest ->
                PullRequestView(
                    number = pullRequest.number,
                    title = pullRequest.title,
                    link = "https://github.com/corekraft/kore/pull/${pullRequest.number}",
                    issues = pullRequest.linkedIssues.mapNotNull { linkedIssue(it) },
                )
            },
        )
    }

    private fun linkedIssue(number: Int): LinkedIssue? =
        held[number]?.let { LinkedIssue(number, it.title, "https://github.com/corekraft/kore/issues/$number", it.view.labels) }

    override fun issue(number: Int): GitHubResult<IssueView> {
        refuseIssueCode?.let { code ->
            return GitHubResult.Refused(
                code = code,
                message = "The test called refuseIssue($code). Remove that call to read the issue.",
            )
        }
        return held[number]?.let { entry ->
            val filteredBlockers = entry.view.openBlockers.filter { blocker ->
                held[blocker]?.view?.state != IssueState.CLOSED
            }
            GitHubResult.Done(entry.view.copy(openBlockers = filteredBlockers))
        } ?: notHeld(number)
    }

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

    override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> {
        refuseOpenLeavesCode?.let { code ->
            return GitHubResult.Refused(
                code = code,
                message = "The test called refuseOpenLeaves($code). Remove that call to read the open leaves.",
            )
        }
        val productLabel = "product-$productSlug"
        val leaves = held.values
            .filter { it.view.state == IssueState.OPEN }
            .filter { productLabel in it.view.labels }
            .filter { it.view.subIssueCount == 0 }
            .map { OpenLeaf(it.view.number, it.view.labels) }
            .sortedBy { it.number }
        return GitHubResult.Done(leaves)
    }

    private inline fun write(number: Int, change: (Held) -> Unit): GitHubResult<Unit> {
        val entry = held[number] ?: return notHeld(number)
        change(entry)
        return GitHubResult.Done(Unit)
    }

    private fun notHeld(number: Int): GitHubResult.Refused =
        GitHubResult.Refused(
            code = "issue-not-found",
            message = "Issue $number is not held by the fake. Call hold($number) in the test before this call.",
            leaf = number,
        )
}

sealed interface GitHubCall {
    data class SetAssignee(val number: Int, val login: String) : GitHubCall

    data class ClearAssignee(val number: Int) : GitHubCall

    data class Comment(val number: Int, val text: String) : GitHubCall

    data class ClosePullRequest(val number: Int) : GitHubCall
}
