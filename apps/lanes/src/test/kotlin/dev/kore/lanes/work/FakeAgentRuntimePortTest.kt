package dev.kore.lanes.work

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FakeAgentRuntimePortTest {
    private val port = FakeAgentRuntimePort()

    @Test
    fun `refuses a give when work is not held`() {
        val result = port.give("sandbox-id", 123, "digest-abc")

        assertThat(result).isInstanceOf(GiveResult.Refused::class.java)
        val refused = result as GiveResult.Refused
        assertThat(refused.code).isEqualTo("work-not-held")
    }

    @Test
    fun `accepts a give when work is held`() {
        port.holdWork("sandbox-id", 123, "digest-abc", state = "working")

        val result = port.give("sandbox-id", 123, "digest-abc")

        assertThat(result).isInstanceOf(GiveResult.Started::class.java)
        val started = result as GiveResult.Started
        assertThat(started.state.ticket).isEqualTo(123)
        assertThat(started.state.state).isEqualTo("working")
    }

    @Test
    fun `refuses a take when work is not held`() {
        val result = port.take("sandbox-id")

        assertThat(result).isInstanceOf(TakeResult.Refused::class.java)
        val refused = result as TakeResult.Refused
        assertThat(refused.code).isEqualTo("work-not-found")
    }

    @Test
    fun `returns work result on take when held`() {
        port.holdWork("sandbox-id", 123, "digest-abc", state = "checked", code = "result-code", digest = "result-digest")

        val result = port.take("sandbox-id")

        assertThat(result).isInstanceOf(TakeResult.Done::class.java)
        val done = result as TakeResult.Done
        assertThat(done.code).isEqualTo("result-code")
        assertThat(done.digest).isEqualTo("result-digest")
    }

    @Test
    fun `records give and take calls`() {
        port.holdWork("sandbox-id", 123, "digest-abc")
        port.give("sandbox-id", 123, "digest-abc")
        port.take("sandbox-id")

        assertThat(port.recordedCalls).hasSize(2)
        assertThat(port.recordedCalls[0]).isInstanceOf(WorkCall.Give::class.java)
        assertThat(port.recordedCalls[1]).isInstanceOf(WorkCall.Take::class.java)
    }
}
