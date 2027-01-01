package dev.kore.lanes.github

import dev.kore.lanes.queues.queueReadNextStep
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubRefusalsTest {
    @Test
    fun `tells the caller of GET queues to check the lanes-github credential when GitHub has no issue`() {
        val refusal = GitHubResult.Refused("issue-not-found", "GitHub has no issue 11.", leaf = 11)

        val body = githubRefusalBody(refusal, leafNext = ::queueReadNextStep)

        assertThat(body.code).isEqualTo("issue-not-found")
        assertThat(body.message).isEqualTo("GitHub has no issue 11.")
        assertThat(body.next)
            .isEqualTo("Call this route again. If it fails again, check that the lanes-github credential can read issue 11.")
    }

    @Test
    fun `tells the caller to send a lower-case slug when GitHub refuses a bad-request`() {
        val error = githubRefusalBody(GitHubResult.Refused("bad-request", "The product is not a slug."))

        assertThat(error.code).isEqualTo("bad-request")
        assertThat(error.next).isEqualTo("Send the product as a lower-case slug such as lanes, then call this route again.")
    }

    @Test
    fun `tells the caller to close or relabel the finished leaves when GitHub refuses a page-limit`() {
        val error = githubRefusalBody(GitHubResult.Refused("page-limit", "m"))

        assertThat(error.code).isEqualTo("page-limit")
        assertThat(error.next)
            .isEqualTo("Close or relabel the finished leaves of the product on GitHub, then call this route again.")
    }

    @Test
    fun `asks to shorten the blocker list when GitHub refuses with too-many-blockers`() {
        val error = githubRefusalBody(GitHubResult.Refused("too-many-blockers", "m"))

        assertThat(error.code).isEqualTo("too-many-blockers")
        assertThat(error.next).isEqualTo("Shorten the blocker list of the issue on GitHub, then call this route again.")
    }

    @Test
    fun `keeps the old issue-not-found next text when the caller passes no leafNext`() {
        val error = githubRefusalBody(GitHubResult.Refused("issue-not-found", "m", leaf = 99))

        assertThat(error.code).isEqualTo("issue-not-found")
        assertThat(error.next).isEqualTo("No issue has this leaf number. Correct the leaf number, then call this route again.")
    }

    @Test
    fun `uses the leafNext text with the leaf of the refusal`() {
        val error = githubRefusalBody(GitHubResult.Refused("issue-not-found", "m", leaf = 99), leafNext = ::missingLeafNextStep)

        assertThat(error.code).isEqualTo("issue-not-found")
        assertThat(error.next)
            .isEqualTo(
                "Leaf 99 has no issue on GitHub. End its claim, or have the envoy remove it from the queue, then call this route again.",
            )
    }

    @Test
    fun `uses the leafNext text with no number when the refusal holds no leaf`() {
        val error = githubRefusalBody(GitHubResult.Refused("issue-not-found", "m"), leafNext = ::missingLeafNextStep)

        assertThat(error.code).isEqualTo("issue-not-found")
        assertThat(error.next)
            .isEqualTo(
                "The leaf has no issue on GitHub. End its claim, or have the envoy remove it from the queue, then call this route again.",
            )
    }

    @Test
    fun `tells the caller to turn on lanes-claims after its proof when the flag is off`() {
        val error = githubRefusalBody(GitHubResult.Refused("not-enabled", "The flag lanes-claims is off."))

        assertThat(error.code).isEqualTo("not-enabled")
        assertThat(error.next).contains("lanes-claims").contains("proof")
        assertThat(error.next).contains("harness flag activate")
    }

    @Test
    fun `tells the caller to set spring datasource url and restart when the claim database is absent`() {
        val error = githubRefusalBody(GitHubResult.Refused("no-durable-store", "This Lanes install has no claim database"))

        assertThat(error.code).isEqualTo("no-durable-store")
        assertThat(error.next)
            .isEqualTo(
                "Set the setting spring.datasource.url to the claim database, restart the service, then call this route again.",
            )
        assertThat(error.next).doesNotContain("GitHub")
    }
}
