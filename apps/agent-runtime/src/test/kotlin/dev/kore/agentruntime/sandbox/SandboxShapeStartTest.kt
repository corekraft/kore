package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.shape.WorkloadShape
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SandboxShapeStartTest {
    private val cluster = FakeSandboxCluster()
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 0,
        quotas = emptyMap(),
        quotasDefault = 3,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )
    private val ids = object : SandboxIds {
        override fun next() = "sbx-1"
    }
    private val service =
        SandboxService(cluster, settings, Clock.fixed(Instant.parse("2026-12-22T08:00:00Z"), ZoneOffset.UTC), ids)
    private val request = SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", true)
    private val shape = WorkloadShape(3, 5, emptyList(), emptyList(), 24)

    private fun refusalOf(refused: SandboxRequest): String {
        val error = assertThrows(ShapeRefused::class.java) { service.start(refused) }
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        return "${error.refusal.code}: ${error.message}"
    }

    @Test
    fun `a shape over the limits is refused and nothing is created`() {
        assertEquals(
            "SHAPE_OVER_LIMIT: blocked: vcpu of the shape is 8; set vcpu from 2 to 7",
            refusalOf(request.copy(shape = shape.copy(vcpu = 8))),
        )
    }

    @Test
    fun `an unknown preset name is refused and nothing is created`() {
        assertEquals(
            "UNKNOWN_PRESET: blocked: no preset is named large; use one of these presets: writer-4gi",
            refusalOf(request.copy(preset = "large")),
        )
    }

    @Test
    fun `a request with a preset and a shape is refused`() {
        assertEquals(
            "PRESET_AND_SHAPE: blocked: the request has a preset and a shape; send only one of preset and shape",
            refusalOf(request.copy(preset = "writer-4gi", shape = shape)),
        )
    }

    @Test
    fun `a late repeat of the same request gives the stored sandbox, though its preset and service are retired now`() {
        cluster.create(
            SandboxSpec(
                id = "sbx-1",
                suborg = "factory",
                lane = "a6",
                product = "agent-runtime",
                idea = "sandboxes",
                size = SandboxSize("retired", 4, 4),
                requestKey = "key-a",
                services = listOf("retired-svc"),
            ),
            "session-1",
            Instant.parse("2026-12-22T08:00:00Z"),
        )

        val late = request.copy(requestKey = "key-a", preset = "retired", services = listOf("retired-svc"))

        assertEquals("sbx-1", service.start(late).id)
        assertEquals(1, cluster.list("factory").size)
    }

    @Test
    fun `a late repeat with another size under the same key is refused, and names the size`() {
        service.start(request.copy(requestKey = "key-a"))

        val refused = assertThrows(RequestKeyChanged::class.java) {
            service.start(request.copy(requestKey = "key-a", preset = "writer-4gi"))
        }

        assertEquals(
            "blocked: an earlier start with this Idempotency-Key has another value of size; " +
                "send a new Idempotency-Key",
            refused.message,
        )
    }

    @Test
    fun `a late repeat with other services under the same key is refused, and names the services`() {
        service.start(request.copy(requestKey = "key-a"))

        val refused = assertThrows(RequestKeyChanged::class.java) {
            service.start(request.copy(requestKey = "key-a", services = listOf("other-svc")))
        }

        assertEquals(
            "blocked: an earlier start with this Idempotency-Key has another value of services; " +
                "send a new Idempotency-Key",
            refused.message,
        )
    }

    @Test
    fun `a preset start creates a sandbox with the size of the preset`() {
        val view = service.start(request.copy(preset = "writer-4gi"))

        assertEquals(SandboxSize("writer-4gi", 4, 4), view.size)
    }

    @Test
    fun `a shape start creates a sandbox with the vCPU and the memory of the shape`() {
        val view = service.start(request.copy(shape = shape))

        assertEquals(SandboxSize("shape", 3, 5), view.size)
    }
}
