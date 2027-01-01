package dev.kore.lanes.stream

import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class SubscriberLanesTest {
    private val lanes = SubscriberLanes()

    private fun stored(id: Long) =
        StoredEvent(id, "claim-made", "alpha", "2026-12-31T09:00:00Z", emptyMap())

    private fun waitUntil(condition: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        while (!condition() && System.nanoTime() < deadline) Thread.sleep(5)
    }

    @Test
    fun `ends a lane that holds LANE_CAPACITY events it has not sent, and tells its caller once`() {
        val release = CountDownLatch(1)
        val endedCalls = AtomicInteger()
        val subscription =
            lanes.subscribe(
                { release.await(5, TimeUnit.SECONDS) },
                { endedCalls.incrementAndGet() },
            )

        try {
            (1L..LANE_CAPACITY + 2L).forEach { lanes.publish(stored(it)) }
            waitUntil { endedCalls.get() > 0 }

            assertThat(endedCalls.get()).isEqualTo(1)
        } finally {
            release.countDown()
            subscription.close()
        }
    }

    @Test
    fun `keeps a lane open with LANE_CAPACITY unread events`() {
        val release = CountDownLatch(1)
        val endedCalls = AtomicInteger()
        val subscription =
            lanes.subscribe(
                { release.await(5, TimeUnit.SECONDS) },
                { endedCalls.incrementAndGet() },
            )

        try {
            (1L..LANE_CAPACITY.toLong()).forEach { lanes.publish(stored(it)) }

            assertThat(endedCalls.get()).isZero()
        } finally {
            release.countDown()
            subscription.close()
        }
    }

    @Test
    fun `stops telling a caller once it closes its subscription`() {
        val heard = CopyOnWriteArrayList<Long>()
        val subscription = lanes.subscribe({ heard += it.id }, {})

        lanes.publish(stored(1))
        waitUntil { heard.isNotEmpty() }
        subscription.close()
        lanes.publish(stored(2))
        Thread.sleep(100)

        assertThat(heard).containsExactly(1L)
    }
}
