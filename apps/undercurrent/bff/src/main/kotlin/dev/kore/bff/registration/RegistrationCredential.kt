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
import java.util.concurrent.TimeUnit
import org.slf4j.LoggerFactory
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtClaimNames
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder

internal const val REGISTRATION_AUDIENCE = "undercurrent-registration"
internal const val REGISTRATION_PATH = "/api/registration/subjects"
internal const val KEY_SET_MAX_BYTES = 64 * 1024
private const val BEARER = "Bearer "
private val KEY_SET_DEADLINE: Duration = Duration.ofSeconds(5)
private val KEY_SET_MAX_AGE: Duration = Duration.ofMinutes(5)
private val KEY_SET_COOLDOWN: Duration = Duration.ofSeconds(10)
private val LOOPBACK_HOSTS = setOf("127.0.0.1", "[::1]", "localhost")
private val keySetLog = LoggerFactory.getLogger("dev.kore.bff.registration.KeySet")
private val settingsLog = LoggerFactory.getLogger("dev.kore.bff.registration.Settings")

class CachedKeySet(
    private val fetch: () -> JWKSet,
    private val maxAge: Duration = KEY_SET_MAX_AGE,
    private val cooldown: Duration = KEY_SET_COOLDOWN,
    private val clock: () -> Instant = { Instant.now() },
) : JWKSource<SecurityContext> {
    private class Snapshot(val keys: JWKSet, val fetchedAt: Instant)

    @Volatile private var snapshot: Snapshot? = null
    private val refreshLock = Any()
    private var lastAttempt: Instant? = null

    override fun get(jwkSelector: JWKSelector, context: SecurityContext?): List<JWK> =
        selectFresh(jwkSelector) ?: synchronized(refreshLock) { refresh(jwkSelector) }

    private fun selectFresh(jwkSelector: JWKSelector): List<JWK>? {
        val held = snapshot ?: return null
        if (Duration.between(held.fetchedAt, clock()) >= maxAge) return null
        return jwkSelector.select(held.keys).takeIf { it.isNotEmpty() }
    }

    private fun refresh(jwkSelector: JWKSelector): List<JWK> {
        selectFresh(jwkSelector)?.let { return it }
        val now = clock()
        val last = lastAttempt
        if (last != null && Duration.between(last, now) < cooldown) return emptyList()
        lastAttempt = now
        val keys =
            try {
                fetch()
            } catch (failure: Exception) {
                keySetLog.warn(
                    "The key set could not be fetched ({}). Set UNDERCURRENT_REGISTRATION_JWKS " +
                        "to a reachable key set address. Every request is refused until then.",
                    failure.javaClass.simpleName,
                )
                snapshot = null
                return emptyList()
            }
        snapshot = Snapshot(keys, clock())
        return jwkSelector.select(keys)
    }
}

internal fun registrationValidator(
    issuer: String,
    allowed: Set<String>,
): OAuth2TokenValidator<Jwt> =
    OAuth2TokenValidator<Jwt> { token ->
        val timing = JwtValidators.createDefaultWithIssuer(issuer).validate(token)
        val subject = token.subject
        when {
            timing.hasErrors() -> timing
            token.expiresAt == null -> refusal("The token names no exp claim, so it is refused.")
            !token.getClaimAsStringList(JwtClaimNames.AUD).orEmpty()
                .contains(REGISTRATION_AUDIENCE) ->
                refusal("The token does not name the audience undercurrent-registration.")
            subject == null || subject !in allowed ->
                refusal("The token's subject is not on the allowed subjects setting.")
            else -> OAuth2TokenValidatorResult.success()
        }
    }

private fun refusal(description: String): OAuth2TokenValidatorResult =
    OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token", description, null))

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

internal fun keySetAddressUsable(address: URI): Boolean {
    val host = address.host
    return when (address.scheme) {
        "https" -> host != null
        "http" -> host != null && host in LOOPBACK_HOSTS
        else -> false
    }
}

internal fun keySetFetcher(
    address: URI,
    client: HttpClient = HttpClient.newHttpClient(),
): () -> JWKSet =
    {
        val request = HttpRequest.newBuilder(address).timeout(KEY_SET_DEADLINE).GET().build()
        val body: ByteArray =
            client
                .sendAsync(request, HttpResponse.BodyHandlers.ofInputStream())
                .thenApply { response ->
                    check(response.statusCode() == 200) {
                        "The key set answered ${response.statusCode()}, not 200."
                    }
                    response.body().use { it.readNBytes(KEY_SET_MAX_BYTES + 1) }
                }
                .orTimeout(KEY_SET_DEADLINE.toMillis(), TimeUnit.MILLISECONDS)
                .get()
        check(body.size <= KEY_SET_MAX_BYTES) {
            "The key set is larger than $KEY_SET_MAX_BYTES bytes."
        }
        JWKSet.parse(String(body, Charsets.UTF_8))
    }

class RegistrationCredentialCheck(private val decoder: JwtDecoder?) {
    fun accepts(authorization: String?): Boolean {
        if (decoder == null || authorization == null) return false
        if (!authorization.startsWith(BEARER, ignoreCase = true)) return false
        return try {
            decoder.decode(authorization.substring(BEARER.length))
            true
        } catch (_: JwtException) {
            false
        }
    }
}

fun registrationCredentialFrom(settings: RegistrationSettings): RegistrationCredentialCheck {
    val issuer = settings.issuer?.takeIf { it.isNotBlank() }
    val address = settings.keySetUrl?.let { runCatching { URI.create(it) }.getOrNull() }
    val problem =
        when {
            issuer == null ->
                "Set UNDERCURRENT_REGISTRATION_ISSUER to the cluster issuer. " +
                    "Every request is refused until then."

            settings.allowedSubjects.isEmpty() ->
                "Set UNDERCURRENT_REGISTRATION_SUBJECTS to the allowed subjects. " +
                    "Every request is refused until then."

            address == null || !keySetAddressUsable(address) ->
                "Set UNDERCURRENT_REGISTRATION_JWKS to an https address, or to an http address " +
                    "on a loopback host. Every request is refused until then."

            else -> null
        }
    if (problem != null || issuer == null || address == null) {
        settingsLog.warn(problem)
        return RegistrationCredentialCheck(null)
    }
    val keys = CachedKeySet(keySetFetcher(address))
    return RegistrationCredentialCheck(
        registrationJwtDecoder(keys, issuer, settings.allowedSubjects)
    )
}
