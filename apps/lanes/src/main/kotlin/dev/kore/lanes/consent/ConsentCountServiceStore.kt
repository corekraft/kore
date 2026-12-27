package dev.kore.lanes.consent

class ConsentCountServiceStore : ConsentCountStore {
    override fun checkAndIncrement(consentNumber: String, clientId: String, requestId: String, highest: Int): StoreCheckResult = StoreCheckResult.NoDurableStore

    override fun stop(consentNumber: String) {
    }
}
