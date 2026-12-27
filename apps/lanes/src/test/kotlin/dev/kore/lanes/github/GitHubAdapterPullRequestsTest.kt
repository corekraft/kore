package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubAdapterPullRequestsTest {
    @Test
    fun `refuses openPullRequests with the code not-enabled while the adapter does not read pull requests`() {
        val adapter =
            GitHubAdapter(
                baseUrl = "http://127.0.0.1:9",
                repository = "corekraft/kore",
                credential = FakeCredential.value,
                flagSource = { flagName -> flagName == "lanes-claims" },
            )

        val result = adapter.openPullRequests()

        assertThat((result as GitHubResult.Refused).code).isEqualTo("not-enabled")
    }
}
