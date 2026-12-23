package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SandboxQuotaTest {
    private val now = Instant.parse("2026-12-21T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val remedy = "; archive a sandbox of the suborg or raise the quota in the settings"

    private fun settings(quotas: Map<String, Int>, quotasDefault: Int = 0) = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
        unmarkedStartEnabled = true,
        quotas = quotas,
        quotasDefault = quotasDefault,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 12),
        links = AgentRuntimeSettings.Links(
            telemetryBase = "https://telemetry.example",
            transcriptBase = "https://transcripts.example",
        ),
        kubernetes = AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod(namespace = "agent-sandboxes", runtimeClassName = "", image = ""),
    )

    private class CountingIds : SandboxIds {
        private var last = 0

        override fun next(): String = "sbx-${++last}"
    }

    private fun request(suborg: String) = SandboxRequest(
        suborg = suborg,
        lane = "agent-runtime-a6",
        product = "agent-runtime",
        idea = "sandboxes",
        holder = "session-1",
        live = false,
    )

    private fun service(cluster: SandboxCluster, settings: AgentRuntimeSettings) =
        SandboxService(cluster, settings, clock, CountingIds())

    @Test
    fun `the factory suborg starts 8 agent sandboxes and the 9th start is refused`() {
        val cluster = FakeSandboxCluster()
        val service = service(cluster, settings(mapOf("factory" to 8)))
        repeat(8) { service.start(request("factory")) }

        val refusal = assertThrows(QuotaExceeded::class.java) { service.start(request("factory")) }

        assertEquals("factory", refusal.suborg)
        assertEquals(8, refusal.quota)
        assertEquals(8, cluster.list("factory").size)
    }

    @Test
    fun `a suborg with no quota entry is refused at once, because its quota is 0`() {
        val cluster = FakeSandboxCluster()
        val service = service(cluster, settings(mapOf("factory" to 8)))

        val refusal = assertThrows(QuotaExceeded::class.java) { service.start(request("unlisted")) }

        assertEquals("blocked: quota of 0 agent sandboxes reached for suborg unlisted$remedy", refusal.message)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("unlisted"))
    }

    @Test
    fun `a gone agent sandbox does not count against the quota`() {
        val cluster = FakeSandboxCluster()
        val service = service(cluster, settings(mapOf("factory" to 3)))
        val first = service.start(request("factory"))
        repeat(2) { service.start(request("factory")) }
        cluster.setState(first.id, SandboxState.ARCHIVING, "session-1")
        assertThrows(QuotaExceeded::class.java) { service.start(request("factory")) }
        cluster.setState(first.id, SandboxState.GONE, null)

        val started = service.start(request("factory"))

        assertEquals(SandboxState.HELD, started.state)
        assertThrows(QuotaExceeded::class.java) { service.start(request("factory")) }
    }

    @Test
    fun `the refusal message reads "blocked quota of 8 agent sandboxes reached for suborg factory archive a sandbox of the suborg or raise the quota in the settings"`() {
        val service = service(FakeSandboxCluster(), settings(mapOf("factory" to 8)))
        repeat(8) { service.start(request("factory")) }

        val refusal = assertThrows(QuotaExceeded::class.java) { service.start(request("factory")) }

        assertEquals("blocked: quota of 8 agent sandboxes reached for suborg factory$remedy", refusal.message)
    }

    @Test
    fun `a new quota number in the settings applies to the next start`() {
        val cluster = FakeSandboxCluster()
        val ids = CountingIds()
        val narrow = SandboxService(cluster, settings(mapOf("factory" to 1)), clock, ids)
        val wide = SandboxService(cluster, settings(mapOf("factory" to 2)), clock, ids)
        narrow.start(request("factory"))
        assertThrows(QuotaExceeded::class.java) { narrow.start(request("factory")) }

        wide.start(request("factory"))

        assertThrows(QuotaExceeded::class.java) { wide.start(request("factory")) }
        assertEquals(2, cluster.list("factory").size)
    }
}
