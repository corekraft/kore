package dev.kore.credentialprovider

import com.sun.net.httpserver.HttpServer
import com.sun.net.httpserver.HttpsConfigurator
import com.sun.net.httpserver.HttpsServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.net.Authenticator
import java.net.CookieHandler
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.ServerSocket
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyFactory
import java.security.KeyStore
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Duration
import java.time.Instant
import java.util.Optional
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLParameters

private class ClientFault : RuntimeException("the client has a fault")

private class FaultingClient : HttpClient() {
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
        throw ClientFault()

    override fun <T> sendAsync(
        request: HttpRequest,
        responseBodyHandler: HttpResponse.BodyHandler<T>,
    ): CompletableFuture<HttpResponse<T>> = CompletableFuture.failedFuture(ClientFault())

    override fun <T> sendAsync(
        request: HttpRequest,
        responseBodyHandler: HttpResponse.BodyHandler<T>,
        pushPromiseHandler: HttpResponse.PushPromiseHandler<T>?,
    ): CompletableFuture<HttpResponse<T>> = CompletableFuture.failedFuture(ClientFault())
}

class GrantsWorkerGrantsTest {
    @TempDir
    lateinit var dir: Path

    private lateinit var server: HttpServer

    @Volatile
    private var askedQuery: String? = null

    @Volatile
    private var askedAuthorization: String? = null

    private val release = CountDownLatch(1)

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.start()
    }

    @AfterEach
    fun stop() {
        release.countDown()
        server.stop(0)
    }

    private fun answer(status: Int, body: String = "", location: String? = null) {
        server.createContext("/api/v1/worker-identities") { exchange ->
            askedQuery = exchange.requestURI.rawQuery
            askedAuthorization = exchange.requestHeaders.getFirst("Authorization")
            location?.let { exchange.responseHeaders.add("Location", it) }
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
            if (bytes.isNotEmpty()) exchange.responseBody.use { it.write(bytes) }
            exchange.close()
        }
    }

    private fun grants(limit: Duration = Duration.ofMillis(3500), bearerToken: () -> String? = { null }) =
        GrantsWorkerGrants(
            java.net.URI.create("http://127.0.0.1:${server.address.port}/"),
            { _: Deadline -> bearerToken() },
            limit = limit,
        )

    @Test
    fun `reads the identity from the six fields of the answer that Grants gives, with the sandbox id among them`() {
        answer(
            200,
            """{"workerIdentityId":"worker-alpha","sandboxId":"alpha","suborg":"acme","state":"active",""" +
                """"expiresAt":"2026-12-22T11:00:00Z","secrets":["payments"]}""",
        )

        val identity = grants().findBySandbox("alpha")!!

        assertEquals("worker-alpha", identity.workerIdentityId)
        assertEquals("acme", identity.suborg)
        assertEquals(setOf("payments"), identity.secretNames)
        assertEquals(IdentityState.ACTIVE, identity.state)
    }

    private fun activeBody(state: String = "active") =
        """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],""" +
            """"expiresAt":"2026-12-22T11:00:00Z","state":"$state"}"""

    @Test
    fun `reads the worker identity of an active sandbox`() {
        answer(200, activeBody())

        val identity = grants().findBySandbox("alpha")!!

        assertEquals("worker-alpha", identity.workerIdentityId)
        assertEquals("acme", identity.suborg)
        assertEquals(setOf("payments"), identity.secretNames)
        assertEquals(Instant.parse("2026-12-22T11:00:00Z"), identity.endsAt)
        assertEquals(IdentityState.ACTIVE, identity.state)
    }

    @Test
    fun `asks Grants for the named sandbox and sends the bearer token`() {
        answer(200, activeBody())
        val token = "token-${UUID.randomUUID()}"

        grants { token }.findBySandbox("alpha")

        assertEquals("sandboxId=alpha", askedQuery)
        assertEquals("Bearer $token", askedAuthorization)
    }

    @Test
    fun `returns no identity for a sandbox Grants does not know`() {
        answer(404, """{"message":"No worker identity has sandbox id `alpha`."}""")

        assertNull(grants().findBySandbox("alpha"))
    }

    @Test
    fun `maps a revoked identity to REVOKED with no live secret names`() {
        answer(200, activeBody("revoked"))

        val identity = grants().findBySandbox("alpha")!!

        assertEquals(IdentityState.REVOKED, identity.state)
        assertEquals("worker-alpha", identity.workerIdentityId)
        assertEquals(emptySet<String>(), identity.secretNames)
    }

    @Test
    fun `maps an expired identity to EXPIRED with no live secret names`() {
        answer(
            200,
            """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],""" +
                """"expiresAt":"2026-12-22T09:00:00Z","state":"expired"}""",
        )

        val identity = grants().findBySandbox("alpha")!!

        assertEquals(IdentityState.EXPIRED, identity.state)
        assertEquals(emptySet<String>(), identity.secretNames)
    }

    @Test
    fun `maps a state it does not know to UNKNOWN with no live secret names`() {
        answer(200, activeBody("suspended"))

        val identity = grants().findBySandbox("alpha")!!

        assertEquals(IdentityState.UNKNOWN, identity.state)
        assertEquals(emptySet<String>(), identity.secretNames)
    }

    @Test
    fun `maps a state word of free text to UNKNOWN, so no part of the word is kept`() {
        answer(200, activeBody("Revoked; forged log line"))

        val identity = grants().findBySandbox("alpha")!!

        assertEquals(IdentityState.UNKNOWN, identity.state)
    }

    @Test
    fun `fails on a redirect instead of following it`() {
        var followed = false
        server.createContext("/elsewhere") { exchange ->
            followed = true
            val bytes = activeBody().toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
            exchange.close()
        }
        answer(302, location = "http://127.0.0.1:${server.address.port}/elsewhere")

        assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }
        assertFalse(followed)
    }

    @Test
    fun `refuses an answer with no state, so it is not read as a revoked identity`() {
        answer(
            200,
            """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],""" +
                """"expiresAt":"2026-12-22T11:00:00Z"}""",
        )

        assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }
    }

    @Test
    fun `fails as a port failure when the answer stalls after its headers`() {
        server.createContext("/api/v1/worker-identities") { exchange ->
            exchange.sendResponseHeaders(200, 1000)
            exchange.responseBody.write("{".toByteArray())
            exchange.responseBody.flush()
            release.await(10, TimeUnit.SECONDS)
            exchange.close()
        }
        val started = System.nanoTime()

        val failure = assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }

        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(8))
        assertTrue(failure.message!!.contains("did not finish answering"))
    }

    @Test
    fun `gives up at the caller's deadline when the answer stalls, before its own limit`() {
        server.createContext("/api/v1/worker-identities") { exchange ->
            exchange.sendResponseHeaders(200, 1000)
            exchange.responseBody.write("{".toByteArray())
            exchange.responseBody.flush()
            release.await(10, TimeUnit.SECONDS)
            exchange.close()
        }
        val grants = grants()
        val deadline = Deadline.afterMillis(500)
        val started = System.nanoTime()

        val failure = assertThrows(GrantsFailure::class.java) { grants.findBySandbox("alpha", deadline) }

        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(2))
        assertTrue(failure.message!!.contains("did not finish answering"))
    }

    @Test
    fun `gives up at its own short limit when the answer stalls, with no caller deadline`() {
        server.createContext("/api/v1/worker-identities") { exchange ->
            exchange.sendResponseHeaders(200, 1000)
            exchange.responseBody.write("{".toByteArray())
            exchange.responseBody.flush()
            release.await(10, TimeUnit.SECONDS)
            exchange.close()
        }
        val started = System.nanoTime()

        val failure = assertThrows(GrantsFailure::class.java) { grants(limit = Duration.ofMillis(300)).findBySandbox("alpha") }

        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(2))
        assertTrue(failure.message!!.contains("did not finish answering"))
    }

    @Test
    fun `passes a runtime fault of the exchange on, so it never gives an identity`() {
        val client = FaultingClient()

        assertThrows(ClientFault::class.java) {
            GrantsWorkerGrants(java.net.URI.create("http://127.0.0.1:9/"), http = client).findBySandbox("alpha")
        }
    }

    @Test
    fun `a failed read is a port failure`() {
        answer(302, location = "http://127.0.0.1:9/elsewhere")

        assertThrows(PortFailure::class.java) { grants().findBySandbox("alpha") }
    }

    @Test
    fun `fails as a port failure when Grants cannot be reached`() {
        val closed = ServerSocket(0).use { it.localPort }
        val unreachable = GrantsWorkerGrants(java.net.URI.create("http://127.0.0.1:$closed/"))

        assertThrows(PortFailure::class.java) { unreachable.findBySandbox("alpha") }
    }

    @Test
    fun `fails with a fail-closed answer when Grants answers a body that is not an identity`() {
        answer(200, "not json")

        assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }
    }

    @Test
    fun `names the token variable when Grants refuses the token`() {
        answer(401, """{"message":"unauthorized"}""")

        val failure = assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }

        assertTrue(failure.fix!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_FILE"))
    }

    @Test
    fun `names the token variable when the token file cannot be read`() {
        answer(200, activeBody())
        val settings = GrantsSettings.from(
            mapOf(
                GrantsSettings.URL to "https://127.0.0.1:${server.address.port}/",
                GrantsSettings.TOKEN_FILE to "/no/such/directory/token",
            ),
        )

        val failure = assertThrows(GrantsFailure::class.java) { settings.workerGrants().findBySandbox("alpha") }

        assertTrue(failure.fix!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_FILE"))
    }

    @Test
    fun `refuses a token that is not a header value, and leaves the token out of the failure`() {
        val token = "bad\ntoken-${UUID.randomUUID()}"

        val failure = assertThrows(GrantsFailure::class.java) { grants { token }.findBySandbox("alpha") }

        assertFalse(failure.message!!.contains("token-"))
        assertFalse(failure.fix!!.contains("token-"))
        assertTrue(failure.fix!!.contains("KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_FILE"))
        assertNull(askedQuery)
    }

    @Test
    fun `refuses an active identity with no worker identity id, so no secret is released`() {
        answer(
            200,
            """{"suborg":"acme","secrets":["payments"],"expiresAt":"2026-12-22T11:00:00Z","state":"active"}""",
        )

        assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }
    }

    @Test
    fun `refuses an identity whose secret names are not a list of names`() {
        answer(
            200,
            """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":"payments",""" +
                """"expiresAt":"2026-12-22T11:00:00Z","state":"active"}""",
        )

        assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }
    }

    @Test
    fun `refuses an identity whose end time is not an instant`() {
        answer(
            200,
            """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],""" +
                """"expiresAt":"next week","state":"active"}""",
        )

        assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }
    }

    @Test
    fun `accepts a Grants certificate that the CA file of the setting signs`() {
        val pki = TestPki(Files.createDirectories(dir.resolve("grants-ca")))
        val https = grantsHttps(pki)
        try {
            val settings = GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://127.0.0.1:${https.port}/",
                    GrantsSettings.CA_FILE to pki.caFile.toString(),
                ),
            )

            val identity = settings.workerGrants().findBySandbox("alpha")!!

            assertEquals("worker-alpha", identity.workerIdentityId)
        } finally {
            https.close()
        }
    }

    @Test
    fun `refuses a Grants certificate of another CA, names the CA file setting and says what to set`() {
        val pki = TestPki(Files.createDirectories(dir.resolve("grants-server")))
        val other = TestPki(Files.createDirectories(dir.resolve("other-grants-ca")))
        val https = grantsHttps(pki)
        try {
            val settings = GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://127.0.0.1:${https.port}/",
                    GrantsSettings.CA_FILE to other.caFile.toString(),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertTrue(failure.fix.orEmpty().contains(GrantsSettings.CA_FILE), failure.fix)
            assertTrue(failure.fix.orEmpty().contains("CA that signs the certificates of Grants and of the realm"), failure.fix)
        } finally {
            https.close()
        }
    }

    @Test
    fun `keeps the message of main for a TLS failure when the CA file setting is not set`() {
        val pki = TestPki(Files.createDirectories(dir.resolve("no-ca-setting")))
        val https = grantsHttps(pki)
        try {
            val settings = GrantsSettings.from(
                mapOf(GrantsSettings.URL to "https://127.0.0.1:${https.port}/"),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertEquals("Grants could not be reached", failure.message)
            assertEquals(
                "Check that Grants is up at the address in ${GrantsSettings.URL}, then retry the fetch.",
                failure.fix,
            )
        } finally {
            https.close()
        }
    }

    @Test
    fun `names the TLS failure class for an expired Grants certificate when the CA file setting is set`() {
        val pki = TestPki(
            Files.createDirectories(dir.resolve("expired-ca")),
            serverCertificateTime = { now -> now.minus(Duration.ofDays(2)) to now.minus(Duration.ofDays(1)) },
        )
        val https = grantsHttps(pki)
        try {
            val settings = GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://127.0.0.1:${https.port}/",
                    GrantsSettings.CA_FILE to pki.caFile.toString(),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertEquals(tlsFailureText("SSLHandshakeException"), failure.message)
            assertEquals(tlsFailureFix(), failure.fix)
        } finally {
            https.close()
        }
    }

    @Test
    fun `names the TLS failure class for a Grants certificate of another host name when the CA file setting is set`() {
        val pki = TestPki(
            Files.createDirectories(dir.resolve("wrong-host-ca")),
            serverNames = listOf("other-host.example"),
        )
        val https = grantsHttps(pki)
        try {
            val settings = GrantsSettings.from(
                mapOf(
                    GrantsSettings.URL to "https://127.0.0.1:${https.port}/",
                    GrantsSettings.CA_FILE to pki.caFile.toString(),
                ),
            )

            val failure = assertThrows(GrantsFailure::class.java) {
                settings.workerGrants().findBySandbox("alpha")
            }

            assertEquals(tlsFailureText("SSLHandshakeException"), failure.message)
            assertEquals(tlsFailureFix(), failure.fix)
        } finally {
            https.close()
        }
    }

    private fun tlsFailureText(reason: String): String =
        "The TLS connection to Grants was refused: $reason."

    private fun tlsFailureFix(): String =
        "Check that the file in ${GrantsSettings.CA_FILE} holds the CA that signs the certificates of Grants and of the realm, " +
            "that the certificate names the host of ${GrantsSettings.URL}, and that it has not expired."

    private fun grantsHttps(pki: TestPki): GrantsHttps = GrantsHttps(pki)

    private class GrantsHttps(pki: TestPki) : AutoCloseable {
        private val server = HttpsServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val port: Int
            get() = server.address.port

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
            server.createContext("/api/v1/worker-identities") { exchange ->
                val bytes = """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],"expiresAt":"2026-12-22T11:00:00Z","state":"active"}""".toByteArray()
                exchange.sendResponseHeaders(200, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
                exchange.close()
            }
            server.start()
        }

        override fun close() {
            server.stop(0)
        }
    }

    @Test
    fun `sends no read to Grants through a proxy`() {
        val selector = grantsHttpClient().proxy().orElseThrow()

        val route = selector.select(java.net.URI.create("http://credential-grants.kore-credential-provider.svc:8080"))

        assertEquals(listOf(Proxy.NO_PROXY), route)
    }

    @Test
    fun `sends the read to Grants with no proxy, even when the JVM names one`() {
        answer(200, activeBody())
        val proxied = CopyOnWriteArrayList<String>()
        val proxy = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        proxy.createContext("/") { exchange ->
            proxied += exchange.requestURI.toString()
            exchange.sendResponseHeaders(502, -1)
            exchange.close()
        }
        proxy.start()
        System.setProperty("http.proxyHost", "127.0.0.1")
        System.setProperty("http.proxyPort", proxy.address.port.toString())
        System.setProperty("http.nonProxyHosts", "")
        try {
            assertEquals("worker-alpha", grants().findBySandbox("alpha")!!.workerIdentityId)
        } finally {
            System.clearProperty("http.proxyHost")
            System.clearProperty("http.proxyPort")
            System.clearProperty("http.nonProxyHosts")
            proxy.stop(0)
        }

        assertTrue(proxied.isEmpty(), proxied.toString())
    }
}
