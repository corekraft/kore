package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.QuotaExceeded
import dev.kore.agentruntime.sandbox.SandboxExpired
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private class Crash : Error("the service stops here")

private class MovingClock(var now: Instant = Instant.parse("2026-12-23T08:00:00Z")) : Clock() {
    override fun instant(): Instant = now
    override fun getZone(): ZoneId = ZoneOffset.UTC
    override fun withZone(zone: ZoneId): Clock = this
}

class SubstrateRestartTest {
    @TempDir
    lateinit var directory: Path

    private val ate = FakeAte()
    private val clock = MovingClock()
    private var issued = 0
    private var dies = ""

    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(4, 4),
            AgentRuntimeSettings.Dimensions(4, 6),
        ),
        warmPool = 0,
        quotas = mapOf("factory" to 2, "single" to 1),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )

    private fun cluster() = SubstrateSandboxCluster(
        { arguments ->
            if (arguments.first() == dies) throw Crash()
            ate.run(arguments)
        },
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
        SandboxRecordFiles(directory),
    ) { _, _ -> CommandResult("hello", "", 0) }

    private fun started(): SandboxService = SandboxService(
        cluster(),
        settings,
        clock,
        object : SandboxIds {
            override fun next(): String = "sbx-${++issued}"
        },
        admission = LocalAdmission(),
    )

    private fun request(suborg: String = "factory", key: String? = null) = SandboxRequest(
        suborg = suborg,
        lane = "agent-runtime",
        product = "agent-runtime",
        idea = "sandboxes",
        holder = "session-1",
        live = false,
        requestKey = key,
    )

    @Test
    fun `after a restart, a find and a list give each agent sandbox that Substrate runs`() {
        val before = started()
        val first = before.start(request(key = "key-a"))
        clock.now = clock.now.plusSeconds(60)
        val second = before.start(request())

        val after = started()

        assertEquals(listOf(first, second), after.list("factory"))
        assertEquals(first, after.get(first.id))
        assertEquals(true, after.startReporting(request(key = "key-a")).replayed)
        assertThrows(QuotaExceeded::class.java) { after.start(request()) }
        assertEquals(2, ate.actors.size)
    }

    @Test
    fun `after a restart, an agent sandbox keeps the time of its last use`() {
        val before = started()
        val view = before.start(request())
        clock.now = clock.now.plusSeconds(3600)

        before.touch(view.id)

        assertEquals(clock.now, cluster().find(view.id)?.lastActiveAt)
    }

    @Test
    fun `after a restart, an expiry that stopped partway still answers as expired`() {
        val before = started()
        val view = before.start(request())
        clock.now = clock.now.plusSeconds(3 * 3600)

        ExpirySweeper(before, settings, clock).sweep()

        assertThrows(SandboxExpired::class.java) { started().get(view.id) }
    }

    @Test
    fun `a command that ran is answered, also when its time of use cannot be stored`() {
        val service = started()
        val view = service.start(request())
        Files.createDirectory(directory.resolve("${view.id}.partial"))

        assertEquals("hello", service.runCommand(view.id, "echo hello").stdout)
    }

    @Test
    fun `a repeat of a start at the last place of the quota succeeds`() {
        ate.broken += listOf("resume", "delete")
        assertThrows(SubstrateFailed::class.java) { started().start(request("single", key = "key-a")) }
        ate.broken.clear()

        val repeat = started().startReporting(request("single", key = "key-a"))

        assertEquals(false, repeat.replayed)
        assertEquals(SandboxState.HELD, repeat.view.state)
        assertEquals(listOf("ACTOR_STATE_RUNNING"), ate.actors.values.toList())
        assertEquals(listOf(repeat.view), started().list("single"))
    }

    @Test
    fun `the last place stays taken for a start with another key`() {
        ate.broken += listOf("resume", "delete")
        val service = started()
        assertThrows(SubstrateFailed::class.java) { service.start(request("single", key = "key-a")) }
        ate.broken.clear()

        assertThrows(QuotaExceeded::class.java) { service.start(request("single", key = "key-b")) }
        assertThrows(QuotaExceeded::class.java) { service.start(request("single")) }
    }

    @Test
    fun `a start that a restart cut off is done again by its repeat, not reported as done`() {
        dies = "resume"
        assertThrows(Crash::class.java) { started().start(request("single", key = "key-a")) }
        dies = ""

        val repeat = started().startReporting(request("single", key = "key-a"))

        assertEquals(false, repeat.replayed)
        assertEquals(listOf("ACTOR_STATE_RUNNING"), ate.actors.values.toList())
    }
}
