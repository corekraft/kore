package dev.kore.lanes.github

class CredentialAbsentGitHubPort(
    private val reference: String,
    private val variable: String,
    private val anonymous: GitHubPort,
) : GitHubPort {
    override fun issue(number: Int): GitHubResult<IssueView> = refused()

    override fun parent(number: Int): GitHubResult<Int?> = refused()

    override fun setAssignee(number: Int, login: String): GitHubResult<Unit> = refused()

    override fun clearAssignee(number: Int): GitHubResult<Unit> = refused()

    override fun comment(number: Int, text: String): GitHubResult<Unit> = refused()

    override fun closePullRequest(number: Int): GitHubResult<Unit> = refused()

    override fun openPullRequests(): GitHubResult<List<PullRequestView>> = refused()

    override fun openLeaves(productSlug: String): GitHubResult<List<OpenLeaf>> = anonymous.openLeaves(productSlug)

    private fun <T> refused(): GitHubResult<T> =
        GitHubResult.Refused(
            code = "credential-absent",
            message = "The GitHub credential $reference is absent, so Lanes refuses this GitHub call. Set $variable or lanes.github.credential-file, then restart the service.",
        )
}
