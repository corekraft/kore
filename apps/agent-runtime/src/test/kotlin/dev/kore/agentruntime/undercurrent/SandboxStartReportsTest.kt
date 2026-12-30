package dev.kore.agentruntime.undercurrent

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxStartReportsTest {
    private val now = Instant.parse("2026-12-28T09:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 2,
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
    private val route = FakeReportRoute()
    private val logs = RecordingReportLog()

    private class FixedIds(private val id: String) : SandboxIds {
        override fun next(): String = id
    }

    private fun service(flagOn: Boolean) =
        SandboxService(
            FakeSandboxCluster(),
            settings,
            clock,
            FixedIds("sbx-1"),
            reports = SandboxReports(
                port = route,
                flags = FlagSource { _, _ -> flagOn },
                clock = clock,
                runs = Executor { it.run() },
                log = logs,
            ),
        )

    private fun request(idea: String) =
        SandboxRequest(
            suborg = "corekraft",
            lane = "agent-runtime-a4s",
            product = "agent-runtime",
            idea = idea,
            holder = "session-1",
            live = false,
        )

    @Test
    fun `a start of a held agent sandbox with a numbered idea is reported as waiting`() {
        service(flagOn = true).start(request(idea = "9381"))

        val report = route.sent.single()
        assertEquals("sbx-1", report.sandbox)
        assertEquals("agent-runtime", report.product)
        assertEquals("agent-runtime-a4s", report.lane)
        assertEquals(ReportState.WAITING, report.state)
        assertEquals("https://github.com/corekraft/kore/issues/9381", report.workLink)
    }

    @Test
    fun `a start whose idea holds no number is not reported, and the start still answers`() {
        val view = service(flagOn = true).start(request(idea = "warm-pool-idea"))

        assertEquals("sbx-1", view.id)
        assertTrue(route.sent.isEmpty())
        assertTrue(logs.warnings.any { it.contains("workItem.link") })
    }

    @Test
    fun `a start with the flag off reaches no route`() {
        val view = service(flagOn = false).start(request(idea = "9381"))

        assertEquals("sbx-1", view.id)
        assertTrue(route.sent.isEmpty())
    }
}
