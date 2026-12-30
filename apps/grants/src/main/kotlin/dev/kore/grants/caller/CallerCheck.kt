package dev.kore.grants.caller

import dev.kore.grants.api.ApiException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidationException

private const val BEARER = "Bearer "
private const val SUBORG_CLAIM = "kore_suborg"
private const val CLIENT_CLAIM = "azp"

enum class CallerKind { WORKLOAD, PERSON }

data class Caller(val id: String, val kind: CallerKind, val suborg: String?)

class CallerCheck(
    private val decoder: JwtDecoder,
    private val personClients: Set<String>,
    private val log: (String, Throwable) -> Unit = { message, cause -> logger.warn(message, cause) },
) {
    fun resolve(authorization: String?): Caller {
        val token = authorization?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER)?.takeIf { it.isNotBlank() }
            ?: throw unauthorized(
                "The call has no bearer token, so Grants cannot tell who the caller is.",
                "Send the header `Authorization: Bearer <token>`, with a token of the realm platform for the audience `grants`.",
            )
        val jwt = decode(token)
        return if (jwt.claims.containsKey(SUBORG_CLAIM)) workload(jwt) else person(jwt)
    }

    private fun decode(token: String): Jwt =
        try {
            decoder.decode(token)
        } catch (invalid: BadJwtException) {
            throw invalidToken()
        } catch (invalid: JwtValidationException) {
            throw invalidToken()
        } catch (unreachable: JwtException) {
            log(
                "Grants could not read the key set of the realm to check a token. " +
                    "Check that Grants reaches grants.caller-tokens.jwk-set-uri.",
                unreachable,
            )
            throw ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Grants could not read the key set of the realm, so it cannot check the token.",
                "Send the call again. If it fails again, ask the owner of Grants to check that Grants reaches `grants.caller-tokens.jwk-set-uri`.",
                retryable = true,
            )
        }

    private fun workload(jwt: Jwt): Caller {
        val client = jwt.text(CLIENT_CLAIM)
            ?: throw missing(CLIENT_CLAIM, "which client is the caller")
        if (client in personClients) {
            throw unauthorized(
                "The token holds `kore_suborg`, but its client `$client` is on `grants.caller-tokens.person-clients`, and the token of a person holds no `kore_suborg`.",
                "Send the token of the person, which holds no `kore_suborg`, or a token of a workload client.",
            )
        }
        val suborg = jwt.text(SUBORG_CLAIM)
            ?: throw missing(SUBORG_CLAIM, "in which suborg the caller acts")
        return Caller(id = client, kind = CallerKind.WORKLOAD, suborg = suborg)
    }

    private fun person(jwt: Jwt): Caller {
        val client = jwt.text(CLIENT_CLAIM)
        if (client == null || client !in personClients) {
            throw unauthorized(
                "The token has no `kore_suborg`, and its client is not on `grants.caller-tokens.person-clients`, so it is neither a workload token nor the token of a person.",
                "Send a workload token that holds `kore_suborg`, or the token of a person whose client is on `grants.caller-tokens.person-clients`.",
            )
        }
        val subject = jwt.text("sub")
            ?: throw unauthorized(
                "The token of the person has no claim `sub`, so Grants cannot tell who the person is.",
                "Send the token of the person, which carries the claim `sub`.",
            )
        return Caller(id = subject, kind = CallerKind.PERSON, suborg = null)
    }

    private fun Jwt.text(claim: String): String? = (claims[claim] as? String)?.takeIf { it.isNotBlank() }

    private fun missing(claim: String, reason: String) =
        unauthorized(
            "The token has no claim `$claim`, so Grants cannot tell $reason.",
            "Send a token whose client carries the claim `$claim`.",
        )

    private fun invalidToken() =
        unauthorized(
            "The token is not valid for Grants: its signature, issuer, audience `grants` or expiry fails.",
            "Send a token of the realm platform for the audience `grants` that has not expired.",
        )

    private fun unauthorized(detail: String, fix: String) = ApiException(HttpStatus.UNAUTHORIZED, detail, fix)

    companion object {
        private val logger = LoggerFactory.getLogger(CallerCheck::class.java)

        fun of(issuer: String, jwkSetUri: String, personClients: Set<String>): CallerCheck =
            CallerCheck(callerTokenDecoder(issuer, jwkSetUri), personClients)
    }
}
