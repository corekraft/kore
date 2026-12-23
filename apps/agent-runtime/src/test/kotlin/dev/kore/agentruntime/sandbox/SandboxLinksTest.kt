package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxLinksTest {
    private val clock = Clock.fixed(Instant.parse("2026-12-21T08:00:00Z"), ZoneOffset.UTC)
    private val settings =
        AgentRuntimeSettings(
            sizes =
                AgentRuntimeSettings.Sizes(
                    AgentRuntimeSettings.Dimensions(2, 2),
                    AgentRuntimeSettings.Dimensions(4, 6),
                ),
            warmPool = 2,
            unmarkedStartEnabled = true,
            quotas = emptyMap(),
            quotasDefault = 3,
            expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
            links =
                AgentRuntimeSettings.Links(
                    telemetryBase = "https://telemetry.example",
                    transcriptBase = "https://transcripts.example",
                ),
            kubernetes =
                AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/tmp/token-file"),
            pod = AgentRuntimeSettings.Pod(namespace = "agent-sandboxes", runtimeClassName = "", image = ""),
        )
    private val request =
        SandboxRequest(
            suborg = "factory",
            lane = "agent-runtime-a5l",
            product = "agent-runtime",
            idea = "sandboxes",
            holder = "session-1",
            live = false,
        )

    private class SequenceIds(vararg ids: String) : SandboxIds {
        private val remaining = ids.toMutableList()

        override fun next(): String = remaining.removeFirst()
    }

    private fun service(vararg ids: String) =
        SandboxService(FakeSandboxCluster(), settings, clock, SequenceIds(*ids))

    @Test
    fun `the telemetry link is telemetry-base, the suborg and the id, and never the transcript base`() {
        val view = service("sbx-1").start(request)

        assertEquals("https://telemetry.example/factory/sbx-1", view.links.telemetry)
        assertTrue(!view.links.telemetry.startsWith(settings.links.transcriptBase))
    }

    @Test
    fun `the transcript link is transcript-base, the suborg and the id, and never the telemetry base`() {
        val view = service("sbx-1").start(request)

        assertEquals("https://transcripts.example/factory/sbx-1", view.links.transcript)
        assertTrue(!view.links.transcript.startsWith(settings.links.telemetryBase))
    }

    @Test
    fun `get gives both links in the view and the links of each agent sandbox name its own suborg and id`() {
        val service = service("sbx-1", "sbx-2")
        val first = service.start(request)
        val second = service.start(request.copy(suborg = "corekraft"))

        assertEquals(first.links, service.get("sbx-1").links)
        assertEquals("https://telemetry.example/factory/sbx-1", service.get("sbx-1").links.telemetry)
        assertEquals("https://transcripts.example/factory/sbx-1", service.get("sbx-1").links.transcript)
        assertEquals("https://telemetry.example/corekraft/sbx-2", service.get("sbx-2").links.telemetry)
        assertNotEquals(service.get("sbx-1").links, service.get("sbx-2").links)
        assertEquals(second.links, service.get("sbx-2").links)
    }
}
