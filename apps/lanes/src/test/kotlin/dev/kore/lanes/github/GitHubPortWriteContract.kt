package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

abstract class GitHubPortWriteContract {
    protected abstract fun portHoldingIssueEleven(): GitHubPort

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
