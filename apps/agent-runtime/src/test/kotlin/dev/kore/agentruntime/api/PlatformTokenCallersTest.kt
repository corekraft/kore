package dev.kore.agentruntime.api

import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.http.HttpTimeoutException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException

private const val KEY_SET_CANNOT_BE_READ = "The service could not read the key set of the realm, " +
    "so it cannot check the token. Send the call again. If it fails again, ask the owner of agent-runtime."

class PlatformTokenCallersTest {
    @Test
    fun `a key set read that hits its read limit refuses the call with a try-again answer`() {
        val refusal = assertThrows(KeySetTimeout::class.java) {
            callersReading(JwtException("read", SocketTimeoutException("Read timed out"))).resolve(call())
        }

        assertTrue("Send the call again" in refusal.message.orEmpty())
    }

    @Test
    fun `a key set read that hits its connect limit refuses the call with a try-again answer`() {
        assertThrows(KeySetTimeout::class.java) {
            callersReading(JwtException("read", SocketTimeoutException("Connect timed out"))).resolve(call())
        }
    }

    @Test
    fun `a key set read that ends as an HTTP timeout refuses the call with a try-again answer`() {
        assertThrows(KeySetTimeout::class.java) {
            callersReading(JwtException("read", HttpTimeoutException("request timed out"))).resolve(call())
        }
    }

    @Test
    fun `a time limit deep in the cause chain refuses the call with a try-again answer`() {
        val cause = IllegalStateException("wrapped", SocketTimeoutException("Read timed out"))

        assertThrows(KeySetTimeout::class.java) {
            callersReading(JwtException("read", cause)).resolve(call())
        }
    }

    @Test
    fun `with the key set time limit off, a key set read that hits its read limit keeps the answer of an unreadable key set`() {
        val refusal = assertThrows(CallerUnknown::class.java) {
            callersReading(JwtException("read", SocketTimeoutException("Read timed out")), keySetLimits = false)
                .resolve(call())
        }

        assertTrue(refusal.retry)
        assertEquals(KEY_SET_CANNOT_BE_READ, refusal.message)
    }

    @Test
    fun `a key set read that fails without a time limit keeps the answer of an unreadable key set`() {
        val refusal = assertThrows(CallerUnknown::class.java) {
            callersReading(JwtException("read", ConnectException("Connection refused"))).resolve(call())
        }

        assertTrue(refusal.retry)
        assertEquals(KEY_SET_CANNOT_BE_READ, refusal.message)
    }

    @Test
    fun `a token that the key set rejects keeps the answer of a token that is not valid`() {
        val refusal = assertThrows(CallerUnknown::class.java) {
            callersReading(BadJwtException("The signature is wrong")).resolve(call())
        }

        assertFalse(refusal.retry)
    }

    private fun callersReading(failure: JwtException, keySetLimits: Boolean = true) =
        PlatformTokenCallers(
            decoder = object : JwtDecoder {
                override fun decode(token: String): Jwt = throw failure
            },
            keySetLimits = keySetLimits,
        )

    private fun call() = MockHttpServletRequest("GET", "/api/v1/agent-sandboxes").apply {
        addHeader("Authorization", "Bearer call")
    }
}
