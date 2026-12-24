package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRequest
import java.nio.file.Files
import java.nio.file.Path
import java.util.Base64
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.json.JsonMapper

private const val ONE = "/api/v1/agent-sandboxes/{id}"

private val OPEN_TO_AN_AGENT_CLIENT = setOf(
    "get /api/v1/agent-sandboxes",
    "post /api/v1/agent-sandboxes",
    "get /api/v1/agent-sandboxes/owner-notices",
    "get $ONE",
    "delete $ONE",
    "post $ONE/suspend",
    "post $ONE/resume",
)

private val REFUSED_TO_AN_AGENT_CLIENT = mapOf(
    "post $ONE/commands" to """{"command": "id"}""",
    "get $ONE/terminal" to "",
)

private const val SOCKET_KEY_HEADER = "Sec-WebSocket-Key"

private fun socketKey() = Base64.getEncoder().encodeToString(ByteArray(16))

private fun refusal(id: String) =
    "blocked: the agent sandbox $id is marked for sign-in, so no agent client runs a command or opens a " +
        "terminal in it; start an agent sandbox without signIn to run commands, or get, list or stop this one"

private fun Api.marked() = service
    .start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true))
    .id

class AgentSandboxMarkedTest {
    private val cluster = ActingCluster()
    private val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }

    @Test
    fun `the holder that started a marked agent sandbox runs no command in it`() = withApi(cluster = cluster) {
        val id = marked()

        act(id, "commands", """{"command": "id"}""")
            .refuses(403, "SANDBOX_MARKED", refusal(id))
            .andExpect(jsonPath("$.detail.id").value(id))

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `a steerer of a marked agent sandbox is not told to ask the holder`() =
        withApi(cluster = cluster, caller = Caller("lead-1", "factory", setOf("sbx-1"))) {
            val id = marked()

            act(id, "commands", """{"command": "id"}""").refuses(403, "SANDBOX_MARKED", refusal(id))

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `an agent client opens no terminal in a marked agent sandbox, also the one that started it`() =
        withApi(cluster = cluster) {
            val id = marked()

            mvc.perform(get("/api/v1/agent-sandboxes/$id/terminal").header(SOCKET_KEY_HEADER, socketKey()))
                .refuses(403, "SANDBOX_MARKED", refusal(id))

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `an agent client still gets, lists and stops a marked agent sandbox`() =
        withApi(cluster = cluster, archive = confirming) {
            val one = "/api/v1/agent-sandboxes/${marked()}"

            mvc.perform(get(one)).andExpect(status().isOk).andExpect(jsonPath("$.signIn").value(true))
            mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory"))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.sandboxes.length()").value(1))
            mvc.perform(delete(one)).andExpect(status().isOk).andExpect(jsonPath("$.state").value("GONE"))
        }

    @Test
    fun `a marked agent sandbox that is archiving is refused as not held`() {
        val failing = ArchivePort { ArchiveResult.Failed("no storage") }

        withApi(cluster = cluster, archive = failing) {
            val id = marked()
            mvc.perform(delete("/api/v1/agent-sandboxes/$id"))

            act(id, "commands", """{"command": "id"}""")
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("SANDBOX_NOT_HELD"))

            assertEquals(emptyList<String>(), cluster.done)
        }
    }

    @Test
    fun `the contract holds no route that is not named open or refused for an agent client`() {
        val file = JsonMapper.builder().build().readTree(Files.readString(Path.of("openapi/agent-runtime.openapi.json")))
        val routes = file.path("paths").properties().flatMap { (path, operations) ->
            operations.propertyNames().map { "$it $path" }
        }

        assertEquals(routes.toSet(), OPEN_TO_AN_AGENT_CLIENT + REFUSED_TO_AN_AGENT_CLIENT.keys)
    }

    @Test
    fun `each route that is named refused refuses a marked agent sandbox and reaches no action`() =
        withApi(cluster = cluster) {
            val id = marked()

            REFUSED_TO_AN_AGENT_CLIENT.forEach { (route, body) ->
                val (verb, path) = route.split(" ")
                val call = request(HttpMethod.valueOf(verb.uppercase()), path.replace("{id}", id))

                call.header("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")

                mvc.perform(call.contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isForbidden)
                    .andExpect(jsonPath("$.code").value("SANDBOX_MARKED"))
            }

            assertEquals(emptyList<String>(), cluster.done)
        }
}
