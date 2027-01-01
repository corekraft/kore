package dev.kore.lanes.work

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.sandboxask.AgentRuntimeCallerSource

class LaneTicketWork(
    private val flags: FlagSource,
    private val callerSource: AgentRuntimeCallerSource,
    private val port: TicketWorkPort,
) {
    fun give(sandbox: String, requestId: String, ticket: LaneTicket): WorkAnswer {
        if (!isOn(FLAG, flags)) return flagOff("give the ticket")
        if (!UUID_FORM.matches(sandbox)) return sandboxNotUuid("give the ticket")
        if (requestId.isBlank()) return requestIdEmpty()
        if (!REQUEST_ID_FORM.matches(requestId)) return requestIdNotAllowed()
        val caller = callerSource.caller() ?: return callerAbsent("give the ticket")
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

    private fun requestIdEmpty() =
        WorkAnswer.Refused(
            code = "work-request-id-empty",
            message = "The request id of this give is empty, so Lanes cannot give the ticket.",
            next = "Send a request id, the same one for each repeat of this give.",
        )

    private fun requestIdNotAllowed() =
        WorkAnswer.Refused(
            code = "work-request-id-not-allowed",
            message = "The request id of this give holds a character that the header Idempotency-Key does not hold, so Lanes cannot give the ticket. The header holds only the printable ASCII characters from ! to ~, with no space.",
            next = "Send a request id of letters, digits and the printable ASCII characters from ! to ~, with no space. Then send the same request id for each repeat of this give.",
        )

    private fun flagOff(action: String) =
        WorkAnswer.Refused(
            code = "not-enabled",
            message = "The flag lanes-work is off, so Lanes cannot $action.",
            next = "Ask lanes-lead to turn on the flag lanes-work, then send the call again.",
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
        val REQUEST_ID_FORM = Regex("[!-~]+")
    }
}
