package dev.kore.lanes.github

import dev.kore.lanes.line.IssueRecord
import dev.kore.lanes.line.StateReason
import java.time.Instant
import tools.jackson.databind.JsonNode

internal data class ListedIssue(
    val record: IssueRecord,
    val repository: String?,
    val isPullRequest: Boolean,
) {
    companion object {
        fun from(item: JsonNode): ListedIssue {
            val summary = item.path("sub_issues_summary")
            val completed = summary.path("completed").asInt(0)
            return ListedIssue(
                record =
                    IssueRecord(
                        number = item.path("number").asInt(),
                        title = item.path("title").asText(),
                        link = item.path("html_url").asText(),
                        labels = namesOf(item.path("labels")),
                        state = if (item.path("state").asText() == "closed") IssueState.CLOSED else IssueState.OPEN,
                        stateReason = stateReasonOf(item.path("state_reason").asText()),
                        createdAt = Instant.parse(item.path("created_at").asText()),
                        closedAt = item.path("closed_at").takeIf { it.isTextual }?.let { Instant.parse(it.asText()) },
                        openSubIssues = summary.path("total").asInt(0) - completed,
                        closedSubIssues = completed,
                    ),
                repository = repositoryOf(item.path("repository_url").asText()),
                isPullRequest = item.path("pull_request").isObject,
            )
        }

        private fun repositoryOf(url: String): String? = url.substringAfter("/repos/", missingDelimiterValue = "").ifEmpty { null }

        private fun namesOf(labels: JsonNode): List<String> {
            val names = mutableListOf<String>()
            for (label in labels) names.add(label.path("name").asText())
            return names
        }

        private fun stateReasonOf(text: String): StateReason? =
            when (text) {
                "completed" -> StateReason.COMPLETED
                "not_planned" -> StateReason.NOT_PLANNED
                else -> null
            }
    }
}
