package dev.kore.agentruntime.identity

import java.io.IOException
import java.net.URLDecoder
import java.net.http.HttpClient
import java.nio.charset.StandardCharsets
import java.nio.file.NoSuchFileException
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock

private val REALM_URL = "https://keycloak.example/realms/platform/protocol/openid-connect/token"
private val CLIENT_ID = listOf("made", "up", "grants", "client").joinToString("-")
private val ASSERTION = listOf("made", "up", "assertion", "5c1d").joinToString("-")
private val START: Instant = Instant.parse("2026-12-30T10:00:00Z")

private class MovingClock(var now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private fun answer(token: String = TOKEN, expiresIn: Long = 300): String =
    MAPPER.writeValueAsString(linkedMapOf<String, Any>("access_token" to token, "expires_in" to expiresIn, "token_type" to "Bearer"))

private fun formFields(form: String): Map<String, String> =
    form.split("&").associate { field ->
        URLDecoder.decode(field.substringBefore("="), StandardCharsets.UTF_8) to
            URLDecoder.decode(field.substringAfter("="), StandardCharsets.UTF_8)
    }

private fun signIn(
    clock: Clock = MovingClock(START),
    scope: String? = null,
    readFile: (String) -> String = { ASSERTION },
    realm: (String) -> RealmReply,
): ServiceAccountGrantsSignIn =
    ServiceAccountGrantsSignIn(
        realmTokenUrl = REALM_URL,
        clientId = CLIENT_ID,
        tokenFile = "/made/up/token",
        scope = scope,
        client = mock(HttpClient::class.java),
        clock = clock,
        readTokenFile = readFile,
        callRealm = realm,
    )

class ServiceAccountGrantsSignInTest {
    @Test
    fun `sends the projected token, the client id and the assertion type, and no client secret`() {
        var sent = ""
        val signIn = signIn(realm = { form ->
            sent = form
            RealmReply(200, answer())
        })

        signIn.token()

        assertEquals(
            mapOf(
                "grant_type" to "client_credentials",
                "client_id" to CLIENT_ID,
                "client_assertion_type" to CLIENT_ASSERTION_TYPE,
                "client_assertion" to ASSERTION,
            ),
            formFields(sent),
        )
    }

    @Test
    fun `sends the scope only when the caller sets one`() {
        var sent = ""
        val signIn = signIn(scope = "made-up-scope", realm = { form ->
            sent = form
            RealmReply(200, answer())
        })

        signIn.token()

        assertEquals("made-up-scope", formFields(sent)["scope"])
    }

    @Test
    fun `reuses the token inside its life, and asks the realm again once less than 30 seconds remain`() {
        val clock = MovingClock(START)
        var calls = 0
        val signIn = signIn(clock = clock, realm = {
            calls += 1
            RealmReply(200, answer(expiresIn = 300))
        })

        assertEquals(TOKEN, signIn.token())
        clock.now = START.plusSeconds(100)
        assertEquals(TOKEN, signIn.token())
        assertEquals(1, calls)

        clock.now = START.plusSeconds(270)
        assertEquals(TOKEN, signIn.token())
        assertEquals(1, calls)

        clock.now = START.plusSeconds(271)
        signIn.token()
        assertEquals(2, calls)
    }

    @Test
    fun `a refused exchange throws WorkerIdentityUnavailable that names the realm setting, and holds no token or assertion`() {
        val signIn = signIn(realm = {
            RealmReply(401, MAPPER.writeValueAsString(mapOf("error" to "invalid_client", "error_description" to "$TOKEN $ASSERTION")))
        })

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { signIn.token() }

        val message = failure.message!!
        assertTrue("agent-runtime.grants.realm-token-url" in message, message)
        assertFalse(TOKEN in message, message)
        assertFalse(ASSERTION in message, message)
    }

    @Test
    fun `a realm that does not answer stops the start, and names the realm setting`() {
        val signIn = signIn(realm = { throw IOException("connect timed out") })

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { signIn.token() }

        assertTrue("agent-runtime.grants.realm-token-url" in failure.message!!, failure.message)
    }

    @Test
    fun `an answer with no access token stops the start, and names the realm setting`() {
        val signIn = signIn(realm = { RealmReply(200, "{\"token_type\":\"Bearer\"}") })

        val failure = assertThrows(WorkerIdentityUnavailable::class.java) { signIn.token() }

        assertTrue("agent-runtime.grants.realm-token-url" in failure.message!!, failure.message)
    }

    @Test
    fun `an access token with a space, a control character or a non-ASCII character stops the start without naming the token`() {
        val badTokens = listOf(TOKEN + " ", TOKEN + "\u0001", TOKEN + "\u00e9")
        badTokens.forEach { bad ->
            val signIn = signIn(realm = { RealmReply(200, answer(token = bad)) })

            val failure = assertThrows(WorkerIdentityUnavailable::class.java) { signIn.token() }

            val message = failure.message!!
            assertTrue("The realm answered the token exchange without an access token and its life." in message, message)
            assertFalse(TOKEN in message, message)
            assertFalse(bad in message, message)
        }
    }

    @Test
    fun `a very large expires in gives a life of at most an hour`() {
        val clock = MovingClock(START)
        var calls = 0
        val huge = listOf("1", "0".repeat(30)).joinToString("")
        val signIn = signIn(clock = clock, realm = {
            calls += 1
            RealmReply(200, """{"access_token":"$TOKEN","expires_in":$huge}""")
        })

        assertEquals(TOKEN, signIn.token())
        assertEquals(1, calls)

        clock.now = START.plusSeconds(3601)
        assertEquals(TOKEN, signIn.token())
        assertEquals(2, calls)
    }

    @Test
    fun `an unreadable or empty token file throws WorkerIdentityUnavailable that names the token file setting`() {
        listOf<(String) -> String>({ throw NoSuchFileException(it) }, { "" }, { "   " }).forEach { reader ->
            var calls = 0
            val signIn = signIn(readFile = reader, realm = {
                calls += 1
                RealmReply(200, answer())
            })

            val failure = assertThrows(WorkerIdentityUnavailable::class.java) { signIn.token() }

            assertTrue("agent-runtime.grants.token-file" in failure.message!!, failure.message)
            assertEquals(0, calls)
        }
    }
}
