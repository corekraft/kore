package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class GitHubAdapterOpenLeavesSlugTest {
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
    fun `refuses a product slug with upper-case letters as bad-request without calling GitHub`() {
        val port =
            GitHubAdapter(
                baseUrl = stub.baseUrl,
                repository = "corekraft/kore",
                credential = FakeCredential.value,
                flagSource = { flagName -> flagName == "lanes-claims" },
            )

        val result = port.openLeaves("Alpha")

        assertThat(result).isInstanceOf(GitHubResult.Refused::class.java)
        val refusal = result as GitHubResult.Refused
        assertThat(refusal.code).isEqualTo("bad-request")
        assertThat(refusal.message).contains("slug")
        assertThat(stub.testRequests()).isEmpty()
    }
}
