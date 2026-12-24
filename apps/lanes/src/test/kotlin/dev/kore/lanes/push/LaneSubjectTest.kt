package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LaneSubjectTest {
    @Test
    fun `accepts a request with spend and currency both null`() {
        assertThat(sampleSubject(spendCents = null, currency = null).requests.single().spendCents).isNull()
    }

    @Test
    fun `accepts a request with spend and currency both set`() {
        assertThat(sampleSubject(spendCents = 250, currency = "USD").requests.single().currency).isEqualTo("USD")
    }

    @Test
    fun `refuses a request whose spend is set and whose currency is null`() {
        assertThatThrownBy { sampleSubject(spendCents = 250, currency = null) }
            .hasMessageContaining("spendCents and currency are null together")
            .hasMessageContaining("Set both to null")
    }

    @Test
    fun `refuses a request whose currency is set and whose spend is null`() {
        assertThatThrownBy { sampleSubject(spendCents = null, currency = "USD") }
            .hasMessageContaining("spendCents and currency are null together")
    }
}
