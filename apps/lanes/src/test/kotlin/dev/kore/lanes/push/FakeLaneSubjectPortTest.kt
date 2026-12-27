package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FakeLaneSubjectPortTest {
    @Test
    fun `records each push in the order it was made`() {
        val port = FakeLaneSubjectPort()
        val first = sampleSubject()
        val second = sampleSubject(spendCents = 90, currency = "USD")

        assertThat(port.push(first)).isEqualTo(PushResult.Accepted)
        port.push(second)

        assertThat(port.pushes).containsExactly(first, second)
    }
}
