package dev.kore.lanes.security

sealed interface ProductClaim {
    data class One(val product: String) : ProductClaim

    data object Missing : ProductClaim

    data object NotOneString : ProductClaim
}

data class AuthorizedToken(
    val identity: String,
    val scopes: Set<String>,
    val productClaim: ProductClaim = ProductClaim.Missing,
)

fun interface Authorizer {
    fun authorize(token: String): AuthorizedToken?
}
