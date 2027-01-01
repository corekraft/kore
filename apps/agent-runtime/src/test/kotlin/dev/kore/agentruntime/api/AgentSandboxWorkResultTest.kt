package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.work.WorkNoResult
import dev.kore.agentruntime.work.WorkNotStarted
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.json.JsonMapper

private const val ROUTE = "/api/v1/agent-sandboxes"
private const val PERSON_CLIENT = "kore-terminal"
private const val PERSON = "made-up-person"
private val person = PersonValues(PERSON_CLIENT, PERSON)
private val ticketOn = FlagSource { flag, _ -> flag == TICKET_WORK }

private class StandWithResult(
    private val results: MutableMap<String, ByteArray> = mutableMapOf(),
) : TicketWork {
    override fun call(
        sandbox: String,
        ticket: Int,
        files: Boolean,
        furtherTickets: Boolean,
        refusedCodes: Boolean,
        admit: (dev.kore.agentruntime.work.TicketSource) -> Unit,
        beforeStart: () -> Unit,
    ): WorkStatus =
        WorkStatus(ticket, WorkState.CHECKED, null, "made-up-digest")

    override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

    override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray =
        results[sandbox] ?: throw WorkNotStarted()

    override fun state(sandbox: String, ticket: Int): WorkStatus = throw WorkNotStarted()

    fun storeResult(sandbox: String, result: ByteArray) {
        results[sandbox] = result
    }
}

private fun personToken() = token {
    claim("azp", PERSON_CLIENT)
    claim("kore_suborg", null)
    subject(PERSON)
}

private fun Api.sandboxOf(holder: String = "lane-writer", signIn: Boolean = true): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", holder, false, signIn = signIn)).id

private fun Api.getResult(token: String, id: String): ResultActions =
    mvc.perform(
        get("$ROUTE/$id/work/result")
            .header("Authorization", "Bearer $token")
            .contentType(MediaType.APPLICATION_JSON),
    )

class AgentSandboxWorkResultTest {
    @Test
    fun `the owner of a marked sandbox gets the exact bytes of a checked result with application-json content type`() {
        val testResult = """{"ticket":1234,"base":"abc123def456","digest":"digest-sha256-1","files":[],"named":[]}"""
            .toByteArray()
        val stand = StandWithResult()
        withRealm(person = person, tickets = stand) {
            val id = sandboxOf()
            stand.storeResult(id, testResult)

            getResult(personToken(), id)
                .andExpect(status().isOk)
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(content().bytes(testResult))
        }
    }

    @Test
    fun `another person gets PERSON_REFUSED when fetching the result`() {
        val stand = StandWithResult()
        withRealm(person = person, tickets = stand) {
            val id = sandboxOf()
            val other = token { claim("azp", PERSON_CLIENT); claim("kore_suborg", null); subject("made-up-second-person") }

            getResult(other, id)
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("PERSON_REFUSED"))
        }
    }

    @Test
    fun `an agent client gets SANDBOX_MARKED when fetching the result of a marked sandbox`() {
        val stand = StandWithResult()
        withRealm(person = person, tickets = stand) {
            val id = sandboxOf()

            getResult(token(), id)
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.code").value("SANDBOX_MARKED"))
        }
    }

    @Test
    fun `when the flag is off, the route answers WORK_OFF`() {
        val stand = StandWithResult()
        withRealm(person = person, ticketFlags = FlagSource { _, _ -> false }, tickets = stand) {
            val id = sandboxOf()

            getResult(personToken(), id)
                .andExpect(status().isNotFound)
                .andExpect(jsonPath("$.code").value("WORK_OFF"))
        }
    }

    @Test
    fun `a flag that cannot be read answers WORK_OFF`() {
        val stand = StandWithResult()
        val unreadable = FlagSource { flag, _ -> if (flag == TICKET_WORK) error("made-up read failure") else true }
        withRealm(person = person, ticketFlags = unreadable, tickets = stand) {
            val id = sandboxOf()

            getResult(personToken(), id)
                .andExpect(status().isNotFound)
                .andExpect(jsonPath("$.code").value("WORK_OFF"))
        }
    }

    @Test
    fun `a sandbox with no mark gives WORK_SANDBOX`() {
        val stand = StandWithResult()
        withRealm(person = person, tickets = stand) {
            val id = sandboxOf(signIn = false)

            getResult(personToken(), id)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_SANDBOX"))
        }
    }

    @Test
    fun `a marked sandbox that is not HELD gives WORK_SANDBOX and no result bytes`() {
        val stand = StandWithResult()
        val cluster = FakeSandboxCluster()

        withRealm(person = person, tickets = stand, cluster = cluster) {
            val id = sandboxOf()
            stand.storeResult(id, "result-bytes".toByteArray())

            cluster.setState(id, SandboxState.WARM, null)

            getResult(personToken(), id)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_SANDBOX"))
        }
    }

    @Test
    fun `when no work exists, the route answers WORK_NOT_STARTED`() {
        val stand = object : TicketWork {
            override fun call(
                sandbox: String,
                ticket: Int,
                files: Boolean,
                furtherTickets: Boolean,
                refusedCodes: Boolean,
                admit: (dev.kore.agentruntime.work.TicketSource) -> Unit,
                beforeStart: () -> Unit,
            ): WorkStatus = WorkStatus(ticket, WorkState.CHECKED, null, "made-up-digest")

            override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

            override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray = throw WorkNotStarted()

            override fun state(sandbox: String, ticket: Int): WorkStatus = throw WorkNotStarted()
        }
        withRealm(person = person, tickets = stand) {
            val id = sandboxOf()

            getResult(personToken(), id)
                .andExpect(status().isNotFound)
                .andExpect(jsonPath("$.code").value("WORK_NOT_STARTED"))
                .andExpect(jsonPath("$.message").value("No ticket was started in this agent sandbox. Send the start call with the ticket number."))
        }
    }

    @Test
    fun `maps WorkNoResult exception to 409 WORK_NO_RESULT`() {
        val stand = object : TicketWork {
            override fun call(
                sandbox: String,
                ticket: Int,
                files: Boolean,
                furtherTickets: Boolean,
                refusedCodes: Boolean,
                admit: (dev.kore.agentruntime.work.TicketSource) -> Unit,
                beforeStart: () -> Unit,
            ): WorkStatus = WorkStatus(ticket, WorkState.CHECKED, null, "made-up-digest")

            override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

            override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray = throw WorkNoResult()

            override fun state(sandbox: String, ticket: Int): WorkStatus = throw WorkNotStarted()
        }
        withRealm(person = person, tickets = stand) {
            val id = sandboxOf()

            getResult(personToken(), id)
                .andExpect(status().isConflict)
                .andExpect(jsonPath("$.code").value("WORK_NO_RESULT"))
                .andExpect(jsonPath("$.message").value("The work of this agent sandbox has no checked result. Send the start call for the same ticket again: it gives the state, and a code when the work failed or was refused. Checked: fetch the result again; if this error comes back, the result file is missing, so ask the owner of agent-runtime. Working or waiting: send the start call again later. Failed with the code WORK_NOT_STARTED: send the start call once more, and the work starts again. Refused, or failed with another code: the code says why; use a new agent sandbox."))
        }
    }

    @Test
    fun `the owner of a marked sandbox gets the exact bytes for a code way ticket result`() {
        val testResult = """{"ticket":9304,"base":"abc123def456","digest":"digest-sha256-2","files":[],"named":["docs/agents/relay-agent.md"]}"""
            .toByteArray()
        val stand = StandWithResult()
        withRealm(person = person, tickets = stand) {
            val id = sandboxOf()
            stand.storeResult(id, testResult)

            getResult(personToken(), id)
                .andExpect(status().isOk)
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(content().bytes(testResult))
        }
    }
}
