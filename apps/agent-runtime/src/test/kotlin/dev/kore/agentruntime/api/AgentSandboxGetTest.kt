package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private fun unknown(id: String) =
    "No agent sandbox with id $id. List the agent sandboxes of the suborg with list to see the ids."

class AgentSandboxGetTest {
    @Test
    fun `with agent-runtime api enabled false, GET of one id answers 404`() = withApi(enabled = false) {
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false))

        mvc.perform(get("/api/v1/agent-sandboxes/sbx-1")).andExpect(status().isNotFound)
    }

    @Test
    fun `GET of one id answers 200 with the view`() = withApi {
        start()

        mvc.perform(get("/api/v1/agent-sandboxes/sbx-1"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.id").value("sbx-1"))
            .andExpect(jsonPath("$.suborg").value("factory"))
            .andExpect(jsonPath("$.state").value("HELD"))
    }

    @Test
    fun `GET of an unknown id or a hidden one answers 404 with the code SANDBOX_NOT_FOUND`() =
        withApi(caller = Caller("session-2", "factory", emptySet())) {
            service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false))

            listOf("sbx-9", "sbx-1", "a b").forEach { id ->
                mvc.perform(get("/api/v1/agent-sandboxes/{id}", id)).refuses(404, "SANDBOX_NOT_FOUND", unknown(id))
            }
        }

    @Test
    fun `GET of an expired agent sandbox answers 410 with SANDBOX_EXPIRED, and 404 when it is hidden`() = withApi {
        listOf("session-1", "session-2").forEachIndexed { index, holder ->
            service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", holder, false))
            assertThrows(ArchiveNotConfirmed::class.java) { service.expire("sbx-${index + 1}") { true } }
        }

        mvc.perform(get("/api/v1/agent-sandboxes/sbx-1")).refuses(
            410,
            "SANDBOX_EXPIRED",
            "blocked: agent sandbox expired; start a new one with harness session spawn",
        )
        mvc.perform(get("/api/v1/agent-sandboxes/sbx-2")).refuses(404, "SANDBOX_NOT_FOUND", unknown("sbx-2"))
    }
}
