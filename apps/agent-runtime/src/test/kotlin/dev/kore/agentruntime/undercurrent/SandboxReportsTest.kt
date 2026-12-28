package dev.kore.agentruntime.undercurrent

import dev.kore.agentruntime.flags.FlagSource
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SandboxReportsTest {
    private val start = Instant.parse("2026-12-28T09:00:00Z")
    private val clock = SteppedClock(start)
    private val route = FakeReportRoute()
    private val logs = mutableListOf<String>()
    private val queued = ArrayDeque<Runnable>()
    private var flagOn = true
    private val immediate = Executor { it.run() }

    private fun reports(runs: Executor = immediate): SandboxReports =
        SandboxReports(
            port = route,
            flags = FlagSource { _, _ -> flagOn },
            clock = clock,
            runs = runs,
            log = { logs += it },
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
        assertTrue(logs.any { it.contains("Undercurrent did not answer.") })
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
    fun `refuses a lane of more than forty characters, names the field and sends nothing`() {
        val lane = "a".repeat(41)
        reports().observe(observed(ReportState.WORKING, lane = lane))

        assertTrue(route.sent.isEmpty())
        assertEquals(1, logs.size)
        assertTrue(logs.single().contains("lane"))
        assertFalse(logs.single().contains(lane))
    }

    @Test
    fun `refuses a product that is not a slug and names the field`() {
        reports().observe(observed(ReportState.WORKING, product = "Under_current"))

        assertTrue(route.sent.isEmpty())
        assertTrue(logs.single().contains("product"))
    }

    @Test
    fun `refuses a product with a run of twenty hex characters`() {
        reports().observe(observed(ReportState.WORKING, product = "0123456789abcdef0123"))

        assertTrue(route.sent.isEmpty())
        assertTrue(logs.single().contains("product"))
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
        assertTrue(logs.single().contains("workItem.link"))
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
