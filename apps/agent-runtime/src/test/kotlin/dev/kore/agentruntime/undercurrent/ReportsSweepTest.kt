package dev.kore.agentruntime.undercurrent

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.ExpirySweeper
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
import org.junit.jupiter.api.Test

class ReportsSweepTest {
    private val clock = Clock.fixed(Instant.parse("2026-12-28T09:00:00Z"), ZoneOffset.UTC)
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 0,
        quotas = emptyMap(),
        quotasDefault = 3,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 12),
        links = AgentRuntimeSettings.Links(
            telemetryBase = "https://telemetry.example",
            transcriptBase = "https://transcripts.example",
        ),
        kubernetes = AgentRuntimeSettings.Kubernetes(baseUrl = "https://kubernetes.example", tokenFile = "/nonexistent/token"),
        pod = AgentRuntimeSettings.Pod(namespace = "agent-sandboxes", runtimeClassName = "", image = ""),
    )

    @Test
    fun `the sweep sends a failed report again once, and then sends nothing until the next round`() {
        val route = FakeReportRoute()
        route.answer = ReportAnswer.Failed("Undercurrent did not answer.")
        val reports = SandboxReports(route, FlagSource { _, _ -> true }, clock, Executor { it.run() }, RecordingReportLog())
        val service = SandboxService(
            FakeSandboxCluster(),
            settings,
            clock,
            object : SandboxIds {
                override fun next(): String = "sbx-1"
            },
            reports = reports,
        )
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "9381", "session-1", false))
        route.answer = ReportAnswer.Accepted

        ExpirySweeper(service, settings, clock, reports).sweep()
        ExpirySweeper(service, settings, clock, reports).sweep()

        assertEquals(listOf(ReportState.WAITING, ReportState.WAITING), route.sent.map { it.state })
    }
}
