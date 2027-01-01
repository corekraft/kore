package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LinkedPullRequestsTest {
    private val prLink = "https://github.com/corekraft/kore/pull/30"
    private val alphaIssue = LinkedIssue(11, "Make the claim", "https://github.com/corekraft/kore/issues/11", listOf("product-alpha"))
    private val betaIssue = LinkedIssue(12, "Show the weights", "https://github.com/corekraft/kore/issues/12", listOf("product-beta"))

    private fun pullRequest(title: String = "Link the issues", issues: List<LinkedIssue>) =
        PullRequestView(30, title, prLink, issues)

    @Test
    fun `keeps only the issue with the product label, and the pull request that keeps one`() {
        val answer = LinkedPullRequests("alpha").answer(listOf(pullRequest(issues = listOf(alphaIssue, betaIssue))))

        assertThat(answer)
            .containsExactly(
                LinkedPullRequestAnswer(
                    30,
                    "Link the issues",
                    prLink,
                    listOf(LinkedIssueAnswer(11, "Make the claim", "https://github.com/corekraft/kore/issues/11")),
                ),
            )
    }

    @Test
    fun `keeps an unreadable pull request marked even when it lists no issue with the product label`() {
        val unreadable = PullRequestView(30, "Link the issues", prLink, emptyList(), unreadable = true)

        val answer = LinkedPullRequests("alpha").answer(listOf(unreadable))

        assertThat(answer.single().unreadable).isTrue()
        assertThat(answer.single().issues).isEmpty()
    }

    @Test
    fun `drops a pull request that links no issue with the product label`() {
        val answer = LinkedPullRequests("gamma").answer(listOf(pullRequest(issues = listOf(alphaIssue, betaIssue))))

        assertThat(answer).isEmpty()
    }

    @Test
    fun `keeps every pull request and every issue when no product is named`() {
        val answer = LinkedPullRequests(null).answer(listOf(pullRequest(issues = listOf(alphaIssue, betaIssue))))

        assertThat(answer.single().issues.map { it.number }).containsExactly(11, 12)
    }

    @Test
    fun `cuts a title of 100 characters to 80 characters`() {
        val title = "Link the issues of the claim. ".repeat(4).take(100)

        val answer = LinkedPullRequests(null).answer(listOf(pullRequest(title = title, issues = listOf(alphaIssue))))

        assertThat(answer.single().title).isEqualTo(title.take(80)).hasSize(80)
    }

    @Test
    fun `replaces a title that the redaction check refuses with refused text`() {
        val joinedToken = listOf("ghp_", "TESTONLY0123456789abcdef").joinToString("")

        val answer = LinkedPullRequests(null).answer(listOf(pullRequest(title = joinedToken, issues = listOf(alphaIssue))))

        assertThat(answer.single().title).isEqualTo("[refused text]")
    }

    @Test
    fun `replaces the title of a linked issue that the redaction check refuses with refused text`() {
        val joinedToken = listOf("ghp_", "TESTONLY0123456789abcdef").joinToString("")
        val issue = LinkedIssue(11, joinedToken, "https://github.com/corekraft/kore/issues/11", listOf("product-alpha"))

        val answer = LinkedPullRequests(null).answer(listOf(pullRequest(issues = listOf(issue))))

        assertThat(answer.single().issues.single().title).isEqualTo("[refused text]")
    }

    @Test
    fun `cuts the title of a linked issue of 100 characters to 80 characters`() {
        val title = "Make the claim of the issue. ".repeat(4).take(100)
        val issue = LinkedIssue(11, title, "https://github.com/corekraft/kore/issues/11", listOf("product-alpha"))

        val answer = LinkedPullRequests(null).answer(listOf(pullRequest(issues = listOf(issue))))

        assertThat(answer.single().issues.single().title).isEqualTo(title.take(80)).hasSize(80)
    }
}
