package dev.kore.grants.service

import java.time.Instant

enum class RequestState {
    WAITING,
    PENDING,
    GRANTED,
    REFUSED,
    REMOVED,
}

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
)

data class Grant(
    val id: String,
    val caller: String,
    val provider: String,
    val component: String,
    val scopes: Set<String>,
)
