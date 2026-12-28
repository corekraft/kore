package dev.kore.agentruntime.undercurrent

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.ActorFault
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.RunCall
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class SandboxEndReportsTest {
    private val clock = MovedClock(Instant.parse("2026-12-28T09:00:00Z"))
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
        suspendEnabled = true,
    )
    private val cluster = ActingCluster(FakeSandboxCluster())
    private val route = FakeReportRoute()
    private val reports = SandboxReports(route, FlagSource { _, _ -> true }, clock, Executor { it.run() }, RecordingReportLog())
    private val service = SandboxService(
        cluster,
        settings,
        clock,
        object : SandboxIds {
            override fun next(): String = "sbx-1"
        },
        archive = ArchivePort { ArchiveResult.Confirmed("https://transcripts.example/sbx-1", "https://telemetry.example/sbx-1") },
        reports = reports,
    )

    private class ActingCluster(private val inner: FakeSandboxCluster) : SandboxCluster by inner, SandboxActions {
        var fault: ActorFault? = null
        var lostNow = false
        var unfinishedNow = false
        var deletesToFail = 0

        override fun fault(id: String): ActorFault? = fault

        override fun find(id: String): SandboxRecord? = inner.find(id)?.copy(unfinished = unfinishedNow)

        override fun lost(suborg: String): List<SandboxRecord> =
            if (lostNow) inner.list(suborg).map { it.copy(unfinished = unfinishedNow) } else emptyList()

        override fun delete(id: String) {
            if (deletesToFail > 0) {
                deletesToFail -= 1
                throw SandboxActionFailed("made-up no answer")
            }
            inner.delete(id)
        }

        override fun suspend(id: String) = Unit

        override fun resume(id: String) = Unit

        override fun run(id: String, command: String): CommandResult = CommandResult("", "", 0)
    }

    private fun start(signIn: Boolean = false): String =
        service.start(
            SandboxRequest("factory", "a6", "agent-runtime", "9381", "session-1", false, signIn = signIn),
        ).id

    private fun assertNothingAfterEnded() {
        val sent = route.sent.size
        clock.advance(Duration.ofMinutes(31))
        reports.tick()

        assertEquals(sent, route.sent.size)
        assertEquals(ReportState.ENDED, route.sent.last().state)
    }

    @Test
    fun `a suspend of a held agent sandbox reports it as suspended`() {
        val id = start()

        service.suspend(id, RunCall("made-up-request", 0))

        assertEquals(ReportState.SUSPENDED, route.sent.last().state)
    }

    @Test
    fun `a stop of an agent sandbox reports ended, and nothing after it`() {
        val id = start()

        service.stop(id)

        assertNothingAfterEnded()
    }

    @Test
    fun `a lost agent sandbox reports ended, and nothing after it`() {
        start()
        cluster.lostNow = true

        service.endLost("factory")

        assertNothingAfterEnded()
    }

    @Test
    fun `a lost agent sandbox that never ran reports ended, and nothing after it`() {
        start()
        cluster.lostNow = true
        cluster.unfinishedNow = true

        service.endLost("factory")

        assertNothingAfterEnded()
    }

    @Test
    fun `a crashed marked agent sandbox that never signed in reports ended, and nothing after it`() {
        val id = start(signIn = true)
        cluster.fault = ActorFault.CRASHED
        cluster.unfinishedNow = true

        service.endFaulted("factory", id)

        assertNothingAfterEnded()
    }

    @Test
    fun `a crashed marked agent sandbox reports ended, and nothing after it`() {
        val id = start(signIn = true)
        cluster.fault = ActorFault.CRASHED

        service.endFaulted("factory", id)

        assertNothingAfterEnded()
    }

    @Test
    fun `a lost agent sandbox whose delete fails reports ended at once, also when the delete fails, and only once`() {
        start()
        cluster.lostNow = true
        cluster.deletesToFail = 1

        service.endLost("factory")

        assertEquals(listOf(ReportState.WAITING, ReportState.ENDED), route.sent.map { it.state })

        service.finishEnds()

        assertEquals(listOf(ReportState.WAITING, ReportState.ENDED), route.sent.map { it.state })
    }

    private class MovedClock(private var now: Instant) : Clock() {
        fun advance(by: Duration) {
            now = now.plus(by)
        }

        override fun getZone(): ZoneId = ZoneId.of("UTC")

        override fun withZone(zone: ZoneId): Clock = this

        override fun instant(): Instant = now
    }
}
