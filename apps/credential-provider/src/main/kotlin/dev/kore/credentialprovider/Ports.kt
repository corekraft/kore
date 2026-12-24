package dev.kore.credentialprovider

import java.time.Duration
import java.time.Instant

enum class IdentityState(val word: String) {
    ACTIVE("active"),
    REVOKED("revoked"),
    EXPIRED("expired"),
    UNKNOWN("unknown"),
}

data class WorkerIdentity(
    val workerIdentityId: String,
    val suborg: String,
    val secretNames: Set<String>,
    val endsAt: Instant,
    val state: IdentityState,
)

open class PortFailure(message: String, val fix: String? = null, val safeReason: String? = null) : RuntimeException(message)

class Deadline private constructor(private val endsAtNanos: Long?, private val outer: Deadline?) {
    @Volatile
    private var expired = false

    fun expire() {
        expired = true
    }

    fun remainingNanos(): Long {
        if (expired) return 0L
        val own = endsAtNanos?.let { it - System.nanoTime() } ?: UNLIMITED_NANOS
        val outerRemaining = outer?.remainingNanos() ?: UNLIMITED_NANOS
        return maxOf(0L, minOf(own, outerRemaining))
    }

    fun remainingMillis(): Long = remainingNanos() / NANOS_PER_MILLI

    fun passed(): Boolean = remainingNanos() == 0L

    fun within(timeout: Duration): Deadline = Deadline(System.nanoTime() + timeout.toNanos(), this)

    companion object {
        private const val NANOS_PER_MILLI = 1_000_000L
        private const val UNLIMITED_NANOS = Long.MAX_VALUE

        val unlimited: Deadline = Deadline(null, null)

        fun afterMillis(millis: Long): Deadline = Deadline(System.nanoTime() + millis * NANOS_PER_MILLI, null)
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
