package dev.kore.agentruntime.credentials

import java.time.Clock
import java.time.Instant

fun interface WorkerBindings {
    fun find(workerIdentityId: String): BindRequest?
}

interface GrantState {
    fun isGranted(workerIdentityId: String, name: String): Boolean

    fun isRevoked(workerIdentityId: String, name: String): Boolean
}

enum class CredentialUseResult { READ, NO_BINDING, EXPIRED, NOT_BOUND, NOT_GRANTED, REVOKED, NO_SECRET, FAILED }

data class CredentialUse(
    val workerIdentityId: String,
    val name: String,
    val at: Instant,
    val result: CredentialUseResult,
)

fun interface CredentialUseLog {
    fun record(use: CredentialUse)
}

class WorkerCredentials(
    private val bindings: WorkerBindings,
    private val grants: GrantState,
    private val secrets: SecretsPort,
    private val uses: CredentialUseLog,
    private val clock: Clock,
) {
    fun read(workerIdentityId: String, name: String): String {
        var result = CredentialUseResult.FAILED
        try {
            val binding = bindings.find(workerIdentityId)
            if (binding == null) {
                result = CredentialUseResult.NO_BINDING
                throw Refused(
                    "no binding: worker $workerIdentityId holds none; start a new agent sandbox, " +
                        "because the binding ends with its sandbox",
                )
            }
            if (!clock.instant().isBefore(binding.expiresAt)) {
                result = CredentialUseResult.EXPIRED
                throw Refused(
                    "binding expired: worker $workerIdentityId, at ${binding.expiresAt}; start a new agent sandbox",
                )
            }
            if (name !in binding.secrets) {
                result = CredentialUseResult.NOT_BOUND
                throw Refused(
                    "not bound: the binding of worker $workerIdentityId does not name $name; " +
                        "name $name in the secrets of the shape and start a new agent sandbox",
                )
            }
            if (grants.isRevoked(workerIdentityId, name)) {
                result = CredentialUseResult.REVOKED
                throw Refused(
                    "revoked: the grant of $name for worker $workerIdentityId; " +
                        "ask Identity for the grant again and start a new agent sandbox",
                )
            }
            if (!grants.isGranted(workerIdentityId, name)) {
                result = CredentialUseResult.NOT_GRANTED
                throw Refused(
                    "no grant: $name for worker $workerIdentityId; " +
                        "ask Identity to approve the grant and start a new agent sandbox",
                )
            }
            val value = secrets.read(binding.suborg, name)
            if (value == null) {
                result = CredentialUseResult.NO_SECRET
                throw Refused("no secret: $name; write $name for ${binding.suborg} through the secrets API")
            }
            result = CredentialUseResult.READ
            return value
        } finally {
            uses.record(CredentialUse(workerIdentityId, name, clock.instant(), result))
        }
    }
}
