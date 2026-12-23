package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SandboxServiceStartTest {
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
    private val request = SandboxRequest(
        suborg = "corekraft",
        lane = "agent-runtime-a4s",
        product = "agent-runtime",
        idea = "sandboxes",
        holder = "session-1",
        live = false,
    )

    private class FixedIds(private val id: String) : SandboxIds {
        override fun next(): String = id
    }

    private class RecordingCluster(private val inner: SandboxCluster) : SandboxCluster {
        val calls = mutableListOf<String>()

        override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant): SandboxRecord {
            calls += "create"
            return inner.create(spec, holder, startedAt)
        }

        override fun find(id: String): SandboxRecord? {
            calls += "find"
            return inner.find(id)
        }

        override fun list(suborg: String): List<SandboxRecord> {
            calls += "list"
            return inner.list(suborg)
        }

        override fun setState(id: String, state: SandboxState, holder: String?): SandboxRecord {
            calls += "setState"
            return inner.setState(id, state, holder)
        }

        override fun delete(id: String) {
            calls += "delete"
            inner.delete(id)
        }
    }

    private fun service(cluster: SandboxCluster = FakeSandboxCluster(), id: String = "sbx-1") =
        SandboxService(cluster, settings, clock, FixedIds(id))

    @Test
    fun `start gives a held agent sandbox with the holder, the labels and the standard size`() {
        val view = service().start(request)

        assertEquals(
            SandboxView(
                id = "sbx-1",
                suborg = "corekraft",
                lane = "agent-runtime-a4s",
                product = "agent-runtime",
                idea = "sandboxes",
                holder = "session-1",
                state = SandboxState.HELD,
                size = SandboxSize("standard", 2, 4),
                startedAt = now,
                links = SandboxLinks(
                    telemetry = "https://telemetry.example/corekraft/sbx-1",
                    transcript = "https://transcripts.example/corekraft/sbx-1",
                ),
            ),
            view,
        )
    }

    @Test
    fun `start with live true gives the live size`() {
        val view = service().start(request.copy(live = true))

        assertEquals(SandboxSize("live", 4, 8), view.size)
    }

    @Test
    fun `start names the agent sandbox with the next id of the id source`() {
        val cluster = FakeSandboxCluster()

        val view = service(cluster, id = "sbx-42").start(request)

        assertEquals("sbx-42", view.id)
        assertEquals("sbx-42", cluster.find("sbx-42")?.spec?.id)
    }

    @Test
    fun `get gives the view of a stored agent sandbox`() {
        val service = service()
        val started = service.start(request)

        assertEquals(started, service.get("sbx-1"))
    }

    @Test
    fun `get of an unknown id throws SandboxNotFound with the existing message of the class that names the id and tells how to list the ids`() {
        val refusal = assertThrows(SandboxNotFound::class.java) { service().get("sbx-9") }

        assertEquals(
            "No agent sandbox with id sbx-9. List the agent sandboxes of the suborg with list to see the ids.",
            refusal.message,
        )
    }

    @Test
    fun `start lists the suborg and then writes the record through the cluster port and nowhere else`() {
        val cluster = RecordingCluster(FakeSandboxCluster())

        service(cluster).start(request)

        assertEquals(listOf("list", "create"), cluster.calls)
    }
}
