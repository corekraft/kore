package dev.kore.agentruntime.undercurrent

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxReportsTest {
    private val start = Instant.parse("2026-12-28T09:00:00Z")
    private val clock = SteppedClock(start)
    private val route = FakeReportRoute()
    private val logs = RecordingReportLog()
    private val queued = ArrayDeque<Runnable>()
    private var flagOn = true
    private val immediate = Executor { it.run() }

    private fun reports(runs: Executor = immediate): SandboxReports =
        SandboxReports(
            port = route,
            flags = FlagSource { _, _ -> flagOn },
            clock = clock,
            runs = runs,
            log = logs,
        )

    private fun observed(
        state: ReportState,
        ticket: Int? = 9381,
        idea: String = "warm-pool-idea",
        sandbox: String = "sbx-7f3a",
        lane: String = "agent-runtime-sandbox-reports",
        product: String = "undercurrent",
    ) = SandboxObservation(
        suborg = "factory",
        sandbox = sandbox,
        product = product,
        lane = lane,
        idea = idea,
        state = state,
        ticket = ticket,
    )

    @Test
    fun `reports a new sandbox at its start with its state and the link of its work`() {
        reports().observe(observed(ReportState.WORKING))

        val report = route.sent.single()
        assertEquals(start, report.observedAt)
        assertEquals("undercurrent", report.product)
        assertEquals("agent-runtime-sandbox-reports", report.lane)
        assertEquals("sbx-7f3a", report.sandbox)
        assertEquals(ReportState.WORKING, report.state)
        assertEquals("https://github.com/corekraft/kore/issues/9381", report.workLink)
    }

    @Test
    fun `reports a change of state at once`() {
        val sender = reports()
        sender.observe(observed(ReportState.WORKING))
        sender.observe(observed(ReportState.CHECKED))

        assertEquals(listOf(ReportState.WORKING, ReportState.CHECKED), route.sent.map { it.state })
    }

    @Test
    fun `does not report the same state of the same work twice`() {
        val sender = reports()
        sender.observe(observed(ReportState.WORKING))
        sender.observe(observed(ReportState.WORKING))

        assertEquals(1, route.sent.size)
    }

    @Test
    fun `reports the end as ended and nothing after it`() {
        val sender = reports()
        sender.observe(observed(ReportState.WORKING))
        sender.observe(observed(ReportState.ENDED))
        sender.observe(observed(ReportState.ENDED))
        sender.observe(observed(ReportState.WORKING))
        clock.advance(Duration.ofMinutes(30))
        sender.tick()

        assertEquals(listOf(ReportState.WORKING, ReportState.ENDED), route.sent.map { it.state })
    }

    @Test
    fun `reports a running sandbox again each thirty minutes`() {
        val sender = reports()
        sender.observe(observed(ReportState.WORKING))
        clock.advance(Duration.ofMinutes(29))
        sender.tick()
        assertEquals(1, route.sent.size)

        clock.advance(Duration.ofMinutes(1))
        sender.tick()
        assertEquals(2, route.sent.size)
        assertEquals(clock.instant(), route.sent.last().observedAt)
    }

    @Test
    fun `sends nothing while the flag is off`() {
        flagOn = false
        val sender = reports()
        sender.observe(observed(ReportState.WORKING))
        clock.advance(Duration.ofMinutes(30))
        sender.tick()

        assertTrue(route.sent.isEmpty())
    }

    @Test
    fun `a failed report is sent again at the next round and never throws`() {
        route.answer = ReportAnswer.Failed("Undercurrent did not answer.")
        val sender = reports()
        sender.observe(observed(ReportState.WORKING))
        assertEquals(1, route.sent.size)

        route.answer = ReportAnswer.Accepted
        sender.tick()

        assertEquals(2, route.sent.size)
        assertTrue(logs.warnings.any { it.contains("Undercurrent did not answer.") })
    }

    @Test
    fun `a defect of the port is logged at error level with its own stack, and the report is sent again at the next round`() {
        val defect = IllegalStateException("made-up defect")
        var calls = 0
        val failing = ReportPort {
            calls += 1
            if (calls == 1) throw defect
            ReportAnswer.Accepted
        }
        val sender = SandboxReports(failing, FlagSource { _, _ -> flagOn }, clock, immediate, logs)

        sender.observe(observed(ReportState.WORKING))
        sender.tick()

        assertEquals(2, calls)
        assertSame(defect, logs.errors.single().second)
        assertTrue(logs.warnings.isEmpty())
    }

    @Test
    fun `a defect of one sandbox does not stop the other sandboxes of the round`() {
        val defect = IllegalStateException("made-up defect")
        val sent = mutableListOf<String>()
        val mixed = ReportPort { report ->
            sent += report.sandbox
            if (report.sandbox == "sbx-1") throw defect
            ReportAnswer.Accepted
        }
        val sender = SandboxReports(mixed, FlagSource { _, _ -> flagOn }, clock, immediate, logs)
        sender.observe(observed(ReportState.WORKING, sandbox = "sbx-1"))
        sender.observe(observed(ReportState.WORKING, sandbox = "sbx-2"))

        clock.advance(Duration.ofMinutes(30))
        sender.tick()

        assertEquals(listOf("sbx-1", "sbx-2"), sent.take(2))
        assertEquals(listOf("sbx-1", "sbx-2"), sent.drop(2).sorted())
        assertEquals(2, logs.errors.size)
        assertSame(defect, logs.errors.first().second)
    }

    @Test
    fun `sends nothing when the flag goes off after a report is queued`() {
        val sender = reports(runs = Executor { queued += it })
        sender.observe(observed(ReportState.WORKING))

        flagOn = false
        queued.removeFirst().run()

        assertTrue(route.sent.isEmpty())
    }

    @Test
    fun `a slow report does not delay the start that it reports`() {
        val sender = reports(runs = Executor { queued += it })
        sender.observe(observed(ReportState.WORKING))

        assertTrue(route.sent.isEmpty())
        queued.removeFirst().run()
        assertEquals(1, route.sent.size)
    }

    @Test
    fun `a state change during a send goes out right after it without a tick`() {
        val queued = ArrayDeque<Runnable>()
        val sent = mutableListOf<SandboxReport>()
        lateinit var sender: SandboxReports
        val port = ReportPort { report ->
            sent += report
            if (report.state == ReportState.WORKING) {
                sender.observe(observed(ReportState.ENDED))
                queued.removeFirst().run()
            }
            ReportAnswer.Accepted
        }
        sender = SandboxReports(port, FlagSource { _, _ -> flagOn }, clock, Executor { queued += it }, logs)
        sender.observe(observed(ReportState.WORKING))
        queued.removeFirst().run()
        while (queued.isNotEmpty()) queued.removeFirst().run()

        assertEquals(listOf(ReportState.WORKING, ReportState.ENDED), sent.map { it.state })
    }

    @Test
    fun `the end of a warm sandbox sends nothing and logs nothing`() {
        val record = SandboxRecord(
            SandboxSpec(
                id = "sbx-warm-1",
                suborg = "factory",
                lane = "warm",
                product = "warm",
                idea = "warm",
                size = SandboxSize("standard", 2, 4),
            ),
            state = SandboxState.GONE,
            holder = null,
            startedAt = start,
            lastActiveAt = start,
        )

        reports().sandboxChanged(record)

        assertTrue(route.sent.isEmpty())
        assertTrue(logs.warnings.isEmpty())
        assertTrue(logs.errors.isEmpty())
    }

    @Test
    fun `a work state that changes during the stored read is not overwritten by the stale read`() {
        val sender = reports()
        val record = SandboxRecord(
            SandboxSpec(
                id = "sbx-7f3a",
                suborg = "factory",
                lane = "agent-runtime-sandbox-reports",
                product = "undercurrent",
                idea = "9381",
                size = SandboxSize("standard", 2, 4),
            ),
            state = SandboxState.HELD,
            holder = "session-1",
            startedAt = start,
            lastActiveAt = start,
        )

        sender.sandboxChanged(record) {
            sender.workChanged(
                suborg = "factory",
                sandbox = "sbx-7f3a",
                product = "undercurrent",
                lane = "agent-runtime-sandbox-reports",
                idea = "9381",
                status = WorkStatus(9381, WorkState.CHECKED, null, null),
            )
            WorkStatus(9381, WorkState.WORKING, null, null)
        }

        assertTrue(route.sent.none { it.state == ReportState.WORKING }, route.sent.map { it.state }.toString())
        assertEquals(ReportState.CHECKED, route.sent.last().state)
    }

    @Test
    fun `a record that was never held sends nothing and logs nothing`() {
        val record = SandboxRecord(
            SandboxSpec(
                id = "sbx-never-held",
                suborg = "factory",
                lane = "agent-runtime-sandbox-reports",
                product = "undercurrent",
                idea = "9381",
                size = SandboxSize("standard", 2, 4),
            ),
            state = SandboxState.GONE,
            holder = null,
            startedAt = start,
            lastActiveAt = start,
        )

        reports().sandboxChanged(record)

        assertTrue(route.sent.isEmpty())
        assertTrue(logs.warnings.isEmpty())
        assertTrue(logs.errors.isEmpty())
    }

    @Test
    fun `refuses a lane of more than forty characters, names the sandbox and the field to change, and sends nothing`() {
        val lane = "a".repeat(41)
        reports().observe(observed(ReportState.WORKING, lane = lane))

        assertTrue(route.sent.isEmpty())
        assertEquals(
            listOf(
                "An Undercurrent report is not sent. The field lane of the agent sandbox sbx-7f3a must be a name of 1 to " +
                    "40 characters, with lower-case letters, digits and hyphens, and no run of 20 hex characters. " +
                    "Send the start with another lane. The name is not shortened.",
            ),
            logs.warnings,
        )
    }

    @Test
    fun `refuses a product that is not a slug and names the field`() {
        reports().observe(observed(ReportState.WORKING, product = "Under_current"))

        assertTrue(route.sent.isEmpty())
        assertTrue(logs.warnings.single().contains("product"))
    }

    @Test
    fun `refuses a product with a run of twenty hex characters`() {
        reports().observe(observed(ReportState.WORKING, product = "0123456789abcdef0123"))

        assertTrue(route.sent.isEmpty())
        assertTrue(logs.warnings.single().contains("product"))
    }

    @Test
    fun `takes the link from the idea when no work call has named a ticket`() {
        reports().observe(observed(ReportState.WAITING, ticket = null, idea = "9381"))

        assertEquals("https://github.com/corekraft/kore/issues/9381", route.sent.single().workLink)
    }

    @Test
    fun `keeps the ticket of the last work call for later reports`() {
        val sender = reports()
        sender.observe(observed(ReportState.WORKING, ticket = 9381))
        sender.observe(observed(ReportState.WAITING, ticket = null, idea = "not-a-number"))

        assertEquals("https://github.com/corekraft/kore/issues/9381", route.sent.last().workLink)
    }

    @Test
    fun `sends nothing and names the field when no work link can be made`() {
        reports().observe(observed(ReportState.WAITING, ticket = null, idea = "not-a-number"))

        assertTrue(route.sent.isEmpty())
        val warning = logs.warnings.single()
        assertTrue(warning.contains("workItem.link"))
        assertTrue(warning.contains("sbx-7f3a"))
        assertTrue(warning.contains("undercurrent"))
    }

    @Test
    fun `a second deliver while one send is in flight sends nothing`() {
        val queued = ArrayDeque<Runnable>()
        val sent = mutableListOf<SandboxReport>()
        val port = ReportPort { report ->
            sent += report
            if (sent.size == 1) queued.removeFirst().run()
            ReportAnswer.Accepted
        }
        val sender = SandboxReports(port, FlagSource { _, _ -> flagOn }, clock, Executor { queued += it }, logs)
        sender.observe(observed(ReportState.WORKING))
        sender.tick()
        queued.removeFirst().run()

        assertEquals(1, sent.size)
    }

    @Test
    fun `after a failed send no new send starts before the next round`() {
        val queued = ArrayDeque<Runnable>()
        route.answer = ReportAnswer.Failed("Undercurrent did not answer.")
        val sender = reports(runs = Executor { queued += it })
        sender.observe(observed(ReportState.WORKING))
        sender.tick()
        queued.removeFirst().run()
        assertEquals(1, route.sent.size)

        queued.removeFirst().run()
        assertEquals(1, route.sent.size)

        route.answer = ReportAnswer.Accepted
        sender.tick()
        queued.removeFirst().run()
        assertEquals(2, route.sent.size)
    }

    @Test
    fun `drops the oldest ended sandbox when the count passes the cap and keeps the newest`() {
        val sender = reports()
        for (i in 0..SandboxReports.CAP) {
            sender.observe(observed(ReportState.ENDED, sandbox = "sbx-$i"))
        }
        val sentBefore = route.sent.size

        sender.observe(observed(ReportState.ENDED, sandbox = "sbx-0"))
        assertEquals(sentBefore + 1, route.sent.size)

        sender.observe(observed(ReportState.ENDED, sandbox = "sbx-${SandboxReports.CAP}"))
        assertEquals(sentBefore + 1, route.sent.size)
    }

    @Test
    fun `drops the oldest refusal when the count passes the cap and keeps the newest`() {
        val sender = reports()
        val lane = "a".repeat(41)
        for (i in 0..SandboxReports.CAP) {
            sender.observe(observed(ReportState.WORKING, sandbox = "sbx-$i", lane = lane))
        }
        assertEquals(SandboxReports.CAP + 1, logs.warnings.size)

        sender.observe(observed(ReportState.WORKING, sandbox = "sbx-0", lane = lane))
        assertEquals(SandboxReports.CAP + 2, logs.warnings.size)
        assertTrue(logs.warnings.last().contains("sbx-0"))

        sender.observe(observed(ReportState.WORKING, sandbox = "sbx-${SandboxReports.CAP}", lane = lane))
        assertEquals(SandboxReports.CAP + 2, logs.warnings.size)
    }

    private class SteppedClock(private var now: Instant) : Clock() {
        fun advance(by: Duration) {
            now = now.plus(by)
        }

        override fun getZone(): ZoneId = ZoneId.of("UTC")

        override fun withZone(zone: ZoneId): Clock = this

        override fun instant(): Instant = now
    }
}
