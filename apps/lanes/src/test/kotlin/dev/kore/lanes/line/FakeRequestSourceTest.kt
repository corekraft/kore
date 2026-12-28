package dev.kore.lanes.line

import java.time.Duration
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FakeRequestSourceTest {
    private val start = Instant.parse("2026-12-25T10:00:00Z")
    private var clock = start
    private val first = SourceRequest("lanes", "1", "First", "https://example.test/1", Station.GRILLING, null)
    private val second = SourceRequest("lanes", "2", "Second", "https://example.test/2", Station.LIVE, null)

    @Test
    fun `returns every request that a test holds, in full, with the time the read started`() {
        val source = FakeRequestSource { clock }.apply { hold(listOf(first, second)) }

        assertThat(source.read()).isEqualTo(RequestRead.Done(listOf(first, second), start))
    }

    @Test
    fun `returns no request before a test holds any`() {
        val source = FakeRequestSource { clock }

        assertThat(source.read()).isEqualTo(RequestRead.Done(emptyList(), start))
    }

    @Test
    fun `stamps each read with the clock at the start of that read`() {
        val source = FakeRequestSource { clock }

        clock = start.plus(Duration.ofMinutes(5))

        assertThat(source.read()).isEqualTo(RequestRead.Done(emptyList(), start.plus(Duration.ofMinutes(5))))
    }
}
