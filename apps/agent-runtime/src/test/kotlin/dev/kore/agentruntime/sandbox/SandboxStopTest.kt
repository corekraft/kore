package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SandboxStopTest {
    private val now = Instant.parse("2026-12-21T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
        unmarkedStartEnabled = true,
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
    private val ids = CountingIds()
    private val service =
        SandboxService(cluster, settings, clock, ids, archive, WarmPool(cluster, settings, clock, ids))

    private fun held(id: String, age: Duration = Duration.ZERO) {
        val spec = SandboxSpec(id, "factory", "lane", "agent-runtime", "sandboxes", SandboxSize("standard", 2, 4))
        cluster.create(spec, "session-1", now - age)
    }

    private fun warm() = cluster.list("factory").filter { it.state == SandboxState.WARM }

    @Test
    fun `stop of a held agent sandbox archives it, and only a confirmed archive moves it to gone and deletes it`() {
        held("sbx-1")

        val view = service.stop("sbx-1")

        assertEquals(listOf("sbx-1"), archive.asked)
        assertEquals(SandboxState.GONE, view.state)
        assertNull(cluster.find("sbx-1"))
        assertEquals(SandboxState.GONE, service.get("sbx-1").state)
    }

    @Test
    fun `a failed archive leaves the agent sandbox in archiving and deletes nothing`() {
        held("sbx-1", age = Duration.ofHours(3))
        held("sbx-2", age = Duration.ofHours(3))
        archive.failing = setOf("sbx-1")
        val sweeper = ExpirySweeper(service, settings, clock)

        val unconfirmed = sweeper.sweep()

        assertEquals(SandboxState.ARCHIVING, cluster.find("sbx-1")?.state)
        assertNull(cluster.find("sbx-2"))
        assertEquals(listOf("sbx-1" to "the archive store is down"), unconfirmed.map { it.id to it.reason })

        archive.failing = emptySet()
        sweeper.sweep()

        assertNull(cluster.find("sbx-1"))
        assertThrows(SandboxExpired::class.java) { service.get("sbx-1") }

        held("sbx-3")
        cluster.setState("sbx-3", SandboxState.ARCHIVING, "session-1")
        sweeper.sweep()

        assertNull(cluster.find("sbx-3"))
        assertEquals(SandboxState.GONE, service.get("sbx-3").state)
    }

    @Test
    fun `the refusal after a failed archive reads blocked, archive not confirmed, the agent sandbox stays`() {
        held("sbx-1")
        archive.failing = setOf("sbx-1")

        val refusal = assertThrows(ArchiveNotConfirmed::class.java) { service.stop("sbx-1") }

        assertEquals(
            "blocked: archive not confirmed for sbx-1; the agent sandbox stays until it is; fix the archive and run stop again (archive: the archive store is down)",
            refusal.message,
        )
    }

    @Test
    fun `stop again after a failed archive retries the archive and then ends the agent sandbox`() {
        held("sbx-1")
        archive.failing = setOf("sbx-1")
        assertThrows(ArchiveNotConfirmed::class.java) { service.stop("sbx-1") }
        archive.failing = emptySet()

        val view = service.stop("sbx-1")

        assertEquals(listOf("sbx-1", "sbx-1"), archive.asked)
        assertEquals(SandboxState.GONE, view.state)
        assertNull(cluster.find("sbx-1"))
    }

    @Test
    fun `stop of a gone agent sandbox answers the gone view and archives nothing`() {
        held("sbx-1")
        val first = service.stop("sbx-1")

        val again = service.stop("sbx-1")

        assertEquals(first, again)
        assertEquals(listOf("sbx-1"), archive.asked)
    }

    @Test
    fun `a gone agent sandbox triggers the refill of the warm pool`() {
        held("sbx-1")
        var down = true
        val flaky = object : SandboxCluster by cluster {
            override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
                check(!down) { "the cluster is down" }
                return cluster.create(spec, holder, startedAt)
            }
        }
        val retried = SandboxService(flaky, settings, clock, ids, archive)
        assertThrows(IllegalStateException::class.java) { retried.stop("sbx-1") }
        down = false

        retried.stop("sbx-1")

        assertEquals(2, warm().size)
        assertEquals(listOf("sbx-1"), archive.asked)
    }
}
