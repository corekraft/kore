package dev.kore.lanes.wayfinder

import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState

fun eligibility(leaf: Int, port: GitHubPort): GitHubResult<String> {
    val issueResult = port.issue(leaf)
    if (issueResult is GitHubResult.Refused) {
        return issueResult
    }

    val issue = (issueResult as GitHubResult.Done).value

    if (issue.state == IssueState.CLOSED) {
        return GitHubResult.Done("issue-closed")
    }

    if (issue.subIssueCount > 0) {
        return GitHubResult.Done("has-sub-issues")
    }

    if (issue.openBlockers.isNotEmpty()) {
        return GitHubResult.Done("has-open-blocker")
    }

    if (!issue.labels.contains("ready-for-agent")) {
        return GitHubResult.Done("not-ready-for-agent")
    }

    val pullRequestsResult = port.openPullRequests()
    if (pullRequestsResult is GitHubResult.Refused) {
        return pullRequestsResult
    }
    val pullRequests = (pullRequestsResult as GitHubResult.Done).value
    val hasOpenPullRequest = pullRequests.any { pr ->
        pr.issues.any { linkedIssue -> linkedIssue.number == leaf }
    }

    if (hasOpenPullRequest) {
        return GitHubResult.Done("pull-request-open")
    }

    return GitHubResult.Done("eligible")
}
