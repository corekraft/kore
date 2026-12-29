package dev.kore.lanes.security

data class AuthorizedToken(
    val identity: String,
    val scopes: Set<String>,
    val product: String? = null,
)

fun interface Authorizer {
    fun authorize(token: String): AuthorizedToken?
}
