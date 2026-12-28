package dev.kore.grants.worker

import dev.kore.grants.caller.callerTokenValidator
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTimeoutPreemptively
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.ThrowingSupplier
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidationException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.concurrent.atomic.AtomicReference

private const val REALM_ISSUER = "https://keycloak.example/realms/platform"

class WorkerCallersTest {
    private val now: Instant = Instant.now()

    private fun token(
        value: String = "token-agent-7",
        issuer: String = REALM_ISSUER,
        audience: List<String> = listOf("grants"),
        expiresAt: Instant? = now.plusSeconds(300),
        claims: Map<String, String> = mapOf("azp" to "agent-7", "kore_suborg" to "acme"),
    ): Jwt {
        val builder = Jwt.withTokenValue(value)
            .header("alg", "RS256")
            .subject(value)
            .issuer(issuer)
            .audience(audience)
            .issuedAt(now.minusSeconds(600))
        expiresAt?.let { builder.expiresAt(it) }
        claims.forEach { (name, claim) -> builder.claim(name, claim) }
        return builder.build()
    }

    private fun callersKnowing(vararg tokens: Jwt): WorkerCallers {
        val byValue = tokens.associateBy { it.tokenValue }
        return WorkerCallers(JwtDecoder { value -> byValue[value] ?: throw BadJwtException("The token is not known.") })
    }

    @Test
    fun `a key set that does not answer ends as 503 within twenty seconds`() {
        ServerSocket(0, 1, InetAddress.getLoopbackAddress()).use { server ->
            val held = AtomicReference<Socket?>()
            Thread { held.set(server.accept()) }.apply { isDaemon = true; start() }
            try {
                val callers = WorkerCallers.of(REALM_ISSUER, "http://127.0.0.1:${server.localPort}/keys")
                val refusal = assertTimeoutPreemptively(Duration.ofSeconds(20), ThrowingSupplier {
                    assertThrows(WorkerIdentityRefused::class.java) { callers.resolve("Bearer ${unsignedToken()}") }
                })
                assertEquals(RefusalCode.KEY_SET_UNREACHABLE, refusal.code)
            } finally {
                held.get()?.close()
            }
        }
    }

    private fun unsignedToken(): String {
        val encoder = Base64.getUrlEncoder().withoutPadding()
        val header = encoder.encodeToString("""{"alg":"RS256"}""".toByteArray())
        val payload = encoder.encodeToString("""{"iss":"$REALM_ISSUER","aud":"grants"}""".toByteArray())
        return "$header.$payload.c2lnbmF0dXJl"
    }

    @Test
    fun `the validator accepts a token of the realm for the audience grants that has not expired`() {
        assertFalse(callerTokenValidator(REALM_ISSUER).validate(token()).hasErrors())
    }

    @Test
    fun `the validator refuses a token whose audience is another service`() {
        assertTrue(callerTokenValidator(REALM_ISSUER).validate(token(audience = listOf("agent-runtime"))).hasErrors())
    }

    @Test
    fun `the validator refuses a token of another issuer`() {
        assertTrue(
            callerTokenValidator(REALM_ISSUER).validate(token(issuer = "https://elsewhere.example/realms/other")).hasErrors(),
        )
    }

    @Test
    fun `the validator refuses a token that has no expiry`() {
        assertTrue(callerTokenValidator(REALM_ISSUER).validate(token(expiresAt = null)).hasErrors())
    }

    @Test
    fun `the validator refuses an expired token`() {
        assertTrue(callerTokenValidator(REALM_ISSUER).validate(token(expiresAt = now.minusSeconds(300))).hasErrors())
    }

    @Test
    fun `a call with no bearer token is refused with 401 that names the header`() {
        val missing = assertThrows(WorkerIdentityRefused::class.java) { callersKnowing().resolve(null) }
        val wrongScheme = assertThrows(WorkerIdentityRefused::class.java) {
            callersKnowing(token()).resolve("Basic token-agent-7")
        }

        assertEquals(RefusalCode.NO_VALID_TOKEN, missing.code)
        assertEquals(401, missing.code.status)
        assertTrue(missing.message.orEmpty().contains("Authorization"), missing.message)
        assertEquals(RefusalCode.NO_VALID_TOKEN, wrongScheme.code)
    }

    @Test
    fun `a call with a token that the decoder refuses is refused with 401`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            callersKnowing(token()).resolve("Bearer token-unknown")
        }

        assertEquals(RefusalCode.NO_VALID_TOKEN, refusal.code)
    }

    @Test
    fun `a token with no kore_suborg claim is refused with 401 that names the claim`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            callersKnowing(token(claims = mapOf("azp" to "agent-7"))).resolve("Bearer token-agent-7")
        }

        assertEquals(RefusalCode.NO_VALID_TOKEN, refusal.code)
        assertTrue(refusal.message.orEmpty().contains("kore_suborg"), refusal.message)
    }

    @Test
    fun `a token with no azp claim is refused with 401 that names the claim`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            callersKnowing(token(claims = mapOf("kore_suborg" to "acme"))).resolve("Bearer token-agent-7")
        }

        assertEquals(RefusalCode.NO_VALID_TOKEN, refusal.code)
        assertTrue(refusal.message.orEmpty().contains("azp"), refusal.message)
    }

    @Test
    fun `a key set that cannot be reached gets 503 that can be retried, and the cause is logged`() {
        val cause = JwtException("The key set could not be read.")
        val logged = mutableListOf<Throwable>()
        val callers = WorkerCallers(JwtDecoder { _ -> throw cause }, log = { _, failure -> logged += failure })

        val refusal = assertThrows(WorkerIdentityRefused::class.java) { callers.resolve("Bearer token-agent-7") }

        assertEquals(RefusalCode.KEY_SET_UNREACHABLE, refusal.code)
        assertEquals(503, refusal.code.status)
        assertTrue(refusal.code.retryable)
        assertEquals(listOf<Throwable>(cause), logged)
    }

    @Test
    fun `a token that is refused as bad gets 401 that cannot be retried, and nothing is logged`() {
        val logged = mutableListOf<Throwable>()
        val callers = WorkerCallers(JwtDecoder { _ -> throw BadJwtException("The token is expired.") }, log = { _, failure -> logged += failure })

        val refusal = assertThrows(WorkerIdentityRefused::class.java) { callers.resolve("Bearer token-agent-7") }

        assertEquals(RefusalCode.NO_VALID_TOKEN, refusal.code)
        assertFalse(refusal.code.retryable)
        assertTrue(logged.isEmpty())
    }

    @Test
    fun `a token that fails its validation, such as an expired one, gets 401 that cannot be retried`() {
        val logged = mutableListOf<Throwable>()
        val expired = JwtValidationException("The token is expired.", listOf(OAuth2Error("invalid_token")))
        val callers = WorkerCallers(JwtDecoder { _ -> throw expired }, log = { _, failure -> logged += failure })

        val refusal = assertThrows(WorkerIdentityRefused::class.java) { callers.resolve("Bearer token-agent-7") }

        assertEquals(RefusalCode.NO_VALID_TOKEN, refusal.code)
        assertFalse(refusal.code.retryable)
        assertTrue(logged.isEmpty())
    }

    @Test
    fun `the caller of a valid token is its azp in its kore_suborg`() {
        val caller = callersKnowing(token()).resolve("Bearer token-agent-7")

        assertEquals(WorkerCaller(azp = "agent-7", suborg = "acme"), caller)
    }

    @Test
    fun `a reader is the azp of a valid token, and needs no kore_suborg claim`() {
        val reader = callersKnowing(token(claims = mapOf("azp" to "sandbox-reader"))).resolveReader("Bearer token-agent-7")

        assertEquals(WorkerReader(azp = "sandbox-reader"), reader)
    }

    @Test
    fun `a reader with no azp claim is refused with 401 that names the claim`() {
        val refusal = assertThrows(WorkerIdentityRefused::class.java) {
            callersKnowing(token(claims = emptyMap())).resolveReader("Bearer token-agent-7")
        }

        assertEquals(RefusalCode.NO_VALID_TOKEN, refusal.code)
        assertTrue(refusal.message.orEmpty().contains("azp"), refusal.message)
    }
}
