package dev.kore.lanes.security

import dev.kore.lanes.api.ErrorBody
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component

sealed interface GateVerdict {
    data class Admitted(val identity: String) : GateVerdict

    data class Refused(val status: HttpStatus, val error: ErrorBody) : GateVerdict
}

@Component
class BearerGate(private val authorizer: Authorizer) {
    fun check(authorization: String?, requiredScope: String): GateVerdict {
        val authorized = authorizedOf(authorization) ?: return refusedUnauthorized()
        return if (requiredScope in authorized.scopes) {
            GateVerdict.Admitted(authorized.identity)
        } else {
            refusedScope(requiredScope)
        }
    }

    fun checkLane(authorization: String?, requiredScope: String, lane: String): GateVerdict {
        val authorized = authorizedOf(authorization) ?: return refusedUnauthorized()
        if (requiredScope !in authorized.scopes) return refusedScope(requiredScope)
        val product = authorized.product ?: return refusedWithoutProduct()
        if (product != lane) return refusedOtherProduct(lane)
        return GateVerdict.Admitted(authorized.identity)
    }

    private fun authorizedOf(authorization: String?): AuthorizedToken? {
        val token = bearerTokenOf(authorization) ?: return null
        val authorized = authorizer.authorize(token) ?: return null
        return authorized.takeIf { it.identity.isNotBlank() }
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

    private fun refusedScope(requiredScope: String): GateVerdict.Refused =
        GateVerdict.Refused(
            HttpStatus.FORBIDDEN,
            ErrorBody(
                code = "forbidden",
                message = "The token lacks the scope `$requiredScope`, which this route needs.",
                next = "Send a token that holds the scope `$requiredScope` in the Authorization header.",
            ),
        )

    private fun refusedWithoutProduct(): GateVerdict.Refused =
        GateVerdict.Refused(
            HttpStatus.FORBIDDEN,
            ErrorBody(
                code = "forbidden",
                message = "The token holds no `kore_product` claim that names one product. A token reads and writes only the lane of its own product.",
                next = "Send a token of a client that sets the claim `kore_product` to the product slug of its lane.",
            ),
        )

    private fun refusedOtherProduct(lane: String): GateVerdict.Refused =
        GateVerdict.Refused(
            HttpStatus.FORBIDDEN,
            ErrorBody(
                code = "forbidden",
                message = "The token names another product, so it cannot reach the lane `$lane`. A token reads and writes only the lane of its own product.",
                next = "Send a token whose claim `kore_product` is `$lane`, or call the lane of the product that the token names.",
            ),
        )

    private companion object {
        const val SCHEME = "Bearer "
    }
}
