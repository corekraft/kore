package dev.kore.bff.cockpit

import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtClaimNames
import org.springframework.security.oauth2.jwt.JwtClaimValidator
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder

const val FACTORY_JOB_WORKFLOW_REF =
    "corekraft/kore/.github/workflows/cockpit-factory-post.yml@refs/heads/main"

private const val BEARER = "Bearer "
private const val JOB_WORKFLOW_REF_CLAIM = "job_workflow_ref"
private const val REPOSITORY_CLAIM = "repository"

class FactoryCredential(private val decoder: JwtDecoder) {
    fun accepts(authorization: String?): Boolean =
        authorization != null &&
            authorization.startsWith(BEARER, ignoreCase = true) &&
            runCatching { decoder.decode(authorization.substring(BEARER.length)) }.isSuccess
}

internal fun factoryValidator(): OAuth2TokenValidator<Jwt> =
    DelegatingOAuth2TokenValidator<Jwt>(
        JwtValidators.createDefaultWithIssuer(PUBLISHER_ISSUER),
        JwtClaimValidator<List<String>>(JwtClaimNames.AUD) { it.contains(PUBLISHER_AUDIENCE) },
        JwtClaimValidator<String>(REPOSITORY_CLAIM) { it == PUBLISHER_REPOSITORY },
        JwtClaimValidator<String>(JOB_WORKFLOW_REF_CLAIM) { it == FACTORY_JOB_WORKFLOW_REF },
    )

internal fun factoryJwtDecoder(jwkSetUri: String = PUBLISHER_JWKS): JwtDecoder =
    NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build().apply { setJwtValidator(factoryValidator()) }
