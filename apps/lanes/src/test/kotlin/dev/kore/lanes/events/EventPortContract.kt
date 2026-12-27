package dev.kore.lanes.events

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

abstract class EventPortContract {
    protected abstract fun newPort(): EventPort

    private val ciGreen =
        Event(id = "event-1", kind = "ci-finished", at = "2026-12-20T09:00:00Z", detail = mapOf("pullRequest" to 7925, "result" to "passed"))

    private val ciRed =
        Event(id = "event-2", kind = "ci-finished", at = "2026-12-20T09:05:00Z", detail = mapOf("pullRequest" to 7925, "result" to "failed"))

    @Test
    fun `delivers each accepted event to every subscribed handler in the order accepted`() {
        val port = newPort()
        val first = mutableListOf<Event>()
        val second = mutableListOf<Event>()
        port.subscribe { first += it }
        port.subscribe { second += it }

        port.accept(ciGreen)
        port.accept(ciRed)

        assertThat(first).containsExactly(ciGreen, ciRed)
        assertThat(second).containsExactly(ciGreen, ciRed)
    }

    @Test
    fun `refuses an event of an unknown kind with the code event-kind-unknown`() {
        val result = newPort().accept(ciGreen.copy(kind = "pull-request-deleted"))

        assertThat((result as EventResult.Refused).code).isEqualTo("event-kind-unknown")
    }

    @Test
    fun `delivers nothing to a handler for an event it refused`() {
        val port = newPort()
        val delivered = mutableListOf<Event>()
        port.subscribe { delivered += it }

        port.accept(ciGreen.copy(kind = "pull-request-deleted"))

        assertThat(delivered).isEmpty()
    }
}
