package dev.kore.lanes.github

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn

class FlagGatedGitHubPort(
    private val flags: FlagSource,
    private val selectPort: () -> GitHubPort,
) : GitHubPort {
    private val offPort = FakeGitHubPort()
    private var chosen: GitHubPort? = null

    override fun issue(number: Int): GitHubResult<IssueView> = current().issue(number)

    override fun parent(number: Int): GitHubResult<Int?> = current().parent(number)

    override fun setAssignee(number: Int, login: String): GitHubResult<Unit> = current().setAssignee(number, login)

    override fun clearAssignee(number: Int): GitHubResult<Unit> = current().clearAssignee(number)

    override fun comment(number: Int, text: String): GitHubResult<Unit> = current().comment(number, text)

    override fun closePullRequest(number: Int): GitHubResult<Unit> = current().closePullRequest(number)

    override fun openPullRequests(): GitHubResult<List<PullRequestView>> = current().openPullRequests()

    override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> = current().openLeaves(productSlug)

    @Synchronized
    private fun current(): GitHubPort {
        if (!isOn(CLAIMS_FLAG, flags)) return offPort
        return chosen ?: selectPort().also { chosen = it }
    }

    private companion object {
        const val CLAIMS_FLAG = "lanes-claims"
    }
}
