package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FakeGitHubPortTest {
    @Test
    fun `records a comment with its number and its text`() {
        val port = FakeGitHubPort().apply { hold(11) }

        port.comment(11, "x")

        assertThat(port.calls).containsExactly(GitHubCall.Comment(11, "x"))
    }

    @Test
    fun `refuses a comment on a number it does not hold and records no call`() {
        val port = FakeGitHubPort()

        val result = port.comment(99, "x")

        val refusal = result as GitHubResult.Refused
        assertThat(refusal.code).isEqualTo("issue-not-found")
        assertThat(refusal.message).contains("hold(99)")
        assertThat(port.calls).isEmpty()
    }

    @Test
    fun `reports the assignee that a set call wrote, and none after a clear call`() {
        val port = FakeGitHubPort().apply { hold(11) }

        port.setAssignee(11, "alice")
        assertThat((port.issue(11) as GitHubResult.Done).value.assignees).containsExactly("alice")

        port.clearAssignee(11)
        assertThat((port.issue(11) as GitHubResult.Done).value.assignees).isEmpty()
    }

    @Test
    fun `records the set and clear calls in the order they happen`() {
        val port = FakeGitHubPort().apply { hold(11) }

        port.setAssignee(11, "alice")
        port.clearAssignee(11)

        assertThat(port.calls)
            .containsExactly(GitHubCall.SetAssignee(11, "alice"), GitHubCall.ClearAssignee(11))
    }

    @Test
    fun `records a close of a pull request with its number`() {
        val port = FakeGitHubPort().apply { hold(12) }

        port.closePullRequest(12)

        assertThat(port.calls).containsExactly(GitHubCall.ClosePullRequest(12))
    }

    @Test
    fun `refuses an assignee change on a number it does not hold and records no call`() {
        val port = FakeGitHubPort()

        val result = port.setAssignee(99, "alice")

        assertThat((result as GitHubResult.Refused).code).isEqualTo("issue-not-found")
        assertThat(port.calls).isEmpty()
    }

    @Test
    fun `reports the parent that a test set, and no parent when none was set`() {
        val port = FakeGitHubPort().apply {
            hold(11, parent = 7447)
            hold(12)
        }

        assertThat(port.parent(11)).isEqualTo(GitHubResult.Done(7447))
        assertThat(port.parent(12)).isEqualTo(GitHubResult.Done<Int?>(null))
    }
}
