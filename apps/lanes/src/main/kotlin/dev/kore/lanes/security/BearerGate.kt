package dev.kore.lanes.security

import dev.kore.lanes.api.ErrorBody
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component

sealed interface GateVerdict {
    data class Admitted(
        val identity: String,
        val productClaim: ProductClaim = ProductClaim.Missing,
        val heldScopes: Set<String> = emptySet(),
    ) : GateVerdict

    data class Refused(val status: HttpStatus, val error: ErrorBody) : GateVerdict
}

@Component
class BearerGate(private val authorizer: Authorizer) {
    fun check(authorization: String?, requiredScope: String): GateVerdict {
        val token = bearerTokenOf(authorization) ?: return refusedUnauthorized()
        val authorized = authorizer.authorize(token) ?: return refusedUnauthorized()
        if (authorized.identity.isBlank()) return refusedUnauthorized()
        return if (requiredScope in authorized.scopes) {
            GateVerdict.Admitted(authorized.identity, authorized.productClaim)
        } else {
            GateVerdict.Refused(
                HttpStatus.FORBIDDEN,
                ErrorBody(
                    code = "forbidden",
                    message = "The token lacks the scope `$requiredScope`, which this route needs.",
                    next = "Send a token that holds the scope `$requiredScope` in the Authorization header.",
                ),
            )
        }
    }

    fun checkAnyOf(authorization: String?, acceptedScopes: Set<String>): GateVerdict {
        val token = bearerTokenOf(authorization) ?: return refusedUnauthorized()
        val authorized = authorizer.authorize(token) ?: return refusedUnauthorized()
        if (authorized.identity.isBlank()) return refusedUnauthorized()
        val held = authorized.scopes.intersect(acceptedScopes)
        if (held.isNotEmpty()) return GateVerdict.Admitted(authorized.identity, authorized.productClaim, held)
        val names = acceptedScopes.joinToString(" or ") { "`$it`" }
        return GateVerdict.Refused(
            HttpStatus.FORBIDDEN,
            ErrorBody(
                code = "forbidden",
                message = "The token holds none of the scopes $names, which this route needs.",
                next = "Send a token that holds one of the scopes $names in the Authorization header.",
            ),
        )
    }

    private fun bearerTokenOf(authorization: String?): String? {
        if (authorization == null || !authorization.startsWith(SCHEME, ignoreCase = true)) return null
        return authorization.substring(SCHEME.length).trim().takeIf { it.isNotEmpty() }
    }

    private fun refusedUnauthorized(): GateVerdict.Refused =
        GateVerdict.Refused(
            HttpStatus.UNAUTHORIZED,
            ErrorBody(
                code = "unauthorized",
                message = "The call holds no valid token. Lanes accepts a call only when its Authorization header holds a bearer token that Lanes knows.",
                next = "Send the header `Authorization: Bearer <token>` with a token that Lanes accepts.",
            ),
        )

    private companion object {
        const val SCHEME = "Bearer "
    }
}
