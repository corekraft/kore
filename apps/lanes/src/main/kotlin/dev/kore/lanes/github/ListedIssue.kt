package dev.kore.lanes.github

import dev.kore.lanes.line.IssueRecord
import dev.kore.lanes.line.StateReason
import java.time.Instant
import tools.jackson.databind.JsonNode

internal class IncompleteIssue(field: String) :
    RuntimeException(
        "GitHub sent an issue with no `$field`, so the read returns no list. Read again later. " +
            "If GitHub keeps sending it without `$field`, check that issue on GitHub."
    )

internal data class ListedIssue(
    val record: IssueRecord,
    val repository: String?,
    val isPullRequest: Boolean,
) {
    companion object {
        private val REQUIRED = listOf("number", "title", "html_url", "state", "created_at", "sub_issues_summary")

        fun from(item: JsonNode): ListedIssue {
            for (field in REQUIRED) {
                if (!item.has(field)) throw IncompleteIssue(field)
            }
            if (item.path("state").asText() == "closed" && !item.has("closed_at")) throw IncompleteIssue("closed_at")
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
