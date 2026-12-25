package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ExpirySweeperTest {
    private val now = Instant.parse("2026-12-21T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
        quotas = mapOf("factory" to 8),
        quotasDefault = 0,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links(
            telemetryBase = "https://telemetry.example",
            transcriptBase = "https://transcripts.example",
        ),
        kubernetes = AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod(namespace = "agent-sandboxes", runtimeClassName = "", image = ""),
    )

    private class CountingIds : SandboxIds {
        private var last = 0

        override fun next(): String = "sbx-new-${++last}"
    }

    private val cluster = FakeSandboxCluster()
    private val inline = Executor(Runnable::run)
    private val service = SandboxService(cluster, settings, clock, CountingIds(), refills = inline)
    private val sweeper = ExpirySweeper(service, settings, clock)

    private fun sandbox(age: Duration, holder: String? = "session-1", id: String = "sbx-1") {
        val spec = SandboxSpec(id, "factory", "lane", "agent-runtime", "sandboxes", SandboxSize("standard", 2, 4))
        cluster.create(spec, holder, now - age)
    }

    private fun state(id: String = "sbx-1") = cluster.find(id)?.state

    @Test
    fun `sweep archives a held agent sandbox that was idle for 2 hours`() {
        sandbox(Duration.ofHours(2))

        sweeper.sweep()

        assertEquals(SandboxState.ARCHIVING, state())
    }

    private fun sweepWithFirstFailing(failure: RuntimeException) {
        val failing = object : SandboxCluster by cluster {
            override fun runEnded(id: String): Boolean = if (id == "sbx-1") throw failure else false
        }
        sandbox(Duration.ofHours(2), id = "sbx-1")
        sandbox(Duration.ofHours(2), id = "sbx-2")

        val overFailing = SandboxService(failing, settings, clock, CountingIds(), refills = inline)
        ExpirySweeper(overFailing, settings, clock).sweep()
    }

    @Test
    fun `sweep ends the other agent sandboxes when the cluster fails for one of them`() {
        sweepWithFirstFailing(SandboxActionFailed("no answer"))

        assertEquals(SandboxState.HELD, state("sbx-1"))
        assertEquals(SandboxState.ARCHIVING, state("sbx-2"))
    }

    @Test
    fun `sweep throws an error that it does not expect, after it ended the other agent sandboxes`() {
        val refused = assertThrows(RuntimeException::class.java) {
            sweepWithFirstFailing(IllegalStateException("a defect"))
        }

        assertEquals("java.lang.IllegalStateException", refused.message)
        assertEquals(SandboxState.ARCHIVING, state("sbx-2"))
    }

    @Test
    fun `what the sweep throws keeps each class and stack, also of a cause and a suppressed one, and no message`() {
        val defect = IllegalStateException("made-up text", IllegalArgumentException("made-up cause"))
        defect.addSuppressed(UnsupportedOperationException("made-up other"))

        val thrown = assertThrows(RuntimeException::class.java) { sweepWithFirstFailing(defect) }

        val printed = thrown.stackTraceToString()
        assertTrue("made-up" !in printed, printed)
        assertTrue("java.lang.IllegalStateException" in printed, printed)
        assertTrue("Caused by: " in printed && "java.lang.IllegalArgumentException" in printed, printed)
        assertTrue("Suppressed: " in printed && "java.lang.UnsupportedOperationException" in printed, printed)
        assertTrue("at dev.kore.agentruntime" in printed, printed)
    }

    @Test
    fun `sweep leaves a held agent sandbox that was idle for 1 hour 59 minutes`() {
        sandbox(Duration.ofHours(1).plusMinutes(59))

        sweeper.sweep()

        assertEquals(SandboxState.HELD, state())
    }

    @Test
    fun `sweep archives a held agent sandbox that is 24 hours old, even when it is active`() {
        sandbox(Duration.ofHours(24))
        service.touch("sbx-1")

        sweeper.sweep()

        assertEquals(SandboxState.ARCHIVING, state())
    }

    @Test
    fun `sweep never touches a warm agent sandbox`() {
        sandbox(Duration.ofHours(48), holder = null)

        sweeper.sweep()

        assertEquals(SandboxState.WARM, state())
    }

    @Test
    fun `get of an expired agent sandbox throws SandboxExpired with the message blocked, expired, start a new one`() {
        sandbox(Duration.ofHours(2))
        sweeper.sweep()

        val refusal = assertThrows(SandboxExpired::class.java) { service.get("sbx-1") }

        assertEquals("blocked: agent sandbox expired; start a new one with harness session spawn", refusal.message)
    }

    @Test
    fun `touch moves the last-active time and so keeps the agent sandbox alive`() {
        listOf("sbx-1", "sbx-2", "sbx-3").forEach { sandbox(Duration.ofHours(3), id = it) }
        lateinit var touched: SandboxService
        val archive = ArchivePort {
            touched.touch("sbx-3")
            ArchiveResult.Failed("the archive store is down")
        }
        touched = SandboxService(cluster, settings, clock, CountingIds(), archive, refills = inline)

        touched.touch("sbx-1")
        ExpirySweeper(touched, settings, clock).sweep()

        assertEquals(SandboxState.HELD, state("sbx-1"))
        assertEquals(SandboxState.ARCHIVING, state("sbx-2"))
        assertEquals(SandboxState.HELD, state("sbx-3"))
    }
}
