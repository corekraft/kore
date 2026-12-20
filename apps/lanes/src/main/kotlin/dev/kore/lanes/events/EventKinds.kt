package dev.kore.lanes.events

import java.time.LocalDate

object EventKinds {
    private val fields: Map<String, Map<String, FieldType>> =
        mapOf(
            "ci-finished" to
                mapOf(
                    "pullRequest" to FieldType.WholeNumber,
                    "result" to FieldType.OneOf(listOf("passed", "failed")),
                ),
            "pull-request-merged" to
                mapOf(
                    "pullRequest" to FieldType.WholeNumber,
                    "leaf" to FieldType.WholeNumber,
                ),
            "sandbox-gone" to
                mapOf(
                    "sandbox" to FieldType.Text,
                    "leaf" to FieldType.NullableWholeNumber,
                ),
            "claim-given-back" to
                mapOf(
                    "claim" to FieldType.Text,
                    "leaf" to FieldType.WholeNumber,
                ),
            "state-too-old" to
                mapOf(
                    "request" to FieldType.Text,
                    "state" to FieldType.Text,
                ),
            "digest-reply" to
                mapOf(
                    "kind" to FieldType.OneOf(listOf("veto", "steer")),
                    "request" to FieldType.Text,
                    "text" to FieldType.Text,
                    "login" to FieldType.Text,
                ),
            "slot-free" to
                mapOf(
                    "product" to FieldType.Text,
                ),
            "daily-digest-time" to
                mapOf(
                    "day" to FieldType.Date,
                ),
            "pull-request-changed" to
                mapOf(
                    "pullRequest" to FieldType.WholeNumber,
                    "leaf" to FieldType.NullableWholeNumber,
                    "change" to FieldType.OneOf(listOf("opened", "closed-unmerged", "reopened")),
                ),
            "issue-changed" to
                mapOf(
                    "issue" to FieldType.WholeNumber,
                    "what" to FieldType.OneOf(listOf("state", "labels", "blockers", "sub-issues", "assignees", "other")),
                ),
            "claim-made" to
                mapOf(
                    "claim" to FieldType.Text,
                    "leaf" to FieldType.WholeNumber,
                ),
        )

    val names: List<String> = fields.keys.toList()

    fun fieldsOf(kind: String): Map<String, FieldType>? = fields[kind]
}

sealed interface FieldType {
    fun accepts(value: Any?): Boolean

    fun describe(): String

    data object WholeNumber : FieldType {
        override fun accepts(value: Any?): Boolean = value is Int || value is Long

        override fun describe(): String = "a whole number, such as 7925"
    }

    data object NullableWholeNumber : FieldType {
        override fun accepts(value: Any?): Boolean = value == null || WholeNumber.accepts(value)

        override fun describe(): String = "a whole number, such as 7925, or null"
    }

    data object Text : FieldType {
        override fun accepts(value: Any?): Boolean = value is String

        override fun describe(): String = "text"
    }

    data object Date : FieldType {
        override fun accepts(value: Any?): Boolean = value is String && runCatching { LocalDate.parse(value) }.isSuccess

        override fun describe(): String = "a date as text, such as 2026-12-20"
    }

    data class OneOf(val values: List<String>) : FieldType {
        override fun accepts(value: Any?): Boolean = value is String && value in values

        override fun describe(): String = "text with one of the values ${values.joinToString(", ")}"
    }
}
