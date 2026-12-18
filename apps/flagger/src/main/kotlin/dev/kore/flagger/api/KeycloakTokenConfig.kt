package dev.kore.flagger.api

import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder

@Configuration
@ConditionalOnProperty(prefix = "flag-service.keycloak-tokens", name = ["enabled"], havingValue = "true")
class KeycloakTokenConfig {
    @Bean
    fun keycloakJwtDecoder(
        @Value("\${flag-service.keycloak-tokens.issuer:}") issuer: String,
        @Value("\${flag-service.keycloak-tokens.jwk-set-uri:}") jwkSetUri: String,
    ): JwtDecoder {
        check(issuer.isNotBlank()) {
            "flag-service.keycloak-tokens.enabled is true, but flag-service.keycloak-tokens.issuer is empty. Set it to the realm URL of the Keycloak issuer."
        }
        check(jwkSetUri.isNotBlank()) {
            "flag-service.keycloak-tokens.enabled is true, but flag-service.keycloak-tokens.jwk-set-uri is empty. Set it to the key set URL of the Keycloak realm."
        }
        return NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build().apply {
            setJwtValidator(JwtValidators.createDefaultWithIssuer(issuer))
        }
    }
}
