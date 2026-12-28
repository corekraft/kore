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

        assertThat(result).isEqualTo(GitHubResult.Done(listOf(21, 22)))
    }

    @Test
    fun `excludes closed issues when listing leaves`() {
        val result = portForListingOpenLeaves().openLeaves("alpha")

        assertThat(result).isEqualTo(GitHubResult.Done(listOf(21, 22)))
    }

    @Test
    fun `refuses with github-unavailable when a page is missing`() {
        val result = portForListingOpenLeaves().openLeaves("missing")

        assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
    }
}
