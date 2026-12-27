package dev.kore.lanes.work

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class WorkServiceTest {
    private val allowance = FakeAllowancePort()
    private val agentRuntime = FakeAgentRuntimePort()
    private val service = WorkService(allowance, agentRuntime)

    @Test
    fun `refuses a give when the default allowance refuses`() {
        val result = service.give("sandbox-id", 123)

        assertThat(result).isInstanceOf(GiveResult.Refused::class.java)
        val refused = result as GiveResult.Refused
        assertThat(refused.code).isEqualTo("work-not-allowed")
    }

    @Test
    fun `gives a ticket when allowance allows and agent-runtime accepts`() {
        allowance.allow("sandbox-id", 123)

        val result = service.give("sandbox-id", 123)

        assertThat(result).isInstanceOf(GiveResult.Started::class.java)
        val started = result as GiveResult.Started
        assertThat(started.state.ticket).isEqualTo(123)
        assertThat(started.state.state).isEqualTo("working")
    }

    @Test
    fun `returns the agent-runtime refusal code when it refuses`() {
        allowance.allow("sandbox-id", 123)
        allowance.allow("sandbox-id", 124)

        service.give("sandbox-id", 123)
        val result = service.give("sandbox-id", 124)

        assertThat(result).isInstanceOf(GiveResult.Refused::class.java)
        val refused = result as GiveResult.Refused
        assertThat(refused.code).isEqualTo("WORK_BUSY")
    }

    @Test
    fun `takes a result from agent-runtime`() {
        allowance.allow("sandbox-id", 123)
        service.give("sandbox-id", 123)
        agentRuntime.setWorkState("sandbox-id", "checked", digest = "result-digest", base = "result-base", files = listOf("file1.txt"))

        val result = service.take("sandbox-id")

        assertThat(result).isInstanceOf(TakeResult.Done::class.java)
        val done = result as TakeResult.Done
        assertThat(done.ticket).isEqualTo(123)
        assertThat(done.base).isEqualTo("result-base")
        assertThat(done.digest).isEqualTo("result-digest")
        assertThat(done.files).containsExactly("file1.txt")
    }

    @Test
    fun `returns agent-runtime refusal code when take fails`() {
        val result = service.take("sandbox-id")

        assertThat(result).isInstanceOf(TakeResult.Refused::class.java)
        val refused = result as TakeResult.Refused
        assertThat(refused.code).isEqualTo("WORK_NO_RESULT")
    }
}
