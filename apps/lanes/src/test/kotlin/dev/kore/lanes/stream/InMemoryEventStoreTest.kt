package dev.kore.lanes.stream

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class InMemoryEventStoreTest {
    private val store = InMemoryEventStore()

    private fun event(product: String, kind: String = "claim-made") =
        NewEvent(kind = kind, product = product, at = "2026-12-23T09:00:00Z", detail = mapOf("claim" to "c-1"))

    private fun clockAt(instant: String): Clock = Clock.fixed(Instant.parse(instant), ZoneOffset.UTC)

    @Test
    fun `gives each appended event the next id after the one before it`() {
        val first = store.append(event("alpha"))
        val second = store.append(event("beta"))

        assertThat(second.id).isEqualTo(first.id + 1)
    }

    @Test
    fun `returns only the events of the product, after the id given`() {
        val alphaFirst = store.append(event("alpha"))
        store.append(event("beta"))
        val alphaSecond = store.append(event("alpha", kind = "slot-free"))

        val later = store.after("alpha", afterId = alphaFirst.id)

        assertThat(later.map { it.id }).containsExactly(alphaSecond.id)
        assertThat(later.single().kind).isEqualTo("slot-free")
    }

    @Test
    fun `tells a subscriber each event appended after it subscribed, until it closes the subscription`() {
        val seen = mutableListOf<Long>()
        val subscription = store.subscribe { seen += it.id }

        val first = store.append(event("alpha"))
        subscription.close()
        store.append(event("alpha"))

        assertThat(seen).containsExactly(first.id)
    }

    @Test
    fun `a listener that throws neither stops the other listeners nor fails the append`() {
        val seen = mutableListOf<Long>()
        store.subscribe { throw IllegalStateException("the listener is broken") }
        store.subscribe { seen += it.id }

        val stored = store.append(event("alpha"))

        assertThat(seen).containsExactly(stored.id)
        assertThat(store.after("alpha", afterId = 0L).map { it.id }).containsExactly(stored.id)
    }

    @Test
    fun `logs the fix of a listener that throws, and that a resume sends the event again`(output: CapturedOutput) {
        store.subscribe { throw IllegalStateException("the listener is broken") }

        store.append(event("alpha"))

        assertThat(output.all).contains(
            "Fix the listener that threw. The event stays stored, and a stream that resumes with Last-Event-ID below its id sends it again.",
        )
    }

    @Test
    fun `does not repeat an id after a restart, so a resume with an id from before the restart gets the new events`() {
        val beforeRestart = InMemoryEventStore(clockAt("2026-12-23T09:00:00Z"))
        beforeRestart.append(event("alpha"))
        val lastBeforeRestart = beforeRestart.append(event("alpha"))

        val afterRestart = InMemoryEventStore(clockAt("2026-12-23T09:00:01Z"))
        val firstAfterRestart = afterRestart.append(event("alpha"))

        assertThat(firstAfterRestart.id).isGreaterThan(lastBeforeRestart.id)
        assertThat(afterRestart.after("alpha", afterId = lastBeforeRestart.id).map { it.id })
            .containsExactly(firstAfterRestart.id)
    }
}
