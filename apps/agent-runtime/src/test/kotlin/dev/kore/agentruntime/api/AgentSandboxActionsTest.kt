package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.sandbox.ActorNotListening
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxTerminal
import dev.kore.agentruntime.sandbox.TerminalsFull
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.RouterChannel
import java.io.InputStream
import java.io.OutputStream
import java.net.Socket
import java.net.URI
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.hamcrest.Matchers.startsWith
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

internal class ActingCluster(
    private val pods: FakeSandboxCluster = FakeSandboxCluster(),
) : SandboxCluster by pods, SandboxActions {
    val done = mutableListOf<String>()
    val suspended = mutableSetOf<String>()
    var broken = false
    var failWrites = false
    var listening = true
    var listenRetry = true
    var listenCause = "The agent sandbox did not take a connection after its resume."
    var listenOutput = ""

    override fun remember(record: SandboxRecord) {
        if (failWrites) throw SandboxActionFailed("The record of the agent sandbox cannot be written.")
        pods.remember(record)
    }
    var sends = true
    var mute = false
    var full = false
    var opens = false

    override fun suspend(id: String) {
        record("suspend $id")
        suspended += id
    }

    override fun resume(id: String) {
        record("resume $id")
        suspended -= id
        if (!listening) {
            throw ActorNotListening(
                "$listenCause $listenOutput",
                retry = listenRetry,
                mayHaveRun = false,
                withoutOutput = listenCause,
            )
        }
    }

    override fun run(id: String, command: String): CommandResult {
        if (mute) throw SandboxActionUnavailable()
        record("run $id $command")
        return CommandResult("out\n", "err\n", 3)
    }

    override fun terminal(id: String, name: String, key: String, rows: Int, cols: Int, person: Boolean): SandboxTerminal {
        record("terminal $id $name")
        if (full) throw TerminalsFull(8)
        if (!opens) throw SandboxActionFailed("Run kubectl-ate get actor.")
        return object : SandboxTerminal {
            override val accept = "abc"
            override val fromSandbox = InputStream.nullInputStream()
            override val toSandbox = OutputStream.nullOutputStream()

            override fun close() {
                done += "closed $id"
            }
        }
    }

    private fun record(call: String) {
        if (broken) throw SandboxActionFailed("Run kubectl-ate get actor.", mayHaveRun = sends && call.startsWith("run"))
        done += call
    }
}

private class Later(var now: Instant = Instant.parse("2026-12-22T08:00:00Z")) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private const val SWITCHED_ANSWER = "HTTP/1.1 101 Switching Protocols\r\n" +
    "Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n\r\n"

private class SwitchedRouter : Socket() {
    private val answer = SWITCHED_ANSWER.byteInputStream()

    override fun getInputStream(): InputStream = answer

    override fun getOutputStream(): OutputStream = OutputStream.nullOutputStream()

    override fun setSoTimeout(timeout: Int) = Unit

    override fun setKeepAlive(on: Boolean) = Unit

    override fun close() = Unit
}

private class RoutedTerminals(private val channel: RouterChannel) :
    SandboxCluster by FakeSandboxCluster(), SandboxActions {
    var opened = 0

    override fun suspend(id: String) = Unit

    override fun resume(id: String) = Unit

    override fun run(id: String, command: String) = CommandResult("", "", 0)

    override fun terminal(id: String, name: String, key: String, rows: Int, cols: Int, person: Boolean) =
        channel.terminal("sandbox-$id", name, key, rows, cols, person).also { opened++ }
}

private fun Api.held(holder: String = "session-1") =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", holder, false)).id

internal fun Api.act(id: String, action: String, body: String? = null): ResultActions {
    val request = post("/api/v1/agent-sandboxes/$id/$action")
    return mvc.perform(if (body == null) request else request.contentType(MediaType.APPLICATION_JSON).content(body))
}

internal fun Api.runStateCall(id: String, action: String, requestId: String, runVersion: Long): ResultActions =
    act(id, action, """{"requestId": "$requestId", "runVersion": $runVersion}""")

internal val UPGRADE_HEADERS = mapOf(
    "Upgrade" to "websocket",
    "Connection" to "Upgrade",
    "Sec-WebSocket-Version" to "13",
    "Sec-WebSocket-Key" to "dGhlIHNhbXBsZSBub25jZQ==",
)

internal fun MockHttpServletRequestBuilder.upgrading(headers: Map<String, String> = UPGRADE_HEADERS) =
    apply { headers.forEach { (name, value) -> header(name, value) } }

private fun Api.terminal(
    id: String,
    query: String = "",
    headers: Map<String, String> = UPGRADE_HEADERS,
): ResultActions = mvc.perform(get(URI.create("/api/v1/agent-sandboxes/$id/terminal$query")).upgrading(headers))

class AgentSandboxActionsTest {
    private val cluster = ActingCluster()
    private val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }

    private fun withSuspendOn(check: Api.() -> Unit) =
        withApi(cluster = cluster, suspendEnabled = true, check = check)

    @Test
    fun `a caller that sees the agent sandbox and does not hold it opens no terminal`() =
        withApi(cluster = cluster, caller = Caller("lead-1", "factory", setOf("sbx-1"))) {
            val id = held()

            terminal(id).andExpect(status().isForbidden).andExpect(jsonPath("$.code").value("NOT_THE_HOLDER"))

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a caller that neither holds nor steers gets 404 for the terminal`() =
        withApi(cluster = cluster, caller = Caller("session-2", "factory", emptySet())) {
            terminal(held()).andExpect(status().isNotFound)

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `the holder's terminal fails with a retry when the sandbox cluster cannot open it`() = withApi(cluster = cluster) {
        val id = held()

        terminal(id, "?name=build").andExpect(status().isBadGateway).andExpect(jsonPath("$.retry").value(true))

        assertEquals(listOf("terminal $id build"), cluster.done)
    }

    @Test
    fun `a terminal whose connection cannot be upgraded is closed, so its place is free again`() =
        withApi(cluster = cluster) {
            cluster.opens = true
            val id = held()

            runCatching { terminal(id) }

            assertEquals(listOf("terminal $id main", "closed $id"), cluster.done)
        }

    @Test
    fun `a terminal whose upgrade fails gives its place on the router back to the next terminal`() {
        val channel = RouterChannel(
            { SwitchedRouter() },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalSessions = 2),
        )

        val routed = RoutedTerminals(channel)

        withApi(cluster = routed) {
            val id = held()

            repeat(2) { runCatching { terminal(id) } }
        }

        assertEquals(2, routed.opened)
    }

    @Test
    fun `a terminal past the cap answers 429, and says when to send the call again`() = withApi(cluster = cluster) {
        cluster.full = true

        terminal(held()).andExpect(status().isTooManyRequests)
            .andExpect(jsonPath("$.code").value("TERMINALS_FULL"))
            .andExpect(jsonPath("$.retry").value(true))
            .andExpect(jsonPath("$.message", containsString("after a terminal of the service closes")))
    }

    @Test
    fun `an agent client with no terminal slot is told that a new call cannot succeed`() {
        val channel = RouterChannel(
            { SwitchedRouter() },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalSessions = 1),
        )

        withApi(cluster = RoutedTerminals(channel)) {
            terminal(held()).andExpect(status().isTooManyRequests)
                .andExpect(jsonPath("$.retry").value(false))
                .andExpect(jsonPath("$.message", not(containsString("0 terminals"))))
                .andExpect(jsonPath("$.message", containsString("leaves agent clients no terminal slot")))
                .andExpect(jsonPath("$.message", containsString("agent-runtime.substrate.terminal-sessions")))
        }
    }

    @Test
    fun `a terminal size that is not a number names the parameter and opens no terminal`() =
        withApi(cluster = cluster) {
            terminal(held(), "?rows=abc").andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))
                .andExpect(jsonPath("$.message", containsString("rows is not a whole number. Send a whole number")))

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a bad terminal name, or a request that is no websocket, opens no terminal`() = withApi(cluster = cluster) {
        val id = held()

        terminal(id, "?name=_build").andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.message", startsWith("The query parameter name is not valid. Send a name")))
            .andExpect(jsonPath("$.message", containsString("starts with a letter or a digit")))
        mvc.perform(get(URI.create("/api/v1/agent-sandboxes/$id/terminal"))).andExpect(status().isBadRequest)

        assertEquals(emptyList<String>(), cluster.done)
    }

    @ParameterizedTest(name = "a GET whose {0} header is \"{1}\" is no websocket upgrade and opens no terminal")
    @CsvSource(
        "Upgrade, ''",
        "Upgrade, h2c",
        "Connection, ''",
        "Connection, keep-alive",
        "Sec-WebSocket-Version, ''",
        "Sec-WebSocket-Version, 8",
    )
    fun noUpgrade(header: String, value: String) = withApi(cluster = cluster) {
        val id = held()

        terminal(id, headers = UPGRADE_HEADERS + (header to value)).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.code").value("FIELD_INVALID"))
            .andExpect(jsonPath("$.detail.field").value(header))

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `the upgrade headers count without regard to case, and Connection may list more`() = withApi(cluster = cluster) {
        val id = held()
        val headers = UPGRADE_HEADERS + ("Upgrade" to "WebSocket") + ("Connection" to "keep-alive, UPGRADE")

        terminal(id, headers = headers).andExpect(status().isBadGateway)

        assertEquals(listOf("terminal $id main"), cluster.done)
    }

    @Test
    fun `with suspend off, no agent sandbox is suspended, and resume still works`() = withApi(cluster = cluster) {
        val id = held()

        runStateCall(id, "suspend", "req-1", 0).refuses(
            422,
            "ACTION_NOT_AVAILABLE",
            "blocked: suspend is off on this service, because a suspend writes the memory of an agent sandbox " +
                "to a snapshot; leave it running, or stop it",
        )
        runStateCall(id, "resume", "req-2", 0).andExpect(status().isOk)

        assertEquals(listOf("resume $id"), cluster.done)
    }

    @Test
    fun `the holder suspends and resumes its agent sandbox`() = withSuspendOn {
        val id = held()

        runStateCall(id, "suspend", "req-1", 0)
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.runState").value("SUSPENDED"))
            .andExpect(jsonPath("$.runVersion").value(1))
        runStateCall(id, "resume", "req-2", 1)
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.runState").value("RUNNING"))
            .andExpect(jsonPath("$.runVersion").value(2))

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
    fun `a steerer suspends and resumes an agent sandbox that it does not hold`() =
        withApi(suspendEnabled = true, cluster = cluster, caller = Caller("lead-1", "factory", setOf("sbx-1"))) {
            val id = held()

            runStateCall(id, "suspend", "req-1", 0).andExpect(status().isOk)
            runStateCall(id, "resume", "req-2", 1).andExpect(status().isOk)

            assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
        }

    @Test
    fun `a caller of the same suborg that neither holds nor steers does nothing`() =
        withApi(cluster = cluster, caller = Caller("session-2", "factory", emptySet())) {
            val id = held()

            listOf("suspend", "resume").forEach { runStateCall(id, it, "req-1", 0).andExpect(status().isNotFound) }
            act(id, "commands", """{"command": "id"}""").andExpect(status().isNotFound)

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a caller that sees the agent sandbox and does not hold it runs no command`() =
        withApi(cluster = cluster, caller = Caller("lead-1", "factory", setOf("sbx-1"))) {
            val id = held()

            act(id, "commands", """{"command": "echo out"}""").refuses(
                403,
                "NOT_THE_HOLDER",
                "Only the holder of the agent sandbox $id runs commands and opens terminals in it. " +
                    "Ask the holder, or start an agent sandbox that you hold.",
            )

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a caller that does not see the agent sandbox gets 404 and nothing happens`() =
        withApi(cluster = cluster, caller = Caller("other", "elsewhere", emptySet())) {
            val id = held()

            listOf("suspend", "resume").forEach { runStateCall(id, it, "req-1", 0).andExpect(status().isNotFound) }
            act(id, "commands", """{"command": "id"}""").andExpect(status().isNotFound)

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a stopped agent sandbox is not suspended and runs no command`() = withApi(cluster = cluster, archive = confirming) {
        val id = held()
        service.stop(id)

        listOf(runStateCall(id, "suspend", "req-1", 0), act(id, "commands", """{"command": "id"}""")).forEach {
            it.andExpect(status().isConflict).andExpect(jsonPath("$.code").value("SANDBOX_NOT_HELD"))
        }

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `an empty command is refused`() = withApi(cluster = cluster) {
        act(held(), "commands", """{"command": " "}""").andExpect(status().isBadRequest)

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `an agent sandbox with no confirmed archive asks for the stop again, not for a new start`() =
        withApi(cluster = cluster) {
            val id = held()
            assertThrows(ArchiveNotConfirmed::class.java) { service.stop(id) }

            runStateCall(id, "resume", "req-1", 0).refuses(
                409,
                "SANDBOX_NOT_HELD",
                "blocked: the agent sandbox $id is not stopped yet, because its archive is not confirmed; " +
                    "send the stop again",
            ).andExpect(jsonPath("$.detail.id").value(id))
        }

    @Test
    fun `a cluster that cannot do these calls says so`() = withApi {
        val id = held()

        runStateCall(id, "suspend", "req-1", 0).andExpect(status().isUnprocessableContent)
            .andExpect(jsonPath("$.code").value("ACTION_NOT_AVAILABLE"))
        act(id, "commands", """{"command": "id"}""").andExpect(status().isUnprocessableContent)
            .andExpect(jsonPath("$.message").value(
                "blocked: this cluster runs no command in an agent sandbox; ask the owner of agent-runtime",
            ))
    }

    @Test
    fun `a body without a command says which field to send`() = withApi(cluster = cluster) {
        act(held(), "commands", "{}").refuses(
            400,
            "FIELD_INVALID",
            "The body is not a command request. Send a JSON object with the string command, " +
                "such as {\"command\": \"uname -a\"}.",
        )
    }

    private val clock = Later()

    @Test
    fun `a command that runs postpones the idle expiry, and a refused command does not`() =
        withApi(cluster = cluster, clock = clock) {
            val id = held()
            val lastActive = { service.records("factory").single().lastActiveAt }
            val started = clock.now

            clock.now = started.plusSeconds(60)
            cluster.mute = true
            act(id, "commands", """{"command": "id"}""").andExpect(status().isUnprocessableContent)
            assertEquals(started, lastActive())

            cluster.mute = false
            act(id, "commands", """{"command": "id"}""").andExpect(status().isOk)
            assertEquals(clock.now, lastActive())
        }

    @Test
    fun `a call that the cluster does not do answers 502 and may be sent again`() = withSuspendOn {
        val id = held()
        cluster.broken = true

        runStateCall(id, "suspend", "req-1", 0).andExpect(status().isBadGateway)
            .andExpect(jsonPath("$.code").value("ACTION_FAILED"))
            .andExpect(jsonPath("$.retry").value(true))
            .andExpect(jsonPath("$.message", not(containsString("kubectl"))))
    }

    @Test
    fun `a command that the cluster does not confirm answers that it may have run`() = withApi(cluster = cluster) {
        val id = held()
        cluster.broken = true

        act(id, "commands", """{"command": "id"}""").refuses(
            502,
            "ACTION_FAILED",
            "The sandbox cluster did not confirm the command, and it may have run. Look at its effect before " +
                "you send it again; the service log names the cause.",
        )
    }

    @Test
    fun `a command that was not sent may be sent again`() = withApi(cluster = cluster) {
        val id = held()
        cluster.broken = true
        cluster.sends = false

        act(id, "commands", """{"command": "id"}""").andExpect(jsonPath("$.retry").value(true))
    }

    @Test
    fun `a suspend or a resume that is sent two times with one requestId runs one time and answers the same both times`() =
        withSuspendOn {
            val id = held()

            repeat(2) {
                runStateCall(id, "suspend", "req-1", 0).andExpect(status().isOk)
                    .andExpect(jsonPath("$.runState").value("SUSPENDED")).andExpect(jsonPath("$.runVersion").value(1))
            }
            repeat(2) {
                runStateCall(id, "resume", "req-2", 1).andExpect(status().isOk)
                    .andExpect(jsonPath("$.runState").value("RUNNING")).andExpect(jsonPath("$.runVersion").value(2))
            }

            assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
        }
}
