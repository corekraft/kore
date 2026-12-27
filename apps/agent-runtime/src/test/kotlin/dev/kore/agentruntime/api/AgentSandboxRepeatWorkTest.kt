package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.flags.TICKET_WORK_REPEAT
import dev.kore.agentruntime.result.FileChange
import dev.kore.agentruntime.result.WrittenFile
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.work.RelayState
import dev.kore.agentruntime.work.StoredTicketWork
import dev.kore.agentruntime.work.TicketSource
import dev.kore.agentruntime.work.TicketSources
import dev.kore.agentruntime.work.WorkRelay
import java.io.ByteArrayOutputStream
import java.nio.file.Path
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.hamcrest.Matchers.containsString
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
private const val EACH_TICKET_TAKES_ONE =
    "Each agent sandbox takes one ticket, and this agent sandbox already has one. Start the new ticket in a new agent sandbox."
private val person = PersonValues(PERSON_CLIENT, PERSON)
private val repeatOn = FlagSource { flag, _ -> flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK, TICKET_WORK_REPEAT) }
private val repeatOff = FlagSource { flag, _ -> flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK) }

private class EndingRelay : WorkRelay {
    var changes: List<FileChange> = emptyList()
    val starts = mutableListOf<String>()

    override fun start(sandbox: String, ticket: String, archive: ByteArray): RelayState {
        starts += ticket
        return RelayState.Ended(changes)
    }

    override fun read(sandbox: String): RelayState? = RelayState.Working
}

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

private fun Api.takeResult(token: String, id: String): ResultActions =
    mvc.perform(
        get("$ROUTE/$id/work/result").header("Authorization", "Bearer $token")
            .contentType(MediaType.APPLICATION_JSON),
    )

private fun written(path: String) = listOf(WrittenFile(path, "100644", "made-up-text".toByteArray()))

class AgentSandboxRepeatWorkTest {
    @TempDir
    lateinit var volume: Path

    private val relay = EndingRelay()

    private fun tickets() =
        StoredTicketWork(volume, TicketSources { TicketSource("Add the note", "Body text", BASE, archive()) }, relay) { _, _ -> }

    @Test
    fun `the person gives two tickets one after the other, takes two results, and the second holds no change of the first`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = written("docs/first.md")
            sendTicket(personToken(), id, 1234).andExpect(status().isOk).andExpect(jsonPath("$.state").value("checked"))
            takeResult(personToken(), id).andExpect(status().isOk).andExpect(jsonPath("$.ticket").value(1234))

            relay.changes = written("docs/second.md")
            sendTicket(personToken(), id, 5678).andExpect(status().isOk).andExpect(jsonPath("$.state").value("checked"))
            takeResult(personToken(), id)
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.ticket").value(5678))
                .andExpect(jsonPath("$.files.length()").value(1))
                .andExpect(jsonPath("$.files[0].path").value("docs/second.md"))
            assertEquals(2, relay.starts.size)
        }
    }

    @Test
    fun `a further ticket is refused with WORK_BUSY while the checked result of the ticket before is not taken`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = written("docs/first.md")
            sendTicket(personToken(), id, 1234).andExpect(status().isOk)

            sendTicket(personToken(), id, 5678)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_BUSY"))
                .andExpect(jsonPath("$.message", containsString("work/result")))
            assertEquals(1, relay.starts.size)
        }
    }

    @Test
    fun `with the flag off, a second ticket after the take answers WORK_BUSY with the answer of today`() {
        withRealm(person = person, ticketFlags = repeatOff, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = written("docs/first.md")
            sendTicket(personToken(), id, 1234).andExpect(status().isOk)
            takeResult(personToken(), id).andExpect(status().isOk)

            sendTicket(personToken(), id, 5678)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_BUSY"))
                .andExpect(jsonPath("$.message").value(EACH_TICKET_TAKES_ONE))
            assertEquals(1, relay.starts.size)
        }
    }

    @Test
    fun `an agent client gives no further ticket, and the mark refuses it with SANDBOX_MARKED`() {
        withRealm(person = person, ticketFlags = repeatOn, tickets = tickets()) {
            val id = sandboxOf()
            relay.changes = written("docs/first.md")
            sendTicket(personToken(), id, 1234).andExpect(status().isOk)
            takeResult(personToken(), id).andExpect(status().isOk)

            sendTicket(token(), id, 5678)
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("SANDBOX_MARKED"))
        }
    }
}
