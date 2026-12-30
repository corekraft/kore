package dev.kore.lanes.stream

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class EventStreamControllerTest {
    @Test
    fun `refuses a stream over the limit, until one of the open streams ends`() {
        val open = OpenStreams(limit = 2)
        assertThat(open.tryOpen()).isTrue()
        assertThat(open.tryOpen()).isTrue()

        assertThat(open.tryOpen()).isFalse()

        open.release()
        assertThat(open.tryOpen()).isTrue()
    }
}
