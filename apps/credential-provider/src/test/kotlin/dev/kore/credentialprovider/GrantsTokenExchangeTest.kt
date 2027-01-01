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
import java.net.Authenticator
import java.net.ConnectException
import java.net.CookieHandler
import java.net.InetSocketAddress
import java.net.ProxySelector
import java.net.ServerSocket
import java.net.URI as JavaUri
import java.net.URLDecoder
import java.net.http.HttpClient
import java.net.http.HttpHeaders
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyFactory
import java.security.KeyStore
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.Optional
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLParameters
import javax.net.ssl.SSLSession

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
        GrantsSettings.TOKEN_CA_FILE to caFile.toString(),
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
        val authorizations = CopyOnWriteArrayList<String>()
        val grantsServer = TestHttps(pki) { exchange ->
            exchange.requestHeaders.getFirst("Authorization")?.let { authorizations += it }
            answerJson(exchange, 200, activeIdentity())
        }
        val tokenCalls = AtomicInteger(0)
        val countedTokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            tokenCalls.incrementAndGet()
            answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = countedTokenServer.url("/token"),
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
            assertEquals(1, tokenCalls.get(), "wrong audience was retried")
            assertTrue(authorizations.isEmpty(), authorizations.toString())
        } finally {
            grantsServer.close()
            countedTokenServer.close()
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
    fun `refuses a token endpoint whose certificate another CA signs, and the fix names the token CA setting and not the CA of Grants`() {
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

            assertTrue(failure.message!!.contains("TLS connection to the token endpoint was refused"), failure.message)
            assertFalse(failure.message!!.contains(GrantsSettings.CA_FILE), failure.message)
            assertFalse(failure.message!!.contains("Check that"), failure.message)
            assertTrue(failure.fix!!.contains(GrantsSettings.TOKEN_CA_FILE), failure.fix)
            assertTrue(failure.fix!!.contains("CA that signs the certificate of the realm token endpoint"), failure.fix)
            assertFalse(failure.message!!.contains(projected), failure.message)
            assertFalse(failure.fix!!.contains(projected), failure.fix)
        } finally {
            tokenServer.close()
        }
    }

    @Test
    fun `refuses a second fetch at its deadline while a slow token endpoint holds the lock, and the slow fetch keeps its own deadline`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val access = accessToken("grants", Instant.now().plusSeconds(300))
        val tokenAsked = CountDownLatch(1)
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            tokenAsked.countDown()
            Thread.sleep(800)
            answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
        }
        val grantsServer = TestHttps(pki) { exchange ->
            answerJson(exchange, 200, activeIdentity())
        }
        val pool = Executors.newFixedThreadPool(2)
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
            val grants = settings.workerGrants()
            val firstStarted = System.nanoTime()
            val first = pool.submit<WorkerIdentity?> { grants.findBySandbox("alpha", Deadline.afterMillis(3000)) }
            assertTrue(tokenAsked.await(2, TimeUnit.SECONDS))
            val secondStarted = System.nanoTime()
            val second = pool.submit<WorkerIdentity?> { grants.findBySandbox("alpha", Deadline.afterMillis(200)) }

            val failed = assertThrows(ExecutionException::class.java) { second.get(5, TimeUnit.SECONDS) }
            val secondElapsed = Duration.ofNanos(System.nanoTime() - secondStarted)
            val identity = first.get(5, TimeUnit.SECONDS)
            val firstElapsed = Duration.ofNanos(System.nanoTime() - firstStarted)

            assertEquals("worker-alpha", identity?.workerIdentityId)
            val refusal = failed.cause
            assertTrue(refusal is GrantsFailure, refusal.toString())
            assertTrue((refusal as GrantsFailure).message!!.contains("token"), refusal.message)
            assertTrue(refusal.message!!.contains("time limit"), refusal.message)
            assertTrue(secondElapsed < Duration.ofMillis(500), "the second fetch took $secondElapsed")
            assertTrue(firstElapsed < Duration.ofMillis(3000), "the first fetch took $firstElapsed")
        } finally {
            pool.shutdownNow()
            grantsServer.close()
            tokenServer.close()
        }
    }

    @Test
    fun `drops the kept token when Grants answers 401 or 403, so the next fetch gets a new token and the same fetch calls Grants once`() {
        for (status in listOf(401, 403)) {
            val pki = pki()
            val projected = "projected-${UUID.randomUUID()}"
            val issued = CopyOnWriteArrayList<String>()
            val tokenCalls = AtomicInteger(0)
            val tokenServer = TestHttps(pki) { exchange ->
                exchange.requestBody.readAllBytes()
                val number = tokenCalls.incrementAndGet()
                val access = accessToken("grants", Instant.now().plusSeconds(300L + number))
                issued += access
                answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
            }
            val grantsCalls = CopyOnWriteArrayList<String>()
            val grantsServer = TestHttps(pki) { exchange ->
                grantsCalls += exchange.requestHeaders.getFirst("Authorization").orEmpty()
                if (grantsCalls.size == 1) {
                    answerJson(exchange, status, """{"error":"refused"}""")
                } else {
                    answerJson(exchange, 200, activeIdentity())
                }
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
                val grants = settings.workerGrants()

                val failure = assertThrows(GrantsFailure::class.java) { grants.findBySandbox("alpha") }

                assertTrue(failure.message!!.contains(status.toString()), "status $status: ${failure.message}")
                assertEquals(1, tokenCalls.get(), "status $status token calls in the first fetch")
                assertEquals(1, grantsCalls.size, "status $status Grants calls in the first fetch")

                val identity = grants.findBySandbox("alpha")!!

                assertEquals("worker-alpha", identity.workerIdentityId)
                assertEquals(2, tokenCalls.get(), "status $status token calls after the second fetch")
                assertEquals(2, grantsCalls.size, "status $status Grants calls after the second fetch")
                assertEquals("Bearer ${issued[0]}", grantsCalls[0], "status $status first token")
                assertEquals("Bearer ${issued[1]}", grantsCalls[1], "status $status second token")
                assertTrue(issued[0] != issued[1], "status $status token was reused")
            } finally {
                grantsServer.close()
                tokenServer.close()
            }
        }
    }

    @Test
    fun `refuses a token endpoint refusal with 400, 401 or 403 after one call`() {
        for (status in listOf(400, 401, 403)) {
            val pki = pki()
            val projected = "projected-${UUID.randomUUID()}"
            val calls = AtomicInteger(0)
            val tokenServer = TestHttps(pki) { exchange ->
                calls.incrementAndGet()
                exchange.requestBody.readAllBytes()
                answerJson(exchange, status, """{"error":"refused"}""")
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

                assertEquals(1, calls.get(), "status $status was retried")
                assertTrue(failure.message!!.contains(status.toString()), "status $status: ${failure.message}")
            } finally {
                tokenServer.close()
            }
        }
    }

    @Test
    fun `does not retry a token fetch when the projected ServiceAccount token file cannot be read`() {
        val pki = pki()
        val asked = AtomicInteger(0)
        val tokenServer = TestHttps(pki) { exchange ->
            asked.incrementAndGet()
            exchange.requestBody.readAllBytes()
            answerJson(
                exchange,
                200,
                """{"access_token":"${accessToken("grants", Instant.now().plusSeconds(300))}","expires_in":300}""",
            )
        }
        try {
            val missing = dir.resolve("no-such-projected-token")
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = "https://127.0.0.1:9/",
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = missing,
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertTrue(failure.message!!.contains("cannot be read"), failure.message)
            assertEquals(0, asked.get())
        } finally {
            tokenServer.close()
        }
    }

    @Test
    fun `retries the token fetch after no connection is made and gets the token of the second attempt`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val access = accessToken("grants", Instant.now().plusSeconds(300))
        val client = ScriptedClient(
            listOf(
                { CompletableFuture.failedFuture(ConnectException("connection refused")) },
                { CompletableFuture.completedFuture(FakeResponse(200, """{"access_token":"$access","expires_in":300}""")) },
            ),
        )
        val exchange = GrantsTokenExchange(
            tokenEndpoint = JavaUri.create("https://127.0.0.1:1/token"),
            clientId = "client-${UUID.randomUUID()}",
            serviceAccountTokenFile = tokenFileWith(projected),
            tokenCaFile = pki.caFile,
            http = client,
        )

        val token = exchange.accessToken(Deadline.afterMillis(2000))

        assertEquals(access, token)
        assertEquals(2, client.calls)
    }

    @Test
    fun `retries the token fetch after its time limit and gets the token of the second attempt`() {
        val pki = pki()
        val projected = "projected-${UUID.randomUUID()}"
        val access = accessToken("grants", Instant.now().plusSeconds(300))
        val calls = AtomicInteger(0)
        val tokenServer = TestHttps(pki) { exchange ->
            val call = calls.incrementAndGet()
            if (call == 1) {
                Thread.sleep(250)
                try {
                    exchange.requestBody.readAllBytes()
                    answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
                } catch (ignored: Exception) {
                    exchange.close()
                }
            } else {
                exchange.requestBody.readAllBytes()
                answerJson(exchange, 200, """{"access_token":"$access","expires_in":300}""")
            }
        }
        try {
            val exchange = GrantsTokenExchange(
                tokenEndpoint = JavaUri.create(tokenServer.url("/token")),
                clientId = "client-${UUID.randomUUID()}",
                serviceAccountTokenFile = tokenFileWith(projected),
                tokenCaFile = pki.caFile,
                http = grantsHttpClient(pki.caFile, GrantsCa.REALM),
                limit = Duration.ofMillis(400),
            )

            val token = exchange.accessToken(Deadline.afterMillis(2000))

            assertEquals(access, token)
            assertEquals(2, calls.get())
        } finally {
            tokenServer.close()
        }
    }

    @Test
    fun `refuses to give out a token that an invalidation rejected while its exchange was in flight`() {
        val pki = pki()
        val rejected = accessToken("grants", Instant.now().plusSeconds(300))
        val fresh = accessToken("grants", Instant.now().plusSeconds(600))
        val calls = AtomicInteger(0)
        lateinit var exchange: GrantsTokenExchange
        val tokenServer = TestHttps(pki) { request ->
            request.requestBody.readAllBytes()
            val call = calls.incrementAndGet()
            if (call == 2) exchange.invalidate()
            val issued = if (call >= 3) fresh else rejected
            answerJson(request, 200, """{"access_token":"$issued","expires_in":300}""")
        }
        try {
            exchange = GrantsTokenExchange(
                tokenEndpoint = JavaUri.create(tokenServer.url("/token")),
                clientId = "client-${UUID.randomUUID()}",
                serviceAccountTokenFile = tokenFileWith("projected-${UUID.randomUUID()}"),
                tokenCaFile = pki.caFile,
                http = grantsHttpClient(pki.caFile, GrantsCa.REALM),
            )
            val deadline = Deadline.afterMillis(5000)
            assertEquals(rejected, exchange.accessToken(deadline))
            exchange.invalidate()

            val failure = assertThrows(GrantsFailure::class.java) { exchange.accessToken(deadline) }

            assertEquals(2, calls.get())
            assertFalse(failure.message!!.contains(rejected), failure.message)
            assertFalse(failure.fix!!.contains(rejected), failure.fix)
            assertEquals(
                "Grants refused an earlier access token while this one was being fetched, so the provider discards this one",
                failure.message,
            )
            assertEquals("Retry the fetch.", failure.fix)

            assertEquals(fresh, exchange.accessToken(deadline))
            assertEquals(3, calls.get())
        } finally {
            tokenServer.close()
        }
    }

    @Test
    fun `names the client and assertion settings, not the token endpoint, when the token endpoint refuses the assertion with 400`() {
        val pki = pki()
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 400, """{"error":"invalid_client"}""")
        }
        try {
            val settings = GrantsSettings.from(
                env(
                    tokenEndpoint = tokenServer.url("/token"),
                    grantsUrl = "https://127.0.0.1:9/",
                    caFile = pki.caFile,
                    clientId = "client-${UUID.randomUUID()}",
                    serviceAccountTokenFile = tokenFileWith("projected-${UUID.randomUUID()}"),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertEquals("the token endpoint refused the client assertion or request with status 400", failure.message)
            assertTrue(failure.fix!!.contains(CLIENT_ID), failure.fix)
            assertTrue(failure.fix!!.contains(SERVICE_ACCOUNT_TOKEN_FILE), failure.fix)
            assertFalse(failure.fix!!.contains(TOKEN_ENDPOINT), failure.fix)
            assertFalse(failure.retryable)
        } finally {
            tokenServer.close()
        }
    }

    @Test
    fun `names a TLS failure of the token endpoint and does not retry it when no token CA file is set`() {
        val pki = pki()
        val tokenServer = TestHttps(pki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 200, "{}")
        }
        try {
            val settings = GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://127.0.0.1:9/",
                    TOKEN_ENDPOINT to tokenServer.url("/token"),
                    CLIENT_ID to "client-${UUID.randomUUID()}",
                    SERVICE_ACCOUNT_TOKEN_FILE to tokenFileWith("projected-${UUID.randomUUID()}").toString(),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertTrue(
                failure.message!!.startsWith("The TLS connection to the token endpoint was refused: "),
                failure.message,
            )
            assertFalse(failure.retryable)
            assertTrue(failure.fix!!.contains(GrantsSettings.TOKEN_CA_FILE), failure.fix)
        } finally {
            tokenServer.close()
        }
    }

    @Test
    fun `trusts each address only through its own CA file, and the realm CA never passes the Grants certificate`() {
        val grantsPki = pki()
        val realmPki = pki()
        val grantsServer = TestHttps(grantsPki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 200, activeIdentity())
        }
        val realmServer = TestHttps(realmPki) { exchange ->
            exchange.requestBody.readAllBytes()
            answerJson(exchange, 200, """{"access_token":"${accessToken("grants", Instant.now().plusSeconds(300))}","expires_in":300}""")
        }
        fun settingsWith(grantsCa: Path, realmCa: Path?): GrantsSettings = GrantsSettings.from(
            buildMap<String, String> {
                put(GrantsSettings.URL, grantsServer.url("/"))
                put(GrantsSettings.CA_FILE, grantsCa.toString())
                put(TOKEN_ENDPOINT, realmServer.url("/token"))
                put(CLIENT_ID, "client-${UUID.randomUUID()}")
                put(SERVICE_ACCOUNT_TOKEN_FILE, tokenFileWith("projected-${UUID.randomUUID()}").toString())
                if (realmCa != null) put(GrantsSettings.TOKEN_CA_FILE, realmCa.toString())
            },
        )
        try {
            val identity = settingsWith(grantsPki.caFile, realmPki.caFile).workerGrants().findBySandbox("alpha")
            assertEquals("worker-alpha", identity!!.workerIdentityId)

            val grantsCaForRealm = assertThrows(GrantsFailure::class.java) {
                settingsWith(grantsPki.caFile, null).workerGrants().findBySandbox("alpha")
            }
            assertTrue(grantsCaForRealm.message!!.startsWith("The TLS connection to the token endpoint was refused: "), grantsCaForRealm.message)
            assertTrue(grantsCaForRealm.fix!!.contains(GrantsSettings.TOKEN_CA_FILE), grantsCaForRealm.fix)

            val realmCaForGrants = assertThrows(GrantsFailure::class.java) {
                settingsWith(realmPki.caFile, realmPki.caFile).workerGrants().findBySandbox("alpha")
            }
            assertTrue(realmCaForGrants.message!!.startsWith("The TLS connection to Grants was refused: "), realmCaForGrants.message)
            assertTrue(realmCaForGrants.fix!!.contains(GrantsSettings.CA_FILE), realmCaForGrants.fix)
        } finally {
            grantsServer.close()
            realmServer.close()
        }
    }
}

private class ScriptedClient(
    private val answers: List<() -> CompletableFuture<HttpResponse<String>>>,
) : HttpClient() {
    var calls = 0
        private set

    override fun cookieHandler(): Optional<CookieHandler> = Optional.empty()
    override fun connectTimeout(): Optional<Duration> = Optional.empty()
    override fun followRedirects(): HttpClient.Redirect = HttpClient.Redirect.NEVER
    override fun proxy(): Optional<ProxySelector> = Optional.empty()
    override fun sslContext(): SSLContext = SSLContext.getDefault()
    override fun sslParameters(): SSLParameters = SSLParameters()
    override fun authenticator(): Optional<Authenticator> = Optional.empty()
    override fun version(): HttpClient.Version = HttpClient.Version.HTTP_1_1
    override fun executor(): Optional<Executor> = Optional.empty()

    override fun <T> send(request: HttpRequest, responseBodyHandler: HttpResponse.BodyHandler<T>): HttpResponse<T> =
        throw UnsupportedOperationException("the token exchange only sends asynchronously")

    @Synchronized
    override fun <T> sendAsync(
        request: HttpRequest,
        responseBodyHandler: HttpResponse.BodyHandler<T>,
    ): CompletableFuture<HttpResponse<T>> {
        val answer = answers[calls]
        calls += 1
        @Suppress("UNCHECKED_CAST")
        return answer() as CompletableFuture<HttpResponse<T>>
    }

    override fun <T> sendAsync(
        request: HttpRequest,
        responseBodyHandler: HttpResponse.BodyHandler<T>,
        pushPromiseHandler: HttpResponse.PushPromiseHandler<T>?,
    ): CompletableFuture<HttpResponse<T>> = sendAsync(request, responseBodyHandler)
}

private class FakeResponse(private val status: Int, private val text: String) : HttpResponse<String> {
    override fun statusCode(): Int = status
    override fun body(): String = text
    override fun headers(): HttpHeaders = HttpHeaders.of(emptyMap<String, List<String>>()) { _, _ -> true }
    override fun request(): HttpRequest = HttpRequest.newBuilder(JavaUri.create("https://example.test/")).build()
    override fun previousResponse(): Optional<HttpResponse<String>> = Optional.empty()
    override fun sslSession(): Optional<SSLSession> = Optional.empty()
    override fun uri(): JavaUri = JavaUri.create("https://example.test/")
    override fun version(): HttpClient.Version = HttpClient.Version.HTTP_1_1
}
