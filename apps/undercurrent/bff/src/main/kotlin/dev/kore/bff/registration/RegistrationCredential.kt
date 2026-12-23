package dev.kore.bff.registration

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.jwk.JWK
import com.nimbusds.jose.jwk.JWKSelector
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.source.JWKSource
import com.nimbusds.jose.proc.JWSVerificationKeySelector
import com.nimbusds.jose.proc.SecurityContext
import com.nimbusds.jwt.proc.DefaultJWTProcessor
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.Instant
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtClaimNames
import org.springframework.security.oauth2.jwt.JwtClaimValidator
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder

internal const val REGISTRATION_AUDIENCE = "undercurrent-registration"
private const val BEARER = "Bearer "
private val KEY_SET_TIMEOUT: Duration = Duration.ofSeconds(5)
private val KEY_SET_COOLDOWN: Duration = Duration.ofSeconds(10)

class CachedKeySet(
    private val fetch: () -> JWKSet,
    private val cooldown: Duration = KEY_SET_COOLDOWN,
    private val clock: () -> Instant = { Instant.now() },
) : JWKSource<SecurityContext> {
    private var cached: JWKSet = JWKSet()
    private var fetchedAt: Instant? = null

    @Synchronized
    override fun get(jwkSelector: JWKSelector, context: SecurityContext?): List<JWK> {
        val held = jwkSelector.select(cached)
        if (held.isNotEmpty()) return held
        val last = fetchedAt
        if (last != null && Duration.between(last, clock()) < cooldown) return emptyList()
        fetchedAt = clock()
        cached = fetch()
        return jwkSelector.select(cached)
    }
}

internal fun registrationValidator(
    issuer: String,
    allowed: Set<String>,
): OAuth2TokenValidator<Jwt> =
    DelegatingOAuth2TokenValidator<Jwt>(
        JwtValidators.createDefaultWithIssuer(issuer),
        JwtClaimValidator<List<String>?>(JwtClaimNames.AUD) {
            it != null && it.contains(REGISTRATION_AUDIENCE)
        },
        JwtClaimValidator<String?>(JwtClaimNames.SUB) { it != null && it in allowed },
    )

internal fun registrationJwtDecoder(
    keys: JWKSource<SecurityContext>,
    issuer: String,
    allowed: Set<String>,
): JwtDecoder {
    val processor =
        DefaultJWTProcessor<SecurityContext>().apply {
            setJWSKeySelector(JWSVerificationKeySelector(JWSAlgorithm.RS256, keys))
        }
    val decoder = NimbusJwtDecoder(processor)
    decoder.setJwtValidator(registrationValidator(issuer, allowed))
    return decoder
}

internal fun keySetFetcher(
    address: URI,
    client: HttpClient = HttpClient.newHttpClient(),
): () -> JWKSet =
    {
        val request = HttpRequest.newBuilder(address).timeout(KEY_SET_TIMEOUT).GET().build()
        val response = client.send(request, HttpResponse.BodyHandlers.ofString())
        check(response.statusCode() == 200) {
            "The key set did not answer 200. " +
                "Set UNDERCURRENT_REGISTRATION_JWKS to the key set address."
        }
        JWKSet.parse(response.body())
    }

class RegistrationCredentialCheck(private val decoder: JwtDecoder?) {
    fun accepts(authorization: String?): Boolean {
        if (decoder == null || authorization == null) return false
        if (!authorization.startsWith(BEARER, ignoreCase = true)) return false
        return runCatching { decoder.decode(authorization.substring(BEARER.length)) }.isSuccess
    }
}

fun registrationCredentialFrom(settings: RegistrationSettings): RegistrationCredentialCheck {
    val issuer = settings.issuer
    val address = settings.keySetUrl?.let { runCatching { URI.create(it) }.getOrNull() }
    val usable =
        !issuer.isNullOrBlank() &&
            settings.allowedSubjects.isNotEmpty() &&
            address != null &&
            address.host != null &&
            address.scheme in setOf("http", "https")
    if (!usable || issuer == null || address == null) return RegistrationCredentialCheck(null)
    val keys = CachedKeySet(keySetFetcher(address))
    val decoder = registrationJwtDecoder(keys, issuer, settings.allowedSubjects)
    return RegistrationCredentialCheck(decoder)
}
