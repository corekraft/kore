package dev.kore.lanes.consent

import java.util.concurrent.ConcurrentHashMap

class ConsentCountMemoryStore : ConsentCountStore {
    private val counts = ConcurrentHashMap<String, Int>()
    private val stoppedConsents = ConcurrentHashMap<String, Boolean>()
    private val requestIds = ConcurrentHashMap<String, MutableSet<String>>()

    override fun getCount(consentNumber: String): Int = counts.getOrDefault(consentNumber, 0)

    override fun incrementCount(consentNumber: String) {
        counts[consentNumber] = getCount(consentNumber) + 1
    }

    override fun isStopped(consentNumber: String): Boolean = stoppedConsents.getOrDefault(consentNumber, false)

    override fun stop(consentNumber: String) {
        stoppedConsents[consentNumber] = true
    }

    override fun recordRequestId(consentNumber: String, requestId: String): Boolean {
        val set = requestIds.computeIfAbsent(consentNumber) { ConcurrentHashMap.newKeySet<String>() }
        return set.add(requestId)
    }

    override fun hasRequestId(consentNumber: String, requestId: String): Boolean {
        return requestIds[consentNumber]?.contains(requestId) ?: false
    }
}
