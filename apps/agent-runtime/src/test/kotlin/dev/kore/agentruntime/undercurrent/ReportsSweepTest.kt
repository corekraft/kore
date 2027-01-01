package dev.kore.agentruntime.undercurrent

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.result.WrittenFile
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxIds
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.work.RelayFailed
import dev.kore.agentruntime.work.RelayState
import dev.kore.agentruntime.work.StoredTicketWork
import dev.kore.agentruntime.work.TicketSource
import dev.kore.agentruntime.work.TicketSources
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.work.WorkRecordUnreadable
import dev.kore.agentruntime.work.WorkRelay
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.Executor
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.slf4j.LoggerFactory

class ReportsSweepTest {
    @TempDir
    lateinit var volume: Path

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

    private class Holding(private val state: RelayState) : WorkRelay {
        override fun start(sandbox: String, ticket: String, archive: ByteArray, run: Int): RelayState = state

        override fun read(sandbox: String, run: Int): RelayState? = state

        override fun close(sandbox: String, run: Int) {}
    }

    private class ReadingRelay : WorkRelay {
        var reads = 0

        override fun start(sandbox: String, ticket: String, archive: ByteArray, run: Int): RelayState = RelayState.Working

        override fun read(sandbox: String, run: Int): RelayState? {
            reads += 1
            return RelayState.Ended(listOf(WrittenFile("docs/note.md", "100644", "hello".toByteArray())))
        }

        override fun close(sandbox: String, run: Int) {}
    }

    private fun archive(): ByteArray {
        val bytes = ByteArrayOutputStream()
        ZipOutputStream(bytes).use { zip ->
            zip.putNextEntry(ZipEntry("top/docs/note.md"))
            zip.closeEntry()
        }
        return bytes.toByteArray()
    }

    private val sources = TicketSources {
        TicketSource("Add the note", "Body text", "a".repeat(40), archive())
    }

    @Test
    fun `the sweep reports the stored work state and the ticket link after a restart`() {
        val cases =
            listOf(
                RelayState.Working to ReportState.WORKING,
                RelayState.Ended(listOf(WrittenFile("docs/note.md", "100644", "hello".toByteArray()))) to ReportState.CHECKED,
                RelayState.Ended(listOf(WrittenFile("README.md", "100644", "hello".toByteArray()))) to ReportState.REFUSED,
                RelayState.NotStarted to ReportState.FAILED,
            )
        cases.forEachIndexed { index, (relayState, expected) ->
            val id = "sbx-${index + 1}"
            val service = SandboxService(
                FakeSandboxCluster(),
                settings,
                clock,
                object : SandboxIds {
                    override fun next(): String = id
                },
            )
            service.start(SandboxRequest("factory", "a6", "agent-runtime", "not-a-number", "session-1", false))
            StoredTicketWork(volume, sources, Holding(relayState)) { _, _ -> }.call(id, 1234)
            val route = FakeReportRoute()
            val restarted = SandboxReports(route, FlagSource { _, _ -> true }, clock, Executor { it.run() }, RecordingReportLog())
            val restartedWork = StoredTicketWork(volume, sources, Holding(relayState)) { _, _ -> }

            ExpirySweeper(service, settings, clock, restarted, restartedWork).sweep()

            val report = route.sent.single()
            assertEquals(expected, report.state)
            assertEquals("https://github.com/corekraft/kore/issues/1234", report.workLink)
        }
    }

    @Test
    fun `two sweeps log one warning line for each sandbox and reason`() {
        val logs = RecordingReportLog()
        val reports = SandboxReports(FakeReportRoute(), FlagSource { _, _ -> true }, clock, Executor { it.run() }, logs)
        val service = SandboxService(
            FakeSandboxCluster(),
            settings,
            clock,
            object : SandboxIds {
                private var count = 0

                override fun next(): String = "sbx-${++count}"
            },
            reports = reports,
        )
        service.start(SandboxRequest("factory", "a".repeat(41), "agent-runtime", "9381", "session-1", false))
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "not-a-number", "session-1", false))
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "not-a-number", "session-1", false))
        val sweeper = ExpirySweeper(service, settings, clock, reports)

        sweeper.sweep()
        sweeper.sweep()

        assertEquals(3, logs.warnings.size)
        assertTrue(logs.warnings.any { it.contains("field lane") && it.contains("sbx-1") })
        assertEquals(2, logs.warnings.count { it.contains("workItem.link") })
    }

    @Test
    fun `a new reporter over stored records sends the state of a held sandbox at the next sweep`() {
        val cluster = FakeSandboxCluster()
        val first = SandboxService(
            cluster,
            settings,
            clock,
            object : SandboxIds {
                override fun next(): String = "sbx-1"
            },
            reports = SandboxReports(FakeReportRoute(), FlagSource { _, _ -> true }, clock, Executor { it.run() }, RecordingReportLog()),
        )
        first.start(SandboxRequest("factory", "a6", "agent-runtime", "9381", "session-1", false))
        val route = FakeReportRoute()
        val restarted = SandboxReports(route, FlagSource { _, _ -> true }, clock, Executor { it.run() }, RecordingReportLog())

        ExpirySweeper(first, settings, clock, restarted).sweep()

        val report = route.sent.single()
        assertEquals("sbx-1", report.sandbox)
        assertEquals(ReportState.WAITING, report.state)
        assertEquals("https://github.com/corekraft/kore/issues/9381", report.workLink)
    }

    @Test
    fun `a sweep with the reports flag off reads no relay and leaves the work record unchanged`() {
        val id = "sbx-1"
        val service = SandboxService(
            FakeSandboxCluster(),
            settings,
            clock,
            object : SandboxIds {
                override fun next(): String = id
            },
        )
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "9381", "session-1", false))
        val relay = ReadingRelay()
        val work = StoredTicketWork(volume, sources, relay) { _, _ -> }
        work.call(id, 1234)
        val record = volume.resolve("work/$id/work.json")
        val before = Files.readAllBytes(record)
        val reports = SandboxReports(FakeReportRoute(), FlagSource { _, _ -> false }, clock, Executor { it.run() }, RecordingReportLog())

        ExpirySweeper(service, settings, clock, reports, work).sweep()

        assertEquals(0, relay.reads)
        assertArrayEquals(before, Files.readAllBytes(record))
    }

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

    @Test
    fun `the sweep warns and observes the other sandboxes when the relay read of one fails`() {
        val logger = LoggerFactory.getLogger(ExpirySweeper::class.java) as Logger
        val appender = ListAppender<ILoggingEvent>().apply { start() }
        logger.addAppender(appender)
        try {
            val route = FakeReportRoute()
            val reports = SandboxReports(route, FlagSource { _, _ -> true }, clock, Executor { it.run() }, RecordingReportLog())
            val service =
                SandboxService(
                    FakeSandboxCluster(),
                    settings,
                    clock,
                    object : SandboxIds {
                        private var count = 0

                        override fun next(): String = "sbx-${++count}"
                    },
                )
            service.start(SandboxRequest("factory", "a6", "agent-runtime", "9381", "session-1", false))
            service.start(SandboxRequest("factory", "a6", "agent-runtime", "9382", "session-1", false))
            val relay =
                object : WorkRelay {
                    var failing = false

                    override fun start(sandbox: String, ticket: String, archive: ByteArray, run: Int): RelayState = RelayState.Working

                    override fun read(sandbox: String, run: Int): RelayState? =
                        if (failing && sandbox == "sbx-1") throw RelayFailed() else RelayState.Working

                    override fun close(sandbox: String, run: Int) {}
                }
            val work = StoredTicketWork(volume, sources, relay) { _, _ -> }
            work.call("sbx-1", 1234)
            work.call("sbx-2", 1234)
            relay.failing = true

            ExpirySweeper(service, settings, clock, reports, work).sweep()

            val warnings = appender.list.filter { it.level == Level.WARN }
            assertEquals(1, warnings.size)
            val warning = warnings.single()
            assertTrue("sbx-1" in warning.formattedMessage, warning.formattedMessage)
            assertTrue("relay" in warning.formattedMessage, warning.formattedMessage)
            assertTrue("next round" in warning.formattedMessage, warning.formattedMessage)
            assertEquals(RelayFailed::class.java.name, warning.throwableProxy?.className)
            val other = route.sent.single { it.sandbox == "sbx-2" }
            assertEquals(ReportState.WORKING, other.state)
            val first = route.sent.single { it.sandbox == "sbx-1" }
            assertEquals(ReportState.WORKING, first.state)
            assertEquals("https://github.com/corekraft/kore/issues/1234", first.workLink)
        } finally {
            logger.detachAppender(appender)
        }
    }

    @Test
    fun `a failure of one sandbox does not stop the next sandbox in the sweep`() {
        val route = FakeReportRoute()
        val reports = SandboxReports(route, FlagSource { _, _ -> true }, clock, Executor { it.run() }, RecordingReportLog())
        val service =
            SandboxService(
                FakeSandboxCluster(),
                settings,
                clock,
                object : SandboxIds {
                    private var count = 0

                    override fun next(): String = "sbx-${++count}"
                },
            )
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "9381", "session-1", false))
        service.start(SandboxRequest("factory", "a6", "agent-runtime", "9382", "session-1", false))
        val work =
            object : TicketWork {
                override fun call(
                    sandbox: String,
                    ticket: Int,
                    files: Boolean,
                    furtherTickets: Boolean,
                    refusedCodes: Boolean,
                    admit: (TicketSource) -> Unit,
                    beforeStart: () -> Unit,
                ): WorkStatus = error("not expected")

                override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = error("not expected")

                override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray = error("not expected")

                override fun state(sandbox: String, ticket: Int): WorkStatus =
                    if (sandbox == "sbx-1") throw WorkRecordUnreadable() else WorkStatus(ticket, WorkState.WORKING, null, null)

                override fun currentTicket(sandbox: String): Int? = 1234
            }

        assertThrows(RuntimeException::class.java) {
            ExpirySweeper(service, settings, clock, reports, work).sweep()
        }

        assertEquals(listOf("sbx-2"), route.sent.map { it.sandbox })
        assertEquals(listOf(ReportState.WORKING), route.sent.map { it.state })
    }
}
