package dev.kore.lanes.github

class FakeGitHubPortPullRequestContractTest : GitHubPortPullRequestContract() {
    override fun portHoldingPullRequestThirtyAndThirtyOne(): GitHubPort =
        FakeGitHubPort().apply {
            hold(11, title = "Make the claim", labels = listOf("product-alpha"))
            hold(12, title = "Show the weights", labels = listOf("product-beta"))
            holdPullRequest(30, title = "Link the issues", linkedIssues = listOf(11, 12))
            holdPullRequest(31, title = "Write the docs", linkedIssues = emptyList())
        }
}
