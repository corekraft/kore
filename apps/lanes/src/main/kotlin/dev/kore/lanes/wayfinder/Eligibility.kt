package dev.kore.lanes.wayfinder

import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.IssueState

fun eligibility(leaf: Int, port: GitHubPort): String {
    val issueResult = port.issue(leaf)
    if (issueResult is GitHubResult.Refused) {
        return "error"
    }

    val issue = (issueResult as GitHubResult.Done).value

    if (issue.state == IssueState.CLOSED) {
        return "issue-closed"
    }

    if (issue.subIssueCount > 0) {
        return "has-sub-issues"
    }

    val hasOpenBlocker = issue.openBlockers.any { blockerNumber ->
        val blockerResult = port.issue(blockerNumber)
        if (blockerResult is GitHubResult.Refused) {
            false
        } else {
            val blocker = (blockerResult as GitHubResult.Done).value
            blocker.state == IssueState.OPEN
        }
    }

    if (hasOpenBlocker) {
        return "has-open-blocker"
    }

    if (!issue.labels.contains("ready-for-agent")) {
        return "not-ready-for-agent"
    }

    val pullRequestsResult = port.openPullRequests()
    if (pullRequestsResult is GitHubResult.Done) {
        val pullRequests = pullRequestsResult.value
        val hasOpenPullRequest = pullRequests.any { pr ->
            pr.issues.any { linkedIssue -> linkedIssue.number == leaf }
        }

        if (hasOpenPullRequest) {
            return "pull-request-open"
        }
    }

    return "eligible"
}
