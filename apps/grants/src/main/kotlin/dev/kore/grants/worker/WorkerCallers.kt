package dev.kore.grants.worker

import org.slf4j.LoggerFactory
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidationException
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.web.client.RestTemplate
import java.time.Duration

private const val AUDIENCE = "grants"
private const val BEARER = "Bearer "
private val KEY_SET_CONNECT_LIMIT: Duration = Duration.ofSeconds(2)
private val KEY_SET_READ_LIMIT: Duration = Duration.ofSeconds(3)

data class WorkerCaller(override val azp: String, val suborg: String) : WorkerClient

class WorkerCallers(
    private val decoder: JwtDecoder,
    private val log: (String, Throwable) -> Unit = { message, cause -> logger.warn(message, cause) },
) {
    fun resolve(authorization: String?): WorkerCaller {
        val jwt = verify(authorization)
        return WorkerCaller(azp = jwt.required("azp"), suborg = jwt.required("kore_suborg"))
    }

    fun resolveReader(authorization: String?): WorkerReader {
        val jwt = verify(authorization)
        return WorkerReader(azp = jwt.required("azp"))
    }

    private fun verify(authorization: String?): Jwt {
        val token = authorization?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER)?.takeIf { it.isNotBlank() }
            ?: throw refusal("The call has no token. Send the header `Authorization: Bearer <token>`, with a token of the realm platform.")
        return try {
            decoder.decode(token)
        } catch (invalid: BadJwtException) {
            throw invalidToken()
        } catch (invalid: JwtValidationException) {
            throw invalidToken()
        } catch (unreachable: JwtException) {
            log(
                "Grants could not read the key set of the realm to check a token. " +
                    "Check that Grants reaches grants.worker-identity.caller-tokens.jwk-set-uri.",
                unreachable,
            )
            throw WorkerIdentityRefused(
                RefusalCode.KEY_SET_UNREACHABLE,
                "Grants could not read the key set of the realm, so it cannot check the token.",
            )
        }
    }

    private fun Jwt.required(claim: String): String =
        (claims[claim] as? String)?.takeIf { it.isNotBlank() }
            ?: throw refusal("The token has no claim `$claim`, so Grants cannot tell who the caller is. Send a token whose client carries it.")

    private fun refusal(detail: String) = WorkerIdentityRefused(RefusalCode.NO_VALID_TOKEN, detail)

    private fun invalidToken() =
        refusal("The token is not valid for Grants: its signature, issuer, audience `$AUDIENCE` or expiry fails. Send a token of the realm platform for the audience `$AUDIENCE`.")

    companion object {
        private val logger = LoggerFactory.getLogger(WorkerCallers::class.java)

        fun of(issuer: String, jwkSetUri: String): WorkerCallers {
            val fetch = SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(KEY_SET_CONNECT_LIMIT)
                setReadTimeout(KEY_SET_READ_LIMIT)
            }
            val decoder = NimbusJwtDecoder.withJwkSetUri(jwkSetUri).restOperations(RestTemplate(fetch)).build()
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
