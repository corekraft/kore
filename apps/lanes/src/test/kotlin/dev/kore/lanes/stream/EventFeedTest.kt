package dev.kore.lanes.stream

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.boot.test.system.OutputCaptureExtension
import org.junit.jupiter.api.extension.ExtendWith

@ExtendWith(OutputCaptureExtension::class)
class EventFeedTest {
    private val store = ListEventStore()

    private fun event(product: String = "alpha", kind: String = "slot-free") = NewEvent(kind, product, "2026-12-23T09:00:00Z", emptyMap())

    @Test
    fun `sends only the kinds that the queues contract names, and passes over claim-made`() {
        store.add(event(kind = "claim-made"))
        store.add(event(kind = "slot-free"))
        store.add(event(kind = "wake"))
        store.add(event(kind = "state-too-old"))
        val sent = mutableListOf<String>()
        val feed = EventFeed(store, "alpha", afterId = 0L, { sent += it.kind }, {})

        feed.start()

        assertThat(sent).containsExactly("slot-free", "wake", "state-too-old")
    }

    @Test
    fun `sends the events of the product after the id given, in id order, then each later event once`() {
        store.add(event())
        store.add(event(product = "beta"))
        store.add(event())
        val sent = mutableListOf<Long>()
        val feed = EventFeed(store, "alpha", afterId = 0L, { sent += it.id }, {})

        feed.start()
        store.add(event())
        store.notifyWith(4L)

        assertThat(sent).containsExactly(1L, 3L, 4L)
    }

    @Test
    fun `sends an event once and in order when a notification arrives out of order`() {
        val sent = mutableListOf<Long>()
        val feed = EventFeed(store, "alpha", afterId = 0L, { sent += it.id }, {})
        feed.start()

        store.add(event())
        store.notifyWith(1L)
        store.add(event())
        store.add(event())
        store.notifyWith(3L)
        store.notifyWith(2L)

        assertThat(sent).containsExactly(1L, 2L, 3L)
    }

    @Test
    fun `stops sending and unsubscribes once a send fails, so the rest is not lost to a closed connection`() {
        store.add(event())
        store.add(event())
        val sent = mutableListOf<Long>()
        val callbacks = mutableListOf<Exception>()
        val feed = EventFeed(store, "alpha", afterId = 0L, { sent += it.id; throw java.io.IOException("the connection is closed") }, { callbacks += it })

        feed.start()
        store.add(event())
        store.notifyWith(3L)

        assertThat(sent).containsExactly(1L)
        assertThat(store.listenerCount()).isZero()
        assertThat(callbacks).isEmpty()
    }

    @Test
    fun `closes the feed when a send throws an IllegalStateException, because the response has completed`() {
        store.add(event())
        store.add(event())
        val sent = mutableListOf<Long>()
        val callbacks = mutableListOf<Exception>()
        val feed = EventFeed(store, "alpha", afterId = 0L, { sent += it.id; throw IllegalStateException("the response has completed") }, { callbacks += it })

        feed.start()
        store.add(event())
        store.notifyWith(3L)

        assertThat(sent).containsExactly(1L)
        assertThat(store.listenerCount()).isZero()
        assertThat(callbacks).hasSize(1).allMatch { it is IllegalStateException }
    }

    @Test
    fun `logs the full cause chain when a send throws an IllegalStateException with a cause`(capturedOutput: org.springframework.boot.test.system.CapturedOutput) {
        store.add(event())
        val sent = mutableListOf<Long>()
        val callbacks = mutableListOf<Exception>()
        val innerCause = RuntimeException("the connection failed")
        val feed = EventFeed(store, "alpha", afterId = 0L, { sent += it.id; throw IllegalStateException("the response has completed", innerCause) }, { callbacks += it })

        feed.start()

        assertThat(sent).containsExactly(1L)
        assertThat(capturedOutput.out).contains("Sending event")
        assertThat(capturedOutput.out).contains("the connection failed")
    }

    @Test
    fun `unsubscribes and rethrows when the first replay on start throws, so no listener stays subscribed`() {
        store.add(event())
        val feed = EventFeed(store, "alpha", afterId = 0L, { throw IllegalArgumentException("the event cannot be encoded") }, {})

        assertThatThrownBy { feed.start() }.isInstanceOf(IllegalArgumentException::class.java)
        assertThat(store.listenerCount()).isZero()
    }

    @Test
    fun `resumes after a restart with only the events from after the restart`() {
        val beforeRestart = InMemoryEventStore(Clock.fixed(Instant.parse("2026-12-23T09:00:00Z"), ZoneOffset.UTC))
        val before = beforeRestart.append(event())
        val afterRestart = InMemoryEventStore(Clock.fixed(Instant.parse("2026-12-23T09:00:01Z"), ZoneOffset.UTC))
        val fresh = afterRestart.append(event(kind = "slot-free"))
        val sent = mutableListOf<StoredEvent>()

        val feed = EventFeed(afterRestart, "alpha", afterId = before.id, { sent += it }, {})
        feed.start()

        assertThat(sent.map { it.id }).containsExactly(fresh.id)
    }

    @Test
    fun `leaves the feed open when a send throws something other than an IOException or an IllegalStateException, so the store logs it`() {
        val sent = mutableListOf<Long>()
        val feed = EventFeed(store, "alpha", afterId = 0L, {
            sent += it.id
            throw IllegalArgumentException("the event cannot be encoded")
        }, {})
        feed.start()

        store.add(event())
        assertThatThrownBy { store.notifyWith(1L) }.isInstanceOf(IllegalArgumentException::class.java)

        assertThat(sent).containsExactly(1L)
        assertThat(store.listenerCount()).isEqualTo(1)
    }

    @Test
    fun `ends the subscription of a disconnected feed while another feed's reader does not read`() {
        val slowPulse = CountDownLatch(1)
        val releaseSlow = CountDownLatch(1)
        val slowPulseIsVirtual = AtomicBoolean(false)
        val slow =
            EventFeed(
                store,
                "alpha",
                afterId = 0L,
                send = {},
                onSendFailed = {},
                heartbeat = {
                    slowPulseIsVirtual.set(Thread.currentThread().isVirtual)
                    slowPulse.countDown()
                    releaseSlow.await()
                },
                heartbeatIntervalMillis = 10,
            )
        slow.start()
        try {
            assertThat(slowPulse.await(2, TimeUnit.SECONDS)).isTrue()
            assertThat(slowPulseIsVirtual.get()).isTrue()
            val fast =
                EventFeed(
                    store,
                    "beta",
                    afterId = 0L,
                    send = {},
                    onSendFailed = {},
                    heartbeat = { throw java.io.IOException("the client disconnected") },
                    heartbeatIntervalMillis = 10,
                )
            fast.start()

            awaitListeners(1)
        } finally {
            releaseSlow.countDown()
            slow.close()
        }
    }

    @Test
    fun `sends no pulse and ends the heartbeat thread after close`() {
        val pulses = AtomicInteger()
        val pulseThread = AtomicReference<Thread?>(null)
        val pulseSeen = CountDownLatch(1)
        val feed =
            EventFeed(
                store,
                "alpha",
                afterId = 0L,
                send = {},
                onSendFailed = {},
                heartbeat = {
                    pulseThread.set(Thread.currentThread())
                    pulses.incrementAndGet()
                    pulseSeen.countDown()
                },
                heartbeatIntervalMillis = 10,
            )
        feed.start()

        assertThat(pulseSeen.await(2, TimeUnit.SECONDS)).isTrue()
        feed.close()
        val pulsesAtClose = pulses.get()
        val thread = pulseThread.get()!!
        thread.join(2_000)
        Thread.sleep(100)

        assertThat(thread.isAlive).isFalse()
        assertThat(pulses.get()).isEqualTo(pulsesAtClose)
    }

    private fun awaitListeners(expected: Int) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(2)
        while (System.nanoTime() < deadline && store.listenerCount() != expected) {
            Thread.sleep(10)
        }
        assertThat(store.listenerCount()).isEqualTo(expected)
    }

}

private class ListEventStore : EventStore {
    private val events = mutableListOf<StoredEvent>()
    private val listeners = mutableListOf<(StoredEvent) -> Unit>()

    fun add(event: NewEvent) {
        events += StoredEvent(events.size + 1L, event.kind, event.product, event.at, event.detail)
    }

    fun notifyWith(id: Long) {
        val event = events.single { it.id == id }
        listeners.toList().forEach { it(event) }
    }

    fun listenerCount(): Int = listeners.size

    override fun append(event: NewEvent): StoredEvent {
        add(event)
        return events.last()
    }

    override fun after(product: String, afterId: Long): List<StoredEvent> =
        events.filter { it.product == product && it.id > afterId }

    override fun subscribe(listener: (StoredEvent) -> Unit): AutoCloseable {
        listeners += listener
        return AutoCloseable { listeners -= listener }
    }
}
