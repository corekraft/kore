package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private fun Api.heldSandbox(): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)).id

class AgentSandboxRunStateTest {
    @Test
    fun `a new agent sandbox answers the run state RUNNING at version 0 in get`() = withApi {
        val id = heldSandbox()

        mvc.perform(get("/api/v1/agent-sandboxes/$id"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.runState").value("RUNNING"))
            .andExpect(jsonPath("$.runVersion").value(0))
    }

    @Test
    fun `a new agent sandbox answers the run state RUNNING at version 0 in list`() = withApi {
        val id = heldSandbox()

        mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.sandboxes[0].id").value(id))
            .andExpect(jsonPath("$.sandboxes[0].runState").value("RUNNING"))
            .andExpect(jsonPath("$.sandboxes[0].runVersion").value(0))
    }
}
