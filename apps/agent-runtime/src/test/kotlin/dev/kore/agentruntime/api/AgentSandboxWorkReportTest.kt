package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.undercurrent.FakeReportRoute
import dev.kore.agentruntime.undercurrent.RecordingReportLog
import dev.kore.agentruntime.undercurrent.ReportAnswer
import dev.kore.agentruntime.undercurrent.ReportPort
import dev.kore.agentruntime.undercurrent.ReportState
import dev.kore.agentruntime.undercurrent.SandboxReport
import dev.kore.agentruntime.undercurrent.SandboxReports
import dev.kore.agentruntime.work.TicketSource
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.work.WorkNotStarted
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import jakarta.servlet.http.HttpServletRequest
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxWorkReportTest {
    private class Working : TicketWork {
        override fun call(
            sandbox: String,
            ticket: Int,
            files: Boolean,
            furtherTickets: Boolean,
            refusedCodes: Boolean,
            admit: (TicketSource) -> Unit,
            beforeStart: () -> Unit,
        ): WorkStatus = WorkStatus(ticket, WorkState.WORKING, null, null)

        override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

        override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray = throw WorkNotStarted()

        override fun state(sandbox: String, ticket: Int): WorkStatus = throw WorkNotStarted()
    }

    private class RacingWork : TicketWork {
        val olderEntered = CountDownLatch(1)
        val releaseOlder = CountDownLatch(1)
        private val calls = AtomicInteger()

        override fun call(
            sandbox: String,
            ticket: Int,
            files: Boolean,
            furtherTickets: Boolean,
            refusedCodes: Boolean,
            admit: (TicketSource) -> Unit,
            beforeStart: () -> Unit,
        ): WorkStatus =
            if (calls.incrementAndGet() == 1) {
                olderEntered.countDown()
                releaseOlder.await(5, TimeUnit.SECONDS)
                WorkStatus(ticket, WorkState.WORKING, null, null)
            } else {
                WorkStatus(ticket, WorkState.CHECKED, null, null)
            }

        override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

        override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray = throw WorkNotStarted()

        override fun state(sandbox: String, ticket: Int): WorkStatus = throw WorkNotStarted()
    }

    @Test
    fun `a work call reports the sandbox as working, with the link of its ticket`() {
        val route = FakeReportRoute()
        val reports = SandboxReports(
            route,
            FlagSource { _, _ -> true },
            Clock.fixed(Instant.parse("2026-12-28T09:00:00Z"), ZoneOffset.UTC),
            Executor { it.run() },
            RecordingReportLog(),
        )
        val person = object : CallerResolver {
            override fun resolve(request: HttpServletRequest): Caller = error("made-up agent call")

            override fun isPerson(request: HttpServletRequest): Boolean = true
        }
        withApi(
            flags = FlagSource { flag, _ -> flag == TICKET_WORK },
            callers = person,
            tickets = Working(),
            reports = reports,
        ) {
            val id = service.start(
                SandboxRequest("factory", "a6", "agent-runtime", "trial", "lane-writer", false, signIn = true),
            ).id

            mvc.perform(post("/api/v1/agent-sandboxes/$id/work").contentType(MediaType.APPLICATION_JSON).content("""{"ticket": 1234}"""))
                .andExpect(status().isOk)
        }

        val report = route.sent.single()
        assertEquals(ReportState.WORKING, report.state)
        assertEquals("https://github.com/corekraft/kore/issues/1234", report.workLink)
    }

    @Test
    fun `a checked work report is not overwritten by an older working call on the same sandbox`() {
        val route = FakeReportRoute()
        val port = object : ReportPort {
            override fun send(report: SandboxReport): ReportAnswer = synchronized(route) { route.send(report) }
        }
        val reports = SandboxReports(
            port,
            FlagSource { _, _ -> true },
            Clock.fixed(Instant.parse("2026-12-28T09:00:00Z"), ZoneOffset.UTC),
            Executor { it.run() },
            RecordingReportLog(),
        )
        val person = object : CallerResolver {
            override fun resolve(request: HttpServletRequest): Caller = error("made-up agent call")

            override fun isPerson(request: HttpServletRequest): Boolean = true
        }
        val work = RacingWork()
        val pool = Executors.newFixedThreadPool(2)
        withApi(
            flags = FlagSource { flag, _ -> flag == TICKET_WORK },
            callers = person,
            tickets = work,
            reports = reports,
        ) {
            val id = service.start(
                SandboxRequest("factory", "a6", "agent-runtime", "trial", "lane-writer", false, signIn = true),
            ).id
            try {
                val older = pool.submit {
                    mvc.perform(
                        post("/api/v1/agent-sandboxes/$id/work")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""{"ticket": 1234}"""),
                    ).andExpect(status().isOk)
                }
                assertTrue(work.olderEntered.await(5, TimeUnit.SECONDS))
                val newer = pool.submit {
                    mvc.perform(
                        post("/api/v1/agent-sandboxes/$id/work")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""{"ticket": 1234}"""),
                    ).andExpect(status().isOk)
                }
                runCatching { newer.get(500, TimeUnit.MILLISECONDS) }
                work.releaseOlder.countDown()
                older.get(5, TimeUnit.SECONDS)
                newer.get(5, TimeUnit.SECONDS)
            } finally {
                work.releaseOlder.countDown()
                pool.shutdownNow()
            }
        }

        assertEquals(ReportState.CHECKED, route.sent.last().state)
    }
}
