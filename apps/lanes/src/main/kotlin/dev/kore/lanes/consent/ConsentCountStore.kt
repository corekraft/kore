package dev.kore.lanes.consent

interface ConsentCountStore {
    fun getCount(consentNumber: String): Int
    fun incrementCount(consentNumber: String)
    fun isStopped(consentNumber: String): Boolean
    fun stop(consentNumber: String)
    fun recordRequestId(consentNumber: String, requestId: String): Boolean
    fun hasRequestId(consentNumber: String, requestId: String): Boolean
}
