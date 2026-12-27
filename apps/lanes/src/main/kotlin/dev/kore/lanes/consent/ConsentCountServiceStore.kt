package dev.kore.lanes.consent

class ConsentCountServiceStore : ConsentCountStore {
    override fun getCount(consentNumber: String): Int = 0

    override fun incrementCount(consentNumber: String) {
    }

    override fun isStopped(consentNumber: String): Boolean = false

    override fun stop(consentNumber: String) {
    }

    override fun recordRequestId(consentNumber: String, requestId: String): Boolean = false

    override fun hasRequestId(consentNumber: String, requestId: String): Boolean = false
}
