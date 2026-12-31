package dev.kore.lanes.security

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
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.web.client.RestTemplate
import java.time.Duration

class PlatformTokenAuthorizer(
    private val issuer: String,
    private val jwkSetUri: String,
) : Authorizer {
    private val log = LoggerFactory.getLogger(PlatformTokenAuthorizer::class.java)
    private val decoder: JwtDecoder? = createDecoder(issuer, jwkSetUri)

    init {
        if (issuer.isBlank() || jwkSetUri.isBlank()) {
            log.warn(
                "Lanes platform token validation is not configured. Set both LANES_PLATFORM_ISSUER and " +
                    "LANES_PLATFORM_JWK_SET_URI environment variables. Lanes will refuse each token.",
            )
        }
    }

    private companion object {
        const val AUDIENCE = "lanes"
        const val PRODUCT_CLAIM = "kore_product"
        val CONNECT_LIMIT: Duration = Duration.ofSeconds(2)
        val READ_LIMIT: Duration = Duration.ofSeconds(3)
    }

    override fun authorize(token: String): AuthorizedToken? {
        return try {
            if (issuer.isBlank() || jwkSetUri.isBlank()) {
                log.debug("Token validation failed: issuer or jwkSetUri is empty")
                return null
            }

            if (decoder == null) {
                log.debug("Decoder not initialized")
                return null
            }

            val jwt = decode(token)

            val expiresAt = jwt.expiresAt
            if (expiresAt == null) {
                log.debug("Token expiry check failed: no expiresAt claim")
                return null
            }

            val azp = jwt.getClaimAsString("azp")
            if (azp.isNullOrBlank()) {
                log.debug("Token missing or blank azp claim")
                return null
            }

            val sub = jwt.getClaimAsString("sub")
            if (sub.isNullOrBlank()) {
                log.debug("Token missing or blank sub claim")
                return null
            }

            val scopeString = jwt.getClaimAsString("scope")
            if (scopeString.isNullOrBlank()) {
                log.debug("Token missing or blank scope claim")
                return null
            }

            val scopes = scopeString.split(" ").filter { it.isNotBlank() }.toSet()
            val identity = "$azp/$sub"

            AuthorizedToken(identity, scopes, productClaimOf(jwt))
        } catch (e: JwtException) {
            log.debug("Token validation failed")
            null
        }
    }

    private fun productClaimOf(jwt: Jwt): ProductClaim {
        if (!jwt.claims.containsKey(PRODUCT_CLAIM)) return ProductClaim.Missing
        val value = jwt.claims[PRODUCT_CLAIM]
        return if (value is String) ProductClaim.One(value) else ProductClaim.NotOneString
    }

    private fun decode(token: String): Jwt {
        return try {
            decoder!!.decode(token)
        } catch (e: BadJwtException) {
            log.debug("Token is not valid: bad JWT")
            throw e
        } catch (e: JwtException) {
            log.warn(
                "Could not read the key set of the realm. Check that the service reaches the jwk-set-uri. " +
                    "If this keeps happening, ask the owner of Lanes.",
                e,
            )
            throw e
        }
    }

    private fun createDecoder(
        issuer: String,
        jwkSetUri: String,
    ): JwtDecoder? {
        if (issuer.isBlank() || jwkSetUri.isBlank()) {
            return null
        }

        val audienceValidator = OAuth2TokenValidator<Jwt> { jwt ->
            val valid = AUDIENCE in jwt.audience.orEmpty()
            if (valid) OAuth2TokenValidatorResult.success() else OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token"))
        }

        val restTemplate = RestTemplate(timedRequests())
        val builder = NimbusJwtDecoder.withJwkSetUri(jwkSetUri)
        val decoder = builder.restOperations(restTemplate).build()
        decoder.setJwtValidator(
            DelegatingOAuth2TokenValidator(JwtValidators.createDefaultWithIssuer(issuer), audienceValidator),
        )
        return decoder
    }

    private fun timedRequests() = SimpleClientHttpRequestFactory().apply {
        setConnectTimeout(CONNECT_LIMIT)
        setReadTimeout(READ_LIMIT)
    }
}
