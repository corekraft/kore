package dev.kore.lanes.consent

class ConsentCountMemoryStore : ConsentCountStore {
    private val lock = Any()
    private val counts = mutableMapOf<String, Int>()
    private val stoppedConsents = mutableSetOf<String>()
    private val requestIds = mutableSetOf<Pair<String, String>>()
    private val ticketedRequests = mutableMapOf<Pair<String, String>, String>()

    override fun checkAndIncrement(consentNumber: String, clientId: String, requestId: String, ticketNumber: String, highest: Int): StoreCheckResult = synchronized(lock) {
        if (stoppedConsents.contains(consentNumber)) {
            return StoreCheckResult.Stopped
        }

        val requestKey = Pair(consentNumber + ":" + clientId, requestId)
        val storedTicket = ticketedRequests[requestKey]

        if (storedTicket != null) {
            return if (storedTicket == ticketNumber) {
                StoreCheckResult.AlreadyCounted
            } else {
                StoreCheckResult.Full
            }
        }

        val currentCount = counts.getOrDefault(consentNumber, 0)
        if (currentCount >= highest) {
            return StoreCheckResult.Full
        }

        ticketedRequests[requestKey] = ticketNumber
        counts[consentNumber] = currentCount + 1
        return StoreCheckResult.Allowed
    }

    override fun stop(consentNumber: String) {
        synchronized(lock) {
            stoppedConsents.add(consentNumber)
        }
    }
}
