package dev.kore.lanes.timeline

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class InMemoryTimelineStoreTest {
    private val store = InMemoryTimelineStore()

    @Test
    fun `keeps each line that the caller added for a request, in order`() {
        val first = line("first")
        val other = line("other")
        val second = line("second")

        store.append("alpha-1", first)
        store.append("beta-1", other)
        store.append("alpha-1", second)

        assertThat(store.lines("alpha-1")).containsExactly(first, second)
        assertThat(store.lines("beta-1")).containsExactly(other)
        assertThat(store.lines("missing-1")).isEmpty()
    }

    private fun line(text: String) =
        TimelineLine(
            at = "2026-12-23T12:00:00Z",
            rule = "move-grilling",
            event = "ci-finished",
            before = "received",
            after = "grilling",
            result = "fired",
            text = text,
        )
}
