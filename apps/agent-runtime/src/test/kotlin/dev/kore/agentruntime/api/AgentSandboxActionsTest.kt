package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.sandbox.ActorTerminal
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import org.junit.jupiter.api.Assertions.assertEquals
import java.net.URI
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private class ActingCluster(
    private val pods: FakeSandboxCluster = FakeSandboxCluster(),
) : SandboxCluster by pods, SandboxActions {
    val done = mutableListOf<String>()
    var broken = false

    override fun suspend(id: String) = record("suspend $id")

    override fun resume(id: String) = record("resume $id")

    override fun run(id: String, command: String): CommandResult {
        record("run $id $command")
        return CommandResult("out\n", "err\n", 3)
    }

    override fun terminal(id: String, name: String, key: String, rows: Int, cols: Int): ActorTerminal {
        record("terminal $id $name")
        throw SandboxActionFailed("no actor in this test")
    }

    private fun record(call: String) {
        if (broken) throw SandboxActionFailed("Substrate did not do it. Try again.")
        done += call
    }
}

private fun Api.held(holder: String = "session-1") =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", holder, false)).id

private fun Api.act(id: String, action: String, body: String? = null): ResultActions {
    val request = post("/api/v1/agent-sandboxes/$id/$action")
    return mvc.perform(if (body == null) request else request.contentType(MediaType.APPLICATION_JSON).content(body))
}

private fun Api.terminal(id: String, query: String = ""): ResultActions = mvc.perform(
    get(URI.create("/api/v1/agent-sandboxes/$id/terminal$query")).header("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ=="),
)

class AgentSandboxActionsTest {
    private val cluster = ActingCluster()
    private val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }

    @Test
    fun `the holder suspends and resumes its agent sandbox`() = withApi(cluster = cluster) {
        val id = held()

        act(id, "suspend").andExpect(status().isOk).andExpect(jsonPath("$.actorState").value("SUSPENDED"))
        act(id, "resume").andExpect(status().isOk).andExpect(jsonPath("$.actorState").value("RUNNING"))

        assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
    }

    @Test
    fun `the holder runs a command and gets its output and exit code`() = withApi(cluster = cluster) {
        val id = held()

        act(id, "commands", """{"command": "echo out"}""")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.stdout").value("out\n"))
            .andExpect(jsonPath("$.stderr").value("err\n"))
            .andExpect(jsonPath("$.exitCode").value(3))

        assertEquals(listOf("run $id echo out"), cluster.done)
    }

    @Test
    fun `a caller that sees the agent sandbox and does not hold it runs no command`() =
        withApi(cluster = cluster, caller = Caller("lead-1", "factory", setOf("sbx-1"))) {
            val id = held()

            act(id, "commands", """{"command": "echo out"}""").refuses(
                403,
                "NOT_THE_HOLDER",
                "Only the holder of the agent sandbox $id runs commands in it.",
            )

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a caller that does not see the agent sandbox gets 404 and nothing happens`() =
        withApi(cluster = cluster, caller = Caller("other", "elsewhere", emptySet())) {
            val id = held()

            listOf("suspend", "resume").forEach { act(id, it).andExpect(status().isNotFound) }
            act(id, "commands", """{"command": "id"}""").andExpect(status().isNotFound)

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a caller that sees the agent sandbox and does not hold it opens no terminal`() =
        withApi(cluster = cluster, caller = Caller("lead-1", "factory", setOf("sbx-1"))) {
            val id = held()

            terminal(id).refuses(403, "NOT_THE_HOLDER", "Only the holder of the agent sandbox $id runs commands in it.")

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a caller that does not see the agent sandbox gets 404 for its terminal`() =
        withApi(cluster = cluster, caller = Caller("other", "elsewhere", emptySet())) {
            terminal(held()).andExpect(status().isNotFound)

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `the holder opens the terminal that it names`() = withApi(cluster = cluster) {
        val id = held()

        terminal(id, "?name=build").andExpect(status().isBadGateway)

        assertEquals(listOf("terminal $id build"), cluster.done)
    }

    @Test
    fun `a terminal name that would change the request to the actor is refused`() = withApi(cluster = cluster) {
        terminal(held(), "?name=a%20HTTP/1.1").andExpect(status().isBadRequest)

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `a stopped agent sandbox runs no command`() = withApi(cluster = cluster, archive = confirming) {
        val id = held()
        service.stop(id)

        act(id, "commands", """{"command": "id"}""").andExpect(status().isConflict)
            .andExpect(jsonPath("$.code").value("SANDBOX_NOT_HELD"))

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `an empty command is refused`() = withApi(cluster = cluster) {
        act(held(), "commands", """{"command": " "}""").andExpect(status().isBadRequest)

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `a cluster that cannot do these calls says so`() = withApi {
        val id = held()

        act(id, "suspend").andExpect(status().isUnprocessableContent)
            .andExpect(jsonPath("$.code").value("ACTION_NOT_AVAILABLE"))
        act(id, "commands", """{"command": "id"}""").andExpect(status().isUnprocessableContent)
    }

    @Test
    fun `a call that the cluster does not do answers 502 and may be sent again`() = withApi(cluster = cluster) {
        val id = held()
        cluster.broken = true

        act(id, "suspend").refuses(502, "ACTION_FAILED", "Substrate did not do it. Try again.", retry = true)
    }
}
