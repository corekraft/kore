package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

abstract class GitHubPortPullRequestContract {
    protected abstract fun portHoldingPullRequestThirtyAndThirtyOne(): GitHubPort

    @Test
    fun `lists pull request 30 with issues 11 and 12, each with its title, link and labels`() {
        val result = portHoldingPullRequestThirtyAndThirtyOne().openPullRequests()

        assertThat((result as GitHubResult.Done).value.first { it.number == 30 })
            .isEqualTo(
                PullRequestView(
                    number = 30,
                    title = "Link the issues",
                    link = "https://github.com/corekraft/kore/pull/30",
                    issues =
                        listOf(
                            LinkedIssue(11, "Make the claim", "https://github.com/corekraft/kore/issues/11", listOf("product-alpha")),
                            LinkedIssue(12, "Show the weights", "https://github.com/corekraft/kore/issues/12", listOf("product-beta")),
                        ),
                ),
            )
    }

    @Test
    fun `lists a pull request that links no issue with an empty issues list`() {
        val result = portHoldingPullRequestThirtyAndThirtyOne().openPullRequests()

        assertThat((result as GitHubResult.Done).value.first { it.number == 31 }.issues).isEmpty()
    }
}
