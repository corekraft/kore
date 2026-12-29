package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.FakeArchivePort
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxState
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxStopTest {
    @Test
    fun `with the flag off, DELETE of one id still stops it`() = withApi(flags = off, archive = FakeArchivePort()) {
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false))

        mvc.perform(delete("/api/v1/agent-sandboxes/sbx-1"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("GONE"))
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
                    "blocked: archive not confirmed for sbx-1, because the archive store did not confirm it; " +
                        "the agent sandbox stays until it is; fix the archive and run stop again",
                    retry = true,
                )
        }
}

class AgentSandboxStopRefusalTest {
    private val archive = FakeArchivePort(failing = setOf("sbx-1"))

    @Test
    fun `DELETE of an agent sandbox that the caller cannot see answers 404 and stops nothing`() =
        withApi(archive = archive) {
            service.start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-2", false))

            mvc.perform(delete("/api/v1/agent-sandboxes/sbx-1")).refuses(
                404,
                "SANDBOX_NOT_FOUND",
                "No agent sandbox with id sbx-1. List the agent sandboxes of the suborg with list to see the ids.",
            )

            assertEquals(SandboxState.HELD, service.list("factory").single().state)
            assertEquals(emptyList<String>(), archive.asked)
        }

    @Test
    fun `DELETE of an expired agent sandbox answers 410 with SANDBOX_EXPIRED`() = withApi(archive = archive) {
        start()
        assertThrows(ArchiveNotConfirmed::class.java) { service.expire("sbx-1") { true } }

        mvc.perform(delete("/api/v1/agent-sandboxes/sbx-1")).refuses(
            410,
            "SANDBOX_EXPIRED",
            "blocked: agent sandbox expired; start a new one with harness session spawn",
        )

        assertEquals(listOf("sbx-1"), archive.asked)
        assertEquals(SandboxState.ARCHIVING, service.list("factory").single().state)
    }
}
