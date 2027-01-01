package dev.kore.lanes.work

import dev.kore.lanes.sandboxask.AgentRuntimeCallerSource
import dev.kore.lanes.sandboxask.AbsentAgentRuntimeCallerSource
import dev.kore.lanes.sandboxask.FakeAgentRuntimeCallerSource
import java.security.MessageDigest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LaneTicketWorkTest {
    private val sandbox = "0b5b2d8e-7a7f-4c2e-9d55-0f3a1c2b4e6d"
    private val ticket = LaneTicket(number = 42, title = "Add the lane", body = "Body text")
    private val port = FakeTicketWorkPort()

    private fun work(
        flagOn: Boolean = true,
        callerSource: AgentRuntimeCallerSource = FakeAgentRuntimeCallerSource("lanes-token", "lanes-client", "made-up-suborg"),
    ): LaneTicketWork =
        LaneTicketWork(
            flags = { flagOn },
            callerSource = callerSource,
            port = port,
        )

    @Test
    fun `refuses a give with not-enabled and sends nothing while the flag lanes-work is off`() {
        val result = work(flagOn = false).give(sandbox, "req-1", ticket) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("not-enabled")
        assertThat(result.message).contains("lanes-work")
        assertThat(result.next)
            .isEqualTo("Ask lanes-lead to turn on the flag lanes-work, then send the call again.")
        assertThat(port.gives).isEmpty()
    }

    @Test
    fun `refuses a give with credential-absent and sends nothing when no caller exists`() {
        val result = work(callerSource = AbsentAgentRuntimeCallerSource()).give(sandbox, "req-1", ticket) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("credential-absent")
        assertThat(port.gives).isEmpty()
    }

    @Test
    fun `refuses a sandbox id that is not in UUID form with work-sandbox-id-not-uuid, and calls neither give nor take`() {
        val give = work().give("sbx-1", "req-1", ticket) as WorkAnswer.Refused
        val take = work().take("sbx-1", 42) as WorkAnswer.Refused

        assertThat(give.code).isEqualTo("work-sandbox-id-not-uuid")
        assertThat(take.code).isEqualTo("work-sandbox-id-not-uuid")
        assertThat(port.gives).isEmpty()
        assertThat(port.takes).isEmpty()
    }

    @Test
    fun `refuses an empty or blank request id with work-request-id-empty and sends nothing`() {
        for (requestId in listOf("", "   ")) {
            val result =
                work(callerSource = AbsentAgentRuntimeCallerSource()).give(sandbox, requestId, ticket) as WorkAnswer.Refused

            assertThat(result.code).isEqualTo("work-request-id-empty")
            assertThat(result.message)
                .isEqualTo("The request id of this give is empty, so Lanes cannot give the ticket.")
            assertThat(result.next).isEqualTo("Send a request id, the same one for each repeat of this give.")
        }
        assertThat(port.gives).isEmpty()
    }

    @Test
    fun `refuses a request id with a character that no Idempotency-Key holds, with work-request-id-not-allowed, and calls no give`() {
        for (requestId in listOf("req-1\nX-Extra: 1", "req\t1", "req-é", "req\u0001")) {
            val result = work().give(sandbox, requestId, ticket) as WorkAnswer.Refused

            assertThat(result.code).isEqualTo("work-request-id-not-allowed")
            assertThat(result.message).isEqualTo(
                "The request id of this give holds a character that the header Idempotency-Key does not hold, " +
                    "so Lanes cannot give the ticket. The header holds only the printable ASCII characters from ! to ~, with no space.",
            )
            assertThat(result.next).isEqualTo(
                "Send a request id of letters, digits and the printable ASCII characters from ! to ~, with no space. " +
                    "Then send the same request id for each repeat of this give.",
            )
        }
        assertThat(port.gives).isEmpty()
    }

    @Test
    fun `gives a ticket with the request id, the number and the sha256 of the title and body`() {
        port.nextGive = WorkAnswer.Shown(42, "working", null)

        val result = work().give(sandbox, "req-1", ticket)

        assertThat(result).isEqualTo(WorkAnswer.Shown(42, "working", null))
        val sent = port.gives.single()
        assertThat(sent.caller.callerId).isEqualTo("lanes-client")
        assertThat(sent.sandbox).isEqualTo(sandbox)
        assertThat(sent.requestId).isEqualTo("req-1")
        assertThat(sent.ticket).isEqualTo(42)
        assertThat(sent.sha256).isEqualTo(MessageDigest.getInstance("SHA-256").digest("Add the lane\nBody text".toByteArray()).joinToString("") { "%02x".format(it) })
    }

    @Test
    fun `passes a CONSENT_REFUSED answer of agent-runtime to the caller with its code and message`() {
        port.nextGive = WorkAnswer.Refused("CONSENT_REFUSED", "the consent does not name the sandbox")

        val result = work().give(sandbox, "req-1", ticket) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("CONSENT_REFUSED")
        assertThat(result.message).isEqualTo("the consent does not name the sandbox")
    }

    @Test
    fun `takes the result of the ticket that agent-runtime gave to the sandbox, and sends no take while the flag is off`() {
        port.nextResult = WorkAnswer.Taken(42, "digest-1", "{}")

        assertThat(work().take(sandbox, 42)).isEqualTo(WorkAnswer.Taken(42, "digest-1", "{}"))
        assertThat(port.takes).containsExactly(FakeTicketWorkPort.Take(sandbox, 42))

        val off = work(flagOn = false).take(sandbox, 42) as WorkAnswer.Refused
        assertThat(off.code).isEqualTo("not-enabled")
        assertThat(off.next)
            .isEqualTo("Ask lanes-lead to turn on the flag lanes-work, then send the call again.")
        assertThat(port.takes).containsExactly(FakeTicketWorkPort.Take(sandbox, 42))
    }
}
