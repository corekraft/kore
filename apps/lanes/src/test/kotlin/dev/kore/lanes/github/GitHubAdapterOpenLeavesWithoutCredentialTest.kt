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
}
