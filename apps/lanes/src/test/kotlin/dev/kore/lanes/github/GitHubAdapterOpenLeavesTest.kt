package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class GitHubAdapterOpenLeavesTest : GitHubPortOpenLeavesContract() {
    private lateinit var stub: GitHubTestServer

    @BeforeEach
    fun startStub() {
        stub = GitHubStubForOpenLeaves()
    }

    @AfterEach
    fun stopStub() {
        stub.close()
    }

    override fun portForListingOpenLeaves(): GitHubPort =
        GitHubAdapter(
            baseUrl = stub.baseUrl,
            repository = "corekraft/kore",
            credential = FakeCredential.value,
            flagSource = { flagName -> flagName == "lanes-claims" },
        )

    @Test
    fun `excludes open issues that have sub-issues when listing leaves`() {
        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat(result).isEqualTo(GitHubResult.Done(listOf(OpenLeaf(21, listOf("product-alpha", "shape:impl")), OpenLeaf(22, listOf("product-alpha")))))
    }

    @Test
    fun `excludes closed issues when listing leaves`() {
        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat(result).isEqualTo(GitHubResult.Done(listOf(OpenLeaf(21, listOf("product-alpha", "shape:impl")), OpenLeaf(22, listOf("product-alpha")))))
        assertThat((result as GitHubResult.Done).value.map { it.number }).doesNotContain(20, 24)
    }

    @Test
    fun `refuses with github-unavailable when a page is missing`() {
        val result = portForListingOpenLeaves().openLeaves("missing")

        assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
    }

    @Test
    fun `refuses with github-unavailable when sub_issues_summary is missing`() {
        stub.close()
        stub = GitHubStubForOpenLeavesWithMissingSubIssuesSummary()

        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        assertThat(result.message).contains("absent sub_issues_summary")
    }

    @Test
    fun `refuses with github-unavailable when total is missing`() {
        stub.close()
        stub = GitHubStubForOpenLeavesWithMissingTotal()

        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        assertThat(result.message).contains("absent total")
    }

    @Test
    fun `refuses with github-unavailable when total is not integral`() {
        stub.close()
        stub = GitHubStubForOpenLeavesWithNonIntegralTotal()

        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        assertThat(result.message).contains("total not integral")
    }
}
