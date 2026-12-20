package dev.kore.lanes.events

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FixtureEventsTest {
    @Test
    fun `holds one valid event for each of the eleven kinds`() {
        val events = FixtureEvents.load()

        assertThat(events.map { it.kind }).containsExactlyInAnyOrderElementsOf(EventKinds.names)
        events.forEach { event -> assertThat(EventValidator.refusalOf(event)).isNull() }
    }

    @Test
    fun `gives each fixture event the detail fields of its kind and no other field`() {
        FixtureEvents.load().forEach { event ->
            val declared = checkNotNull(EventKinds.fieldsOf(event.kind)).keys

            assertThat(event.detail.keys).containsExactlyInAnyOrderElementsOf(declared)
        }
    }
}
