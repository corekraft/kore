package dev.kore.credentialprovider

import java.time.Instant

data class WorkerIdentity(
    val workerIdentityId: String,
    val suborg: String,
    val secretNames: Set<String>,
    val endsAt: Instant,
    val revoked: Boolean,
)

open class PortFailure(message: String, val fix: String? = null, val safeReason: String? = null) : RuntimeException(message)

interface WorkerGrants {
    fun findBySandbox(sandboxId: String): WorkerIdentity?
}

interface SecretStore {
    fun read(suborg: String, grantName: String): ByteArray?
}

sealed interface FetchResult {
    class Value(val bytes: ByteArray) : FetchResult

    data class Refused(val reason: String, val fix: String) : FetchResult

    data class Unavailable(val reason: String, val fix: String) : FetchResult
}
