package dev.kore.bff.registration

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.jwk.JWK
import com.nimbusds.jose.jwk.JWKSelector
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.source.JWKSource
import com.nimbusds.jose.proc.JWSVerificationKeySelector
import com.nimbusds.jose.proc.SecurityContext
import com.nimbusds.jwt.proc.DefaultJWTProcessor
import java.io.InputStream
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.text.ParseException
import java.time.Duration
import java.time.Instant
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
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
internal const val KEY_SET_MAX_BYTES = 64 * 1024
private const val BEARER = "Bearer "
private const val OK_STATUS = 200
private val KEY_SET_DEADLINE: Duration = Duration.ofSeconds(5)
private val KEY_SET_MAX_AGE: Duration = Duration.ofMinutes(5)
private val KEY_SET_COOLDOWN: Duration = Duration.ofSeconds(10)
private val LOOPBACK_HOSTS = setOf("127.0.0.1", "[::1]", "localhost")
private val keySetLog = LoggerFactory.getLogger("dev.kore.bff.registration.KeySet")
internal val KEY_SET_CLIENT: HttpClient by lazy { HttpClient.newHttpClient() }
private val KEY_SET_READER: Executor by lazy { Executors.newVirtualThreadPerTaskExecutor() }
private val refusalLog = LoggerFactory.getLogger("dev.kore.bff.registration.Refusal")

class CachedKeySet(
    private val fetch: () -> JWKSet,
    private val maxAge: Duration = KEY_SET_MAX_AGE,
    private val cooldown: Duration = KEY_SET_COOLDOWN,
    private val clock: () -> Instant = { Instant.now() },
) : JWKSource<SecurityContext> {
    private class Snapshot(
        val keys: JWKSet,
        val fetchedAt: Instant,
    )

    @Volatile private var snapshot: Snapshot? = null
    private val refreshLock = Any()
    private var lastAttempt: Instant? = null

    override fun get(
        jwkSelector: JWKSelector,
        context: SecurityContext?,
    ): List<JWK> = selectFresh(jwkSelector) ?: synchronized(refreshLock) { refresh(jwkSelector) }

    private fun selectFresh(jwkSelector: JWKSelector): List<JWK>? {
        val held = snapshot?.takeIf { isFresh(it) } ?: return null
        return jwkSelector.select(held.keys).takeIf { it.isNotEmpty() }
    }

    private fun isFresh(held: Snapshot): Boolean =
        Duration.between(held.fetchedAt, clock()) < maxAge

    private fun refresh(jwkSelector: JWKSelector): List<JWK> =
        selectFresh(jwkSelector) ?: if (cooling()) emptyList() else fetchAndSelect(jwkSelector)

    private fun cooling(): Boolean {
        val last = lastAttempt ?: return false
        return Duration.between(last, clock()) < cooldown
    }

    private fun fetchAndSelect(jwkSelector: JWKSelector): List<JWK> {
        lastAttempt = clock()
        val keys = fetchKeys() ?: return emptyList()
        snapshot = Snapshot(keys, clock())
        return jwkSelector.select(keys)
    }

    private fun fetchKeys(): JWKSet? =
        try {
            fetch()
        } catch (interrupted: InterruptedException) {
            Thread.currentThread().interrupt()
            throw interrupted
        } catch (failure: ExecutionException) {
            unreachable(failure.cause ?: failure)
        } catch (failure: IllegalStateException) {
            unreachable(failure)
        } catch (failure: ParseException) {
            unreachable(failure)
        } catch (timeout: TimeoutException) {
            unreachable(timeout)
        }

    private fun unreachable(cause: Throwable): JWKSet? {
        keySetLog.warn(
            "The key set could not be fetched: {}: {}. Check UNDERCURRENT_REGISTRATION_JWKS " +
                "and the key set it names. Every request is refused until then.",
            cause.javaClass.simpleName,
            cause.message,
        )
        snapshot = null
        return null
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
            timing.hasErrors() -> {
                timing
            }

            token.expiresAt == null -> {
                refusal("The token names no exp claim, so it is refused.")
            }

            token.getClaimAsStringList(JwtClaimNames.AUD) != listOf(REGISTRATION_AUDIENCE) -> {
                refusal("The token must name only the audience undercurrent-registration.")
            }

            subject == null || subject !in allowed -> {
                refusal("The token's subject is not on the allowed subjects setting.")
            }

            else -> {
                OAuth2TokenValidatorResult.success()
            }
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

internal data class KeySetAnswer(
    val status: Int,
    val body: InputStream,
)

internal fun keySetFetcher(
    address: URI,
    deadline: Duration = KEY_SET_DEADLINE,
    bearer: () -> String? = { null },
    send: (HttpRequest) -> CompletableFuture<KeySetAnswer> = {
        sendKeySetRequest(KEY_SET_CLIENT, it)
    },
): () -> JWKSet = {
    val started = System.nanoTime()
    val request = keySetRequest(address, deadline, bearer())
    val answer = send(request).get(deadline.toMillis(), TimeUnit.MILLISECONDS)
    answer.body.use { body ->
        check(answer.status == OK_STATUS) {
            "The key set answered ${answer.status}, not $OK_STATUS."
        }
        val left = deadline.minusNanos(System.nanoTime() - started)
        val bytes = readWithin(body, left)
        check(bytes.size <= KEY_SET_MAX_BYTES) {
            "The key set is larger than $KEY_SET_MAX_BYTES bytes."
        }
        JWKSet.parse(String(bytes, Charsets.UTF_8))
    }
}

private fun readWithin(
    body: InputStream,
    limit: Duration,
): ByteArray {
    val reading =
        CompletableFuture.supplyAsync({ body.readNBytes(KEY_SET_MAX_BYTES + 1) }, KEY_SET_READER)
    return try {
        reading.get(limit.toMillis().coerceAtLeast(1), TimeUnit.MILLISECONDS)
    } catch (timeout: TimeoutException) {
        body.close()
        throw timeout
    }
}

private fun keySetRequest(
    address: URI,
    deadline: Duration,
    token: String?,
): HttpRequest =
    HttpRequest.newBuilder(address)
        .timeout(deadline)
        .GET()
        .apply { if (token != null) header("Authorization", "Bearer $token") }
        .build()

internal fun sendKeySetRequest(
    client: HttpClient,
    request: HttpRequest,
): CompletableFuture<KeySetAnswer> =
    client.sendAsync(request, HttpResponse.BodyHandlers.ofInputStream()).thenApply {
        KeySetAnswer(it.statusCode(), it.body())
    }

class RegistrationCredentialCheck(
    private val decoder: JwtDecoder?,
    private val senders: RegistrationSenders = RegistrationSenders.parse(""),
) {
    fun accepts(authorization: String?): Boolean = subjectOf(authorization) != null

    fun senderOf(authorization: String?): RegistrationSender? =
        subjectOf(authorization)?.let(senders::senderOf)

    private fun subjectOf(authorization: String?): String? {
        val checked = decoder ?: return refuseUnconfigured()
        return bearerToken(authorization)?.let { decodes(checked, it) }
    }

    private fun refuseUnconfigured(): String? {
        refusalLog.warn(
            "Every registration request is refused until the settings are complete. " +
                "Set UNDERCURRENT_REGISTRATION_ISSUER, UNDERCURRENT_REGISTRATION_JWKS and " +
                "UNDERCURRENT_REGISTRATION_SUBJECTS."
        )
        return null
    }

    private fun bearerToken(authorization: String?): String? =
        authorization?.takeIf { it.startsWith(BEARER, ignoreCase = true) }?.substring(BEARER.length)

    private fun decodes(
        jwt: JwtDecoder,
        token: String,
    ): String? =
        try {
            jwt.decode(token).subject
        } catch (refused: JwtException) {
            val reason = refused.message.orEmpty().takeUnless { leaksSegment(it, token) }.orEmpty()
            refusalLog.info(
                "A registration token was refused: {}. {} Send the token with audience " +
                    "undercurrent-registration, with an expiry, from a subject that is on " +
                    "UNDERCURRENT_REGISTRATION_SUBJECTS.",
                refused.javaClass.simpleName,
                reason,
            )
            null
        }

    private fun leaksSegment(
        message: String,
        token: String,
    ): Boolean = token.split(".").any { it.isNotEmpty() && message.contains(it) }
}
