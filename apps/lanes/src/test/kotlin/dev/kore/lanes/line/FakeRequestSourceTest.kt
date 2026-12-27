package dev.kore.lanes.line

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FakeRequestSourceTest {
    private val first = SourceRequest("lanes", "1", "First", "https://example.test/1", Station.GRILLING, null)
    private val second = SourceRequest("lanes", "2", "Second", "https://example.test/2", Station.LIVE, null)

    @Test
    fun `returns every request that a test holds, in full`() {
        val source = FakeRequestSource().apply { hold(listOf(first, second)) }

        assertThat(source.read()).isEqualTo(RequestRead.Done(listOf(first, second)))
    }

    @Test
    fun `returns no request before a test holds any`() {
        val source = FakeRequestSource()

        assertThat(source.read()).isEqualTo(RequestRead.Done(emptyList()))
    }
}
