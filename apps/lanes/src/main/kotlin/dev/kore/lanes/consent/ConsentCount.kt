package dev.kore.lanes.consent

import java.time.Instant
import java.util.concurrent.locks.ReentrantReadWriteLock

class ConsentCount(
    private val store: ConsentCountStore,
    private val config: Map<String, ConsentConfig>
) {
    private val locks = mutableMapOf<String, ReentrantReadWriteLock>()

    fun checkAllowed(
        consentNumber: String,
        clientId: String,
        requestId: String,
        time: Instant
    ): ConsentCheckResult {
        val lock = locks.computeIfAbsent(consentNumber) { ReentrantReadWriteLock() }

        lock.writeLock().lock()
        return try {
            performCheck(consentNumber, clientId, requestId, time)
        } finally {
            lock.writeLock().unlock()
        }
    }

    private fun performCheck(
        consentNumber: String,
        clientId: String,
        requestId: String,
        time: Instant
    ): ConsentCheckResult {
        val consentConfig = config[consentNumber]
            ?: return ConsentCheckResult.NoConsent

        if (consentConfig.highest > 25) {
            return ConsentCheckResult.HighestNumberTooLarge
        }

        if (store.isStopped(consentNumber)) {
            return ConsentCheckResult.Stopped
        }

        if (!consentConfig.clientIds.contains(clientId)) {
            return ConsentCheckResult.ClientNotNamed
        }

        if (time < consentConfig.startTime) {
            return ConsentCheckResult.NotStarted
        }

        if (time >= consentConfig.endTime) {
            return ConsentCheckResult.EndTimePassed
        }

        if (store.hasRequestId(consentNumber, requestId)) {
            return ConsentCheckResult.Allowed
        }

        val currentCount = store.getCount(consentNumber)
        if (currentCount >= consentConfig.highest) {
            return ConsentCheckResult.CountExceeded
        }

        store.recordRequestId(consentNumber, requestId)
        store.incrementCount(consentNumber)

        return ConsentCheckResult.Allowed
    }
}
