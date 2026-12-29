package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubRefusalsTest {
    @Test
    fun `asks to shorten the blocker list when GitHub refuses with too-many-blockers`() {
        val error = githubRefusalBody(GitHubResult.Refused("too-many-blockers", "m"))

        assertThat(error.code).isEqualTo("too-many-blockers")
        assertThat(error.next).isEqualTo("Shorten the blocker list of the issue on GitHub, then call this route again.")
    }
}
