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
        ticketNumber: Int,
        time: Instant
    ): ConsentCheckResult {
        val consentConfig = config[consentNumber]
            ?: return ConsentCheckResult.NoConsent

        if (!isConsentValid(consentConfig)) {
            return ConsentCheckResult.ConsentNotValid
        }

        if (consentConfig.highest > 25) {
            return ConsentCheckResult.HighestNumberTooLarge
        }

        if (!consentConfig.clientIds.contains(clientId)) {
            return ConsentCheckResult.ClientNotNamed
        }

        if (requestId.isEmpty() || requestId.isBlank()) {
            return ConsentCheckResult.EmptyRequestId
        }

        if (time < consentConfig.startTime) {
            return ConsentCheckResult.NotStarted
        }

        if (time >= consentConfig.endTime) {
            return ConsentCheckResult.EndTimePassed
        }

        val storeResult = store.checkAndIncrement(consentNumber, clientId, requestId, ticketNumber, consentConfig.highest)
        return when (storeResult) {
            StoreCheckResult.Allowed -> ConsentCheckResult.Allowed
            StoreCheckResult.AlreadyCounted -> ConsentCheckResult.AlreadyCounted
            StoreCheckResult.Full -> ConsentCheckResult.CountExceeded
            StoreCheckResult.RequestIdReused -> ConsentCheckResult.RequestIdReused
            StoreCheckResult.Stopped -> ConsentCheckResult.Stopped
            StoreCheckResult.NoDurableStore -> ConsentCheckResult.NoDurableStore
        }
    }

    private fun isConsentValid(consentConfig: ConsentConfig): Boolean {
        if (consentConfig.highest < 1) {
            return false
        }

        val durationSeconds = consentConfig.endTime.epochSecond - consentConfig.startTime.epochSecond
        val sevenDaysInSeconds = 7L * 24 * 60 * 60
        if (durationSeconds > sevenDaysInSeconds) {
            return false
        }

        return true
    }
}
