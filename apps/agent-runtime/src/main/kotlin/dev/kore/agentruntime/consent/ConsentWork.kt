package dev.kore.agentruntime.consent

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
        if (holder != consent.person) {
            throw ConsentRefused(
                "The agent sandbox $id is held by another person, not by the person of the consent ${consent.number}. " +
                    "Only the person who gave the consent can have the sandbox that it names.",
            )
        }
    }

    fun requireRunning() = ledger.requireRunning()

    fun stop(number: Int) {
        if (number != consent.number) {
            throw ConsentRefused(
                "No consent with number $number is configured. The service has the consent ${consent.number}. " +
                    "Send the stop call with that number.",
            )
        }
        ledger.stop()
    }

    fun give(requestId: String, ticket: Int, work: (beforeStart: () -> Unit) -> WorkStatus): WorkStatus =
        ledger.give(requestId, ticket, work)
}
