package dev.kore.lanes.events

import dev.kore.lanes.rules.RuleSchema
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class EventKindsTest {
    @Test
    fun `knows the eleven kinds of the rule schema and no other`() {
        assertThat(EventKinds.names).hasSize(11)
        assertThat(EventKinds.names).containsExactlyInAnyOrderElementsOf(RuleSchema.events)
    }
}
