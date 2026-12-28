package dev.kore.lanes.consent

class ConsentCountServiceStore : ConsentCountStore {
    override fun checkAndIncrement(consentNumber: String, clientId: String, requestId: String, ticketNumber: Int, highest: Int): StoreCheckResult = StoreCheckResult.NoDurableStore

    override fun stop(consentNumber: String) {
        throw IllegalStateException("Lanes has no durable store yet. Use the stop call of agent-runtime to stop counting tickets for consent $consentNumber")
    }
}
