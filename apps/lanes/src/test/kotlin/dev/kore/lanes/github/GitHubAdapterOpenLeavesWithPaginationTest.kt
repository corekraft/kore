package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class GitHubAdapterOpenLeavesWithPaginationTest {
    private lateinit var stub: GitHubTestServer

    @BeforeEach
    fun startStub() {
        stub = GitHubStubForOpenLeavesWithPagination()
    }

    @AfterEach
    fun stopStub() {
        stub.close()
    }

    private fun port(): GitHubPort =
        GitHubAdapter(
            baseUrl = stub.baseUrl,
            repository = "corekraft/kore",
            credential = FakeCredential.value,
            flagSource = { flagName -> flagName == "lanes-claims" },
        )

    @Test
    fun `lists open leaves across multiple pages`() {
        val result = port().openLeaves("alpha") as GitHubResult.Done<List<OpenLeaf>>

        assertThat(result.value.map { it.number }).containsExactly(21, 22, 25, 26, 31)
    }

    @Test
    fun `excludes issues with sub-issues when listing leaves across pages`() {
        val result = port().openLeaves("alpha") as GitHubResult.Done<List<OpenLeaf>>

        assertThat(result.value.map { it.number }).doesNotContain(32)
    }
}
