package dev.kore.lanes.github

import dev.kore.lanes.redaction.refusal

data class LinkedIssueAnswer(val number: Int, val title: String, val link: String)

data class LinkedPullRequestAnswer(
    val number: Int,
    val title: String,
    val link: String,
    val issues: List<LinkedIssueAnswer>,
    val unreadable: Boolean = false,
)

class LinkedPullRequests(private val product: String?) {
    fun answer(pullRequests: List<PullRequestView>): List<LinkedPullRequestAnswer> =
        pullRequests.mapNotNull { pullRequest ->
            val issues =
                pullRequest.issues
                    .filter { isForProduct(it) }
                    .map { LinkedIssueAnswer(it.number, shown(it.title), it.link) }
            if (product != null && issues.isEmpty() && !pullRequest.unreadable) {
                null
            } else {
                LinkedPullRequestAnswer(pullRequest.number, shown(pullRequest.title), pullRequest.link, issues, pullRequest.unreadable)
            }
        }

    private fun isForProduct(issue: LinkedIssue): Boolean = product == null || "product-$product" in issue.labels

    private fun shown(title: String): String = if (refusal(title) != null) REFUSED_TEXT else title.take(MAX_TITLE)

    private companion object {
        const val MAX_TITLE = 80
        const val REFUSED_TEXT = "[refused text]"
    }
}
