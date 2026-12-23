package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder

private const val AUDIENCE = "agent-runtime"
private const val BEARER = "Bearer "
private const val NO_TOKEN = "The call has no token. Send the header Authorization: Bearer <token>, " +
    "with a token of the realm platform for the audience $AUDIENCE."
private const val NOT_VALID = "The token is not valid for agent-runtime: its signature, issuer, audience " +
    "or expiry fails. Ask the realm platform for a new token for the audience $AUDIENCE."
private const val NO_KEY_SET = "The service could not read the key set of the realm, so it cannot check the token. " +
    "Send the call again. If it fails again, ask the owner of agent-runtime."

class PlatformTokenCallers(private val decoder: JwtDecoder) : CallerResolver {
    private val log = LoggerFactory.getLogger(PlatformTokenCallers::class.java)
    private val audit = LoggerFactory.getLogger("dev.kore.agentruntime.audit")

    override fun resolve(request: HttpServletRequest): Caller {
        val token = request.getHeader("Authorization")?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER)
        if (token.isNullOrBlank()) throw CallerUnknown(NO_TOKEN)
        val jwt = decode(token)
        val caller = Caller(jwt.required("azp"), jwt.required("kore_suborg"), emptySet())
        audit.info(
            "caller={} suborg={} session={} call={} {}",
            caller.id,
            caller.suborg,
            jwt.claims["kore_session"] ?: "none",
            request.method,
            request.requestURI,
        )
        return caller
    }

    private fun decode(token: String): Jwt = try {
        decoder.decode(token)
    } catch (refused: BadJwtException) {
        throw CallerUnknown(NOT_VALID)
    } catch (unreadable: JwtException) {
        log.warn(
            "Could not read the key set of the realm. Check that the service reaches " +
                "agent-runtime.caller-tokens.jwk-set-uri.",
            unreadable,
        )
        throw CallerUnknown(NO_KEY_SET, retry = true)
    }

    private fun Jwt.required(claim: String): String =
        (claims[claim] as? String)?.takeIf { it.isNotBlank() } ?: throw CallerUnknown(
            "The token has no claim $claim. " +
                "Ask identity-lead to add the claim to the client of this caller in the realm platform.",
        )

    companion object {
        fun of(issuer: String, jwkSetUri: String): PlatformTokenCallers {
            val audienceAndExpiry = OAuth2TokenValidator<Jwt> { jwt ->
                if (AUDIENCE in jwt.audience.orEmpty() && jwt.expiresAt != null) {
                    OAuth2TokenValidatorResult.success()
                } else {
                    OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token"))
                }
            }
            val decoder = NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build()
            decoder.setJwtValidator(
                DelegatingOAuth2TokenValidator(JwtValidators.createDefaultWithIssuer(issuer), audienceAndExpiry),
            )
            return PlatformTokenCallers(decoder)
        }
    }
}
