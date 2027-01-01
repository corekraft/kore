package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.consent.Consent
import dev.kore.agentruntime.consent.ConsentLedger
import dev.kore.agentruntime.consent.ConsentWork
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.flags.TICKET_WORK_LANES
import dev.kore.agentruntime.flags.WORK_REFUSED_CODES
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
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.HexFormat
import java.util.concurrent.Executor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

private const val ROUTE = "/api/v1/agent-sandboxes"
private const val CONSENTS = "/api/v1/consents"
private const val CLIENT = "agent-nonprod-lane"
private const val OTHER_CLIENT = "agent-other-lane"
private const val PERSON_CLIENT = "kore-terminal"
private const val PERSON = "made-up-person"
private const val SANDBOX = "sbx-1"
private const val QUEUE = "made-up-queue"
private const val TITLE = "Add a note"
private const val BODY = "Write the note."
private val opens: Instant = Instant.parse("2027-01-10T09:00:00Z")
private val person = PersonValues(PERSON_CLIENT, PERSON)
private val consentOn = FlagSource { flag, _ -> flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK, TICKET_WORK_LANES) }
private val consentOff = FlagSource { flag, _ -> flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK) }

private fun sha256Of(text: String): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))

private val SUM = sha256Of("$TITLE\n$BODY")

private class ConsentClock(var now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private class Gives(private val labels: List<String> = listOf(QUEUE)) : TicketWork {
    val given = mutableSetOf<Int>()
    val refusedCodes = mutableListOf<Boolean>()
    private var current: Int? = null

    fun holdOutsideConsent(ticket: Int) {
        current = ticket
    }

    override fun call(
        sandbox: String,
        ticket: Int,
        files: Boolean,
        furtherTickets: Boolean,
        refusedCodes: Boolean,
        admit: (TicketSource) -> Unit,
        beforeStart: () -> Unit,
    ): WorkStatus {
        this.refusedCodes.add(refusedCodes)
        if (ticket !in given) {
            admit(TicketSource(TITLE, BODY, "a".repeat(40), ByteArray(0), labels))
            beforeStart()
            given += ticket
        }
        current = ticket
        return WorkStatus(ticket, WorkState.WORKING, null, null)
    }

    override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray {
        val ticket = current ?: throw WorkNotStarted()
        admit(ticket)
        return """{"ticket": $ticket}""".toByteArray()
    }

    override fun close(sandbox: String, ticket: Int, files: Boolean): WorkStatus = throw WorkNotStarted()

    override fun state(sandbox: String, ticket: Int): WorkStatus = WorkStatus(ticket, WorkState.CHECKED, null, "made-up-digest")

    override fun currentTicket(sandbox: String): Int? = current
}

private fun consentFor(
    volume: Path,
    clock: Clock,
    clients: Set<String> = setOf(CLIENT),
    person: String = PERSON,
    end: Instant = opens.plus(Duration.ofHours(24)),
): ConsentWork {
    val consent = Consent(
        number = 1,
        person = person,
        sandbox = SANDBOX,
        clients = clients,
        queue = QUEUE,
        start = opens,
        end = end,
        maxTickets = 25,
    )
    return ConsentWork(consent, ConsentLedger(volume.resolve("consent"), consent, clock))
}

private fun clientToken(client: String = CLIENT) = token { claim("azp", client) }

private fun Api.personSandbox(): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", PERSON, false, signIn = true)).id

private fun Api.give(token: String, id: String, ticket: Int, key: String, sum: String = SUM): ResultActions =
    mvc.perform(
        post("$ROUTE/$id/work").header("Authorization", "Bearer $token")
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON).content("""{"ticket": $ticket, "sha256": "$sum"}"""),
    )

private fun Api.giveWithoutSum(token: String, id: String, ticket: Int, key: String): ResultActions =
    mvc.perform(
        post("$ROUTE/$id/work").header("Authorization", "Bearer $token")
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON).content("""{"ticket": $ticket}"""),
    )

private fun Api.givePerson(who: String, id: String, ticket: Int, key: String): ResultActions =
    mvc.perform(
        post("$ROUTE/$id/work").header("Authorization", "Bearer ${personToken(who)}")
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON).content("""{"ticket": $ticket}"""),
    )

private fun Api.state(token: String, id: String, ticket: Int): ResultActions =
    mvc.perform(get("$ROUTE/$id/work").header("Authorization", "Bearer $token").param("ticket", ticket.toString()))

private fun Api.result(token: String, id: String): ResultActions =
    mvc.perform(get("$ROUTE/$id/work/result").header("Authorization", "Bearer $token"))

private fun personToken(who: String) = token {
    claim("azp", PERSON_CLIENT)
    claim("kore_suborg", null)
    subject(who)
}

private fun Api.stop(token: String, number: Int): ResultActions =
    mvc.perform(post("$CONSENTS/$number/stop").header("Authorization", "Bearer $token"))

private fun ResultActions.refusedByConsent(): ResultActions =
    andExpect(status().isForbidden).andExpect(jsonPath("$.code").value("CONSENT_REFUSED"))

private fun ResultActions.refusedWith(code: String): ResultActions =
    andExpect(status().isForbidden).andExpect(jsonPath("$.code").value(code))

class AgentSandboxConsentTest {
    @TempDir
    lateinit var volume: Path

    @Test
    fun `the named client gives a ticket, reads its state and reads its result`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").andExpect(status().isOk).andExpect(jsonPath("$.state").value("working"))
            state(clientToken(), id, 1234).andExpect(status().isOk).andExpect(jsonPath("$.state").value("checked"))
            result(clientToken(), id).andExpect(status().isOk).andExpect(jsonPath("$.ticket").value(1234))
        }
    }

    @Test
    fun `the consent give reads the refused codes flag with the suborg and passes it on`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val refusedFlags = FlagSource { flag, subject ->
            flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK, TICKET_WORK_LANES) ||
                (flag == WORK_REFUSED_CODES && subject == "factory")
        }
        val gives = Gives()
        withRealm(person = person, ticketFlags = refusedFlags, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").andExpect(status().isOk)
        }
        assertEquals(listOf(true), gives.refusedCodes)
    }

    @Test
    fun `the service refuses each other route that a client that the consent names calls`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            val routes = listOf(
                Triple("GET", "$ROUTE?suborg=factory", ""),
                Triple("GET", "$ROUTE/owner-notices", ""),
                Triple("POST", ROUTE, startBody("factory", CLIENT)),
                Triple("GET", "$ROUTE/$id", ""),
                Triple("DELETE", "$ROUTE/$id", ""),
                Triple("POST", "$ROUTE/$id/suspend", """{"requestId":"req-1","runVersion":0}"""),
                Triple("POST", "$ROUTE/$id/resume", """{"requestId":"req-1","runVersion":0}"""),
                Triple("POST", "$ROUTE/$id/commands", """{"command":"id"}"""),
                Triple("GET", "$ROUTE/$id/terminal", ""),
                Triple("POST", "$ROUTE/$id/work/close", """{"ticket":1234}"""),
                Triple("POST", "$CONSENTS/1/stop", ""),
            )
            routes.forEach { (verb, path, body) ->
                val call = request(HttpMethod.valueOf(verb), path).header("Authorization", "Bearer ${clientToken()}")
                    .header("Idempotency-Key", "route-key")
                if (body.isNotEmpty()) call.contentType(MediaType.APPLICATION_JSON).content(body)
                mvc.perform(call).refusedByConsent()
            }
            assertEquals(1, service.list("factory").size, "Another route created an agent sandbox.")
        }
    }

    @Test
    fun `a consent give reports the sandbox as working, with the link of its ticket`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val route = FakeReportRoute()
        val reports = SandboxReports(
            route,
            FlagSource { _, _ -> true },
            clock,
            Executor { it.run() },
            RecordingReportLog(),
        )
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock), reports = reports) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").andExpect(status().isOk)
        }

        val report = route.sent.single()
        assertEquals(ReportState.WORKING, report.state)
        assertEquals("https://github.com/corekraft/kore/issues/1234", report.workLink)
    }

    @Test
    fun `the service refuses a client that the consent does not name, on each of the three calls, and gives nothing`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(OTHER_CLIENT), id, 1234, "key-1").refusedByConsent()
            state(clientToken(OTHER_CLIENT), id, 1234).refusedByConsent()
            result(clientToken(OTHER_CLIENT), id).refusedByConsent()
            assertEquals(emptySet<Int>(), gives.given)
        }
    }

    @Test
    fun `the service refuses a sandbox that the consent does not name, on each of the three calls`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            personSandbox()
            give(clientToken(), "sbx-9", 1234, "key-1").refusedByConsent()
            state(clientToken(), "sbx-9", 1234).refusedByConsent()
            result(clientToken(), "sbx-9").refusedByConsent()
            assertEquals(emptySet<Int>(), gives.given)
        }
    }

    @Test
    fun `the service refuses a sandbox of another person, on each of the three calls, and gives nothing`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(
            person = person,
            ticketFlags = consentOn,
            tickets = gives,
            consent = consentFor(volume, clock, person = "someone-else"),
        ) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").refusedByConsent()
            state(clientToken(), id, 1234).refusedByConsent()
            result(clientToken(), id).refusedByConsent()
            assertEquals(emptySet<Int>(), gives.given)
        }
    }

    @Test
    fun `the service refuses a state and a result of a ticket that the person gave, with no consent give`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            givePerson(PERSON, id, 999, "key-person").andExpect(status().isOk)
            state(clientToken(), id, 999).refusedByConsent()
            result(clientToken(), id).refusedByConsent()
        }
    }

    @Test
    fun `the service refuses a state of a ticket that the consent never gave`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").andExpect(status().isOk)
            state(clientToken(), id, 4321).refusedByConsent()
        }
    }

    @Test
    fun `the service refuses the give, the state and the result with the flag off, and gives nothing`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOff, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").refusedByConsent()
            state(clientToken(), id, 1234).refusedByConsent()
            result(clientToken(), id).refusedByConsent()
            assertEquals(emptySet<Int>(), gives.given)
        }
    }

    @Test
    fun `the person reads a ticket state by sending the ticket again, and the state route names that way to the person`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            state(personToken(PERSON), id, 1234)
                .refusedByConsent()
                .andExpect(
                    jsonPath("$.message").value(
                        "Only the client that a consent names reads the state of a ticket on this route. " +
                            "The person reads the state by sending the ticket again with POST /api/v1/agent-sandboxes/$id/work, " +
                            "such as {\"ticket\": 1234}.",
                    ),
                )
        }
    }

    @Test
    fun `a named client's give with an unknown field names the two fields it may send, the ticket and the sha256`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            mvc.perform(
                post("$ROUTE/$id/work").header("Authorization", "Bearer ${clientToken()}")
                    .header("Idempotency-Key", "key-1")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"ticket": 1234, "sha256": "$SUM", "note": "made-up"}"""),
            )
                .andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))
                .andExpect(
                    jsonPath("$.message").value(
                        "The body holds the field note, which this route does not take. " +
                            "Send only the fields ticket and sha256, such as {\"ticket\": 1234, \"sha256\": \"<64 lower-case hex characters>\"}.",
                    ),
                )
        }
    }

    @Test
    fun `the client reads the state of a ticket that the sandbox holds from outside the consent, and the refusal names a step that can work`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        gives.holdOutsideConsent(1234)
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()

            val body = state(clientToken(), id, 1234).refusedByConsent().andReturn().response.contentAsString

            assertTrue(body.contains("take its result or close it"), "The refusal names no step that can work: $body")
            assertFalse(body.contains("Give the ticket under the consent first"), "The refusal repeats the give that is refused: $body")
        }
    }

    @Test
    fun `the service refuses the 26th give of two clients together`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(
            person = person,
            ticketFlags = consentOn,
            tickets = gives,
            consent = consentFor(volume, clock, clients = setOf(CLIENT, OTHER_CLIENT)),
        ) {
            val id = personSandbox()
            (1..25).forEach { ticket ->
                val client = if (ticket % 2 == 0) CLIENT else OTHER_CLIENT
                give(clientToken(client), id, ticket, "key-$ticket").andExpect(status().isOk)
            }
            give(clientToken(CLIENT), id, 26, "key-26").refusedByConsent()
            assertEquals(25, gives.given.size)
        }
    }

    @Test
    fun `the same request id does not count twice`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1, "same-key").andExpect(status().isOk)
            give(clientToken(), id, 1, "same-key").andExpect(status().isOk)
            (2..25).forEach { ticket -> give(clientToken(), id, ticket, "key-$ticket").andExpect(status().isOk) }
            give(clientToken(), id, 26, "key-26").refusedByConsent()
            assertEquals(25, gives.given.size)
        }
    }

    @Test
    fun `a new request id for a ticket that is already given starts no work and counts nothing, so the 25th ticket still goes`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1, "key-1").andExpect(status().isOk)
            give(clientToken(), id, 1, "key-1-again").andExpect(status().isOk)
            (2..25).forEach { ticket -> give(clientToken(), id, ticket, "key-$ticket").andExpect(status().isOk) }
            give(clientToken(), id, 26, "key-26").refusedByConsent()
        }
    }

    @Test
    fun `the service refuses a give before the start time and after the end time, and gives nothing`() {
        val clock = ConsentClock(opens.minusSeconds(1))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").refusedByConsent()

            clock.now = opens.plus(Duration.ofHours(24))
            give(clientToken(), id, 1234, "key-2").refusedByConsent()
            assertEquals(emptySet<Int>(), gives.given)
        }
    }

    @Test
    fun `a give of a ticket with no label of the queue is refused with TICKET_NOT_IN_QUEUE, and gives nothing`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives(labels = listOf("made-up-other"))
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").refusedWith("TICKET_NOT_IN_QUEUE")
            assertEquals(emptySet<Int>(), gives.given)
        }
    }

    @Test
    fun `a give whose sum differs from the text of the ticket is refused with TICKET_TEXT_CHANGED, and gives nothing`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1", sum = sha256Of("the text before the pick")).refusedWith("TICKET_TEXT_CHANGED")
            assertEquals(emptySet<Int>(), gives.given)
        }
    }

    @Test
    fun `a give with no sum is refused with FIELD_INVALID, and gives nothing`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val gives = Gives()
        withRealm(person = person, ticketFlags = consentOn, tickets = gives, consent = consentFor(volume, clock)) {
            val id = personSandbox()
            giveWithoutSum(clientToken(), id, 1234, "key-1")
                .andExpect(status().isBadRequest)
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))
            assertEquals(emptySet<Int>(), gives.given)
        }
    }

    @Test
    fun `the person stops the consent, and each later call of each named client is refused`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val clients = setOf(CLIENT, OTHER_CLIENT)
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock, clients = clients)) {
            val id = personSandbox()
            give(clientToken(), id, 1, "key-1").andExpect(status().isOk)
            stop(personToken(PERSON), 1).andExpect(status().isOk).andExpect(jsonPath("$.state").value("stopped"))
            clients.forEach { client ->
                give(clientToken(client), id, 2, "key-$client").refusedByConsent()
                state(clientToken(client), id, 1).refusedByConsent()
                result(clientToken(client), id).refusedByConsent()
            }
        }
    }

    @Test
    fun `a restart keeps the stop for each named client`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        val clients = setOf(CLIENT, OTHER_CLIENT)
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock, clients = clients)) {
            personSandbox()
            stop(personToken(PERSON), 1).andExpect(status().isOk)
        }
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock, clients = clients)) {
            val id = personSandbox()
            clients.forEach { client ->
                give(clientToken(client), id, 2, "key-$client").refusedByConsent()
                state(clientToken(client), id, 1).refusedByConsent()
                result(clientToken(client), id).refusedByConsent()
            }
        }
    }

    @Test
    fun `only the person of the consent can stop it, and a refused stop leaves the consent running`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            stop(clientToken(), 1).refusedByConsent()
            stop(personToken("someone-else"), 1).refusedWith("PERSON_REFUSED")
            give(clientToken(), id, 1, "key-1").andExpect(status().isOk)
        }
    }

    @Test
    fun `a stop with no token is answered CALLER_UNKNOWN, not CONSENT_REFUSED`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            personSandbox()
            mvc.perform(post("$CONSENTS/1/stop"))
                .andExpect(status().isUnauthorized)
                .andExpect(jsonPath("$.code").value("CALLER_UNKNOWN"))
        }
    }

    @Test
    fun `stops only the consent number that is configured`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            stop(personToken(PERSON), 2).refusedByConsent()
            give(clientToken(), id, 1, "key-1").andExpect(status().isOk)
        }
    }

    @Test
    fun `a stop with the stop file alone refuses each call of the client, the give, the state and the result`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").andExpect(status().isOk)
            stop(personToken(PERSON), 1).andExpect(status().isOk)
            Files.writeString(
                volume.resolve("consent/1.count.json"),
                """{"number":1,"count":1,"stopped":false,"requests":{"key-1":1234},"gives":[]}""",
            )

            give(clientToken(), id, 2, "key-2").refusedByConsent()
            state(clientToken(), id, 1234).refusedByConsent()
            result(clientToken(), id).refusedByConsent()
        }
    }

    @Test
    fun `a stop with the count mark alone refuses each call of the client, the give, the state and the result`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").andExpect(status().isOk)
            stop(personToken(PERSON), 1).andExpect(status().isOk)
            Files.delete(volume.resolve("consent/1.stop.json"))

            give(clientToken(), id, 2, "key-2").refusedByConsent()
            state(clientToken(), id, 1234).refusedByConsent()
            result(clientToken(), id).refusedByConsent()
        }
    }

    @Test
    fun `with no consent configured, a client that does not hold the sandbox cannot see it, as before the consent`() {
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = null) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1")
                .andExpect(status().isNotFound)
                .andExpect(jsonPath("$.code").value("SANDBOX_NOT_FOUND"))
        }
    }
}
