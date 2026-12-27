package dev.kore.lanes.consent

class ConsentCountMemoryStore : ConsentCountStore {
    private val lock = Any()
    private val counts = mutableMapOf<String, Int>()
    private val stoppedConsents = mutableSetOf<String>()
    private val requestIds = mutableMapOf<String, MutableSet<String>>()

    override fun checkAndIncrement(consentNumber: String, requestId: String, highest: Int): StoreCheckResult = synchronized(lock) {
        if (stoppedConsents.contains(consentNumber)) {
            return StoreCheckResult.Stopped
        }

        val consentRequestIds = requestIds.getOrPut(consentNumber) { mutableSetOf() }
        if (consentRequestIds.contains(requestId)) {
            return StoreCheckResult.Allowed
        }

        val currentCount = counts.getOrDefault(consentNumber, 0)
        if (currentCount >= highest) {
            return StoreCheckResult.Full
        }

        consentRequestIds.add(requestId)
        counts[consentNumber] = currentCount + 1
        return StoreCheckResult.Allowed
    }

    override fun stop(consentNumber: String) {
        synchronized(lock) {
            stoppedConsents.add(consentNumber)
        }
    }
}
