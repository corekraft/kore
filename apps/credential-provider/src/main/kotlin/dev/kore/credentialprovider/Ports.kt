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

class Deadline private constructor(private val endsAtNanos: Long?) {
    fun remainingMillis(): Long = endsAtNanos?.let { maxOf(0L, (it - System.nanoTime()) / NANOS_PER_MILLI) } ?: UNLIMITED_MILLIS

    fun passed(): Boolean = endsAtNanos?.let { System.nanoTime() - it >= 0 } ?: false

    fun capNanos(ownEndNanos: Long): Long = endsAtNanos?.let { minOf(it, ownEndNanos) } ?: ownEndNanos

    companion object {
        private const val NANOS_PER_MILLI = 1_000_000L
        private const val UNLIMITED_MILLIS = Long.MAX_VALUE / 2

        val unlimited: Deadline = Deadline(null)

        fun afterMillis(millis: Long): Deadline = Deadline(System.nanoTime() + millis * NANOS_PER_MILLI)
    }
}

interface WorkerGrants {
    fun findBySandbox(sandboxId: String, deadline: Deadline = Deadline.unlimited): WorkerIdentity?
}

interface SecretStore {
    fun read(suborg: String, grantName: String, deadline: Deadline = Deadline.unlimited): ByteArray?
}

sealed interface FetchResult {
    class Value(val bytes: ByteArray) : FetchResult

    data class Refused(val reason: String, val fix: String) : FetchResult

    data class Unavailable(val reason: String, val fix: String) : FetchResult
}
