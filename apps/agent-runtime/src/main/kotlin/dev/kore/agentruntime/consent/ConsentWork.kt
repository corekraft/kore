package dev.kore.agentruntime.consent

import dev.kore.agentruntime.work.TicketSource
import dev.kore.agentruntime.work.WorkStatus

class ConsentWork(
    private val consent: Consent,
    private val ledger: ConsentLedger,
) {
    fun names(client: String): Boolean = client in consent.clients

    fun requireSandbox(id: String) {
        if (id != consent.sandbox) {
            throw ConsentRefused(
                "The consent ${consent.number} names the agent sandbox ${consent.sandbox}, not $id. " +
                    "Send the id of the agent sandbox that the consent names.",
            )
        }
    }

    fun requireHolder(id: String, holder: String?) {
        if (holder == null) {
            throw ConsentRefused(
                "The agent sandbox $id is not held by the person of the consent ${consent.number}, because no person holds it now. " +
                    "Sign in to this agent sandbox as the person of the consent, then send the call again.",
            )
        }
        if (holder != consent.person) {
            throw ConsentRefused(
                "The agent sandbox $id is held by another person, not by the person of the consent ${consent.number}. " +
                    "Sign in to this agent sandbox as the person of the consent, then send the call again.",
            )
        }
    }

    fun requireRunning() = ledger.requireRunning()

    fun requireGiven(ticket: Int, heldBySandbox: Boolean = false) {
        ledger.requireRunning()
        if (ledger.holds(ticket)) return
        if (heldBySandbox) throw TicketHeldOutsideConsent(consent.number, ticket)
        throw TicketNotGivenUnderConsent(consent.number, ticket)
    }

    fun stop(number: Int) {
        if (number != consent.number) {
            throw ConsentRefused(
                "No consent with number $number is configured. The service has the consent ${consent.number}. " +
                    "Send the stop call with that number.",
            )
        }
        ledger.stop()
    }

    fun give(
        requestId: String,
        client: String,
        ticket: Int,
        sha256: String,
        work: (beforeStart: () -> Unit, admit: (TicketSource) -> Unit) -> WorkStatus,
    ): WorkStatus = ledger.give(requestId, client, ticket, sha256) { beforeStart ->
        work(beforeStart) { source -> requireAdmitted(ticket, source, sha256) }
    }

    private fun requireAdmitted(ticket: Int, source: TicketSource, sha256: String) {
        if (consent.queue !in source.labels) throw TicketNotInQueue(consent.number, consent.queue, ticket)
        if (source.textSha256() != sha256) throw TicketTextChanged(consent.number, ticket)
    }
}
