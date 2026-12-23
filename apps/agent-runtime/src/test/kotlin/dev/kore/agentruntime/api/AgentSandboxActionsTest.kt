package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.MemoryCommandMarks
import dev.kore.agentruntime.sandbox.CommandMarks
import dev.kore.agentruntime.sandbox.CommandLog
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxService
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import java.util.UUID
import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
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
    var sends = true
    var mute = false
    var unwritable = false
    var lost = false
    var meanwhile: () -> Unit = {}
    val written = mutableListOf<Int>()

    override fun remember(record: SandboxRecord) {
        if (unwritable) throw SandboxActionFailed("The record cannot be written.")
        written += record.run.version
    }

    override fun suspend(id: String) {
        record("suspend $id")
        suspended += id
    }

    override fun resume(id: String) {
        record("resume $id")
        suspended -= id
    }

    override fun run(id: String, command: String): CommandResult {
        if (mute) throw SandboxActionUnavailable()
        record("run $id $command")
        meanwhile()
        if (lost) throw SandboxActionFailed("No answer.", mayHaveRun = true)
        return CommandResult("out $command\n", "err\n", 3)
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

private fun Api.held(holder: String = "session-1") =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", holder, false)).id

private fun Api.act(id: String, action: String, body: String? = null): ResultActions {
    val request = post("/api/v1/agent-sandboxes/$id/$action")
    request.header("Idempotency-Key", UUID.randomUUID().toString())
    val sent = body ?: """{"version": ${service.runVersion(id)}}"""
    return mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(sent))
}

private fun SandboxService.runVersion(id: String): Int =
    list("factory").firstOrNull { it.id == id }?.runVersion ?: 0

private fun Api.command(id: String, command: String, key: String?): ResultActions {
    val request = post("/api/v1/agent-sandboxes/$id/commands")
        .contentType(MediaType.APPLICATION_JSON)
        .content("""{"command": "$command"}""")
    return mvc.perform(if (key == null) request else request.header("Idempotency-Key", key))
}

private fun Api.turn(id: String, action: String, version: Int, key: String): ResultActions = mvc.perform(
    post("/api/v1/agent-sandboxes/$id/$action")
        .header("Idempotency-Key", key)
        .contentType(MediaType.APPLICATION_JSON)
        .content("""{"version": $version}"""),
)

class AgentSandboxActionsTest {
    private val cluster = ActingCluster()
    private val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }

    private fun withSuspendOn(check: Api.() -> Unit) =
        withApi(cluster = cluster, suspendEnabled = true, check = check)

    @Test
    fun `with suspend off, no agent sandbox is suspended, and resume still works`() = withApi(cluster = cluster) {
        val id = held()

        act(id, "suspend").refuses(
            422,
            "ACTION_NOT_AVAILABLE",
            "blocked: suspend is off on this service, because a suspend writes the memory of an agent sandbox " +
                "to a snapshot; leave it running, or stop it",
        )
        act(id, "resume").andExpect(status().isOk)

        assertEquals(listOf("resume $id"), cluster.done)
    }

    @Test
    fun `the holder suspends and resumes its agent sandbox`() = withSuspendOn {
        val id = held()

        act(id, "suspend").andExpect(status().isOk).andExpect(jsonPath("$.runState").value("SUSPENDED"))
        act(id, "resume").andExpect(status().isOk).andExpect(jsonPath("$.runState").value("RUNNING"))

        assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
    }

    @Test
    fun `a late suspend after a resume changes nothing, and the answer gives the current run state`() = withSuspendOn {
        val id = held()
        turn(id, "suspend", 0, "key-a").andExpect(jsonPath("$.version").value(1))
        turn(id, "resume", 1, "key-b").andExpect(jsonPath("$.version").value(2))

        turn(id, "suspend", 0, "key-a").refuses(
            409,
            "RUN_STATE_CHANGED",
            "blocked: the run state of the agent sandbox $id changed: it is RUNNING at version 2; read it " +
                "again and send the call with that version",
        ).andExpect(jsonPath("$.detail.runState").value("RUNNING")).andExpect(jsonPath("$.detail.version").value(2))

        assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
    }

    @Test
    fun `a repeat of the last suspend gives the same answer and suspends nothing again`() = withSuspendOn {
        val id = held()
        turn(id, "suspend", 0, "key-a")

        turn(id, "suspend", 0, "key-a")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.runState").value("SUSPENDED"))
            .andExpect(jsonPath("$.version").value(1))

        assertEquals(listOf("suspend $id"), cluster.done)
    }

    @Test
    fun `get and list give the run state of a suspended agent sandbox`() = withSuspendOn {
        val id = held()

        turn(id, "suspend", 0, "key-a")

        mvc.perform(get("/api/v1/agent-sandboxes/$id"))
            .andExpect(jsonPath("$.runState").value("SUSPENDED"))
            .andExpect(jsonPath("$.runVersion").value(1))
        mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory"))
            .andExpect(jsonPath("$.sandboxes[0].runState").value("SUSPENDED"))
    }

    @Test
    fun `a suspend that fails changes no run state`() = withSuspendOn {
        val id = held()
        cluster.broken = true
        turn(id, "suspend", 0, "key-a").andExpect(status().isBadGateway)
        cluster.broken = false

        turn(id, "suspend", 0, "key-a").andExpect(jsonPath("$.version").value(1))
    }

    @Test
    fun `a suspend whose record cannot be written is not shown as done, and its repeat writes it`() = withSuspendOn {
        val id = held()
        cluster.unwritable = true
        turn(id, "suspend", 0, "key-a").andExpect(status().isBadGateway)
        mvc.perform(get("/api/v1/agent-sandboxes/$id")).andExpect(jsonPath("$.runVersion").value(0))
        cluster.unwritable = false

        turn(id, "suspend", 0, "key-a").andExpect(jsonPath("$.version").value(1))

        assertEquals(listOf(1), cluster.written)
    }

    @Test
    fun `a call with no key or no version is refused, and says how to send them`() = withSuspendOn {
        val id = held()

        mvc.perform(
            post("/api/v1/agent-sandboxes/$id/suspend").contentType(MediaType.APPLICATION_JSON).content("""{"version": 0}"""),
        ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.message").value(containsString("Send a new Idempotency-Key")))
        mvc.perform(post("/api/v1/agent-sandboxes/$id/resume").header("Idempotency-Key", "key-a"))
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.message").value(containsString("runVersion")))

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `the holder runs a command and gets its output and exit code`() = withApi(cluster = cluster) {
        val id = held()

        act(id, "commands", """{"command": "echo out"}""")
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.stdout").value("out echo out\n"))
            .andExpect(jsonPath("$.stderr").value("err\n"))
            .andExpect(jsonPath("$.exitCode").value(3))

        assertEquals(listOf("run $id echo out"), cluster.done)
    }

    @Test
    fun `a steerer suspends and resumes an agent sandbox that it does not hold`() =
        withApi(suspendEnabled = true, cluster = cluster, caller = Caller("lead-1", "factory", setOf("sbx-1"))) {
            val id = held()

            act(id, "suspend").andExpect(status().isOk)
            act(id, "resume").andExpect(status().isOk)

            assertEquals(listOf("suspend $id", "resume $id"), cluster.done)
        }

    @Test
    fun `a caller of the same suborg that neither holds nor steers does nothing`() =
        withApi(cluster = cluster, caller = Caller("session-2", "factory", emptySet())) {
            val id = held()

            listOf("suspend", "resume").forEach { act(id, it).andExpect(status().isNotFound) }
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
                "Only the holder of the agent sandbox $id runs commands in it. " +
                    "Ask the holder to run the command, or start an agent sandbox that you hold.",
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
    fun `a stopped agent sandbox is not suspended and runs no command`() = withApi(cluster = cluster, archive = confirming) {
        val id = held()
        service.stop(id)

        listOf(act(id, "suspend"), act(id, "commands", """{"command": "id"}""")).forEach {
            it.andExpect(status().isConflict).andExpect(jsonPath("$.code").value("SANDBOX_NOT_HELD"))
        }

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `a repeat of a command, also after a newer one, gives the stored result and runs nothing`() =
        withApi(cluster = cluster) {
            val id = held()
            command(id, "first", "key-a")
            command(id, "second", "key-b")

            command(id, "first", "key-a")
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.stdout").value("out first\n"))

            assertEquals(listOf("run $id first", "run $id second"), cluster.done)
        }

    @Test
    fun `a repeat of a command whose result is no longer kept runs nothing`() = withApi(cluster = cluster) {
        val id = held()
        command(id, "first", "key-a")
        repeat(32) { command(id, "more", "key-$it") }

        command(id, "first", "key-a").andExpect(status().isConflict)
            .andExpect(jsonPath("$.code").value("COMMAND_OUTCOME_UNKNOWN"))

        assertEquals(33, cluster.done.size)
    }

    @Test
    fun `a repeat of a command that still runs is told to send the same key later`() = withApi(cluster = cluster) {
        val id = held()
        cluster.meanwhile = {
            cluster.meanwhile = {}
            command(id, "first", "key-a").refuses(
                409,
                "COMMAND_STILL_RUNS",
                "blocked: the command of this Idempotency-Key still runs; send the same key again later",
                retry = true,
            )
        }

        command(id, "first", "key-a").andExpect(status().isOk)
        command(id, "first", "key-a").andExpect(status().isOk)

        assertEquals(listOf("run $id first"), cluster.done)
    }

    @Test
    fun `a body of a suspend or a resume that cannot be read says what to send`() = withSuspendOn {
        val id = held()

        listOf("suspend", "resume").forEach {
            act(id, it, """{"version": "x"}""").andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.message").value(containsString("such as {\"version\": 0}")))
        }

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `a stop succeeds also when the marks of the commands cannot be removed`() {
        val marks = object : CommandMarks by MemoryCommandMarks() {
            override fun forget(sandboxId: String) = throw IllegalStateException("The disk is full.")
        }
        withApi(cluster = cluster, archive = confirming, commands = CommandLog(marks)) {
            assertEquals(SandboxState.GONE, service.stop(held()).state)
        }
    }

    @Test
    fun `the key of one command runs no other command`() = withApi(cluster = cluster) {
        val id = held()
        command(id, "first", "key-a")

        command(id, "second", "key-a")
            .andExpect(status().isConflict)
            .andExpect(jsonPath("$.code").value("REQUEST_KEY_CONFLICT"))

        assertEquals(listOf("run $id first"), cluster.done)
    }

    @Test
    fun `a command that may have run is not run again for its key`() = withApi(cluster = cluster) {
        val id = held()
        cluster.lost = true
        command(id, "first", "key-a").andExpect(status().isBadGateway)
        cluster.lost = false

        command(id, "first", "key-a").refuses(
            409,
            "COMMAND_OUTCOME_UNKNOWN",
            "blocked: a command with this Idempotency-Key was started, and the service has no result of it. " +
                "Check what it did, then send a new Idempotency-Key.",
        )

        assertEquals(listOf("run $id first"), cluster.done)
    }

    @Test
    fun `a command that did not run is run by a repeat`() = withApi(cluster = cluster) {
        val id = held()
        cluster.broken = true
        cluster.sends = false
        command(id, "first", "key-a").andExpect(status().isBadGateway)
        cluster.broken = false

        command(id, "first", "key-a").andExpect(status().isOk)

        assertEquals(listOf("run $id first"), cluster.done)
    }

    @Test
    fun `a command with no key is refused, and says how to send one`() = withApi(cluster = cluster) {
        command(held(), "first", null)
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.message").value(containsString("Send a new Idempotency-Key")))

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

        act(id, "suspend").andExpect(status().isBadGateway)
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
    fun `a suspend or a resume that is sent two times answers the same both times`() = withSuspendOn {
        val id = held()

        listOf("suspend" to "SUSPENDED", "resume" to "RUNNING").forEach { (action, state) ->
            repeat(2) {
                act(id, action).andExpect(status().isOk).andExpect(jsonPath("$.runState").value(state))
                assertEquals(state == "SUSPENDED", id in cluster.suspended)
            }
        }
    }
}
