package dev.kore.lanes.events

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class EventValidatorTest {
    private fun event(
        kind: String = "ci-finished",
        detail: Map<String, Any?> = mapOf("pullRequest" to 7925, "result" to "passed"),
        id: String = "event-1",
        at: String = "2026-12-20T09:00:00Z",
    ): Event = Event(id = id, kind = kind, at = at, detail = detail)

    @Test
    fun `passes an event of kind ci-finished with a whole number and a passed result`() {
        assertThat(EventValidator.refusalOf(event())).isNull()
    }

    @Test
    fun `refuses an event whose kind is outside the eleven with the code event-kind-unknown`() {
        val refusal = EventValidator.refusalOf(event(kind = "pull-request-deleted"))

        assertThat(refusal?.code).isEqualTo("event-kind-unknown")
        assertThat(refusal?.message).contains("pull-request-deleted").contains("ci-finished")
    }

    @Test
    fun `passes an issue-changed event whose what is each of the six values`() {
        val whats = listOf("state", "labels", "blockers", "sub-issues", "assignees", "other")

        whats.forEach { what ->
            val refusal = EventValidator.refusalOf(event(kind = "issue-changed", detail = mapOf("issue" to 7505, "what" to what)))

            assertThat(refusal).isNull()
        }
    }

    @Test
    fun `refuses an issue-changed event whose what is not one of the six values and names the six`() {
        val refusal = EventValidator.refusalOf(event(kind = "issue-changed", detail = mapOf("issue" to 7505, "what" to "title")))

        assertThat(refusal?.code).isEqualTo("event-field-invalid")
        assertThat(refusal?.message).contains("\"what\"").contains("state").contains("sub-issues").contains("other")
    }

    @Test
    fun `refuses a ci-finished event with no result and names the missing field`() {
        val refusal = EventValidator.refusalOf(event(detail = mapOf("pullRequest" to 7925)))

        assertThat(refusal?.code).isEqualTo("event-field-missing")
        assertThat(refusal?.message).contains("\"result\"")
    }

    @Test
    fun `refuses a detail field that the kind does not declare and names the field`() {
        val refusal = EventValidator.refusalOf(event(detail = mapOf("pullRequest" to 7925, "result" to "passed", "sha" to "abc")))

        assertThat(refusal?.code).isEqualTo("event-field-unknown")
        assertThat(refusal?.message).contains("\"sha\"")
    }

    @Test
    fun `refuses a time that is not a UTC time and shows the time it got`() {
        val refusal = EventValidator.refusalOf(event(at = "20 Dec 2026"))

        assertThat(refusal?.code).isEqualTo("event-field-invalid")
        assertThat(refusal?.message).contains("20 Dec 2026")
    }

    @Test
    fun `accepts a null leaf in sandbox-gone and refuses a null pullRequest in ci-finished`() {
        val nullLeaf = event(kind = "sandbox-gone", detail = mapOf("sandbox" to "sandbox-3", "leaf" to null))
        val nullPullRequest = event(detail = mapOf("pullRequest" to null, "result" to "passed"))

        assertThat(EventValidator.refusalOf(nullLeaf)).isNull()
        assertThat(EventValidator.refusalOf(nullPullRequest)?.code).isEqualTo("event-field-invalid")
    }

    @Test
    fun `refuses a daily-digest-time whose day is not a date`() {
        val refusal = EventValidator.refusalOf(event(kind = "daily-digest-time", detail = mapOf("day" to "2026-13-01")))

        assertThat(refusal?.code).isEqualTo("event-field-invalid")
        assertThat(refusal?.message).contains("2026-13-01")
    }
}
