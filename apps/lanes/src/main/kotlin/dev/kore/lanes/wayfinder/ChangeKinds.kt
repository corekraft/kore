package dev.kore.lanes.wayfinder

import dev.kore.lanes.api.ErrorBody

object ChangeKinds {
    val fields: Map<String, List<String>> =
        linkedMapOf(
            "goal-created" to listOf("goal", "product", "title", "capability"),
            "goals-ranked" to listOf("product", "goals"),
            "goal-briefed" to listOf("goal", "text"),
            "goal-completed" to listOf("goal"),
            "slice-accepted" to listOf("slice", "goal", "title", "text", "files", "blockers", "by"),
            "blocker-added" to listOf("slice", "blocker"),
            "blocker-removed" to listOf("slice", "blocker"),
            "slice-skipped" to listOf("goal", "slice"),
            "lane-opened" to listOf("lane", "product", "goal"),
            "lane-slots-set" to listOf("lane", "slots"),
            "lane-closed" to listOf("lane"),
            "slice-started" to listOf("slice", "text"),
            "slice-finished" to listOf("slice", "commit"),
            "slice-given-back" to listOf("slice", "reason"),
            "handoff-kept" to listOf("slice", "text"),
            "turn-triggered" to listOf("slice", "finish"),
            "turn-stopped" to listOf("slice"),
            "edit-proposed" to listOf("slice", "text", "by"),
            "review-needed" to listOf("issue", "why"),
            "recommendation-kept" to listOf("issue", "action", "risk", "why"),
            "issue-decided" to listOf("issue", "action", "why", "by"),
        )

    fun refusalOf(kind: String, body: Map<String, Any?>): ErrorBody? {
        val required = fields[kind] ?: return unknownKind(kind)
        val missing = required.filter { body[it] == null }
        if (missing.isEmpty()) return null
        return missingFields(kind, required, missing)
    }

    private fun unknownKind(kind: String): ErrorBody =
        ErrorBody(
            code = "unknown-kind",
            message = "No change kind named `$kind`. The known kinds are ${fields.keys.joinToString(", ")}.",
            next = "Send the change again with one of the known kinds in the message.",
        )

    private fun missingFields(kind: String, required: List<String>, missing: List<String>): ErrorBody {
        val names = missing.joinToString(", ") { "`$it`" }
        return ErrorBody(
            code = "missing-field",
            message = "The `$kind` change has no value for $names. A `$kind` change needs: ${required.joinToString(", ")}.",
            next = "Add a value for $names to the `$kind` change, then send it again.",
        )
    }
}
