package dev.kore.lanes.work

import dev.kore.lanes.consent.ConsentCheckResult
import dev.kore.lanes.consent.ConsentCount
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.sandboxask.AgentRuntimeCallerSource
import java.time.Instant

class LaneTicketWork(
    private val flags: FlagSource,
    private val callerSource: AgentRuntimeCallerSource,
    private val consent: ConsentCount,
    private val port: TicketWorkPort,
    private val clock: () -> Instant,
) {
    fun give(sandbox: String, consentNumber: String, requestId: String, ticket: LaneTicket): WorkAnswer {
        if (!isOn(FLAG, flags)) return flagOff("give the ticket")
        if (!UUID_FORM.matches(sandbox)) return sandboxNotUuid("give the ticket")
        val caller = callerSource.caller() ?: return callerAbsent("give the ticket")
        val check = consent.checkAllowed(consentNumber, caller.callerId, requestId, ticket.number, clock())
        consentRefusal(check, consentNumber)?.let { return it }
        return port.give(caller, sandbox, requestId, ticket.number, ticket.sha256())
    }

    fun take(sandbox: String, ticket: Int): WorkAnswer {
        if (!isOn(FLAG, flags)) return flagOff("take the result")
        if (!UUID_FORM.matches(sandbox)) return sandboxNotUuid("take the result")
        val caller = callerSource.caller() ?: return callerAbsent("take the result")
        return port.result(caller, sandbox, ticket)
    }

    private fun sandboxNotUuid(action: String) =
        WorkAnswer.Refused(
            code = "work-sandbox-id-not-uuid",
            message = "The sandbox id is not in UUID form, so Lanes cannot $action.",
            next = "Send the sandbox id as its UUID, five groups of hexadecimal digits joined by dashes, such as 0b5b2d8e-7a7f-4c2e-9d55-0f3a1c2b4e6d.",
        )

    private fun consentRefusal(check: ConsentCheckResult, consentNumber: String): WorkAnswer.Refused? {
        val code =
            when (check) {
                ConsentCheckResult.Allowed, ConsentCheckResult.AlreadyCounted -> return null
                ConsentCheckResult.NoConsent -> "consent-absent"
                ConsentCheckResult.ClientNotNamed -> "consent-client-not-named"
                ConsentCheckResult.CountExceeded -> "consent-count-exceeded"
                ConsentCheckResult.RequestIdReused -> "consent-request-id-reused"
                ConsentCheckResult.EmptyRequestId -> "consent-request-id-empty"
                ConsentCheckResult.Stopped -> "consent-stopped"
                ConsentCheckResult.ConsentNotValid, ConsentCheckResult.HighestNumberTooLarge -> "consent-invalid"
                ConsentCheckResult.EndTimePassed -> "consent-ended"
                ConsentCheckResult.NotStarted -> "consent-not-started"
                ConsentCheckResult.NoDurableStore -> "consent-no-durable-store"
            }
        return WorkAnswer.Refused(
            code = code,
            message = "The consent $consentNumber refuses this give with $code, so Lanes gives no ticket under it.",
            next = "Ask the person who gave the consent to fix the consent, then send the give again.",
        )
    }

    private fun flagOff(action: String) =
        WorkAnswer.Refused(
            code = "not-enabled",
            message = "The flag lanes-work is off, so Lanes cannot $action.",
            next = "Turn the flag lanes-work on, then send the call again.",
        )

    private fun callerAbsent(action: String) =
        WorkAnswer.Refused(
            code = "credential-absent",
            message = "The agent-runtime token of the Lanes service client is absent, so Lanes cannot $action.",
            next = "Ask identity-lead for the Lanes service token, then send the call again.",
        )

    private companion object {
        const val FLAG = "lanes-work"
        val UUID_FORM = Regex("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
    }
}
