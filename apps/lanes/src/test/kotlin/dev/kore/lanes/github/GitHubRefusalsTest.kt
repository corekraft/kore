package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubRefusalsTest {
    @Test
    fun `tells the caller of GET queues to call again and check the credential lanes-github when GitHub has no issue`() {
        val refusal = GitHubResult.Refused("issue-not-found", "GitHub has no issue 11.")

        val body = githubRefusalBody(refusal)

        assertThat(body.code).isEqualTo("issue-not-found")
        assertThat(body.message).isEqualTo("GitHub has no issue 11.")
        assertThat(body.next)
            .isEqualTo("Call this route again. If it still fails, check that the credential lanes-github can read the issue that the message names.")
    }
}
