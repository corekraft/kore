package dev.kore.lanes.claims

data class MakeClaimRequest(
    val leaf: Int,
    val sandbox: String,
    val role: String,
)
