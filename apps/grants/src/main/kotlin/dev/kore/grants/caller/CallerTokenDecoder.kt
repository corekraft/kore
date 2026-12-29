package dev.kore.grants.caller

import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.web.client.RestTemplate
import java.time.Duration

const val CALLER_AUDIENCE = "grants"

private val KEY_SET_CONNECT_LIMIT: Duration = Duration.ofSeconds(2)
private val KEY_SET_READ_LIMIT: Duration = Duration.ofSeconds(3)

fun callerTokenDecoder(issuer: String, jwkSetUri: String): JwtDecoder {
    val fetch = SimpleClientHttpRequestFactory().apply {
        setConnectTimeout(KEY_SET_CONNECT_LIMIT)
        setReadTimeout(KEY_SET_READ_LIMIT)
    }
    val decoder = NimbusJwtDecoder.withJwkSetUri(jwkSetUri).restOperations(RestTemplate(fetch)).build()
    decoder.setJwtValidator(callerTokenValidator(issuer))
    return decoder
}

fun callerTokenValidator(issuer: String): OAuth2TokenValidator<Jwt> {
    val audience = OAuth2TokenValidator<Jwt> { jwt ->
        if (CALLER_AUDIENCE in jwt.audience.orEmpty()) {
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
