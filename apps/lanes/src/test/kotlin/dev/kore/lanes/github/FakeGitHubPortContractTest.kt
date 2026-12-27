package dev.kore.lanes.github

class FakeGitHubPortContractTest : GitHubPortContract() {
    override fun portHoldingIssueEleven(): GitHubPort =
        FakeGitHubPort().apply { hold(11, labels = listOf("ready-for-agent")) }
}
