package dev.kore.lanes.stream

import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

abstract class EventStoreSubscriberContract {
    protected abstract fun newStore(): EventStore

    private fun event(kind: String = "claim-made") =
        NewEvent(kind = kind, product = "alpha", at = "2026-12-31T09:00:00Z", detail = mapOf("claim" to "c-1"))

    private fun waitUntil(condition: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        while (!condition() && System.nanoTime() < deadline) Thread.sleep(5)
    }

    @Test
    fun `returns from append before a slow listener finishes, and a fast listener hears the event meanwhile`() {
        val store = newStore()
        val release = CountDownLatch(1)
        val slowFinished = AtomicBoolean(false)
        val fastHeard = CopyOnWriteArrayList<Long>()
        val slow = store.subscribe(listener = {
            release.await(5, TimeUnit.SECONDS)
            slowFinished.set(true)
        })
        val fast = store.subscribe(listener = { fastHeard += it.id })

        try {
            val stored = requireNotNull(store.append(event()))
            waitUntil { fastHeard.isNotEmpty() }

            assertThat(fastHeard).containsExactly(stored.id)
            assertThat(slowFinished.get()).isFalse()
        } finally {
            release.countDown()
            slow.close()
            fast.close()
        }
    }

    @Test
    fun `a listener that throws does not stop another listener from hearing the appended event`() {
        val store = newStore()
        val heard = CopyOnWriteArrayList<Long>()
        val broken = store.subscribe(listener = { throw IllegalStateException("the listener is broken") })
        val healthy = store.subscribe(listener = { heard += it.id })

        try {
            val stored = requireNotNull(store.append(event()))
            waitUntil { heard.isNotEmpty() }

            assertThat(heard).containsExactly(stored.id)
        } finally {
            broken.close()
            healthy.close()
        }
    }
}
