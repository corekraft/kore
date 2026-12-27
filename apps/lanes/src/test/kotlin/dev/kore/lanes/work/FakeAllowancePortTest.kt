package dev.kore.lanes.work

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FakeAllowancePortTest {
    private val port = FakeAllowancePort()

    @Test
    fun `refuses gives when not configured to allow`() {
        val result = port.allowGive("sandbox-id", 123)

        assertThat(result).isInstanceOf(AllowanceResult.Refused::class.java)
        val refused = result as AllowanceResult.Refused
        assertThat(refused.code).isEqualTo("work-not-allowed")
    }

    @Test
    fun `allows configured gives`() {
        port.allow("sandbox-id", 123)

        val result = port.allowGive("sandbox-id", 123)

        assertThat(result).isInstanceOf(AllowanceResult.Allowed::class.java)
    }

    @Test
    fun `records all calls to allowGive`() {
        port.allowGive("sandbox-id", 123)
        port.allowGive("sandbox-id", 124)
        port.allowGive("sandbox-id", 123)

        assertThat(port.recordedCalls).hasSize(3)
        assertThat(port.recordedCalls[0].sandboxId).isEqualTo("sandbox-id")
        assertThat(port.recordedCalls[0].ticketNumber).isEqualTo(123)
        assertThat(port.recordedCalls[1].ticketNumber).isEqualTo(124)
        assertThat(port.recordedCalls[2].ticketNumber).isEqualTo(123)
    }
}
