package dev.kore.lanes.consent

interface ConsentCountStore {
    fun checkAndIncrement(consentNumber: String, clientId: String, requestId: String, ticketNumber: String, highest: Int): StoreCheckResult
    fun stop(consentNumber: String)
}
