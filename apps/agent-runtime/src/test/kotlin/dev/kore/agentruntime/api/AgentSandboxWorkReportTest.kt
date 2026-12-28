package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.undercurrent.FakeReportRoute
import dev.kore.agentruntime.undercurrent.RecordingReportLog
import dev.kore.agentruntime.undercurrent.ReportState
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
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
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
            admit: (TicketSource) -> Unit,
            beforeStart: () -> Unit,
        ): WorkStatus = WorkStatus(ticket, WorkState.WORKING, null, null)

        override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

        override fun resultBytes(sandbox: String): ByteArray = throw WorkNotStarted()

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
}
