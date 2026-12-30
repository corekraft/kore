package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FlagGatedGitHubPortTest {
    private class MutableFlag(var on: Boolean) {
        val source: (String) -> Boolean = { flagName -> on && flagName == "lanes-claims" }
    }

    @Test
    fun `answers from the fake port and selects nothing while the flag is off`() {
        val flag = MutableFlag(on = false)
        var selections = 0
        val port =
            FlagGatedGitHubPort(flag.source) {
                selections++
                FakeGitHubPort().apply { hold(11) }
            }

        assertThat(port.issue(11)).isInstanceOf(GitHubResult.Refused::class.java)
        assertThat(selections).isEqualTo(0)
    }

    @Test
    fun `answers openLeaves from the fake port and selects nothing while the flag is off`() {
        val flag = MutableFlag(on = false)
        var selections = 0
        val port =
            FlagGatedGitHubPort(flag.source) {
                selections++
                FakeGitHubPort().apply { hold(11, labels = listOf("product-alpha")) }
            }

        assertThat(port.openLeaves("alpha")).isEqualTo(GitHubResult.Done(emptyList<Int>()))
        assertThat(selections).isEqualTo(0)
    }

    @Test
    fun `switches to the port that the selection chose on the first call after the flag turns on`() {
        val flag = MutableFlag(on = false)
        val port = FlagGatedGitHubPort(flag.source) { FakeGitHubPort().apply { hold(11) } }
        assertThat(port.issue(11)).isInstanceOf(GitHubResult.Refused::class.java)

        flag.on = true

        assertThat(port.issue(11)).isInstanceOf(GitHubResult.Done::class.java)
    }

    @Test
    fun `keeps the port it chose, so the credential is selected once`() {
        val flag = MutableFlag(on = true)
        var selections = 0
        val port =
            FlagGatedGitHubPort(flag.source) {
                selections++
                FakeGitHubPort().apply { hold(11) }
            }

        port.issue(11)
        port.issue(11)
        port.issue(11)

        assertThat(selections).isEqualTo(1)
    }
}
