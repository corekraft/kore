package dev.kore.lanes.github

class FakeGitHubPortOpenLeavesTest : GitHubPortOpenLeavesContract() {
    override fun portForListingOpenLeaves(): GitHubPort {
        val port = FakeGitHubPort()
        port.hold(21, state = IssueState.OPEN, labels = listOf("product-alpha", "shape:impl"), subIssueCount = 0)
        port.hold(22, state = IssueState.OPEN, labels = listOf("product-alpha"), subIssueCount = 0)
        port.hold(23, state = IssueState.OPEN, labels = listOf("product-alpha"), subIssueCount = 2)
        port.hold(24, state = IssueState.CLOSED, labels = listOf("product-alpha"), subIssueCount = 0)
        port.hold(25, state = IssueState.OPEN, labels = listOf("product-beta"), subIssueCount = 0)
        return port
    }
}
