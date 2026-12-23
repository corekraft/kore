package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxServiceListTest {
    private val now = Instant.parse("2026-12-21T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
        unmarkedStartEnabled = true,
        quotas = emptyMap(),
        quotasDefault = 3,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 12),
        links = AgentRuntimeSettings.Links(
            telemetryBase = "https://telemetry.example",
            transcriptBase = "https://transcripts.example",
        ),
        kubernetes = AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod(namespace = "agent-sandboxes", runtimeClassName = "", image = ""),
    )
    private val standard = SandboxSize("standard", 2, 4)
    private val live = SandboxSize("live", 4, 8)

    private class NoIds : SandboxIds {
        override fun next(): String = error("list never asks for a new id")
    }

    private class IgnoresSuborg(private val all: List<SandboxRecord>) : SandboxCluster {
        val asked = mutableListOf<String>()

        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord =
            error("list never creates")

        override fun find(id: String): SandboxRecord? = all.firstOrNull { it.spec.id == id }

        override fun list(suborg: String): List<SandboxRecord> {
            asked += suborg
            return all
        }

        override fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord =
            error("list never changes a state")

        override fun delete(id: String) = error("list never deletes")
    }

    private fun service(cluster: SandboxCluster) = SandboxService(cluster, settings, clock, NoIds())

    private fun spec(id: String, suborg: String = "corekraft", size: SandboxSize = standard) =
        SandboxSpec(id, suborg, "lane-$id", "product-$id", "idea-$id", size)

    private fun record(
        id: String,
        startedAt: Instant,
        state: SandboxState = SandboxState.HELD,
        holder: String? = "session-$id",
        suborg: String = "corekraft",
        size: SandboxSize = standard,
    ) = SandboxRecord(spec(id, suborg, size), state, holder, startedAt, startedAt)

    private fun fakeWith(vararg records: SandboxRecord): FakeSandboxCluster {
        val cluster = FakeSandboxCluster()
        records.forEach { cluster.create(it.spec, it.holder, it.startedAt) }
        records.forEach { cluster.setState(it.spec.id, it.state, it.holder) }
        return cluster
    }

    @Test
    fun `list gives each agent sandbox of one suborg with the suborg, lane, product, idea, holder, state, size and start time`() {
        val started = now.minusSeconds(60)
        val cluster = fakeWith(
            record("sbx-1", started, SandboxState.HELD, "session-1"),
            record("sbx-2", started.plusSeconds(5), SandboxState.ARCHIVING, "session-2", size = live),
        )

        val views = service(cluster).list("corekraft")

        assertEquals(
            listOf(
                SandboxView(
                    id = "sbx-1",
                    suborg = "corekraft",
                    lane = "lane-sbx-1",
                    product = "product-sbx-1",
                    idea = "idea-sbx-1",
                    holder = "session-1",
                    state = SandboxState.HELD,
                    size = standard,
                    startedAt = started,
                    links = SandboxLinks(
                        telemetry = "https://telemetry.example/corekraft/sbx-1",
                        transcript = "https://transcripts.example/corekraft/sbx-1",
                    ),
                ),
                SandboxView(
                    id = "sbx-2",
                    suborg = "corekraft",
                    lane = "lane-sbx-2",
                    product = "product-sbx-2",
                    idea = "idea-sbx-2",
                    holder = "session-2",
                    state = SandboxState.ARCHIVING,
                    size = live,
                    startedAt = started.plusSeconds(5),
                    links = SandboxLinks(
                        telemetry = "https://telemetry.example/corekraft/sbx-2",
                        transcript = "https://transcripts.example/corekraft/sbx-2",
                    ),
                ),
            ),
            views,
        )
    }

    @Test
    fun `list sorts by start time, then by id`() {
        val early = now.minusSeconds(600)
        val late = now.minusSeconds(60)
        val cluster = fakeWith(
            record("sbx-c", late),
            record("sbx-b", early),
            record("sbx-a", late),
            record("sbx-d", early.minusSeconds(1)),
        )

        val ids = service(cluster).list("corekraft").map { it.id }

        assertEquals(listOf("sbx-d", "sbx-b", "sbx-a", "sbx-c"), ids)
    }

    @Test
    fun `list never gives an agent sandbox of another suborg`() {
        val started = now.minusSeconds(60)
        val cluster = IgnoresSuborg(
            listOf(
                record("sbx-1", started),
                record("sbx-2", started.minusSeconds(10), suborg = "other"),
                record("sbx-3", started.plusSeconds(10)),
            ),
        )

        val views = service(cluster).list("corekraft")

        assertEquals(listOf("corekraft"), cluster.asked)
        assertEquals(listOf("sbx-1", "sbx-3"), views.map { it.id })
        assertTrue(views.none { it.suborg != "corekraft" })
        assertTrue(views.none { it.links.telemetry.contains("/other/") })
    }

    @Test
    fun `a warm agent sandbox has no holder in the list`() {
        val started = now.minusSeconds(60)
        val cluster = fakeWith(
            record("sbx-1", started, SandboxState.WARM, holder = "stale-session"),
            record("sbx-2", started.plusSeconds(1), SandboxState.HELD, holder = "session-2"),
        )

        val views = service(cluster).list("corekraft").associateBy { it.id }

        assertEquals(SandboxState.WARM, views.getValue("sbx-1").state)
        assertNull(views.getValue("sbx-1").holder)
        assertEquals("session-2", views.getValue("sbx-2").holder)
    }
}
