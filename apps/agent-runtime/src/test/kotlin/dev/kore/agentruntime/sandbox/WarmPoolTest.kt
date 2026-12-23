package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WarmPoolTest {
    private val now = Instant.parse("2026-12-21T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)

    private fun settings(
        quotas: Map<String, Int>,
        quotasDefault: Int = 0,
        unmarkedStartEnabled: Boolean = true,
    ) = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
        unmarkedStartEnabled = unmarkedStartEnabled,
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

    private class Setup(settings: AgentRuntimeSettings, clock: Clock) {
        val cluster = FakeSandboxCluster()
        val ids = CountingIds()
        val service = SandboxService(cluster, settings, clock, ids)
        val pool = WarmPool(cluster, settings, clock, ids)
    }

    private fun setup(quotas: Map<String, Int>, quotasDefault: Int = 0): Setup =
        Setup(settings(quotas, quotasDefault), clock)

    private fun hold(setup: Setup, suborg: String, times: Int) = repeat(times) {
        setup.service.start(
            SandboxRequest(
                suborg = suborg,
                lane = "agent-runtime-a7p",
                product = "agent-runtime",
                idea = "sandboxes",
                holder = "session-1",
                live = false,
            ),
        )
    }

    private fun warmOf(cluster: SandboxCluster, suborg: String) =
        cluster.list(suborg).filter { it.state == SandboxState.WARM }

    @Test
    fun `with unmarked starts off the pool starts nothing, also with starts on`() {
        val setup = Setup(settings(mapOf("factory" to 8), unmarkedStartEnabled = false), clock)

        val started = setup.pool.refill("factory")

        assertEquals(emptyList<SandboxRecord>(), started)
        assertEquals(emptyList<SandboxRecord>(), setup.cluster.list("factory"))
    }

    @Test
    fun `refill starts warm agent sandboxes until the pool holds 2`() {
        val setup = setup(mapOf("factory" to 8))
        hold(setup, "factory", 3)

        val started = setup.pool.refill("factory")

        assertEquals(2, started.size)
        val warm = warmOf(setup.cluster, "factory")
        assertEquals(2, warm.size)
        warm.forEach {
            assertNull(it.holder)
            assertEquals(SandboxState.WARM, it.state)
            assertEquals("standard", it.spec.size.name)
            assertEquals("factory", it.spec.suborg)
            assertEquals(now, it.startedAt)
        }
        assertEquals(3, setup.cluster.list("factory").count { it.state == SandboxState.HELD })

        assertEquals(emptyList<SandboxRecord>(), setup.pool.refill("factory"))
        assertEquals(5, setup.cluster.list("factory").size)

        setup.cluster.setState(warm.first().spec.id, SandboxState.HELD, "session-2")
        assertEquals(1, setup.pool.refill("factory").size)
        assertEquals(2, warmOf(setup.cluster, "factory").size)
        assertEquals(emptyList<SandboxRecord>(), warmOf(setup.cluster, "other"))
    }

    @Test
    fun `refill never goes above the quota of the suborg`() {
        val setup = setup(mapOf("factory" to 3, "other" to 8))
        hold(setup, "factory", 2)
        hold(setup, "other", 4)

        val started = setup.pool.refill("factory")

        assertEquals(1, started.size)
        assertEquals(3, setup.cluster.list("factory").count { it.state != SandboxState.GONE })
        assertEquals(1, warmOf(setup.cluster, "factory").size)
        assertEquals(emptyList<SandboxRecord>(), setup.pool.refill("factory"))
        assertEquals(3, setup.cluster.list("factory").size)
        assertEquals(4, setup.cluster.list("other").size)

        setup.cluster.setState(started.single().spec.id, SandboxState.GONE, null)
        assertEquals(1, setup.pool.refill("factory").size)
        assertEquals(3, setup.cluster.list("factory").count { it.state != SandboxState.GONE })
    }

    @Test
    fun `a suborg with quota 0 gets no warm pool`() {
        val setup = setup(mapOf("factory" to 8, "frozen" to 0))

        assertEquals(emptyList<SandboxRecord>(), setup.pool.refill("frozen"))
        assertEquals(emptyList<SandboxRecord>(), setup.pool.refill("unlisted"))

        assertTrue(setup.cluster.list("frozen").isEmpty())
        assertTrue(setup.cluster.list("unlisted").isEmpty())
    }
}
