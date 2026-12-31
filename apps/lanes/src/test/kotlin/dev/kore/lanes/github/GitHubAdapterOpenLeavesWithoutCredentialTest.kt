package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class GitHubAdapterOpenLeavesWithoutCredentialTest {
    private lateinit var stub: GitHubStubForOpenLeaves

    @BeforeEach
    fun startStub() {
        stub = GitHubStubForOpenLeaves()
    }

    @AfterEach
    fun stopStub() {
        stub.close()
    }

    @Test
    fun `reads the open leaves with no Authorization header when the credential is absent`() {
        val adapter = GitHubAdapter(
            baseUrl = stub.baseUrl,
            repository = "corekraft/kore",
            credential = null,
            flagSource = { flagName -> flagName == "lanes-claims" },
        )

        val result = adapter.openLeaves("alpha")

        assertThat((result as GitHubResult.Done).value.map { it.number }).isEqualTo(listOf(21, 22))
        assertThat(stub.requests).isNotEmpty()
        assertThat(stub.requests).allMatch { it.authorization == null }
    }

    @Test
    fun `tells the operator that the repository may be private and to set lanes-github when a read with no credential gets 404`() {
        val adapter = GitHubAdapter(
            baseUrl = stub.baseUrl,
            repository = "corekraft/kore",
            credential = null,
            flagSource = { flagName -> flagName == "lanes-claims" },
        )

        val result = adapter.openLeaves("missing")

        val refusal = result as GitHubResult.Refused
        assertThat(refusal.code).isEqualTo("github-unavailable")
        assertThat(refusal.message)
            .contains("may be private")
            .contains("no credential")
            .contains("lanes-github")
            .contains("LANES_GITHUB")
            .contains("restart the service")
            .contains("read again")
            .doesNotContain("read right of the credential")
    }
}
