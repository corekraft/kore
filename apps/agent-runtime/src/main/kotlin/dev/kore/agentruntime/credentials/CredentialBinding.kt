package dev.kore.agentruntime.credentials

import java.time.Instant

data class BindRequest(
    val workerIdentityId: String,
    val sandboxId: String,
    val suborg: String,
    val podAddress: String,
    val secrets: List<String>,
    val expiresAt: Instant,
)

interface CredentialBinding {
    fun bind(request: BindRequest)

    fun unbind(workerIdentityId: String)
}
