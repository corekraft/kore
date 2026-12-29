package dev.kore.grants.caller

import dev.kore.grants.api.ApiException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import java.time.Instant

private val NOW: Instant = Instant.parse("2026-12-28T10:00:00Z")
private const val PERSON_CLIENT = "kore-terminal"

class CallerCheckTest {
    private fun token(
        value: String,
        azp: String? = null,
        sub: String = value,
        suborg: String? = null,
    ): Jwt {
        val builder = Jwt.withTokenValue(value)
            .header("alg", "RS256")
            .subject(sub)
            .issuedAt(NOW.minusSeconds(10))
            .expiresAt(NOW.plusSeconds(300))
        azp?.let { builder.claim("azp", it) }
        suborg?.let { builder.claim("kore_suborg", it) }
        return builder.build()
    }

    private fun checkKnowing(
        vararg tokens: Jwt,
        log: (String, Throwable) -> Unit = { _, _ -> },
    ): CallerCheck {
        val byValue = tokens.associateBy { it.tokenValue }
        val decoder = JwtDecoder { value -> byValue[value] ?: throw BadJwtException("The token is not known.") }
        return CallerCheck(decoder, personClients = setOf(PERSON_CLIENT), log = log)
    }

    private fun refusalOf(check: CallerCheck, authorization: String?): ApiException =
        assertThrows(ApiException::class.java) { check.resolve(authorization) }

    @Test
    fun `a workload token with an azp and a kore_suborg is admitted as its client, in its suborg`() {
        val check = checkKnowing(token("token-agent-7", azp = "agent-7", suborg = "acme"))

        assertEquals(Caller(id = "agent-7", kind = CallerKind.WORKLOAD, suborg = "acme"), check.resolve("Bearer token-agent-7"))
    }

    @Test
    fun `a person token of a person client, with no kore_suborg, is admitted by its subject`() {
        val check = checkKnowing(token("token-person", azp = PERSON_CLIENT, sub = "person-42"))

        assertEquals(Caller(id = "person-42", kind = CallerKind.PERSON, suborg = null), check.resolve("Bearer token-person"))
    }

    @Test
    fun `a call with no bearer token is refused with 401 that names the header`() {
        val check = checkKnowing(token("token-agent-7", azp = "agent-7", suborg = "acme"))

        val missing = refusalOf(check, null)
        val wrongScheme = refusalOf(check, "Basic token-agent-7")
        val empty = refusalOf(check, "Bearer ")

        assertEquals(HttpStatus.UNAUTHORIZED, missing.status)
        assertTrue(missing.fix.contains("Authorization"), missing.fix)
        assertEquals(HttpStatus.UNAUTHORIZED, wrongScheme.status)
        assertEquals(HttpStatus.UNAUTHORIZED, empty.status)
    }

    @Test
    fun `a token that the decoder refuses is refused with 401 that names the rules it checks`() {
        val check = checkKnowing(token("token-agent-7", azp = "agent-7", suborg = "acme"))

        val refusal = refusalOf(check, "Bearer token-unknown")

        assertEquals(HttpStatus.UNAUTHORIZED, refusal.status)
        assertTrue(refusal.message.contains("signature"), refusal.message)
        assertTrue(refusal.fix.contains("grants"), refusal.fix)
    }

    @Test
    fun `a workload token with no azp is refused with 401 that names the claim`() {
        val check = checkKnowing(token("token-no-azp", suborg = "acme"))

        val refusal = refusalOf(check, "Bearer token-no-azp")

        assertEquals(HttpStatus.UNAUTHORIZED, refusal.status)
        assertTrue(refusal.message.contains("azp"), refusal.message)
    }

    @Test
    fun `a token of a client that is not a person client, with no kore_suborg, is refused with 401`() {
        val check = checkKnowing(token("token-other", azp = "other-client", sub = "person-42"))

        val refusal = refusalOf(check, "Bearer token-other")

        assertEquals(HttpStatus.UNAUTHORIZED, refusal.status)
        assertTrue(refusal.message.contains("person-clients"), refusal.message)
    }

    @Test
    fun `a token of a person client that also holds a kore_suborg is refused with 401 that names the claim`() {
        val check = checkKnowing(token("token-mixed", azp = PERSON_CLIENT, sub = "person-42", suborg = "acme"))

        val refusal = refusalOf(check, "Bearer token-mixed")

        assertEquals(HttpStatus.UNAUTHORIZED, refusal.status)
        assertTrue(refusal.message.contains("kore_suborg"), refusal.message)
    }

    @Test
    fun `a person token with a blank subject is refused with 401 that names the claim`() {
        val check = checkKnowing(token("token-blank-sub", azp = PERSON_CLIENT, sub = " "))

        val refusal = refusalOf(check, "Bearer token-blank-sub")

        assertEquals(HttpStatus.UNAUTHORIZED, refusal.status)
        assertTrue(refusal.message.contains("sub"), refusal.message)
        assertTrue(refusal.fix.contains("the person"), refusal.fix)
        assertFalse(refusal.fix.contains("client"), refusal.fix)
    }

    @Test
    fun `a key set that cannot be read is refused with 503 that can be retried, and the cause is logged`() {
        val cause = JwtException("The key set could not be read.")
        val logged = mutableListOf<Throwable>()
        val check = CallerCheck(JwtDecoder { _ -> throw cause }, personClients = setOf(PERSON_CLIENT)) { _, failure ->
            logged += failure
        }

        val refusal = refusalOf(check, "Bearer token-agent-7")

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, refusal.status)
        assertTrue(refusal.retryable)
        assertTrue(refusal.fix.contains("grants.caller-tokens.jwk-set-uri"), refusal.fix)
        assertEquals(listOf<Throwable>(cause), logged)
    }

    @Test
    fun `the check refuses a token that the key set does not sign without logging it as unreadable`() {
        val logged = mutableListOf<Throwable>()
        val decoder = JwtDecoder { _ -> throw BadJwtException("The signature does not match.") }
        val check = CallerCheck(decoder, personClients = setOf(PERSON_CLIENT)) { _, failure -> logged += failure }

        val refusal = refusalOf(check, "Bearer token-forged")

        assertEquals(HttpStatus.UNAUTHORIZED, refusal.status)
        assertFalse(logged.isNotEmpty())
    }
}
