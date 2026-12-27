package dev.kore.lanes.consent

interface ConsentCountStore {
    fun checkAndIncrement(consentNumber: String, requestId: String, highest: Int): StoreCheckResult
    fun stop(consentNumber: String)
}
