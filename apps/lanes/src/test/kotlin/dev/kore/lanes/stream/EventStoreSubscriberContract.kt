package dev.kore.lanes.stream

import java.io.IOException
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
abstract class EventStoreSubscriberContract {
    protected abstract fun newStore(): EventStore

    @Test
    fun `ends a blocked caller whose lane fills, and a second caller gets every event`() {
        val store = newStore()
        val release = CountDownLatch(1)
        val blockedHeard = CopyOnWriteArrayList<Long>()
        val secondHeard = CopyOnWriteArrayList<Long>()
        store.subscribe(listener = {
            blockedHeard += it.id
            release.await(BLOCK_LIMIT_SECONDS, TimeUnit.SECONDS)
        })
        store.subscribe(listener = { secondHeard += it.id })

        try {
            val appended = appendMoreThanAnyLaneHolds(store) { appendedSoFar ->
                waitUntil(WAIT_LIMIT_MILLIS) { secondHeard.size == appendedSoFar }
            }
            waitUntil(WAIT_LIMIT_MILLIS) { secondHeard.size == appended.size }
            release.countDown()
            waitUntil(SETTLE_LIMIT_MILLIS) { blockedHeard.size == appended.size }

            assertThat(secondHeard).containsExactlyElementsOf(appended)
            assertThat(blockedHeard.size).isLessThan(appended.size)
        } finally {
            release.countDown()
        }
    }

    @Test
    fun `logs once, with the reason, when it ends a blocked caller`(output: CapturedOutput) {
        val store = newStore()
        val release = CountDownLatch(1)
        store.subscribe(listener = { release.await(BLOCK_LIMIT_SECONDS, TimeUnit.SECONDS) })

        try {
            appendMoreThanAnyLaneHolds(store)
            waitUntil(WAIT_LIMIT_MILLIS) { output.all.contains(FULL_LANE_REASON) }

            assertThat(Regex(Regex.escape(FULL_LANE_REASON)).findAll(output.all).count()).isEqualTo(1)
        } finally {
            release.countDown()
        }
    }

    @Test
    fun `tells a blocked caller once that its stream ended`() {
        val store = newStore()
        val release = CountDownLatch(1)
        val endedCalls = AtomicInteger()
        store.subscribe(
            listener = { release.await(BLOCK_LIMIT_SECONDS, TimeUnit.SECONDS) },
            onEnded = { endedCalls.incrementAndGet() },
        )

        try {
            appendMoreThanAnyLaneHolds(store)
            waitUntil(WAIT_LIMIT_MILLIS) { endedCalls.get() > 0 }

            assertThat(endedCalls.get()).isEqualTo(1)
        } finally {
            release.countDown()
        }
    }

    @Test
    fun `names the kept limit in the log line when it ends a blocked caller`(output: CapturedOutput) {
        val store = newStore()
        val release = CountDownLatch(1)
        store.subscribe(listener = { release.await(BLOCK_LIMIT_SECONDS, TimeUnit.SECONDS) })

        try {
            appendMoreThanAnyLaneHolds(store)
            waitUntil(WAIT_LIMIT_MILLIS) { output.all.contains(FULL_LANE_REASON) }

            assertThat(output.all).contains("keptLimit", PostgresEventStore.DEFAULT_KEPT_LIMIT.toString())
        } finally {
            release.countDown()
        }
    }

    @Test
    fun `resumes a caller that ended on a full lane with its last id, and it gets each missing event once, in order`() {
        val store = newStore()
        val stall = CountDownLatch(1)
        val connectionDown = AtomicBoolean(false)
        val ended = CountDownLatch(1)
        val held = CopyOnWriteArrayList<Long>()
        val first =
            EventFeed(
                store,
                "alpha",
                afterId = 0L,
                send = { stored ->
                    if (connectionDown.get()) throw IOException("the connection is closed")
                    held += stored.id
                    if (held.size == RECEIVED_BEFORE_STALL) {
                        stall.await(BLOCK_LIMIT_SECONDS, TimeUnit.SECONDS)
                    }
                },
                onSendFailed = {},
                onStreamEnded = { ended.countDown() },
            )
        first.start()

        val appended = appendMoreThanAnyLaneHolds(store, kind = STREAMED_KIND)
        try {
            assertThat(ended.await(WAIT_LIMIT_MILLIS, TimeUnit.MILLISECONDS)).isTrue()
        } finally {
            connectionDown.set(true)
            stall.countDown()
        }
        first.close()

        val resumed = CopyOnWriteArrayList<Long>()
        val second = EventFeed(store, "alpha", afterId = held.last(), send = { resumed += it.id }, onSendFailed = {})
        second.start()
        second.close()

        assertThat(held).hasSize(RECEIVED_BEFORE_STALL)
        assertThat(held + resumed).containsExactlyElementsOf(appended)
    }

    private fun appendMoreThanAnyLaneHolds(store: EventStore, kind: String = CLAIM_KIND, pace: (Int) -> Unit = {}): List<Long> {
        val appender: ExecutorService = Executors.newSingleThreadExecutor()
        try {
            return appender.submit<List<Long>> {
                val ids = mutableListOf<Long>()
                while (ids.size < MORE_THAN_ANY_LANE_HOLDS) {
                    ids += store.append(event(kind))!!.id
                    if (ids.size % APPENDS_PER_PACE == 0) pace(ids.size)
                }
                ids
            }.get(APPEND_LIMIT_SECONDS, TimeUnit.SECONDS)
        } finally {
            appender.shutdownNow()
        }
    }

    private fun event(kind: String) =
        NewEvent(kind = kind, product = "alpha", at = "2026-12-31T09:00:00Z", detail = mapOf("claim" to "c-1"))

    private fun waitUntil(limitMillis: Long, condition: () -> Boolean) {
        val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(limitMillis)
        while (!condition() && System.nanoTime() < deadline) Thread.sleep(5)
    }

    private companion object {
        const val MORE_THAN_ANY_LANE_HOLDS = 1_500
        const val APPENDS_PER_PACE = 500
        const val CLAIM_KIND = "claim-made"
        const val STREAMED_KIND = "slot-free"
        const val BLOCK_LIMIT_SECONDS = 10L
        const val APPEND_LIMIT_SECONDS = 10L
        const val WAIT_LIMIT_MILLIS = 5_000L
        const val SETTLE_LIMIT_MILLIS = 1_000L
        const val FULL_LANE_REASON = "its lane is full"
        const val RECEIVED_BEFORE_STALL = 10
    }
}
