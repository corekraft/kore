package dev.kore.agentruntime.identity

import java.time.Instant

const val GRANT_NOT_APPROVED = "GRANT_NOT_APPROVED"
const val SANDBOX_ENDED = "SANDBOX_ENDED"
const val SANDBOX_CONFLICT = "SANDBOX_CONFLICT"

data class IdentityRequest(
    val sandboxId: String,
    val suborg: String,
    val product: String,
    val lane: String,
    val idea: String,
    val requestedBy: String,
    val egress: List<String>,
    val secrets: List<String>,
    val expiresAt: Instant,
)

sealed interface IdentityAnswer {
    data class Issued(
        val workerIdentityId: String,
        val egress: List<String>,
        val secrets: List<String>,
        val expiresAt: Instant,
    ) : IdentityAnswer

    data class Refused(val code: String, val message: String) : IdentityAnswer
}

interface WorkerIdentityPort {
    fun issue(request: IdentityRequest): IdentityAnswer

    fun revoke(workerIdentityId: String)
}
