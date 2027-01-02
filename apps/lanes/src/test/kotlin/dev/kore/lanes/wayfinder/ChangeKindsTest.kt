package dev.kore.lanes.wayfinder

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ChangeKindsTest {
    private val expectedFields =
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

    @Test
    fun `refuses a change of the kind goal-moved and lists the known kinds`() {
        val refusal = ChangeKinds.refusalOf("goal-moved", mapOf("goal" to "g1"))

        assertThat(refusal).isNotNull
        assertThat(refusal!!.code).isEqualTo("unknown-kind")
        assertThat(refusal.message).contains("goal-moved")
        assertThat(refusal.message).contains(*expectedFields.keys.toTypedArray())
    }

    @Test
    fun `lists the fields of each of the 21 known kinds`() {
        assertThat(ChangeKinds.fields).isEqualTo(expectedFields)
    }

    @Test
    fun `accepts a change of each known kind that has every field of its kind`() {
        expectedFields.forEach { (kind, fields) ->
            val body = fields.associateWith { "a value" }

            assertThat(ChangeKinds.refusalOf(kind, body)).`as`(kind).isNull()
        }
    }

    @Test
    fun `refuses a goal-created change with no title and names the missing field`() {
        val refusal =
            ChangeKinds.refusalOf(
                "goal-created",
                mapOf("goal" to "g1", "product" to "kore", "capability" to "lanes"),
            )

        assertThat(refusal).isNotNull
        assertThat(refusal!!.code).isEqualTo("missing-field")
        assertThat(refusal.message).contains("goal-created", "`title`")
        assertThat(refusal.next).contains("`title`")
    }

    @Test
    fun `treats a field with a null value as missing`() {
        val refusal =
            ChangeKinds.refusalOf(
                "goal-completed",
                mapOf("goal" to null),
            )

        assertThat(refusal).isNotNull
        assertThat(refusal!!.code).isEqualTo("missing-field")
        assertThat(refusal.message).contains("`goal`")
    }

    @Test
    fun `names every missing field of a change in one refusal`() {
        val refusal = ChangeKinds.refusalOf("goal-created", emptyMap())

        assertThat(refusal).isNotNull
        assertThat(refusal!!.message).contains("`goal`", "`product`", "`title`", "`capability`")
    }
}
