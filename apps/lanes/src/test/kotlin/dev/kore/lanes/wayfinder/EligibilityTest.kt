package dev.kore.lanes.wayfinder

import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.IssueState
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Assertions.assertEquals

class EligibilityTest {
    private val port = FakeGitHubPort()

    @Test
    fun `returns eligible when issue is open, has no sub-issue, has no open blocker, and has ready-for-agent label`() {
        port.hold(
            number = 1,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )

        val result = eligibility(1, port)
        assertEquals("eligible", result)
    }

    @Test
    fun `returns issue-closed when issue is closed`() {
        port.hold(number = 2, state = IssueState.CLOSED)

        val result = eligibility(2, port)
        assertEquals("issue-closed", result)
    }

    @Test
    fun `returns has-sub-issues when issue has one sub-issue`() {
        port.hold(
            number = 3,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 1,
            openBlockers = emptyList(),
        )

        val result = eligibility(3, port)
        assertEquals("has-sub-issues", result)
    }

    @Test
    fun `returns has-open-blocker when issue has one open blocker`() {
        port.hold(
            number = 4,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = listOf(5),
        )
        port.hold(number = 5, state = IssueState.OPEN)

        val result = eligibility(4, port)
        assertEquals("has-open-blocker", result)
    }

    @Test
    fun `returns not-ready-for-agent when issue has no ready-for-agent label`() {
        port.hold(
            number = 6,
            state = IssueState.OPEN,
            labels = emptyList(),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )

        val result = eligibility(6, port)
        assertEquals("not-ready-for-agent", result)
    }

    @Test
    fun `returns issue-closed first when closed issue has open blocker`() {
        port.hold(
            number = 7,
            state = IssueState.CLOSED,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = listOf(8),
        )
        port.hold(number = 8, state = IssueState.OPEN)

        val result = eligibility(7, port)
        assertEquals("issue-closed", result)
    }

    @Test
    fun `closed blocker does not count`() {
        port.hold(
            number = 9,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = listOf(10),
        )
        port.hold(number = 10, state = IssueState.CLOSED)

        val result = eligibility(9, port)
        assertEquals("eligible", result)
    }

    @Test
    fun `returns pull-request-open when issue has open pull request linking it`() {
        port.hold(
            number = 11,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
        port.holdPullRequest(number = 100, title = "PR", linkedIssues = listOf(11))

        val result = eligibility(11, port)
        assertEquals("pull-request-open", result)
    }

    @Test
    fun `returns eligible when open pull request links another issue`() {
        port.hold(
            number = 12,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
        port.hold(
            number = 13,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
        port.holdPullRequest(number = 101, title = "PR", linkedIssues = listOf(13))

        val result = eligibility(12, port)
        assertEquals("eligible", result)
    }

    @Test
    fun `returns error when leaf read is refused`() {
        val result = eligibility(999, port)
        assertEquals("error", result)
    }

    @Test
    fun `returns error when blocker read is refused`() {
        port.hold(
            number = 14,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = listOf(15),
        )

        val result = eligibility(14, port)
        assertEquals("error", result)
    }

    @Test
    fun `returns error when open pull requests read is refused`() {
        port.hold(
            number = 16,
            state = IssueState.OPEN,
            labels = listOf("ready-for-agent"),
            subIssueCount = 0,
            openBlockers = emptyList(),
        )
        port.refuseOpenPullRequests()

        val result = eligibility(16, port)
        assertEquals("error", result)
    }
}
