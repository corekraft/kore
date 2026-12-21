package dev.kore.agentruntime.credentials

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.kore.agentruntime.grants.InterimGrants
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.mockito.Mockito
import org.slf4j.LoggerFactory

class OutboundCredentialsTest {
    private class MapSecrets(private val values: Map<Pair<String, String>, String>) : SecretsPort {
        override fun read(suborg: String, name: String): String? = values[suborg to name]
    }

    private val appender = ListAppender<ILoggingEvent>()
    private val rootLogger = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger

    private fun fakeToken(label: String): String = listOf("fake", "token", label).joinToString("-")

    private fun credentials(values: Map<Pair<String, String>, String>) =
        OutboundCredentials(InterimGrants(), MapSecrets(values))

    @BeforeEach
    fun captureLogs() {
        appender.start()
        rootLogger.addAppender(appender)
    }

    @AfterEach
    fun releaseLogs() {
        rootLogger.detachAppender(appender)
        appender.stop()
    }

    @Test
    fun `headersFor a granted model host gives the header x-api-key with the value read from the secrets port`() {
        val modelKey = fakeToken("model")
        val outbound = credentials(mapOf(("factory" to "model-key") to modelKey))

        val headers = outbound.headersFor("factory", "model", "api.anthropic.com")

        assertEquals(mapOf("x-api-key" to modelKey), headers.toMap())
    }

    @Test
    fun `headersFor a granted git or gh target gives the header Authorization`() {
        val gitToken = fakeToken("git")
        val ghToken = fakeToken("gh")
        val outbound =
            credentials(
                mapOf(
                    ("factory" to "git-token") to gitToken,
                    ("factory" to "gh-token") to ghToken,
                ),
            )

        assertEquals(
            mapOf("Authorization" to "Bearer $gitToken"),
            outbound.headersFor("factory", "git", "corekraft/kore").toMap(),
        )
        assertEquals(
            mapOf("Authorization" to "Bearer $ghToken"),
            outbound.headersFor("factory", "gh", "corekraft/kore").toMap(),
        )
    }

    @Test
    fun `headersFor a host that no grant names is refused with the message "no grant - suborg kind target - add the grant to interim-grants yaml, which Identity approves"`() {
        val outbound = credentials(mapOf(("factory" to "model-key") to fakeToken("model")))

        val refusedHost = assertThrows<Refused> { outbound.headersFor("factory", "model", "api.example.com") }
        val refusedSuborg = assertThrows<Refused> { outbound.headersFor("stranger", "model", "api.anthropic.com") }

        assertEquals("no grant: factory model api.example.com; add the grant to interim-grants.yaml, which Identity approves", refusedHost.message)
        assertEquals("no grant: stranger model api.anthropic.com; add the grant to interim-grants.yaml, which Identity approves", refusedSuborg.message)
    }

    @Test
    fun `a missing secret is refused closed with the message "no secret - name - write name for suborg through the secrets API"`() {
        val outbound = credentials(emptyMap())

        val refusedModel = assertThrows<Refused> { outbound.headersFor("factory", "model", "api.anthropic.com") }
        val refusedGit = assertThrows<Refused> { outbound.headersFor("factory", "git", "corekraft/kore") }
        val refusedGh = assertThrows<Refused> { outbound.headersFor("factory", "gh", "corekraft/kore") }

        assertEquals("no secret: model-key; write model-key for factory through the secrets API", refusedModel.message)
        assertEquals("no secret: git-token; write git-token for factory through the secrets API", refusedGit.message)
        assertEquals("no secret: gh-token; write gh-token for factory through the secrets API", refusedGh.message)
    }

    @Test
    fun `the toString of the result and every log line hold no token value`() {
        val modelKey = fakeToken("model")
        val gitToken = fakeToken("git")
        val outbound =
            credentials(
                mapOf(
                    ("factory" to "model-key") to modelKey,
                    ("factory" to "git-token") to gitToken,
                ),
            )

        val modelHeaders = outbound.headersFor("factory", "model", "api.anthropic.com")
        val gitHeaders = outbound.headersFor("factory", "git", "corekraft/kore")
        val refusals =
            listOf(
                assertThrows<Refused> { outbound.headersFor("factory", "model", "api.example.com") },
                assertThrows<Refused> { outbound.headersFor("factory", "gh", "corekraft/kore") },
            )

        val surfaces =
            listOf(modelHeaders.toString(), gitHeaders.toString(), outbound.toString()) +
                refusals.map { it.toString() } +
                appender.list.map { it.formattedMessage + it.throwableProxy?.message }
        val tokens = listOf(modelKey, gitToken)
        surfaces.forEach { surface -> tokens.forEach { token -> assertFalse(surface.contains(token), surface) } }
        assertTrue(modelHeaders.containsKey("x-api-key"))
    }

    @Test
    fun `the suborg brings its own key - two suborgs with two secrets get two different headers`() {
        val firstKey = fakeToken("first")
        val secondKey = fakeToken("second")
        val grants = Mockito.mock(InterimGrants::class.java)
        Mockito.`when`(grants.allows("factory", "model", "api.anthropic.com")).thenReturn(true)
        Mockito.`when`(grants.allows("partner", "model", "api.anthropic.com")).thenReturn(true)
        val outbound =
            OutboundCredentials(
                grants,
                MapSecrets(
                    mapOf(
                        ("factory" to "model-key") to firstKey,
                        ("partner" to "model-key") to secondKey,
                    ),
                ),
            )

        val factoryHeaders = outbound.headersFor("factory", "model", "api.anthropic.com")
        val partnerHeaders = outbound.headersFor("partner", "model", "api.anthropic.com")

        assertEquals(mapOf("x-api-key" to firstKey), factoryHeaders.toMap())
        assertEquals(mapOf("x-api-key" to secondKey), partnerHeaders.toMap())
    }

    @Test
    fun `an unknown kind is refused with its own message "unknown kind - kind - use model, git or gh", not with the no grant message`() {
        val outbound = credentials(mapOf(("factory" to "model-key") to fakeToken("model")))

        val refused = assertThrows<Refused> { outbound.headersFor("factory", "ssh", "corekraft/kore") }

        assertEquals("unknown kind: ssh; use model, git or gh", refused.message)
    }
}
