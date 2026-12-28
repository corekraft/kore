package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

abstract class GitHubPortOpenLeavesContract {
    protected abstract fun portForListingOpenLeaves(): GitHubPort

    @Test
    fun `lists open leaves of product`() {
        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat(result).isEqualTo(GitHubResult.Done(listOf(21, 22)))
    }

    @Test
    fun `excludes open issues that have sub-issues when listing leaves`() {
        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat(result)
            .isEqualTo(GitHubResult.Done(listOf(21, 22)))
    }

    @Test
    fun `excludes closed issues when listing leaves`() {
        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat(result).isEqualTo(GitHubResult.Done(listOf(21, 22)))
    }

    @Test
    fun `refuses when a page is missing`() {
        val result = portForListingOpenLeaves().openLeaves("missing")

        assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
    }
}
