package dev.kore.grants.service

import dev.kore.grants.lifecycle.Channel
import java.time.Instant

enum class RequestState {
    WAITING,
    PENDING,
    GRANTED,
    REFUSED,
    REMOVED,
    EXPIRED,
}

enum class Decision { APPROVE, REFUSE }

data class GrantRequest(
    val id: String,
    val caller: String,
    val provider: String,
    val component: String,
    val scopes: Set<String>,
    val state: RequestState,
    val createdAt: Instant,
    val expiresAt: Instant,
    val version: Int,
    val sentChannels: Set<Channel> = emptySet(),
)

data class Grant(
    val id: String,
    val caller: String,
    val provider: String,
    val component: String,
    val scopes: Set<String>,
    val grantedAt: Instant,
    val decidedBy: String? = null,
    val reason: String? = null,
    val revokedAt: Instant? = null,
    val revokeReason: String? = null,
)
