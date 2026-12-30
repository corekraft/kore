package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.flags.TICKET_WORK_REPEAT
import dev.kore.agentruntime.result.WrittenFile
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.undercurrent.FakeReportRoute
import dev.kore.agentruntime.undercurrent.RecordingReportLog
import dev.kore.agentruntime.undercurrent.ReportState
import dev.kore.agentruntime.undercurrent.SandboxReports
import dev.kore.agentruntime.work.RelayState
import dev.kore.agentruntime.work.RunNumberRelay
import dev.kore.agentruntime.work.StoredTicketWork
import dev.kore.agentruntime.work.TicketSource
import dev.kore.agentruntime.work.TicketSources
import java.io.ByteArrayOutputStream
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.Executor
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val ROUTE = "/api/v1/agent-sandboxes"
private const val PERSON_CLIENT = "kore-terminal"
private const val PERSON = "made-up-person"
private const val BASE = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
private val person = PersonValues(PERSON_CLIENT, PERSON)
private val repeatOn = FlagSource { flag, _ -> flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK, TICKET_WORK_REPEAT) }
private val repeatOff = FlagSource { flag, _ -> flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK) }

private fun archive(): ByteArray {
    val bytes = ByteArrayOutputStream()
    ZipOutputStream(bytes).use { zip ->
        zip.putNextEntry(ZipEntry("top/docs/note.md"))
        zip.closeEntry()
    }
    return bytes.toByteArray()
}

private fun personToken() = token {
    claim("azp", PERSON_CLIENT)
    claim("kore_suborg", null)
    subject(PERSON)
}

private fun Api.sandboxOf(): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "lane-writer", false, signIn = true)).id

private fun Api.sendTicket(token: String, id: String, ticket: Int): ResultActions =
    mvc.perform(
        post("$ROUTE/$id/work").header("Authorization", "Bearer $token")
            .contentType(MediaType.APPLICATION_JSON).content("""{"ticket": $ticket}"""),
    )

private fun Api.closeTicket(token: String, id: String, ticket: Int): ResultActions =
    mvc.perform(
        post("$ROUTE/$id/work/close").header("Authorization", "Bearer $token")
            .contentType(MediaType.APPLICATION_JSON).content("""{"ticket": $ticket}"""),
    )

private fun Api.takeResult(token: String, id: String): ResultActions =
    mvc.perform(
        get("$ROUTE/$id/work/result").header("Authorization", "Bearer $token")
            .contentType(MediaType.APPLICATION_JSON),
    )

private fun written(path: String) = listOf(WrittenFile(path, "100644", "made-up-text".toByteArray()))

class AgentSandboxCloseWorkTest {
    @TempDir
    lateinit var volume: Path

    private val relay = RunNumberRelay()

    private fun tickets() =
        StoredTicketWork(volume, TicketSources { TicketSource("Add the note", "Body text", BASE, archive()) }, relay) { _, _ -> }

    @Test
    fun `the person closes a failed ticket, gives the next one and takes its result`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = emptyList()
            sendTicket(personToken(), id, 1234)
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.state").value("failed"))
                .andExpect(jsonPath("$.code").value("WORK_EMPTY"))

            closeTicket(personToken(), id, 1234)
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.state").value("failed"))
                .andExpect(jsonPath("$.code").value("WORK_EMPTY"))

            relay.changes = written("docs/second.md")
            sendTicket(personToken(), id, 5678).andExpect(status().isOk).andExpect(jsonPath("$.state").value("checked"))
            takeResult(personToken(), id).andExpect(status().isOk).andExpect(jsonPath("$.ticket").value(5678))
            assertEquals(2, relay.starts.size)
        }
    }

    @Test
    fun `a late retry of the close of an old ticket sends no report for that ticket`() {
        val route = FakeReportRoute()
        val reports = SandboxReports(
            route,
            FlagSource { _, _ -> true },
            Clock.fixed(Instant.parse("2026-12-28T09:00:00Z"), ZoneOffset.UTC),
            Executor { it.run() },
            RecordingReportLog(),
        )
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets(), reports = reports) {
            val id = sandboxOf()
            relay.changes = emptyList()
            sendTicket(personToken(), id, 1234).andExpect(status().isOk)
            closeTicket(personToken(), id, 1234).andExpect(status().isOk)

            relay.changes = written("docs/second.md")
            sendTicket(personToken(), id, 5678).andExpect(status().isOk).andExpect(jsonPath("$.state").value("checked"))

            closeTicket(personToken(), id, 1234)
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.ticket").value(1234))

            assertEquals(
                listOf(
                    ReportState.FAILED to "https://github.com/corekraft/kore/issues/1234",
                    ReportState.CHECKED to "https://github.com/corekraft/kore/issues/5678",
                ),
                route.sent.map { it.state to it.workLink },
            )
        }
    }

    @Test
    fun `a late give of a closed ticket is refused with WORK_TAKEN and starts no work`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = emptyList()
            sendTicket(personToken(), id, 1234).andExpect(status().isOk)
            closeTicket(personToken(), id, 1234).andExpect(status().isOk)

            sendTicket(personToken(), id, 1234)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_TAKEN"))
            assertEquals(1, relay.starts.size)
        }
    }

    @Test
    fun `the call refuses a ticket that runs with WORK_RUNS and closes nothing`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.holds = RelayState.Working
            sendTicket(personToken(), id, 1234).andExpect(status().isOk).andExpect(jsonPath("$.state").value("working"))

            closeTicket(personToken(), id, 1234)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_RUNS"))
            assertEquals(emptyList<Int>(), relay.closes)
        }
    }

    @Test
    fun `the call refuses a checked result that nobody took with WORK_RESULT_UNTAKEN`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = written("docs/first.md")
            sendTicket(personToken(), id, 1234).andExpect(status().isOk).andExpect(jsonPath("$.state").value("checked"))

            closeTicket(personToken(), id, 1234)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_RESULT_UNTAKEN"))
        }
    }

    @Test
    fun `the call closes a ticket that waits on a question, the relay closes its run, and the next ticket starts`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.holds = RelayState.Waiting
            sendTicket(personToken(), id, 1234).andExpect(status().isOk).andExpect(jsonPath("$.state").value("waiting"))

            closeTicket(personToken(), id, 1234).andExpect(status().isOk).andExpect(jsonPath("$.state").value("waiting"))
            assertEquals(listOf(1), relay.closes)

            relay.holds = null
            relay.changes = written("docs/second.md")
            sendTicket(personToken(), id, 5678).andExpect(status().isOk).andExpect(jsonPath("$.state").value("checked"))
            takeResult(personToken(), id).andExpect(status().isOk).andExpect(jsonPath("$.ticket").value(5678))
        }
    }

    @Test
    fun `a close of a ticket that is not the ticket of the work answers WORK_OTHER_TICKET`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = emptyList()
            sendTicket(personToken(), id, 1234).andExpect(status().isOk)

            closeTicket(personToken(), id, 9999)
                .andExpect(status().isNotFound)
                .andExpect(jsonPath("$.code").value("WORK_OTHER_TICKET"))
        }
    }

    @Test
    fun `a close of a ticket whose result was taken answers WORK_TAKEN and says that no close is needed`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = written("docs/first.md")
            sendTicket(personToken(), id, 1234).andExpect(status().isOk).andExpect(jsonPath("$.state").value("checked"))
            takeResult(personToken(), id).andExpect(status().isOk)

            closeTicket(personToken(), id, 1234)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_TAKEN"))
                .andExpect(
                    jsonPath("$.message").value(
                        "The result of this ticket was already taken, so the ticket needs no close. Send the next ticket to the work route, with its own ticket number.",
                    ),
                )
            assertEquals(emptyList<Int>(), relay.closes)
        }
    }

    @Test
    fun `a close with a body that is not a ticket request answers FIELD_INVALID that names the ticket request`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            mvc.perform(
                post("$ROUTE/$id/work/close").header("Authorization", "Bearer ${personToken()}")
                    .contentType(MediaType.APPLICATION_JSON).content("{\"ticket\": "),
            )
                .andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))
                .andExpect(
                    jsonPath("$.message").value(
                        "The body is not a ticket request. Send a JSON object with the one field ticket, a whole number from 1 up, such as {\"ticket\": 1234}.",
                    ),
                )
        }
    }

    @Test
    fun `with the flag off the close answers WORK_CLOSE_OFF, changes nothing, and a second give answers WORK_BUSY`() {
        withRealm(person = person, ticketFlags = repeatOff, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = emptyList()
            sendTicket(personToken(), id, 1234).andExpect(status().isOk)

            closeTicket(personToken(), id, 1234)
                .andExpect(status().isNotFound)
                .andExpect(jsonPath("$.code").value("WORK_CLOSE_OFF"))

            sendTicket(personToken(), id, 5678)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_BUSY"))
            assertEquals(1, relay.starts.size)
        }
    }
}
