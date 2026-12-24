package dev.kore.agentruntime.result

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Path
import java.security.KeyPairGenerator
import java.security.Signature
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import kotlin.io.path.writeText

class AppTokenTest {
    @TempDir
    lateinit var mounted: Path

    private val mapper = JsonMapper.builder().build()
    private val pair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    private class MovableClock(var now: Instant) : Clock() {
        override fun instant(): Instant = now

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId): Clock = this
    }

    private val clock = MovableClock(Instant.ofEpochSecond(1_000_000))
    private val sent = mutableListOf<Triple<String, String, String>>()
    private var answer = GitHubResponse(201, """{"token":"installation"}""".toByteArray())

    private val token by lazy {
        AppToken(
            keyFile = mounted.resolve("private-key.pem"),
            app = GitHubApp("11", "22", "kore-agent-holding"),
            connect = { bearer ->
                GitHubTransport { method, path, body ->
                    sent += Triple(bearer, "$method $path", String(body!!))
                    answer
                }
            },
            clock = clock,
            namespaceFile = mounted.resolve("namespace"),
        )
    }

    private fun mount(
        type: String,
        der: ByteArray,
    ) = mounted.resolve("private-key.pem").writeText(
        "-----BEGIN $type-----\n" + Base64.getMimeEncoder().encodeToString(der) + "\n-----END $type-----\n",
    )

    private val pkcs8LengthOfTheHeader = 26

    private fun mountAsGitHubGivesIt() =
        mount("RSA " + "PRIVATE KEY", pair.private.encoded.drop(pkcs8LengthOfTheHeader).toByteArray())

    private fun refusal() = assertThrows(AppKeyMissing::class.java) { token.mint() }.message!!

    private val named =
        "the Secret agent-runtime-github-app in the namespace of the service, data key private-key.pem"

    @Test
    fun `refuses a call with no key, names the missing Secret and asks GitHub nothing`() {
        assertEquals(
            "blocked: the key of the GitHub App is missing: $named, is not mounted, so no result goes to the " +
                "holding repository; ask the owner to enter the key, then send the call again",
            refusal(),
        )
        assertEquals(emptyList<Any>(), sent)
    }

    @Test
    fun `names the namespace of the running pod for the missing Secret`() {
        mounted.resolve("namespace").writeText("agent-runtime--nonprod")

        val message = refusal()

        assertTrue("agent-runtime-github-app in namespace agent-runtime--nonprod, data key" in message, message)
    }

    @Test
    fun `refuses a file that is no key, names the Secret and shows nothing of the file`() {
        mounted.resolve("private-key.pem").writeText("not-a-key")

        val message = refusal()

        assertTrue(message.contains(named), message)
        assertTrue(!message.contains("not-a-key"), message)
    }

    @Test
    fun `asks for a token that can only write contents of the holding repository`() {
        mountAsGitHubGivesIt()

        assertEquals("installation", token.mint())

        val (_, request, body) = sent.single()
        assertEquals("POST /app/installations/22/access_tokens", request)
        assertEquals(
            mapper.readTree("""{"repositories":["kore-agent-holding"],"permissions":{"contents":"write"}}"""),
            mapper.readTree(body),
        )
    }

    @Test
    fun `signs the request as the App for less than ten minutes, with either form of the key`() {
        listOf({ mountAsGitHubGivesIt() }, { mount("PRIVATE KEY", pair.private.encoded) }).forEach { write ->
            write()
            sent.clear()

            token.mint()

            val (header, claims, signature) = sent.single().first.split('.')
            val verifier = Signature.getInstance("SHA256withRSA")
            verifier.initVerify(pair.public)
            verifier.update("$header.$claims".toByteArray())
            assertTrue(verifier.verify(Base64.getUrlDecoder().decode(signature)))
            assertEquals(
                mapper.readTree("""{"iat":999940,"exp":1000540,"iss":"11"}"""),
                mapper.readTree(Base64.getUrlDecoder().decode(claims)),
            )
            assertEquals(
                mapper.readTree("""{"alg":"RS256","typ":"JWT"}"""),
                mapper.readTree(Base64.getUrlDecoder().decode(header)),
            )
        }
    }

    @Test
    fun `stops at another answer and shows nothing of it`() {
        mountAsGitHubGivesIt()
        answer = GitHubResponse(401, """{"message":"answer-text"}""".toByteArray())

        val error = assertThrows(HoldingWriteFailed::class.java) { token.mint() }

        assertEquals(
            "GitHub answered 401 to the request for an installation token, so no result goes to the holding " +
                "repository. Check the App id, the installation id and the key, then send the call again.",
            error.message,
        )
    }

    @Test
    fun `keeps one token while it lives and asks for a new one after that`() {
        mountAsGitHubGivesIt()

        repeat(2) { assertEquals("installation", token.current()) }
        assertEquals(1, sent.size)

        clock.now = clock.now.plusSeconds(3_000)
        token.current()

        assertEquals(2, sent.size)
    }
}
