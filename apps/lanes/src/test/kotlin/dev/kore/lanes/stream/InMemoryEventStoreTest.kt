package dev.kore.lanes.stream

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class InMemoryEventStoreTest : EventStoreSubscriberContract() {
    private val store = InMemoryEventStore()

    override fun newStore(): EventStore = InMemoryEventStore()

    private fun event(product: String, kind: String = "claim-made") =
        NewEvent(kind = kind, product = product, at = "2026-12-23T09:00:00Z", detail = mapOf("claim" to "c-1"))

    private fun keyed(key: String, kind: String = "claim-made") =
        NewEvent(kind = kind, product = "alpha", at = "2026-12-23T09:00:00Z", detail = mapOf("claim" to "c-1"), key = key)

    private fun clockAt(instant: String): Clock = Clock.fixed(Instant.parse(instant), ZoneOffset.UTC)

    private fun waitUntil(condition: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        while (!condition() && System.nanoTime() < deadline) Thread.sleep(5)
    }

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
        val seen = CopyOnWriteArrayList<Long>()
        val subscription = store.subscribe(listener = { seen += it.id })

        val first = store.append(event("alpha"))
        waitUntil { seen.size == 1 }
        subscription.close()
        store.append(event("alpha"))

        assertThat(seen).containsExactly(first.id)
    }

    @Test
    fun `returns from append before a slow listener finishes, and a fast listener hears the event meanwhile`() {
        val release = CountDownLatch(1)
        val slowFinished = AtomicBoolean(false)
        val fastHeard = CopyOnWriteArrayList<Long>()
        store.subscribe(listener = {
            release.await(5, TimeUnit.SECONDS)
            slowFinished.set(true)
        })
        store.subscribe(listener = { fastHeard += it.id })

        try {
            val stored = store.append(event("alpha"))
            waitUntil { fastHeard.isNotEmpty() }

            assertThat(fastHeard).containsExactly(stored.id)
            assertThat(slowFinished.get()).isFalse()
        } finally {
            release.countDown()
        }
    }

    @Test
    fun `a listener that throws neither stops the other listeners nor fails the append`() {
        val seen = CopyOnWriteArrayList<Long>()
        store.subscribe(listener = { throw IllegalStateException("the listener is broken") })
        store.subscribe(listener = { seen += it.id })

        val stored = store.append(event("alpha"))
        waitUntil { seen.isNotEmpty() }

        assertThat(seen).containsExactly(stored.id)
        assertThat(store.after("alpha", afterId = 0L).map { it.id }).containsExactly(stored.id)
    }

    @Test
    fun `logs the fix of a listener that throws, and that a resume sends the event again`(output: CapturedOutput) {
        store.subscribe(listener = { throw IllegalStateException("the listener is broken") })

        store.append(event("alpha"))
        waitUntil { output.all.contains("Fix the listener that threw.") }

        assertThat(output.all).contains(
            "Fix the listener that threw. A stream that resumes with Last-Event-ID below its id sends it again.",
        )
    }

    @Test
    fun `sends the same event twice with one key, and stores it once`() {
        val first = store.append(keyed("k-1"))
        val second = store.append(keyed("k-1"))

        assertThat(second).isEqualTo(first)
        assertThat(store.after("alpha", afterId = 0L)).containsExactly(first)
    }

    @Test
    fun `a run that stopped after its append, run again with the same key, tells no listener twice`() {
        val heard = CopyOnWriteArrayList<Long>()
        store.subscribe(listener = { throw IllegalStateException("the listener is broken") })
        store.subscribe(listener = { heard += it.id })
        val first = store.append(keyed("k-2"))
        waitUntil { heard.isNotEmpty() }

        val rerun = store.append(keyed("k-2"))

        assertThat(rerun).isEqualTo(first)
        assertThat(heard).containsExactly(first.id)
    }

    @Test
    fun `a late send with a key returns the event it stored before, and keeps the order`() {
        val alpha = store.append(keyed("k-3"))
        val beta = store.append(keyed("k-4", kind = "wake"))

        val late = store.append(keyed("k-3"))

        assertThat(late).isEqualTo(alpha)
        assertThat(store.after("alpha", afterId = 0L)).containsExactly(alpha, beta)
    }

    @Test
    fun `refuses a key that was used for other content, and names the fix`() {
        store.append(keyed("k-5", kind = "slot-free"))

        assertThatThrownBy { store.append(keyed("k-5", kind = "wake")) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("Send the same content with that key, or send the new content with a new key.")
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
