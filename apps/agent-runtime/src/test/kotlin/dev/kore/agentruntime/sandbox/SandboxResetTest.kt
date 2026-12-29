package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class SandboxResetTest {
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
    private val archive = FakeArchivePort()
    private val service =
        SandboxService(cluster, settings, clock, CountingIds(), archive, refills = Executor(Runnable::run))
    private val sweeper = ExpirySweeper(service, settings, clock)

    private fun held(id: String = "sbx-1", age: Duration = Duration.ZERO) {
        val spec = SandboxSpec(id, "factory", "lane", "agent-runtime", "sandboxes", SandboxSize("standard", 2, 4))
        cluster.create(spec, "session-1", now - age)
    }

    @Test
    fun `sweep stops a held agent sandbox whose agent container ended with exit code 0`() {
        held()
        cluster.endAgentContainer("sbx-1")

        sweeper.sweep()

        assertEquals(SandboxState.GONE, service.get("sbx-1").state)
        assertEquals(listOf("sbx-1"), archive.asked)
    }

    @Test
    fun `sweep stops a held agent sandbox whose pod failed, and the record does not say expiry`() {
        held(age = Duration.ofHours(3))
        cluster.failPod("sbx-1")
        archive.failing = setOf("sbx-1")

        sweeper.sweep()

        assertEquals(SandboxState.ARCHIVING, service.get("sbx-1").state)
    }

    @Test
    fun `a failed archive of one record does not stop the sweep of the others, and the next sweep stops it again`() {
        held("sbx-1")
        held("sbx-2")
        cluster.failPod("sbx-1")
        cluster.failPod("sbx-2")
        archive.failing = setOf("sbx-1")

        val unconfirmed = sweeper.sweep()

        assertEquals(1, unconfirmed.size)
        assertEquals(SandboxState.ARCHIVING, service.get("sbx-1").state)
        assertEquals(SandboxState.GONE, service.get("sbx-2").state)

        archive.failing = emptySet()
        sweeper.sweep()

        assertEquals(SandboxState.GONE, service.get("sbx-1").state)
        assertEquals(listOf("sbx-1", "sbx-2", "sbx-1"), archive.asked)
    }

    @Test
    fun `a confirmed archive deletes the pod`() {
        held()
        cluster.endAgentContainer("sbx-1")

        sweeper.sweep()

        assertNull(cluster.find("sbx-1"))
    }

    @Test
    fun `a used agent sandbox is never claimed again, also after a failed archive`() {
        held()
        cluster.endAgentContainer("sbx-1")
        archive.failing = setOf("sbx-1")

        sweeper.sweep()
        val next = service.start(SandboxRequest("factory", "lane", "agent-runtime", "sandboxes", "session-2", false))
        sweeper.sweep()

        assertNotEquals("sbx-1", next.id)
        val used = checkNotNull(cluster.find("sbx-1"))
        assertEquals(SandboxState.ARCHIVING, used.state)
        assertEquals("session-1", used.holder)
    }
}
