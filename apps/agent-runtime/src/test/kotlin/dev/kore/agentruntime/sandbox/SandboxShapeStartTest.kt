package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.shape.WorkloadShape
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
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
    fun `a late repeat of a completed start gives the stored sandbox, although the request is refused now`() {
        val first = service.start(request.copy(requestKey = "key-a"))

        val late = request.copy(requestKey = "key-a", preset = "retired", services = listOf("retired"))

        assertEquals(first, service.start(late))
    }

    private fun storedStartWithPreset(name: String) {
        cluster.create(
            SandboxSpec(
                id = "sbx-1",
                suborg = "factory",
                lane = "a6",
                product = "agent-runtime",
                idea = "sandboxes",
                size = SandboxSize(name, 4, 4),
                requestKey = "key-a",
            ),
            "session-1",
            Instant.parse("2026-12-22T08:00:00Z"),
        )
    }

    @Test
    fun `with the compare on, a late repeat gives the stored sandbox though the preset list no longer holds its preset`() {
        storedStartWithPreset("retired")

        val late = request.copy(requestKey = "key-a", preset = "retired")

        assertEquals(service.get("sbx-1"), service.startReporting(late, compareFields = { true }).view)
    }

    @Test
    fun `with the compare on, a repeat with another preset answers RequestKeyChanged that names size, and no preset`() {
        storedStartWithPreset("retired")

        val refused = assertThrows(RequestKeyChanged::class.java) {
            service.startReporting(request.copy(requestKey = "key-a", preset = "writer-4gi"), compareFields = { true })
        }

        assertEquals("size", refused.field)
        assertTrue("size" in refused.message.orEmpty(), refused.message)
        assertFalse(listOf("retired", "writer-4gi").any { it in refused.message.orEmpty() }, refused.message)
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
