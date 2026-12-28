package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.consent.Consent
import dev.kore.agentruntime.consent.ConsentLedger
import dev.kore.agentruntime.consent.ConsentWork
import dev.kore.agentruntime.flags.CONSENT
import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.TICKET_WORK
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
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
private const val CONSENTS = "/api/v1/consents"
private const val CLIENT = "agent-nonprod-lane"
private const val OTHER_CLIENT = "agent-other-lane"
private const val PERSON_CLIENT = "kore-terminal"
private const val PERSON = "made-up-person"
private const val SANDBOX = "sbx-1"
private val opens: Instant = Instant.parse("2027-01-10T09:00:00Z")
private val person = PersonValues(PERSON_CLIENT, PERSON)
private val consentOn = FlagSource { flag, _ -> flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK, CONSENT) }
private val consentOff = FlagSource { flag, _ -> flag in setOf(SANDBOX_API, CREDENTIAL_FILTER, TICKET_WORK) }

private class ConsentClock(var now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private class Gives : TicketWork {
    val given = mutableSetOf<Int>()

    override fun call(
        sandbox: String,
        ticket: Int,
        files: Boolean,
        furtherTickets: Boolean,
        beforeStart: () -> Unit,
    ): WorkStatus {
        beforeStart()
        given += ticket
        return WorkStatus(ticket, WorkState.WORKING, null, null)
    }

    override fun resultBytes(sandbox: String): ByteArray = """{"ticket": 1234}""".toByteArray()

    override fun state(sandbox: String, ticket: Int): WorkStatus = WorkStatus(ticket, WorkState.CHECKED, null, "made-up-digest")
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
        start = opens,
        end = end,
        maxTickets = 25,
    )
    return ConsentWork(consent, ConsentLedger(volume.resolve("consent"), consent, clock))
}

private fun clientToken(client: String = CLIENT) = token { claim("azp", client) }

private fun Api.personSandbox(): String =
    service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", PERSON, false, signIn = true)).id

private fun Api.give(token: String, id: String, ticket: Int, key: String): ResultActions =
    mvc.perform(
        post("$ROUTE/$id/work").header("Authorization", "Bearer $token")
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
    fun `the service refuses a client that the consent does not name, on each of the three calls`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(OTHER_CLIENT), id, 1234, "key-1").andExpect(status().is4xxClientError)
            state(clientToken(OTHER_CLIENT), id, 1234).andExpect(status().is4xxClientError)
            result(clientToken(OTHER_CLIENT), id).andExpect(status().is4xxClientError)
        }
    }

    @Test
    fun `the service refuses a sandbox that the consent does not name`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            personSandbox()
            give(clientToken(), "sbx-9", 1234, "key-1").refusedByConsent()
        }
    }

    @Test
    fun `the service refuses a sandbox of another person`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(
            person = person,
            ticketFlags = consentOn,
            tickets = Gives(),
            consent = consentFor(volume, clock, person = "someone-else"),
        ) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").refusedByConsent()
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
    fun `the service refuses a give before the start time and after the end time`() {
        val clock = ConsentClock(opens.minusSeconds(1))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").refusedByConsent()

            clock.now = opens.plus(Duration.ofHours(24))
            give(clientToken(), id, 1234, "key-2").refusedByConsent()
        }
    }

    @Test
    fun `the person stops the consent, and each later call of the named client is refused`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1, "key-1").andExpect(status().isOk)
            stop(personToken(PERSON), 1).andExpect(status().isOk).andExpect(jsonPath("$.state").value("stopped"))
            give(clientToken(), id, 2, "key-2").refusedByConsent()
            state(clientToken(), id, 1).refusedByConsent()
            result(clientToken(), id).refusedByConsent()
        }
    }

    @Test
    fun `a restart keeps the stop`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            personSandbox()
            stop(personToken(PERSON), 1).andExpect(status().isOk)
        }
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 2, "key-2").refusedByConsent()
        }
    }

    @Test
    fun `only the person of the consent can stop it`() {
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = consentFor(volume, clock)) {
            personSandbox()
            stop(clientToken(), 1).refusedByConsent()
            stop(personToken("someone-else"), 1).andExpect(status().is4xxClientError)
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
    fun `with no consent configured, or with the flag off, the service refuses the client`() {
        withRealm(person = person, ticketFlags = consentOn, tickets = Gives(), consent = null) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").andExpect(status().is4xxClientError)
        }
        val clock = ConsentClock(opens.plus(Duration.ofMinutes(10)))
        withRealm(person = person, ticketFlags = consentOff, tickets = Gives(), consent = consentFor(volume, clock)) {
            val id = personSandbox()
            give(clientToken(), id, 1234, "key-1").refusedByConsent()
        }
    }
}
