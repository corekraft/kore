package dev.kore.lanes.work

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FakeAgentRuntimePortTest {
    private val port = FakeAgentRuntimePort()

    @Test
    fun `gives a ticket and starts work`() {
        val result = port.give("sandbox-id", 123)

        assertThat(result).isInstanceOf(GiveResult.Started::class.java)
        val started = result as GiveResult.Started
        assertThat(started.state.ticket).isEqualTo(123)
        assertThat(started.state.state).isEqualTo("working")
    }

    @Test
    fun `returns state when same ticket is given again`() {
        port.give("sandbox-id", 123)
        port.setWorkState("sandbox-id", "checked", digest = "d1")

        val result = port.give("sandbox-id", 123)

        assertThat(result).isInstanceOf(GiveResult.Started::class.java)
        val started = result as GiveResult.Started
        assertThat(started.state.state).isEqualTo("checked")
        assertThat(started.state.digest).isEqualTo("d1")
    }

    @Test
    fun `refuses with WORK_BUSY when different ticket is given`() {
        port.give("sandbox-id", 123)

        val result = port.give("sandbox-id", 124)

        assertThat(result).isInstanceOf(GiveResult.Refused::class.java)
        val refused = result as GiveResult.Refused
        assertThat(refused.code).isEqualTo("WORK_BUSY")
    }

    @Test
    fun `refuses a take when work is not held`() {
        val result = port.take("sandbox-id")

        assertThat(result).isInstanceOf(TakeResult.Refused::class.java)
        val refused = result as TakeResult.Refused
        assertThat(refused.code).isEqualTo("WORK_NO_RESULT")
    }

    @Test
    fun `refuses take when work state is not checked`() {
        port.give("sandbox-id", 123)

        val result = port.take("sandbox-id")

        assertThat(result).isInstanceOf(TakeResult.Refused::class.java)
        val refused = result as TakeResult.Refused
        assertThat(refused.code).isEqualTo("WORK_NO_RESULT")
    }

    @Test
    fun `returns work result on take when checked`() {
        port.give("sandbox-id", 123)
        port.setWorkState("sandbox-id", "checked", digest = "d1", base = "b1", files = listOf("f1.txt"))

        val result = port.take("sandbox-id")

        assertThat(result).isInstanceOf(TakeResult.Done::class.java)
        val done = result as TakeResult.Done
        assertThat(done.ticket).isEqualTo(123)
        assertThat(done.base).isEqualTo("b1")
        assertThat(done.digest).isEqualTo("d1")
        assertThat(done.files).containsExactly("f1.txt")
    }

    @Test
    fun `records give and take calls`() {
        port.give("sandbox-id", 123)
        port.setWorkState("sandbox-id", "checked")
        port.take("sandbox-id")

        assertThat(port.recordedCalls).hasSize(2)
        assertThat(port.recordedCalls[0]).isInstanceOf(WorkCall.Give::class.java)
        assertThat(port.recordedCalls[1]).isInstanceOf(WorkCall.Take::class.java)
    }
}
