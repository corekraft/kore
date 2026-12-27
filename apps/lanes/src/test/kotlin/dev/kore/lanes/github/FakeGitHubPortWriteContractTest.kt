package dev.kore.lanes.github

class FakeGitHubPortWriteContractTest : GitHubPortWriteContract() {
    override fun portHoldingIssueEleven(): GitHubPort =
        FakeGitHubPort().apply { hold(11, labels = listOf("ready-for-agent")) }
}
