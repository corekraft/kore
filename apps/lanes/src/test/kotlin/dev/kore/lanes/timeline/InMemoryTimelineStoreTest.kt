package dev.kore.lanes.timeline

import java.time.Instant
import java.util.concurrent.Callable
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class InMemoryTimelineStoreTest {
    private val store = InMemoryTimelineStore()

    @Test
    fun `keeps each line that the caller added for a request, in order`() {
        val first = line("first")
        val other = line("other", lineId = "event-2")
        val second = line("second", lineId = "event-3")

        assertThat(store.add("alpha-1", first, first)).isEqualTo(AddLineResult.Stored)
        assertThat(store.add("beta-1", other, other)).isEqualTo(AddLineResult.Stored)
        assertThat(store.add("alpha-1", second, second)).isEqualTo(AddLineResult.Stored)

        assertThat(store.lines("alpha-1")).containsExactly(first, second)
        assertThat(store.lines("beta-1")).containsExactly(other)
        assertThat(store.lines("missing-1")).isEmpty()
    }

    @Test
    fun `keeps one line when a second send has the same lineId`() {
        val first = line("first", lineId = "event-1")
        val second = first.copy(at = Instant.parse("2026-12-23T12:01:00Z"), text = "second")

        assertThat(store.add("alpha-1", first, first)).isEqualTo(AddLineResult.Stored)
        assertThat(store.add("alpha-1", second, second)).isEqualTo(AddLineResult.Repeated)

        assertThat(store.lines("alpha-1")).containsExactly(first)
    }

    @Test
    fun `answers Conflict when the same request and lineId carries another rule, event, before, after or result`() {
        val first = line("first", lineId = "event-1")
        val variations =
            mapOf(
                "rule" to first.copy(rule = "other-rule"),
                "event" to first.copy(event = "slot-free"),
                "before" to first.copy(before = "grilling"),
                "after" to first.copy(after = "live"),
                "result" to first.copy(result = TimelineResult.REFUSED),
            )

        variations.forEach { (field, other) ->
            val store = InMemoryTimelineStore()
            store.add("alpha-1", first, first)

            assertThat(store.add("alpha-1", other, other)).describedAs(field).isEqualTo(AddLineResult.Conflict)
            assertThat(store.lines("alpha-1")).describedAs(field).containsExactly(first)
        }
    }

    @Test
    fun `keeps lines with the same lineId under another request`() {
        val alpha = line("alpha", lineId = "event-1")
        val beta = line("beta", lineId = "event-1")

        assertThat(store.add("alpha-1", alpha, alpha)).isEqualTo(AddLineResult.Stored)
        assertThat(store.add("beta-1", beta, beta)).isEqualTo(AddLineResult.Stored)

        assertThat(store.lines("alpha-1")).containsExactly(alpha)
        assertThat(store.lines("beta-1")).containsExactly(beta)
    }

    @Test
    fun `answers Conflict when two events differ only after character 160`() {
        val rawFirst = line("first").copy(event = "x".repeat(160) + "a")
        val rawSecond = line("first").copy(event = "x".repeat(160) + "b")
        val stored = rawFirst.copy(event = "x".repeat(159) + "…")

        assertThat(store.add("alpha-1", rawFirst, stored)).isEqualTo(AddLineResult.Stored)
        assertThat(store.add("alpha-1", rawSecond, stored)).isEqualTo(AddLineResult.Conflict)

        assertThat(store.lines("alpha-1")).containsExactly(stored)
    }

    @Test
    fun `answers Conflict when two lines carry different secret values in event`() {
        val rawFirst = line("first").copy(event = "token ghp_aaaaaaaaaaaaaaaaaaaa")
        val rawSecond = line("first").copy(event = "token ghp_bbbbbbbbbbbbbbbbbbbb")
        val stored = rawFirst.copy(event = "[refused text]")

        assertThat(store.add("alpha-1", rawFirst, stored)).isEqualTo(AddLineResult.Stored)
        assertThat(store.add("alpha-1", rawSecond, stored)).isEqualTo(AddLineResult.Conflict)

        assertThat(store.lines("alpha-1")).containsExactly(stored)
    }

    @Test
    fun `stores one line when two threads add the same lineId at the same time`() {
        val start = CyclicBarrier(2)
        val pool = Executors.newFixedThreadPool(2)
        try {
            val line = line("same", lineId = "event-1")
            val results =
                (1..2)
                    .map { pool.submit(Callable { start.await(); store.add("alpha-1", line, line) }) }
                    .map { it.get(60, TimeUnit.SECONDS) }

            assertThat(results).containsExactlyInAnyOrder(AddLineResult.Stored, AddLineResult.Repeated)
            assertThat(store.lines("alpha-1")).containsExactly(line)
        } finally {
            pool.shutdownNow()
        }
    }

    private fun line(text: String, lineId: String = "event-1:move-grilling") =
        TimelineLine(
            lineId = lineId,
            at = Instant.parse("2026-12-23T12:00:00Z"),
            rule = "move-grilling",
            event = "ci-finished",
            before = "received",
            after = "grilling",
            result = TimelineResult.FIRED,
            text = text,
        )
}
