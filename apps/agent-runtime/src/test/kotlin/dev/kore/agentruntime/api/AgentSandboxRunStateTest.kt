package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val RUN_CALL_BODY = "The body is not a run call. Send a JSON object with the string requestId, " +
    "which is a new id for each call, and the integer runVersion that get gives, such as " +
    "{\"requestId\": \"req-1\", \"runVersion\": 0}."

private const val REQUEST_ID_LIMIT = "The field requestId must be 1 to 128 characters with no control character. " +
    "Send a new requestId for each call, such as a UUID."

private fun runCallBody(requestId: String, runVersion: Int) =
    """{"requestId": "$requestId", "runVersion": $runVersion}"""

private fun Api.heldSandbox(): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)).id

class AgentSandboxRunStateTest {
    private val cluster = ActingCluster()

    @Test
    fun `a late suspend after a resume changes nothing and answers the current run state`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()
            runStateCall(id, "suspend", "req-1", 0).andExpect(status().isOk)
            runStateCall(id, "resume", "req-2", 1).andExpect(status().isOk)

            runStateCall(id, "suspend", "req-3", 0)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("RUN_STATE_STALE"))
                .andExpect(jsonPath("$.detail.id").value(id))
                .andExpect(jsonPath("$.detail.runState").value("RUNNING"))
                .andExpect(jsonPath("$.detail.runVersion").value(2))

            assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
        }

    @Test
    fun `a suspend whose record cannot be written publishes no run state, and its repeat then answers the new one`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()
            cluster.failWrites = true

            runStateCall(id, "suspend", "req-1", 0).andExpect(status().isBadGateway)
            mvc.perform(get("/api/v1/agent-sandboxes/$id"))
                .andExpect(jsonPath("$.runState").value("RUNNING"))
                .andExpect(jsonPath("$.runVersion").value(0))

            cluster.failWrites = false
            runStateCall(id, "suspend", "req-1", 0)
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.runState").value("SUSPENDED"))
                .andExpect(jsonPath("$.runVersion").value(1))
        }

    @Test
    fun `a resume that names the requestId of the last suspend is refused, and runs nothing`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()
            runStateCall(id, "suspend", "req-1", 0).andExpect(status().isOk)

            runStateCall(id, "resume", "req-1", 1)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("REQUEST_ID_REUSED"))
                .andExpect(jsonPath("$.detail.id").value(id))

            assertEquals(listOf("suspend $id"), cluster.done)
        }

    @Test
    fun `a new agent sandbox answers the run state RUNNING at version 0 in get`() = withApi(cluster = cluster) {
        val id = heldSandbox()

        mvc.perform(get("/api/v1/agent-sandboxes/$id"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.runState").value("RUNNING"))
            .andExpect(jsonPath("$.runVersion").value(0))
    }

    @Test
    fun `a new agent sandbox answers the run state RUNNING at version 0 in list`() = withApi(cluster = cluster) {
        val id = heldSandbox()

        mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.sandboxes[0].id").value(id))
            .andExpect(jsonPath("$.sandboxes[0].runState").value("RUNNING"))
            .andExpect(jsonPath("$.sandboxes[0].runVersion").value(0))
    }

    @Test
    fun `get and list give the run state and version of a suspended agent sandbox`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()
            runStateCall(id, "suspend", "req-1", 0).andExpect(status().isOk)

            mvc.perform(get("/api/v1/agent-sandboxes/$id"))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.runState").value("SUSPENDED"))
                .andExpect(jsonPath("$.runVersion").value(1))
            mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory"))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.sandboxes[0].id").value(id))
                .andExpect(jsonPath("$.sandboxes[0].runState").value("SUSPENDED"))
                .andExpect(jsonPath("$.sandboxes[0].runVersion").value(1))
        }

    @Test
    fun `a call whose body is unreadable or misses a field is refused, and runs nothing`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()

            act(id, "suspend").refuses(400, "FIELD_INVALID", RUN_CALL_BODY)
            act(id, "suspend", """{"requestId": "req-1", "runVersion": "abc"}""")
                .refuses(400, "FIELD_INVALID", RUN_CALL_BODY)
            act(id, "suspend", """{"runVersion": 0}""").refuses(
                400,
                "FIELD_INVALID",
                "The field requestId is missing or empty. Send a new requestId for each call, such as a UUID.",
            )
            act(id, "resume", """{"requestId": "req-1"}""").refuses(
                400,
                "FIELD_INVALID",
                "The field runVersion is missing. Send the runVersion that get gives.",
            )

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a requestId of 128 characters is accepted, and one of 129 is refused as a field, and runs nothing`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()

            act(id, "suspend", runCallBody("a".repeat(128), 0)).andExpect(status().isOk)
            act(id, "resume", runCallBody("b".repeat(129), 1)).refuses(400, "FIELD_INVALID", REQUEST_ID_LIMIT)

            assertEquals(listOf("suspend $id"), cluster.done)
        }

    @Test
    fun `an empty requestId, or one with a control character, is refused as a field, and runs nothing`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()

            act(id, "suspend", runCallBody("", 0)).refuses(
                400,
                "FIELD_INVALID",
                "The field requestId is missing or empty. Send a new requestId for each call, such as a UUID.",
            )
            act(id, "suspend", runCallBody("req\\u0001", 0)).refuses(400, "FIELD_INVALID", REQUEST_ID_LIMIT)

            assertEquals(emptyList<String>(), cluster.done)
        }
}
