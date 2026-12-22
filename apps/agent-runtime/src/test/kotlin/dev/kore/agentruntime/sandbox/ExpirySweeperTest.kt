package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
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
    private val service = SandboxService(cluster, settings, clock, CountingIds())
    private val sweeper = ExpirySweeper(service, settings, clock)

    private fun sandbox(age: Duration, holder: String? = "session-1") {
        val spec = SandboxSpec("sbx-1", "factory", "lane", "agent-runtime", "sandboxes", SandboxSize("standard", 2, 4))
        cluster.create(spec, holder, now - age)
    }

    private fun state() = cluster.find("sbx-1")?.state

    @Test
    fun `sweep archives a held agent sandbox that was idle for 2 hours`() {
        sandbox(Duration.ofHours(2))

        sweeper.sweep()

        assertEquals(SandboxState.ARCHIVING, state())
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
        sandbox(Duration.ofHours(3))

        service.touch("sbx-1")
        sweeper.sweep()

        assertEquals(SandboxState.HELD, state())
    }
}
