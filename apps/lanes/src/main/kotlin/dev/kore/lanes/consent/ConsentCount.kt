package dev.kore.lanes.consent

import java.time.Instant

class ConsentCount(
    private val store: ConsentCountStore,
    private val config: Map<String, ConsentConfig>
) {
    fun checkAllowed(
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

        if (!consentConfig.clientIds.contains(clientId)) {
            return ConsentCheckResult.ClientNotNamed
        }

        if (requestId.isEmpty()) {
            return ConsentCheckResult.ClientNotNamed
        }

        if (time < consentConfig.startTime) {
            return ConsentCheckResult.NotStarted
        }

        if (time >= consentConfig.endTime) {
            return ConsentCheckResult.EndTimePassed
        }

        val storeResult = store.checkAndIncrement(consentNumber, clientId, requestId, consentConfig.highest)
        return when (storeResult) {
            StoreCheckResult.Allowed -> ConsentCheckResult.Allowed
            StoreCheckResult.Full -> ConsentCheckResult.CountExceeded
            StoreCheckResult.Stopped -> ConsentCheckResult.Stopped
            StoreCheckResult.NoDurableStore -> ConsentCheckResult.NoDurableStore
        }
    }
}
