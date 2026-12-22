package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.FakeArchivePort
import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxStopTest {
    @Test
    fun `with the flag off, DELETE of one id answers 404`() = withApi(enabled = false, archive = FakeArchivePort()) {
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false))

        mvc.perform(delete("/api/v1/agent-sandboxes/sbx-1")).andExpect(status().isNotFound)
    }

    @Test
    fun `DELETE answers 200 with the view in the state GONE after a confirmed archive`() =
        withApi(archive = FakeArchivePort()) {
            start()

            mvc.perform(delete("/api/v1/agent-sandboxes/sbx-1"))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.id").value("sbx-1"))
                .andExpect(jsonPath("$.state").value("GONE"))
        }

    @Test
    fun `DELETE answers 409 with the code ARCHIVE_NOT_CONFIRMED and the message of the refusal when the archive fails`() =
        withApi(archive = FakeArchivePort(failing = setOf("sbx-1"))) {
            start()

            mvc.perform(delete("/api/v1/agent-sandboxes/sbx-1"))
                .refuses(
                    409,
                    "ARCHIVE_NOT_CONFIRMED",
                    "blocked: archive not confirmed for sbx-1; the agent sandbox stays until it is; " +
                        "fix the archive and run stop again (archive: the archive store is down)",
                )
        }
}
