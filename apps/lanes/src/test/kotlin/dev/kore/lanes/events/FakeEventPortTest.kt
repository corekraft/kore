package dev.kore.lanes.events

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FakeEventPortTest {
    @Test
    fun `delivers the fixture events to the handler in the order they were pushed`() {
        val port = FakeEventPort()
        val delivered = mutableListOf<Event>()
        port.subscribe { delivered += it }
        val fixtures = FixtureEvents.load()

        port.push(fixtures)

        assertThat(delivered).containsExactlyElementsOf(fixtures)
    }

    @Test
    fun `returns a refusal for an unknown kind, delivers the events around it and accepts the rest`() {
        val port = FakeEventPort()
        val delivered = mutableListOf<Event>()
        port.subscribe { delivered += it }
        val good = FixtureEvents.load().first { it.kind == "slot-free" }
        val unknown = good.copy(id = "event-unknown", kind = "pull-request-deleted")
        val later = FixtureEvents.load().first { it.kind == "daily-digest-time" }

        val results = port.push(listOf(good, unknown, later))

        assertThat(results[0]).isEqualTo(EventResult.Accepted)
        assertThat((results[1] as EventResult.Refused).code).isEqualTo("event-kind-unknown")
        assertThat(results[2]).isEqualTo(EventResult.Accepted)
        assertThat(delivered).containsExactly(good, later)
    }
}
