package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

abstract class GitHubPortContract {
    protected abstract fun portHoldingIssueEleven(): GitHubPort

    @Test
    fun `reads open issue 11 with its label, no blocker and no sub-issue`() {
        val result = portHoldingIssueEleven().issue(11)

        assertThat(result)
            .isEqualTo(
                GitHubResult.Done(
                    IssueView(
                        number = 11,
                        state = IssueState.OPEN,
                        labels = listOf("ready-for-agent"),
                        assignees = emptyList(),
                        subIssueCount = 0,
                        openBlockers = emptyList(),
                    ),
                ),
            )
    }

    @Test
    fun `refuses to read an issue it does not hold with the code issue-not-found`() {
        val result = portHoldingIssueEleven().issue(99)

        assertThat((result as GitHubResult.Refused).code).isEqualTo("issue-not-found")
    }

    @Test
    fun `reads no parent for issue 11, which has none`() {
        val result = portHoldingIssueEleven().parent(11)

        assertThat(result).isEqualTo(GitHubResult.Done<Int?>(null))
    }

    @Test
    fun `accepts a comment on issue 11`() {
        val result = portHoldingIssueEleven().comment(11, "x")

        assertThat(result).isEqualTo(GitHubResult.Done(Unit))
    }

    @Test
    fun `refuses a comment on an issue it does not hold with the code issue-not-found`() {
        val result = portHoldingIssueEleven().comment(99, "x")

        assertThat((result as GitHubResult.Refused).code).isEqualTo("issue-not-found")
    }
}
