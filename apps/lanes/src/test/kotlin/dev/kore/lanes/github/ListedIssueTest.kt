package dev.kore.lanes.github

import dev.kore.lanes.line.IssueRecord
import dev.kore.lanes.line.StateReason
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper

class ListedIssueTest {
    private val mapper = JsonMapper.builder().build()

    private fun listed(json: String): ListedIssue = ListedIssue.from(mapper.readTree(json))

    @Test
    fun `reads the fields the port needs from a closed issue`() {
        val issue =
            listed(
                """{"number":7,"title":"Add the line","html_url":"https://github.com/corekraft/kore/issues/7","repository_url":"https://api.github.com/repos/corekraft/kore","state":"closed","state_reason":"completed","labels":[{"name":"lanes:request"}],"created_at":"2026-12-20T09:00:00Z","closed_at":"2026-12-23T10:00:00Z","sub_issues_summary":{"total":3,"completed":2}}"""
            )

        assertThat(issue.record)
            .isEqualTo(
                IssueRecord(
                    number = 7,
                    title = "Add the line",
                    link = "https://github.com/corekraft/kore/issues/7",
                    labels = listOf("lanes:request"),
                    state = IssueState.CLOSED,
                    stateReason = StateReason.COMPLETED,
                    createdAt = Instant.parse("2026-12-20T09:00:00Z"),
                    closedAt = Instant.parse("2026-12-23T10:00:00Z"),
                    openSubIssues = 1,
                    closedSubIssues = 2,
                )
            )
        assertThat(issue.repository).isEqualTo("corekraft/kore")
        assertThat(issue.isPullRequest).isFalse()
    }

    @Test
    fun `ignores the fields the port does not need, whatever they hold`() {
        val issue =
            listed(
                """{"number":8,"title":"Keep it small","html_url":"https://github.com/corekraft/kore/issues/8","repository_url":"https://api.github.com/repos/corekraft/kore","state":"open","labels":[{"name":"lanes:request"}],"created_at":"2026-12-20T09:00:00Z","body":{"text":"not text"},"user":"not an object","assignee":12,"milestone":null,"sub_issues_summary":{"total":0,"completed":0}}"""
            )

        assertThat(issue.record.title).isEqualTo("Keep it small")
        assertThat(issue.record.number).isEqualTo(8)
    }

    @Test
    fun `marks an issue that carries a pull request field`() {
        val issue =
            listed(
                """{"number":9,"title":"A change","html_url":"https://github.com/corekraft/kore/pull/9","repository_url":"https://api.github.com/repos/corekraft/kore","state":"open","labels":[],"created_at":"2026-12-20T09:00:00Z","pull_request":{},"sub_issues_summary":{"total":0,"completed":0}}"""
            )

        assertThat(issue.isPullRequest).isTrue()
    }

    @Test
    fun `reads no repository when the issue names none`() {
        val issue =
            listed(
                """{"number":10,"title":"No home","html_url":"https://github.com/corekraft/kore/issues/10","state":"open","labels":[],"created_at":"2026-12-20T09:00:00Z","sub_issues_summary":{"total":0,"completed":0}}"""
            )

        assertThat(issue.repository).isNull()
    }
}
