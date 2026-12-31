package dev.kore.credentialprovider

import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpsConfigurator
import com.sun.net.httpserver.HttpsServer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyFactory
import java.security.KeyStore
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext

private const val TOKEN_ENDPOINT = "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT"
private const val CLIENT_ID = "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID"
private const val SERVICE_ACCOUNT_TOKEN_FILE = "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE"
private const val ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"
private val MAPPER = ObjectMapper()

private class MutableClock(var now: Instant) : Clock() {
    override fun instant(): Instant = now
    override fun getZone(): ZoneOffset = ZoneOffset.UTC
    override fun withZone(zone: java.time.ZoneId): Clock = this
}

private data class AskedToken(val method: String, val contentType: String?, val body: String)

private class TestHttps(pki: TestPki, private val handler: (HttpExchange) -> Unit) : AutoCloseable {
    private val server = HttpsServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val port: Int
        get() = server.address.port

    fun url(path: String): String = "https://127.0.0.1:$port$path"

    init {
        val blocks = pemBlocks(Files.readString(pki.bundle))
        val certificate = certificateOf(blocks.single { it.first == "CERTIFICATE" }.second)
        val key = KeyFactory.getInstance("EC")
            .generatePrivate(PKCS8EncodedKeySpec(blocks.single { it.first == "PRIVATE KEY" }.second))
        val keys = KeyStore.getInstance("PKCS12").apply {
            load(null, null)
            setKeyEntry("server", key, CharArray(0), arrayOf(certificate))
        }
        val keysFactory = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
            .apply { init(keys, CharArray(0)) }
        val context = SSLContext.getInstance("TLS").apply { init(keysFactory.keyManagers, null, null) }
        server.httpsConfigurator = HttpsConfigurator(context)
        server.executor = Executors.newCachedThreadPool { task -> Thread(task).apply { isDaemon = true } }
        server.createContext("/") { exchange -> handler(exchange) }
        server.start()
    }

    override fun close() {
        server.stop(0)
    }
}

private fun accessToken(audience: Any, expiresAt: Instant): String {
    fun part(text: String): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(text.toByteArray(StandardCharsets.UTF_8))
    val header = part("""{"alg":"RS256","typ":"JWT"}""")
    val payload = part(MAPPER.writeValueAsString(mapOf("aud" to audience, "exp" to expiresAt.epochSecond)))
    return "$header.$payload.signature"
}

private fun answerJson(exchange: HttpExchange, status: Int, body: String) {
    val bytes = body.toByteArray(StandardCharsets.UTF_8)
    exchange.responseHeaders.add("Content-Type", "application/json")
    exchange.sendResponseHeaders(status, bytes.size.toLong())
    exchange.responseBody.use { it.write(bytes) }
    exchange.close()
}

private fun formOf(body: String): Map<String, String> =
    body.split("&").filter { it.isNotEmpty() }.associate { part ->
        val index = part.indexOf('=')
        val name = if (index < 0) part else part.substring(0, index)
        val value = if (index < 0) "" else part.substring(index + 1)
        URLDecoder.decode(name, StandardCharsets.UTF_8) to URLDecoder.decode(value, StandardCharsets.UTF_8)
    }

private fun activeIdentity(): String {
    val expiry = Instant.now().plusSeconds(3600)
    return """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],""" +
        """"expiresAt":"$expiry","state":"active"}"""
}

class GrantsTokenExchangeTest {
    @TempDir
    lateinit var dir: Path

    private fun pki(): TestPki = TestPki(Files.createDirectories(dir.resolve("pki-${UUID.randomUUID()}")))

    private fun tokenFileWith(token: String): Path =
        Files.writeString(dir.resolve("projected-token-${UUID.randomUUID()}"), token)

    private fun env(
        tokenEndpoint: String,
        grantsUrl: String,
        caFile: Path,
        clientId: String,
        serviceAccountTokenFile: Path,
    ): Map<String, String> = mapOf(
        GrantsSettings.URL to grantsUrl,
        GrantsSettings.CA_FILE to caFile.toString(),
        TOKEN_ENDPOINT to tokenEndpoint,
        CLIENT_ID to clientId,
        SERVICE_ACCOUNT_TOKEN_FILE to serviceAccountTokenFile.toString(),
    )

    @Test
    fun `exchanges the projected token for an access token of Grants and sends that access token to Grants`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val clientId = "client-${UUID.randomUUID()}"
        val access = accessToken("grants", Instant.now().plusSeconds(300))
        val tokenRequests = CopyOnWriteArrayList<AskedToken>()
        val tokenServer = TestHttps(pki) { exchange ->
            tokenRequests += AskedToken(
                exchange.requestMethod,
                exchange.requestHeaders.getFirst("Content-Type"),
                exchange.requestBody.readAllBytes().decodeToString(),
            )
            answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
        }
        val authorizations = CopyOnWriteArrayList<String>()
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")?.let { authorizations += it }
            answerJson(exchange, 200, activeIdentity())
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/realms/platform/protocol/openid-connect/token"),
                    grantsUrl = grantsServer.url("/"),
                    caFile = pki.caFile,
                    clientId = clientId,
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )

            val identity = settings.workerGrants().findBySandbox("alpha")!!

            assertEquals("worker-alpha", identity.workerIdentityId)
            val asked = tokenRequests.single()
            assertEquals("POST", asked.method)
            val contentType = asked.contentType ?: ""
            assertTrue(contentType.startsWith("application/x-www-form-urlencoded"), contentType)
            assertEquals(
                mapOf(
                    "grant_type" to "client_credentials",
                    "client_id" to clientId,
                    "client_assertion_type" to ASSERTION_TYPE,
                    "client_assertion" to projected,
                ),
                formOf(asked.body),
            )
            assertEquals(listOf("Bearer $access"), authorizations)
        } finally {
            grantsServer.close()
            tokenServer.close()
        }
    }

    @Test
    fun `refuses an access token of another audience and names the audience Grants needs`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val access = accessToken("agent-runtime", Instant.now().plusSeconds(300))
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
        }
        val authorizations = CopyOnWriteArrayList<String>()
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")?.let { authorizations += it }
            answerJson(exchange, 200, activeIdentity())
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = grantsServer.url("/"),
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertTrue(failure.message!!.contains("grants"), failure.message)
            assertFalse(failure.message!!.contains(access), failure.message)
            assertFalse(failure.fix.orEmpty().contains(access), failure.fix.orEmpty())
            assertFalse(failure.message!!.contains(projected), failure.message)
            assertTrue(authorizations.isEmpty(), authorizations.toString())
        } finally {
            grantsServer.close()
            tokenServer.close()
        }
    }

    @Test
    fun `retries a failed token fetch one time and then refuses the fetch`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val asked = CopyOnWriteArrayList<AskedToken>()
        val tokenServer = TestHttps(pki) { exchange ->
            asked += AskedToken(
                exchange.requestMethod,
                exchange.requestHeaders.getFirst("Content-Type"),
                exchange.requestBody.readAllBytes().decodeToString(),
            )
            answerJson(exchange, 503, """{"error":"temporarily_unavailable"}""")
        }
        val authorizations = CopyOnWriteArrayList<String>()
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")?.let { authorizations += it }
            answerJson(exchange, 200, activeIdentity())
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = grantsServer.url("/"),
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertEquals(2, asked.size)
            assertTrue(failure.message!!.contains("503"), failure.message)
            assertFalse(failure.message!!.contains(projected), failure.message)
            assertTrue(authorizations.isEmpty(), authorizations.toString())
        } finally {
            grantsServer.close()
            tokenServer.close()
        }
    }

    @Test
    fun `uses the token of the retry when the first token fetch fails`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val access = accessToken("grants", Instant.now().plusSeconds(300))
        val calls = CopyOnWriteArrayList<Int>()
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            val call = calls.size + 1
            calls += call
            if (call == 1) {
                answerJson(exchange, 503, """{"error":"temporarily_unavailable"}""")
            } else {
                answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
            }
        }
        val authorizations = CopyOnWriteArrayList<String>()
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")?.let { authorizations += it }
            answerJson(exchange, 200, activeIdentity())
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = grantsServer.url("/"),
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )

            val identity = settings.workerGrants().findBySandbox("alpha")!!

            assertEquals("worker-alpha", identity.workerIdentityId)
            assertEquals(2, calls.size)
            assertEquals(listOf("Bearer $access"), authorizations)
        } finally {
            grantsServer.close()
            tokenServer.close()
        }
    }

    @Test
    fun `refuses the fetch and lives when the token endpoint does not answer`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val closed = ServerSocket(0).use { it.localPort }
        val grantsServer = TestHttps(pki) { exchange ->
            answerJson(exchange, 200, activeIdentity())
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = "https://127.0.0.1:$closed/token",
                    grantsUrl = grantsServer.url("/"),
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )
            val lines = mutableListOf<String>()
            val provider = CredentialProvider(
                settings.workerGrants(),
                storeHolding(freshSecret()),
                ATESPACE,
                Clock.systemUTC(),
            ) { lines += it }

            val first = provider.fetch(URI, actorOf("alpha"))
            val second = provider.fetch(URI, actorOf("alpha"))

            assertInstanceOf(FetchResult.Unavailable::class.java, first)
            assertInstanceOf(FetchResult.Unavailable::class.java, second)
            assertEquals(2, lines.size)
            assertTrue(lines.none { it.contains(projected) }, lines.toString())
        } finally {
            grantsServer.close()
        }
    }

    @Test
    fun `keeps every token out of the log, the result and the refusal text`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val access = accessToken("grants", Instant.now().plusSeconds(300))
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
        }
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")
            answerJson(exchange, 401, """{"error":"unauthorized"}""")
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = grantsServer.url("/"),
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )
            val lines = mutableListOf<String>()
            val provider = CredentialProvider(
                settings.workerGrants(),
                storeHolding(freshSecret()),
                ATESPACE,
                Clock.systemUTC(),
            ) { lines += it }

            val result = provider.fetch(URI, actorOf("alpha"))

            val unavailable = assertInstanceOf(FetchResult.Unavailable::class.java, result)
            val text = listOf(unavailable.reason, unavailable.fix.orEmpty()) + lines
            assertTrue(text.none { it.contains(projected) }, text.toString())
            assertTrue(text.none { it.contains(access) }, text.toString())
        } finally {
            grantsServer.close()
            tokenServer.close()
        }
    }

    @Test
    fun `keeps the tokens out of a refusal when the token endpoint fails with the token in its body`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val access = accessToken("grants", Instant.now().plusSeconds(300))
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 500, """{"access_token":"$access","client_assertion":"$projected"}""")
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = "https://127.0.0.1:9/",
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            val text = listOf(failure.message.orEmpty(), failure.fix.orEmpty())
            assertTrue(text.none { it.contains(projected) }, text.toString())
            assertTrue(text.none { it.contains(access) }, text.toString())
        } finally {
            tokenServer.close()
        }
    }

    @Test
    fun `without the new settings Grants keeps the token file behaviour of main`() {
        val pki = pki()
        val staticToken = "static-${UUID.randomUUID()}"
        val tokenFile = tokenFileWith(staticToken)
        val authorizations = CopyOnWriteArrayList<String>()
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")?.let { authorizations += it }
            answerJson(exchange, 200, activeIdentity())
        }
        try {
            val settings = GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to grantsServer.url("/"),
                    GrantsSettings.CA_FILE to pki.caFile.toString(),
                    GrantsSettings.TOKEN_FILE to tokenFile.toString(),
                ),
            )

            val identity = settings.workerGrants().findBySandbox("alpha")!!

            assertEquals("worker-alpha", identity.workerIdentityId)
            assertEquals(listOf("Bearer $staticToken"), authorizations)
        } finally {
            grantsServer.close()
        }
    }

    @Test
    fun `keeps the access token until shortly before its end and fetches it again with the refreshed projected token`() {
        val pki = pki()
        val clock = MutableClock(Instant.parse("2026-12-22T10:00:00Z"))
        val firstProjected = "projected-first-${UUID.randomUUID()}"
        val secondProjected = "projected-second-${UUID.randomUUID()}"
        val tokenFile = tokenFileWith(firstProjected)
        val askedAssertions = CopyOnWriteArrayList<String>()
        var issued = 0
        val tokenServer = TestHttps(pki) { exchange ->
            val body = exchange.requestBody.readAllBytes().decodeToString()
            askedAssertions += formOf(body).getValue("client_assertion")
            issued += 1
            val access = accessToken("grants", clock.now.plusSeconds(300))
            answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
        }
        val authorizations = CopyOnWriteArrayList<String>()
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")?.let { authorizations += it }
            answerJson(exchange, 200, activeIdentity())
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = grantsServer.url("/"),
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFile,
                ),
            )
            val grants = settings.workerGrants(clock)

            val first = grants.findBySandbox("alpha")!!
            val firstAuthorization = authorizations.single()
            clock.now = Instant.parse("2026-12-22T10:04:29Z")
            grants.findBySandbox("alpha")!!

            assertEquals("worker-alpha", first.workerIdentityId)
            assertEquals(1, issued)
            assertEquals(listOf(firstAuthorization, firstAuthorization), authorizations)
            assertEquals(listOf(firstProjected), askedAssertions)

            Files.writeString(tokenFile, secondProjected)
            clock.now = Instant.parse("2026-12-22T10:04:31Z")
            grants.findBySandbox("alpha")!!

            val secondAuthorization = "Bearer ${accessToken("grants", Instant.parse("2026-12-22T10:09:31Z"))}"
            assertEquals(2, issued)
            assertEquals(listOf(firstProjected, secondProjected), askedAssertions)
            assertEquals(listOf(firstAuthorization, firstAuthorization, secondAuthorization), authorizations)
            assertTrue(secondAuthorization != firstAuthorization)
        } finally {
            grantsServer.close()
            tokenServer.close()
        }
    }

    @Test
    fun `keeps the tokens out of the log on a successful fetch`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val access = accessToken("grants", Instant.now().plusSeconds(300))
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
        }
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")
            answerJson(exchange, 200, activeIdentity())
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = grantsServer.url("/"),
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )
            val lines = mutableListOf<String>()
            val provider = CredentialProvider(
                settings.workerGrants(),
                storeHolding(freshSecret()),
                ATESPACE,
                Clock.systemUTC(),
            ) { lines += it }

            val result = provider.fetch(URI, actorOf("alpha"))

            assertInstanceOf(FetchResult.Value::class.java, result)
            assertTrue(lines.none { it.contains(projected) }, lines.toString())
            assertTrue(lines.none { it.contains(access) }, lines.toString())
        } finally {
            grantsServer.close()
            tokenServer.close()
        }
    }

    @Test
    fun `refuses a token endpoint whose certificate another CA signs and names the Grants CA file setting`() {
        val pki = pki()
        val other = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 200, """{"access_token":"${accessToken("grants", Instant.now().plusSeconds(300))}","expires_in":300}""")
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = "https://127.0.0.1:9/",
                    caFile = other.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith(projected),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertTrue(failure.message!!.contains(GrantsSettings.CA_FILE), failure.message)
            assertTrue(failure.message!!.contains("TLS connection to the token endpoint was refused"), failure.message)
            assertFalse(failure.message!!.contains(projected), failure.message)
        } finally {
            tokenServer.close()
        }
    }
}
