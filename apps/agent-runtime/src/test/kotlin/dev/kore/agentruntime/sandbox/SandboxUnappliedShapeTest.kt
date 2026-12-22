package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.shape.WorkloadShape
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SandboxUnappliedShapeTest {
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
    private val request = SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false)
    private val shape = WorkloadShape(4, 4, emptyList(), emptyList(), 24)

    private fun refusalOf(refused: WorkloadShape): String {
        val error = assertThrows(ShapeRefused::class.java) { service.start(request.copy(shape = refused)) }
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
        return "${error.refusal.code}: ${error.message}"
    }

    private fun refusalNaming(field: String, value: String) =
        "SHAPE_FIELD_NOT_APPLIED: blocked: the service does not apply the field $field of the shape yet; " +
            "send $field as $value"

    @Test
    fun `a shape with an egress grant name is refused and nothing is created`() {
        assertEquals(refusalNaming("egress", "an empty list"), refusalOf(shape.copy(egress = listOf("github"))))
    }

    @Test
    fun `a shape with a secret name is refused and nothing is created`() {
        assertEquals(refusalNaming("secrets", "an empty list"), refusalOf(shape.copy(secrets = listOf("npm"))))
    }

    @Test
    fun `a shape with a time limit other than the default is refused and nothing is created`() {
        assertEquals(refusalNaming("timeLimitHours", "24"), refusalOf(shape.copy(timeLimitHours = 1)))
    }

    @Test
    fun `a shape with more than one such field is refused by the first one`() {
        val all = shape.copy(egress = listOf("github"), secrets = listOf("npm"), timeLimitHours = 1)

        assertEquals(refusalNaming("egress", "an empty list"), refusalOf(all))
    }

    @Test
    fun `a shape with no grant name and the default time limit starts`() {
        assertEquals(SandboxState.HELD, service.start(request.copy(shape = shape)).state)
    }

    @Test
    fun `a preset start is not refused`() {
        assertEquals(SandboxState.HELD, service.start(request.copy(preset = "writer-4gi")).state)
    }
}
