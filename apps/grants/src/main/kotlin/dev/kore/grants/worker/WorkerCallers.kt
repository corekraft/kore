package dev.kore.grants.worker

import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder

private const val AUDIENCE = "grants"
private const val BEARER = "Bearer "

data class WorkerCaller(val azp: String, val suborg: String)

class WorkerCallers(private val decoder: JwtDecoder) {
    fun resolve(authorization: String?): WorkerCaller {
        val token = authorization?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER)?.takeIf { it.isNotBlank() }
            ?: throw refusal("The call has no token. Send the header `Authorization: Bearer <token>`, with a token of the realm platform.")
        val jwt = try {
            decoder.decode(token)
        } catch (invalid: JwtException) {
            throw refusal(
                "The token is not valid for Grants: its signature, issuer, audience `$AUDIENCE` or expiry fails. " +
                    "If the token is valid, check that Grants reaches the key set at `grants.worker-identity.caller-tokens.jwk-set-uri`.",
            )
        }
        return WorkerCaller(azp = jwt.required("azp"), suborg = jwt.required("kore_suborg"))
    }

    private fun Jwt.required(claim: String): String =
        (claims[claim] as? String)?.takeIf { it.isNotBlank() }
            ?: throw refusal("The token has no claim `$claim`, so Grants cannot tell who the caller is. Send a token whose client carries it.")

    private fun refusal(detail: String) = WorkerIdentityRefused(RefusalCode.NO_VALID_TOKEN, detail)

    companion object {
        fun of(issuer: String, jwkSetUri: String): WorkerCallers {
            val decoder = NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build()
            decoder.setJwtValidator(workerTokenValidator(issuer))
            return WorkerCallers(decoder)
        }
    }
}

fun workerTokenValidator(issuer: String): OAuth2TokenValidator<Jwt> {
    val audience = OAuth2TokenValidator<Jwt> { jwt ->
        if (AUDIENCE in jwt.audience.orEmpty()) {
            OAuth2TokenValidatorResult.success()
        } else {
            OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token"))
        }
    }
    val expiry = OAuth2TokenValidator<Jwt> { jwt ->
        if (jwt.expiresAt != null) {
            OAuth2TokenValidatorResult.success()
        } else {
            OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token"))
        }
    }
    return DelegatingOAuth2TokenValidator(JwtValidators.createDefaultWithIssuer(issuer), audience, expiry)
}
