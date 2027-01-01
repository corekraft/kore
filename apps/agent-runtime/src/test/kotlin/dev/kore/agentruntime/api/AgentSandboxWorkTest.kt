package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.flags.TICKET_WORK_PATHS
import dev.kore.agentruntime.flags.WORK_REFUSED_CODES
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.work.OwnerLoginNotSet
import dev.kore.agentruntime.work.RelayFailed
import dev.kore.agentruntime.work.SandboxRefusesWork
import dev.kore.agentruntime.work.SecretInResult
import dev.kore.agentruntime.work.SourceTooLarge
import dev.kore.agentruntime.work.SourceUnreadable
import dev.kore.agentruntime.work.TicketNotUsable
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.work.WorkBusy
import dev.kore.agentruntime.work.WorkFilesRefused
import dev.kore.agentruntime.work.WorkNotStarted
import dev.kore.agentruntime.work.WorkRefusal
import dev.kore.agentruntime.work.WorkRefused
import dev.kore.agentruntime.work.WorkTicketTaken
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import jakarta.servlet.http.HttpServletRequest
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.EnumSource
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import tools.jackson.databind.json.JsonMapper

private const val ROUTE = "/api/v1/agent-sandboxes"
private const val PERSON_CLIENT = "kore-terminal"
private const val PERSON = "made-up-person"
private const val TICKET_BODY = """{"ticket": 1234}"""
private val person = PersonValues(PERSON_CLIENT, PERSON)
private val ticketOn = FlagSource { flag, _ -> flag == TICKET_WORK }
private val ticketAndFiles = FlagSource { flag, _ -> flag == SANDBOX_API || flag == CREDENTIAL_FILTER || flag == TICKET_WORK || flag == TICKET_WORK_PATHS }

private class Stand(private val answer: (Int) -> WorkStatus) : TicketWork {
    val calls = mutableListOf<Pair<String, Int>>()
    val filesFlags = mutableListOf<Boolean>()
    val refusedCodesFlags = mutableListOf<Boolean>()

    override fun call(
        sandbox: String,
        ticket: Int,
        files: Boolean,
        furtherTickets: Boolean,
        refusedCodes: Boolean,
        admit: (dev.kore.agentruntime.work.TicketSource) -> Unit,
        beforeStart: () -> Unit,
    ): WorkStatus {
        calls += sandbox to ticket
        filesFlags += files
        refusedCodesFlags += refusedCodes
        return answer(ticket)
    }

    override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

    override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray = throw WorkNotStarted()

    override fun state(sandbox: String, ticket: Int): WorkStatus = throw WorkNotStarted()
}

private class SizedBy : TicketWork {
    override fun call(
        sandbox: String,
        ticket: Int,
        files: Boolean,
        furtherTickets: Boolean,
        refusedCodes: Boolean,
        admit: (dev.kore.agentruntime.work.TicketSource) -> Unit,
        beforeStart: () -> Unit,
    ): WorkStatus =
        throw SourceTooLarge(files)

    override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

    override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray = throw WorkNotStarted()

    override fun state(sandbox: String, ticket: Int): WorkStatus = throw WorkNotStarted()
}

private class MovingClock(var now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private fun working(ticket: Int) = WorkStatus(ticket, WorkState.WORKING, null, null)

private fun personToken() = token {
    claim("azp", PERSON_CLIENT)
    claim("kore_suborg", null)
    subject(PERSON)
}

private fun Api.sandboxOf(holder: String = "lane-writer", signIn: Boolean = true): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", holder, false, signIn = signIn)).id

private fun Api.sendTicket(token: String, id: String, body: String = TICKET_BODY): ResultActions =
    mvc.perform(
        post("$ROUTE/$id/work").header("Authorization", "Bearer $token")
            .contentType(MediaType.APPLICATION_JSON).content(body),
    )

private fun ResultActions.refusedWith(status: Int, code: String): ResultActions =
    andExpect(status().`is`(status)).andExpect(jsonPath("$.code").value(code))

class AgentSandboxWorkTest {
    @Test
    fun `the person sends a ticket to a marked agent sandbox and reads the answer with four fields`() {
        val stand = Stand(::working)
        withRealm(person = person, tickets = stand) {
            val id = sandboxOf()

            val answer = sendTicket(personToken(), id).andExpect(status().isOk).andReturn().response.contentAsString
            val body = JsonMapper.builder().build().readTree(answer)

            assertEquals(listOf("ticket", "state", "code", "digest"), body.propertyNames().toList())
            assertEquals(1234, body.path("ticket").asInt())
            assertEquals("working", body.path("state").asString())
            assertTrue(body.path("code").isNull())
            assertTrue(body.path("digest").isNull())
            assertEquals(listOf(id to 1234), stand.calls)
        }
    }

    @Test
    fun `with the flag of the files of a ticket on, the answer names the path that a refused result changes`() {
        val stand = Stand { WorkStatus(it, WorkState.REFUSED, "RESULT_PATH", null, "apps/agent-runtime/y.kt") }
        withRealm(person = person, tickets = stand, ticketFlags = ticketAndFiles) {
            sendTicket(personToken(), sandboxOf())
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.path").value("apps/agent-runtime/y.kt"))
            assertEquals(listOf(true), stand.filesFlags)
        }
    }

    @Test
    fun `a section Files that a fixed rule refuses answers WORK_FILES with the entry named`() {
        val stand = Stand { throw WorkFilesRefused(".github/workflows/ci.yml") }
        withRealm(person = person, tickets = stand, ticketFlags = ticketAndFiles) {
            sendTicket(personToken(), sandboxOf()).refusedWith(422, "WORK_FILES")
                .andExpect(jsonPath("$.message").value(containsString(".github/workflows/ci.yml")))
        }
    }

    @ParameterizedTest
    @EnumSource(WorkState::class)
    fun `the answer names each state of the work in lower case`(state: WorkState) {
        val stand = Stand { WorkStatus(it, state, "made-up-code", "made-up-digest") }
        withRealm(person = person, tickets = stand) {
            sendTicket(personToken(), sandboxOf())
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.state").value(state.name.lowercase()))
                .andExpect(jsonPath("$.code").value("made-up-code"))
                .andExpect(jsonPath("$.digest").value("made-up-digest"))
        }
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "{\"ticket\": 1234, \"title\": \"made-up\"}",
            "{\"ticket\": \"1234\"}",
            "{\"ticket\": 0}",
            "{\"ticket\": -4}",
            "{\"ticket\": 1.5}",
            "{}",
            "[1]",
        ],
    )
    fun `the route refuses a body with another field or no positive whole ticket, and starts no work`(body: String) {
        val stand = Stand(::working)
        withRealm(person = person, tickets = stand) {
            sendTicket(personToken(), sandboxOf(), body).refusedWith(400, "FIELD_INVALID")

            assertEquals(emptyList<Pair<String, Int>>(), stand.calls)
        }
    }

    @Test
    fun `the route refuses with WORK_OFF while the flag is off, and starts no work`() {
        val stand = Stand(::working)
        withRealm(person = person, ticketFlags = FlagSource { _, _ -> false }, tickets = stand) {
            sendTicket(personToken(), sandboxOf()).refusedWith(404, "WORK_OFF")

            assertEquals(emptyList<Pair<String, Int>>(), stand.calls)
        }
    }

    @Test
    fun `a flag that cannot be read refuses with WORK_OFF, and starts no work`() {
        val stand = Stand(::working)
        val unreadable = FlagSource { flag, _ -> if (flag == TICKET_WORK) error("made-up read failure") else true }
        withRealm(person = person, ticketFlags = unreadable, tickets = stand) {
            sendTicket(personToken(), sandboxOf()).refusedWith(404, "WORK_OFF")

            assertEquals(emptyList<Pair<String, Int>>(), stand.calls)
        }
    }

    @Test
    fun `a sandbox with no mark refuses the ticket with WORK_SANDBOX`() {
        val stand = Stand(::working)
        withRealm(person = person, tickets = stand) {
            sendTicket(personToken(), sandboxOf(signIn = false)).refusedWith(409, "WORK_SANDBOX")

            assertEquals(emptyList<Pair<String, Int>>(), stand.calls)
        }
    }

    @Test
    fun `a sandbox that is not running refuses the ticket with WORK_SANDBOX`() {
        val stand = Stand(::working)
        val failing = ArchivePort { ArchiveResult.Failed("made-up archive failure") }
        withRealm(person = person, archive = failing, tickets = stand) {
            val id = sandboxOf()
            runCatching { service.stop(id) }

            sendTicket(personToken(), id).refusedWith(409, "WORK_SANDBOX")
            assertEquals(emptyList<Pair<String, Int>>(), stand.calls)
        }
    }

    @Test
    fun `with the flag of the files of a ticket on, the size refusal says that the section Files counts and that fewer or smaller files help`() {
        withRealm(person = person, tickets = SizedBy(), ticketFlags = ticketAndFiles) {
            sendTicket(personToken(), sandboxOf())
                .refusedWith(422, "WORK_SOURCE_SIZE")
                .andExpect(jsonPath("$.message").value(containsString("The docs of main and the files of the section Files count together")))
                .andExpect(jsonPath("$.message").value(containsString("If your ticket has a section Files, name fewer or smaller files and send it again")))
                .andExpect(jsonPath("$.message").value(containsString("Else the owner of agent-runtime raises the limit or docs/ gets smaller")))
                .andExpect(jsonPath("$.message").value(not(containsString("docs/ of main is over a limit"))))
        }
    }

    @Test
    fun `with the flag of the files of a ticket off, the size refusal names the limit of docs of main and says that a smaller ticket does not fix it`() {
        withRealm(person = person, tickets = SizedBy()) {
            sendTicket(personToken(), sandboxOf())
                .refusedWith(422, "WORK_SOURCE_SIZE")
                .andExpect(jsonPath("$.message").value(containsString("docs/ of main is over a limit of 1200 files, 2 MiB in one file or 12 MiB in total")))
                .andExpect(jsonPath("$.message").value(containsString("A smaller ticket does not fix it")))
                .andExpect(jsonPath("$.message").value(not(containsString("section Files"))))
        }
    }

    @ParameterizedTest
    @CsvSource(
        "WORK_SANDBOX,409",
        "WORK_BUSY,409",
        "WORK_TAKEN,409",
        "WORK_REFUSED,409",
        "WORK_TICKET,422",
        "WORK_SOURCE,502",
        "WORK_SOURCE_SIZE,422",
        "WORK_RELAY,502",
        "WORK_OWNER,503",
        "WORK_SECRET,409",
    )
    fun `each refusal of the work has its code and a message that says what to do next`(code: String, status: Int) {
        val failure: RuntimeException = when (code) {
            "WORK_BUSY" -> WorkBusy()
            "WORK_TAKEN" -> WorkTicketTaken()
            "WORK_REFUSED" -> WorkRefused(WorkRefusal.CLAUDE_NOT_WAITING)
            "WORK_OWNER" -> OwnerLoginNotSet()
            "WORK_TICKET" -> TicketNotUsable()
            "WORK_SOURCE" -> SourceUnreadable()
            "WORK_SOURCE_SIZE" -> SourceTooLarge()
            "WORK_RELAY" -> RelayFailed()
            "WORK_SECRET" -> SecretInResult()
            else -> SandboxRefusesWork()
        }
        withRealm(person = person, tickets = Stand { throw failure }) {
            sendTicket(personToken(), sandboxOf())
                .refusedWith(status, code)
                .andExpect(jsonPath("$.message").isNotEmpty())
        }
    }

    @ParameterizedTest
    @EnumSource(WorkRefusal::class)
    fun `each text of a refused start says that nothing runs`(reason: WorkRefusal) {
        withRealm(person = person, tickets = Stand { throw WorkRefused(reason) }) {
            sendTicket(personToken(), sandboxOf())
                .refusedWith(409, "WORK_REFUSED")
                .andExpect(jsonPath("$.message").value(containsString("Nothing runs.")))
        }
    }

    @Test
    fun `a refusal that names its cause answers WORK_REFUSED with retry and the cause in detail`() {
        val refusal = WorkRefused(WorkRefusal.CLAUDE_NOT_WAITING, retry = true, causeCode = "CLAUDE_WORKING")
        withRealm(person = person, tickets = Stand { throw refusal }) {
            sendTicket(personToken(), sandboxOf())
                .refusedWith(409, "WORK_REFUSED")
                .andExpect(jsonPath("$.retry").value(true))
                .andExpect(jsonPath("$.detail.cause").value("CLAUDE_WORKING"))
        }
    }

    @Test
    fun `a refusal with no cause answers WORK_REFUSED with retry false, an empty detail and the text of the wait`() {
        withRealm(person = person, tickets = Stand { throw WorkRefused(WorkRefusal.CLAUDE_NOT_WAITING) }) {
            sendTicket(personToken(), sandboxOf())
                .refusedWith(409, "WORK_REFUSED")
                .andExpect(jsonPath("$.retry").value(false))
                .andExpect(jsonPath("$.detail").isEmpty())
                .andExpect(
                    jsonPath("$.message").value(
                        "Nothing runs. Claude Code must wait at an empty input line in ~/work. " +
                            "Attach, bring it there, then send the same call again.",
                    ),
                )
        }
    }

    @ParameterizedTest
    @CsvSource(
        delimiter = '|',
        value = [
            "RUN_OPEN|Nothing runs. Another run is open in the relay of this agent sandbox. Wait until its work ends in terminal main, then send the same call again.",
            "RUN_REPLACED|Nothing runs. The relay of this agent sandbox already replaced the run number that the service gives to this ticket, so the same call fails again. Send the ticket to a new agent sandbox.",
            "RUN_TAKEN|Nothing runs. The relay of this agent sandbox no longer takes the run number that the service gives to this ticket, so the same call fails again. Send the ticket to a new agent sandbox.",
        ],
    )
    fun `a refusal by a run cause answers its fixed text with retry false and the cause in detail`(cause: String, message: String) {
        val refusal = WorkRefused(WorkRefusal.CLAUDE_NOT_WAITING, causeCode = cause)
        withRealm(person = person, tickets = Stand { throw refusal }) {
            sendTicket(personToken(), sandboxOf())
                .refusedWith(409, "WORK_REFUSED")
                .andExpect(jsonPath("$.retry").value(false))
                .andExpect(jsonPath("$.detail.cause").value(cause))
                .andExpect(jsonPath("$.message").value(message))
        }
    }

    @Test
    fun `the refused codes flag is read with the suborg of the sandbox and passed on each ticket call`() {
        val stand = Stand(::working)
        val flags =
            FlagSource { flag, subject ->
                flag == SANDBOX_API || flag == CREDENTIAL_FILTER || flag == TICKET_WORK || (flag == WORK_REFUSED_CODES && subject == "factory")
            }
        withRealm(person = person, tickets = stand, ticketFlags = flags) {
            val factoryId = sandboxOf()
            val acmeId = service.start(SandboxRequest("acme", "a6", "agent-runtime", "trial", "lane-writer", false, signIn = true)).id

            sendTicket(personToken(), factoryId).andExpect(status().isOk)
            sendTicket(personToken(), acmeId).andExpect(status().isOk)

            assertEquals(listOf(true, false), stand.refusedCodesFlags)
        }
    }

    @Test
    fun `a source that the network does not let through answers WORK_SOURCE with the host and the address`() {
        val unreached = SourceUnreadable("The service cannot connect to codeload.github.com port 443 at 140.82.121.9.")
        withRealm(person = person, tickets = Stand { throw unreached }) {
            sendTicket(personToken(), sandboxOf())
                .refusedWith(502, "WORK_SOURCE")
                .andExpect(jsonPath("$.message").value(unreached.message))
        }
    }

    @Test
    fun `a ticket sent by a client of the person that is not the person is refused`() {
        withRealm(person = person, tickets = Stand(::working)) {
            val other = token { claim("azp", PERSON_CLIENT); claim("kore_suborg", null); subject("made-up-second-person") }

            sendTicket(other, sandboxOf()).refusedWith(403, "PERSON_REFUSED")
        }
    }

    @Test
    fun `an agent client that holds a marked agent sandbox gets SANDBOX_MARKED, and starts no work`() {
        val stand = Stand(::working)
        withRealm(person = person, tickets = stand) {
            sendTicket(token(), sandboxOf()).refusedWith(403, "SANDBOX_MARKED")

            assertEquals(emptyList<Pair<String, Int>>(), stand.calls)
        }
    }

    @ParameterizedTest
    @CsvSource(
        "operator key that holds nothing,agent-runtime-operator,true,404,SANDBOX_NOT_FOUND",
        "agent client that holds an unmarked agent sandbox,lane-writer,false,403,SANDBOX_NOT_MARKED",
    )
    fun `an operator key or an agent client without a mark gets the refusal that exists today`(
        case: String,
        client: String,
        marked: Boolean,
        status: Int,
        code: String,
    ) {
        val stand = Stand(::working)
        withRealm(person = person, tickets = stand) {
            sendTicket(token { claim("azp", client) }, sandboxOf(signIn = marked)).refusedWith(status, code)

            assertEquals(emptyList<Pair<String, Int>>(), stand.calls)
        }
    }

    @Test
    fun `a ticket sent to the marked agent sandbox counts as its work`() {
        val clock = MovingClock(Instant.parse("2026-12-22T08:00:00Z"))
        val cluster = FakeSandboxCluster()
        val stand = Stand(::working)
        val callers = object : dev.kore.agentruntime.api.CallerResolver {
            override fun resolve(request: HttpServletRequest): Caller = error("made-up agent call")

            override fun isPerson(request: HttpServletRequest): Boolean = true
        }
        withApi(callers = callers, clock = clock, cluster = cluster, flags = ticketOn, tickets = stand) {
            val id = sandboxOf()
            clock.now = Instant.parse("2026-12-22T09:00:00Z")

            mvc.perform(post("$ROUTE/$id/work").contentType(MediaType.APPLICATION_JSON).content(TICKET_BODY))
                .andExpect(status().isOk)

            assertEquals(clock.now, cluster.find(id)?.lastActiveAt)
        }
    }
}
