package dev.kore.lanes.work

import dev.kore.lanes.consent.ConsentConfig
import dev.kore.lanes.consent.ConsentCount
import dev.kore.lanes.consent.ConsentCountMemoryStore
import dev.kore.lanes.sandboxask.AgentRuntimeCallerSource
import dev.kore.lanes.sandboxask.AbsentAgentRuntimeCallerSource
import dev.kore.lanes.sandboxask.FakeAgentRuntimeCallerSource
import java.security.MessageDigest
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LaneTicketWorkTest {
    private val now = Instant.parse("2026-12-27T12:00:00Z")
    private val sandbox = "0b5b2d8e-7a7f-4c2e-9d55-0f3a1c2b4e6d"
    private val ticket = LaneTicket(number = 42, title = "Add the lane", body = "Body text")
    private val port = FakeTicketWorkPort()

    private fun work(
        flagOn: Boolean = true,
        allowance: Boolean = true,
        clientIds: List<String> = listOf("lanes-client"),
        highest: Int = 3,
        callerSource: AgentRuntimeCallerSource = FakeAgentRuntimeCallerSource("lanes-token", "lanes-client", "made-up-suborg"),
    ): LaneTicketWork {
        val config =
            if (allowance) {
                mapOf(
                    "7" to ConsentConfig("7", clientIds, highest, now.plusSeconds(3600), now.minusSeconds(3600)),
                )
            } else {
                emptyMap()
            }
        return LaneTicketWork(
            flags = { flagOn },
            callerSource = callerSource,
            consent = ConsentCount(ConsentCountMemoryStore(), config),
            port = port,
            clock = { now },
        )
    }

    @Test
    fun `refuses a give with not-enabled and sends nothing while the flag lanes-work is off`() {
        val result = work(flagOn = false).give(sandbox, "7", "req-1", ticket) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("not-enabled")
        assertThat(result.message).contains("lanes-work")
        assertThat(port.gives).isEmpty()
    }

    @Test
    fun `refuses each give with consent-absent and sends nothing when no consent file names the consent`() {
        val result = work(allowance = false).give(sandbox, "7", "req-1", ticket) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("consent-absent")
        assertThat(result.next).contains("consent")
        assertThat(port.gives).isEmpty()
    }

    @Test
    fun `refuses a give from a client that the consent does not name`() {
        val result = work(clientIds = listOf("someone-else")).give(sandbox, "7", "req-1", ticket) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("consent-client-not-named")
        assertThat(port.gives).isEmpty()
    }

    @Test
    fun `refuses a give with credential-absent and sends nothing when no caller exists`() {
        val result =
            work(callerSource = AbsentAgentRuntimeCallerSource()).give(sandbox, "7", "req-1", ticket) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("credential-absent")
        assertThat(port.gives).isEmpty()
    }

    @Test
    fun `refuses a sandbox id that is not in UUID form with work-sandbox-id-not-uuid, and calls neither give nor take`() {
        val give = work().give("sbx-1", "7", "req-1", ticket) as WorkAnswer.Refused
        val take = work().take("sbx-1", 42) as WorkAnswer.Refused

        assertThat(give.code).isEqualTo("work-sandbox-id-not-uuid")
        assertThat(take.code).isEqualTo("work-sandbox-id-not-uuid")
        assertThat(port.gives).isEmpty()
        assertThat(port.takes).isEmpty()
    }

    @Test
    fun `gives a ticket under the allowance with the request id, the number and the sha256 of the title and body`() {
        port.nextGive = WorkAnswer.Shown(42, "working", null)

        val result = work().give(sandbox, "7", "req-1", ticket)

        assertThat(result).isEqualTo(WorkAnswer.Shown(42, "working", null))
        val sent = port.gives.single()
        assertThat(sent.caller.callerId).isEqualTo("lanes-client")
        assertThat(sent.sandbox).isEqualTo(sandbox)
        assertThat(sent.requestId).isEqualTo("req-1")
        assertThat(sent.ticket).isEqualTo(42)
        assertThat(sent.sha256).isEqualTo(MessageDigest.getInstance("SHA-256").digest("Add the lane\nBody text".toByteArray()).joinToString("") { "%02x".format(it) })
    }

    @Test
    fun `counts a repeat of the same request id once and refuses a new give past the ticket limit`() {
        val work = work(highest = 1)

        assertThat(work.give(sandbox, "7", "req-1", ticket)).isEqualTo(WorkAnswer.Shown(0, "working", null))
        assertThat(work.give(sandbox, "7", "req-1", ticket)).isEqualTo(WorkAnswer.Shown(0, "working", null))
        val refused = work.give(sandbox, "7", "req-2", ticket.copy(number = 43)) as WorkAnswer.Refused

        assertThat(port.gives).hasSize(2)
        assertThat(refused.code).isEqualTo("consent-count-exceeded")
    }

    @Test
    fun `passes the refusal of agent-runtime to the caller with its code`() {
        port.nextGive = WorkAnswer.Refused("CONSENT_REFUSED", "the consent does not name the sandbox")

        val result = work().give(sandbox, "7", "req-1", ticket)

        assertThat(result).isEqualTo(WorkAnswer.Refused("CONSENT_REFUSED", "the consent does not name the sandbox"))
    }

    @Test
    fun `takes the result of the ticket that agent-runtime gave to the sandbox, and sends no take while the flag is off`() {
        port.nextResult = WorkAnswer.Taken(42, "digest-1", "{}")

        assertThat(work().take(sandbox, 42)).isEqualTo(WorkAnswer.Taken(42, "digest-1", "{}"))
        assertThat(port.takes).containsExactly(FakeTicketWorkPort.Take(sandbox, 42))

        val off = work(flagOn = false).take(sandbox, 42) as WorkAnswer.Refused
        assertThat(off.code).isEqualTo("not-enabled")
        assertThat(port.takes).containsExactly(FakeTicketWorkPort.Take(sandbox, 42))
    }
}
