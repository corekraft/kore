package dev.kore.lanes.security

data class AuthorizedToken(
    val identity: String,
    val scopes: Set<String>,
)

fun interface Authorizer {
    fun authorize(token: String): AuthorizedToken?
}
