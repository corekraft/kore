package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private class ActingCluster(
    private val pods: FakeSandboxCluster = FakeSandboxCluster(),
) : SandboxCluster by pods, SandboxActions {
    val done = mutableListOf<String>()
    val suspended = mutableSetOf<String>()
    var broken = false

    override fun suspend(id: String) {
        record("suspend $id")
        suspended += id
    }

    override fun resume(id: String) {
        record("resume $id")
        suspended -= id
    }

    private fun record(call: String) {
        if (broken) throw SandboxActionFailed("Run kubectl-ate get actor.")
        done += call
    }
}

private fun Api.held(holder: String = "session-1") =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", holder, false)).id

private fun Api.act(id: String, action: String): ResultActions =
    mvc.perform(post("/api/v1/agent-sandboxes/$id/$action"))

class AgentSandboxActionsTest {
    private val cluster = ActingCluster()
    private val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }

    @Test
    fun `the holder suspends and resumes its agent sandbox`() = withApi(cluster = cluster) {
        val id = held()

        act(id, "suspend").andExpect(status().isOk).andExpect(jsonPath("$.runState").value("SUSPENDED"))
        act(id, "resume").andExpect(status().isOk).andExpect(jsonPath("$.runState").value("RUNNING"))

        assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
    }

    @Test
    fun `a steerer suspends and resumes an agent sandbox that it does not hold`() =
        withApi(cluster = cluster, caller = Caller("lead-1", "factory", setOf("sbx-1"))) {
            val id = held()

            act(id, "suspend").andExpect(status().isOk)
            act(id, "resume").andExpect(status().isOk)

            assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
        }

    @Test
    fun `a caller of the same suborg that neither holds nor steers suspends and resumes nothing`() =
        withApi(cluster = cluster, caller = Caller("session-2", "factory", emptySet())) {
            val id = held()

            listOf("suspend", "resume").forEach { act(id, it).andExpect(status().isNotFound) }

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a caller that does not see the agent sandbox gets 404 and nothing happens`() =
        withApi(cluster = cluster, caller = Caller("other", "elsewhere", emptySet())) {
            val id = held()

            listOf("suspend", "resume").forEach { act(id, it).andExpect(status().isNotFound) }

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a stopped agent sandbox is not suspended`() = withApi(cluster = cluster, archive = confirming) {
        val id = held()
        service.stop(id)

        act(id, "suspend").andExpect(status().isConflict).andExpect(jsonPath("$.code").value("SANDBOX_NOT_HELD"))

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `an agent sandbox with no confirmed archive asks for the stop again, not for a new start`() =
        withApi(cluster = cluster) {
            val id = held()
            assertThrows(ArchiveNotConfirmed::class.java) { service.stop(id) }

            act(id, "resume").refuses(
                409,
                "SANDBOX_NOT_HELD",
                "blocked: the agent sandbox $id is not stopped yet, because its archive is not confirmed; " +
                    "send the stop again",
            ).andExpect(jsonPath("$.detail.id").value(id))
        }

    @Test
    fun `a cluster that cannot do these calls says so`() = withApi {
        val id = held()

        act(id, "suspend").andExpect(status().isUnprocessableContent)
            .andExpect(jsonPath("$.code").value("ACTION_NOT_AVAILABLE"))
    }

    @Test
    fun `a call that the cluster does not do answers 502 and may be sent again`() = withApi(cluster = cluster) {
        val id = held()
        cluster.broken = true

        act(id, "suspend").andExpect(status().isBadGateway)
            .andExpect(jsonPath("$.code").value("ACTION_FAILED"))
            .andExpect(jsonPath("$.retry").value(true))
            .andExpect(jsonPath("$.message", not(containsString("kubectl"))))
    }

    @Test
    fun `a suspend or a resume that is sent two times answers the same both times`() = withApi(cluster = cluster) {
        val id = held()

        listOf("suspend" to "SUSPENDED", "resume" to "RUNNING").forEach { (action, state) ->
            repeat(2) {
                act(id, action).andExpect(status().isOk).andExpect(jsonPath("$.runState").value(state))
                assertEquals(state == "SUSPENDED", id in cluster.suspended)
            }
        }
    }
}
