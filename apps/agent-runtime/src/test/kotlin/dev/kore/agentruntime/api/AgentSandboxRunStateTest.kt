package dev.kore.agentruntime.api

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.kore.agentruntime.sandbox.SandboxRequest
import org.hamcrest.Matchers.containsString
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val RUN_CALL_BODY = "The body is not a run call. Send a JSON object with the string requestId, " +
    "which is a new id for each call, and the integer runVersion that get gives, such as " +
    "{\"requestId\": \"req-1\", \"runVersion\": 0}."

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
    fun `a resume whose sandbox takes no connection answers RUNNING at the new version, and says how to resume`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()
            runStateCall(id, "suspend", "req-1", 0).andExpect(status().isOk)
            cluster.listening = false

            runStateCall(id, "resume", "req-2", 1)
                .andExpect(status().isBadGateway)
                .andExpect(jsonPath("$.code").value("SANDBOX_NOT_LISTENING"))
                .andExpect(jsonPath("$.retry").value(true))
                .andExpect(jsonPath("$.message").value(containsString("RUNNING at runVersion 2")))
                .andExpect(jsonPath("$.message").value(containsString("with a new requestId and that runVersion")))
                .andExpect(jsonPath("$.detail.id").value(id))
                .andExpect(jsonPath("$.detail.runState").value("RUNNING"))
                .andExpect(jsonPath("$.detail.runVersion").value(2))

            mvc.perform(get("/api/v1/agent-sandboxes/$id"))
                .andExpect(jsonPath("$.runState").value("RUNNING"))
                .andExpect(jsonPath("$.runVersion").value(2))

            cluster.listening = true
            runStateCall(id, "resume", "req-3", 2)
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.runVersion").value(3))
        }

    @Test
    fun `a resume whose sandbox takes no connection, and may not be sent again, says not to send it again`() =
        withApi(cluster = cluster, suspendEnabled = true) {
            val id = heldSandbox()
            runStateCall(id, "suspend", "req-1", 0).andExpect(status().isOk)
            cluster.listening = false
            cluster.listenRetry = false

            runStateCall(id, "resume", "req-2", 1)
                .andExpect(status().isBadGateway)
                .andExpect(jsonPath("$.code").value("SANDBOX_NOT_LISTENING"))
                .andExpect(jsonPath("$.retry").value(false))
                .andExpect(jsonPath("$.message").value(containsString("Do not send the resume again")))
        }

    @Test
    fun `a resume that takes no connection and may not be sent again logs the cause, and no output of the command`() {
        val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
        val appender = ListAppender<ILoggingEvent>().apply { start() }
        root.addAppender(appender)
        try {
            withApi(cluster = cluster, suspendEnabled = true) {
                val id = heldSandbox()
                runStateCall(id, "suspend", "req-1", 0).andExpect(status().isOk)
                cluster.listening = false
                cluster.listenRetry = false
                cluster.listenCause = "The agent sandbox did not take a connection after its resume. " +
                    "atenet-router answered 503 for the agent sandbox of this start. Read the log of atenet-router."
                cluster.listenOutput = "planted-command-output"

                runStateCall(id, "resume", "req-2", 1)
                    .andExpect(status().isBadGateway)
                    .andExpect(jsonPath("$.retry").value(false))
            }
        } finally {
            root.detachAppender(appender)
        }

        val logged = appender.list.single { "takes no connection" in it.formattedMessage }.formattedMessage
        assertTrue("answered 503" in logged, logged)
        assertFalse("planted-command-output" in logged, logged)
    }
}
