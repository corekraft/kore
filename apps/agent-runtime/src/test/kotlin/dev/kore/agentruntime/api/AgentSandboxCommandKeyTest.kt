package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.CommandKey
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxRequest
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val KEY_MISSING =
    "The header Idempotency-Key is missing. Send a new key for each command, such as a UUID."
private const val KEY_CONFLICT =
    "The Idempotency-Key was used by another command on this agent sandbox, so this command did not run. " +
        "Send a new Idempotency-Key for this command."
private const val RESULT_UNKNOWN =
    "A command with this Idempotency-Key ran or may have run, and its result is not known, so it did not run " +
        "again. Look at its effect in the agent sandbox, then send a new Idempotency-Key only if you want it " +
        "to run again."
private const val KEYS_FULL =
    "This agent sandbox has used 1000 Idempotency-Keys for commands, and it keeps each key until it ends, so this " +
        "command did not run. A place for a new key gets free only in a new agent sandbox: start one for more commands."
private const val NOT_CONFIRMED =
    "The sandbox cluster did not confirm the command, and it may have run. Look at its effect before you send it " +
        "again; the service log names the cause."

private class MovingClock(var now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private fun Api.heldSandbox(): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)).id

private fun Api.markedSandbox(): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false, signIn = true)).id

private fun Api.command(id: String, command: String, key: String?): ResultActions {
    val request = post("/api/v1/agent-sandboxes/$id/commands")
        .contentType(MediaType.APPLICATION_JSON)
        .content("""{"command": "$command"}""")
    if (key != null) request.header("Idempotency-Key", key)
    return mvc.perform(request)
}

private class FullKeys(private val inner: ActingCluster) : SandboxCluster by inner, SandboxActions by inner {
    override fun find(id: String): SandboxRecord? =
        inner.find(id)?.copy(commandKeys = List(1000) { CommandKey("used-$it", "0".repeat(64)) })
}

class AgentSandboxCommandKeyTest {
    private val cluster = ActingCluster()

    @Test
    fun `a command without an Idempotency-Key is refused, and runs nothing`() = withApi(cluster = cluster) {
        val id = heldSandbox()

        command(id, "echo out", null).refuses(400, "FIELD_INVALID", KEY_MISSING)

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `a repeat with the same key and command answers the stored result, and runs once`() =
        withApi(cluster = cluster) {
            val id = heldSandbox()

            repeat(2) {
                command(id, "echo out", "key-a")
                    .andExpect(status().isOk)
                    .andExpect(jsonPath("$.stdout").value("out\n"))
            }

            assertEquals(listOf("run $id echo out"), cluster.done)
        }

    @Test
    fun `a key used for another command is refused, and that command runs nothing`() = withApi(cluster = cluster) {
        val id = heldSandbox()
        command(id, "echo out", "key-a").andExpect(status().isOk)

        command(id, "id", "key-a").refuses(409, "COMMAND_KEY_CONFLICT", KEY_CONFLICT)

        assertEquals(listOf("run $id echo out"), cluster.done)
    }

    @Test
    fun `a repeat of an older key after a newer command answers its stored result, and runs nothing`() =
        withApi(cluster = cluster) {
            val id = heldSandbox()
            command(id, "echo out", "key-a").andExpect(status().isOk)
            command(id, "id", "key-b").andExpect(status().isOk)

            command(id, "echo out", "key-a")
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.stdout").value("out\n"))

            assertEquals(listOf("run $id echo out", "run $id id"), cluster.done)
        }

    @Test
    fun `a result over 64 KiB is not stored, so its repeat runs nothing and says the result is not known`() =
        withApi(cluster = cluster) {
            val id = heldSandbox()
            cluster.output = CommandResult("x".repeat(40_000), "y".repeat(30_000), 0)
            command(id, "echo out", "key-a").andExpect(status().isOk)

            command(id, "echo out", "key-a").refuses(409, "COMMAND_RESULT_UNKNOWN", RESULT_UNKNOWN)

            assertEquals(listOf("run $id echo out"), cluster.done)
        }

    @Test
    fun `a command with a new key after 1000 keys is refused, and runs nothing`() =
        withApi(cluster = FullKeys(cluster)) {
            val id = heldSandbox()

            command(id, "echo out", "key-new").refuses(409, "COMMAND_KEYS_FULL", KEYS_FULL)

            assertEquals(emptyList<String>(), cluster.done)
        }

    @Test
    fun `a stored result lives one hour, and a repeat after that runs nothing`() {
        val clock = MovingClock(Instant.parse("2026-12-22T08:00:00Z"))
        withApi(cluster = cluster, clock = clock) {
            val id = heldSandbox()
            command(id, "echo out", "key-a").andExpect(status().isOk)
            clock.now = clock.now.plusSeconds(3601)

            command(id, "echo out", "key-a").refuses(409, "COMMAND_RESULT_UNKNOWN", RESULT_UNKNOWN)

            assertEquals(1, cluster.done.size)
        }
    }

    @Test
    fun `a command that the cluster does not confirm is not run again by its repeat`() = withApi(cluster = cluster) {
        val id = heldSandbox()
        cluster.broken = true
        command(id, "echo out", "key-a").refuses(502, "ACTION_FAILED", NOT_CONFIRMED)
        cluster.broken = false

        command(id, "echo out", "key-a").refuses(409, "COMMAND_RESULT_UNKNOWN", RESULT_UNKNOWN)

        assertEquals(emptyList<String>(), cluster.done)
    }

    @Test
    fun `a keyed command in a marked agent sandbox is refused, and runs nothing`() = withApi(cluster = cluster) {
        val id = markedSandbox()

        command(id, "echo out", "key-a")
            .andExpect(status().isForbidden)
            .andExpect(jsonPath("$.code").value("SANDBOX_MARKED"))

        assertEquals(emptyList<String>(), cluster.done)
    }
}
