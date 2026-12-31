package dev.kore.lanes.github

import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubHttpClientTest {
    @Test
    fun `the shared default client connects within 2 seconds`() {
        assertThat(defaultGitHubHttpClient().connectTimeout()).contains(Duration.ofSeconds(2))
    }
}
