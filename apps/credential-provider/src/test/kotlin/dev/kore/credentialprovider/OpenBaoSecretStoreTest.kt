package dev.kore.credentialprovider

import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import com.sun.net.httpserver.HttpsConfigurator
import com.sun.net.httpserver.HttpsServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyFactory
import java.security.KeyStore
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext

class OpenBaoSecretStoreTest {
    @TempDir
    lateinit var dir: Path

    private lateinit var stand: OpenBaoStandIn

    @BeforeEach
    fun start() {
        stand = OpenBaoStandIn()
        stand.start()
    }

    @AfterEach
    fun stop() {
        stand.close()
    }

    private fun store(tokenFile: Path = writeToken(freshSecret()), timeout: Duration = Duration.ofSeconds(3)): OpenBaoSecretStore = OpenBaoSecretStore(
        OpenBaoSettings(
            address = java.net.URI.create(stand.url),
            caFile = null,
            authMount = "kubernetes",
            role = "kore-credential-provider",
            tokenFile = tokenFile,
            kvMount = "secret",
            pathPrefix = "kore-workers",
            timeout = timeout,
        ),
    )

    private fun writeToken(text: String): Path = Files.writeString(dir.resolve("token-${System.nanoTime()}"), text)

    @Test
    fun `reads the value below the worker path of the suborg`() {
        val secret = freshSecret()
        stand.readBody = """{"data":{"data":{"value":"$secret"}}}"""

        val value = store().read("acme", "payments")

        assertEquals(secret, String(value!!, StandardCharsets.UTF_8))
        assertEquals(listOf("GET /v1/secret/data/kore-workers/acme/payments"), stand.requests.filter { it.startsWith("GET") })
    }

    @Test
    fun `sends no request for a name that is not one DNS label`() {
        val store = store()

        assertThrows(IllegalArgumentException::class.java) { store.read("Acme", "payments") }
        assertThrows(IllegalArgumentException::class.java) { store.read("acme", "pay.ments") }

        assertTrue(stand.requests.isEmpty())
    }

    @Test
    fun `gives no value for status 404`() {
        stand.readStatus = 404

        assertNull(store().read("acme", "payments"))
    }

    @Test
    fun `gives a store failure for a redirect, and sends no token to the target`() {
        val target = RecordingServer()
        target.start()
        try {
            stand.readStatus = 302
            stand.readLocation = "http://127.0.0.1:${target.port}/elsewhere"

            assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

            assertTrue(target.requests.isEmpty())
        } finally {
            target.close()
        }
    }

    @Test
    fun `names the health of OpenBao for a status that is not a refusal`() {
        stand.readStatus = 503

        val failure = assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

        assertTrue(failure.fix.orEmpty().contains("unsealed and healthy"))
    }

    @Test
    fun `names the policy for a refusal of the read`() {
        stand.readStatus = 403

        val failure = assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

        assertTrue(failure.fix.orEmpty().contains("policy of the provider"))
    }

    @Test
    fun `names the CA file setting when the CA file holds no certificate`() {
        val caFile = Files.writeString(dir.resolve("ca.pem"), "not a certificate")

        val failure = assertThrows(StoreFailure::class.java) { OpenBaoSecretStore(settingsWithCa(caFile)) }

        assertTrue(failure.message.orEmpty().contains("CA file"))
        assertTrue(failure.fix.orEmpty().contains("KORE_CREDENTIAL_PROVIDER_OPENBAO_CA_FILE"))
    }

    @Test
    fun `names the CA file setting when the CA file holds a block that is not a certificate`() {
        val caFile = Files.writeString(dir.resolve("ca.pem"), "-----BEGIN CERTIFICATE-----\nQUFBQQ==\n-----END CERTIFICATE-----\n")

        val failure = assertThrows(StoreFailure::class.java) { OpenBaoSecretStore(settingsWithCa(caFile)) }

        assertTrue(failure.fix.orEmpty().contains("KORE_CREDENTIAL_PROVIDER_OPENBAO_CA_FILE"))
    }

    @Test
    fun `names the CA file setting when the server certificate is not signed by the CA file`() {
        val serverPki = TestPki(Files.createDirectories(dir.resolve("server")))
        val otherPki = TestPki(Files.createDirectories(dir.resolve("other")))
        val https = HttpsStandIn(serverPki.bundle)
        try {
            val store = OpenBaoSecretStore(settingsWithCa(otherPki.caFile, "https://127.0.0.1:${https.port}"))

            val failure = assertThrows(StoreFailure::class.java) { store.read("acme", "payments") }

            assertTrue(failure.message.orEmpty().contains("TLS"))
            assertTrue(failure.fix.orEmpty().contains("KORE_CREDENTIAL_PROVIDER_OPENBAO_CA_FILE"))
        } finally {
            https.close()
        }
    }

    private fun settingsWithCa(caFile: Path, address: String = stand.url): OpenBaoSettings = OpenBaoSettings(
        address = java.net.URI.create(address),
        caFile = caFile,
        authMount = "kubernetes",
        role = "kore-credential-provider",
        tokenFile = writeToken(freshSecret()),
        kvMount = "secret",
        pathPrefix = "kore-workers",
        timeout = Duration.ofSeconds(3),
    )

    @Test
    fun `keeps the value and the token out of each error message`() {
        val secret = freshSecret()
        stand.readStatus = 500
        stand.readBody = """{"errors":["$secret"]}"""

        val failure = assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

        assertFalse(failure.message.orEmpty().contains(secret))
        assertFalse(failure.message.orEmpty().contains(stand.token))

        stand.readStatus = 200
        stand.readBody = """{"data":{"data":{"value":"$secret\nsecond"}}}"""

        val lineBreak = assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

        assertFalse(lineBreak.message.orEmpty().contains(secret))
    }

    @Test
    fun `passes a runtime fault of the exchange on, so it never gives a value`() {
        val store = OpenBaoSecretStore(
            OpenBaoSettings(
                address = java.net.URI.create(stand.url),
                caFile = null,
                authMount = "kubernetes",
                role = "kore-credential-provider",
                tokenFile = writeToken(freshSecret()),
                kvMount = "secret",
                pathPrefix = "kore-workers",
                timeout = Duration.ofSeconds(3),
            ),
            http = FaultingHttpClient(),
        )

        assertThrows(StoreFault::class.java) { store.read("acme", "payments") }
    }

    @Test
    fun `sends the login and the read to OpenBao with no proxy, even when the JVM names one`() {
        val proxy = RecordingServer()
        proxy.start()
        stand.readBody = """{"data":{"data":{"value":"${freshSecret()}"}}}"""
        System.setProperty("http.proxyHost", "127.0.0.1")
        System.setProperty("http.proxyPort", proxy.port.toString())
        System.setProperty("http.nonProxyHosts", "")
        try {
            store().read("acme", "payments")
        } finally {
            System.clearProperty("http.proxyHost")
            System.clearProperty("http.proxyPort")
            System.clearProperty("http.nonProxyHosts")
            proxy.close()
        }

        assertEquals(2, stand.requests.size)
        assertTrue(proxy.requests.isEmpty())
    }

    @Test
    fun `gives a store failure for a stored empty string, and names the secrets API as the fix`() {
        stand.readBody = """{"data":{"data":{"value":""}}}"""

        val failure = assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

        assertTrue(failure.message.orEmpty().contains("empty"))
        assertTrue(failure.fix.orEmpty().contains("secrets API"))
    }

    @Test
    fun `names the token file setting when the token file cannot be read`() {
        val failure = assertThrows(StoreFailure::class.java) {
            store(dir.resolve("missing-token")).read("acme", "payments")
        }

        assertTrue(failure.message.orEmpty().contains("token file"))
        assertTrue(failure.fix.orEmpty().contains("KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE"))
    }

    @Test
    fun `gives unavailable and one decision line when OpenBao fails the read`() {
        stand.readStatus = 500
        val lines = mutableListOf<String>()
        val grants = object : WorkerGrants {
            override fun findBySandbox(sandboxId: String, deadline: Deadline): WorkerIdentity = WorkerIdentity(
                workerIdentityId = "worker-alpha",
                suborg = "acme",
                secretNames = setOf("payments"),
                endsAt = Instant.parse("2099-01-01T00:00:00Z"),
                state = IdentityState.ACTIVE,
            )
        }
        val provider = CredentialProvider(grants, store(), "ate-demo-sandbox", Clock.systemUTC(), lines::add)

        val result = provider.fetch(
            "ate-secret://kore/acme/payments",
            "spiffe://substrate-actor.local/actor/ate-demo-sandbox/sandbox-alpha",
        )

        assertInstanceOf(FetchResult.Unavailable::class.java, result)
        assertEquals(1, lines.size)
        assertTrue(lines.single().contains("SecretStore failed to answer"))
    }

    @Test
    fun `refuses a client token that is not printable ASCII, and names no token`() {
        val secret = "tok-${java.util.UUID.randomUUID()}"
        for (bad in listOf("\r", "\n", "\u0001", "\u20ac")) {
            stand.loginToken = secret + bad

            val failure = assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

            assertNull(failure.cause)
            assertFalse(failure.message.orEmpty().contains(secret))
            assertFalse(failure.fix.orEmpty().contains(secret))
        }
    }

    @Test
    fun `refuses a token file under the ServiceAccount directory, by its real path`() {
        val serviceAccount = Files.createDirectories(dir.resolve("serviceaccount"))
        val tokenFile = Files.writeString(serviceAccount.resolve("token"), freshSecret())

        val failure = assertThrows(StoreFailure::class.java) {
            storeRefusing(tokenFile, listOf(serviceAccount)).read("acme", "payments")
        }

        assertTrue(failure.message.orEmpty().contains("ServiceAccount"))
    }

    @Test
    fun `refuses a symlink that leads into the ServiceAccount directory`() {
        val serviceAccount = Files.createDirectories(dir.resolve("serviceaccount"))
        val target = Files.writeString(serviceAccount.resolve("token"), freshSecret())
        val link = Files.createSymbolicLink(dir.resolve("link-token"), target)

        val failure = assertThrows(StoreFailure::class.java) {
            storeRefusing(link, listOf(serviceAccount)).read("acme", "payments")
        }

        assertTrue(failure.message.orEmpty().contains("ServiceAccount"))
    }

    @Test
    fun `refuses the default ServiceAccount token paths, before it reads the file`() {
        for (path in listOf("/run/secrets/kubernetes.io/serviceaccount/token", "/var/run/secrets/kubernetes.io/serviceaccount/token")) {
            val failure = assertThrows(StoreFailure::class.java) {
                storeRefusing(Path.of(path)).read("acme", "payments")
            }
            assertTrue(failure.message.orEmpty().contains("ServiceAccount"))
        }
    }

    @Test
    fun `reports an empty stored value as unavailable, and gives no value`() {
        stand.readBody = """{"data":{"data":{"value":""}}}"""
        val grants = object : WorkerGrants {
            override fun findBySandbox(sandboxId: String, deadline: Deadline): WorkerIdentity = WorkerIdentity(
                workerIdentityId = "worker-alpha",
                suborg = "acme",
                secretNames = setOf("payments"),
                endsAt = Instant.parse("2099-01-01T00:00:00Z"),
                state = IdentityState.ACTIVE,
            )
        }
        val lines = mutableListOf<String>()
        val provider = CredentialProvider(grants, store(), "ate-demo-sandbox", Clock.systemUTC(), lines::add)

        val result = provider.fetch(
            "ate-secret://kore/acme/payments",
            "spiffe://substrate-actor.local/actor/ate-demo-sandbox/sandbox-alpha",
        )

        assertInstanceOf(FetchResult.Unavailable::class.java, result)
        assertTrue(lines.single().contains("result=unavailable"))
    }

    private fun storeRefusing(
        tokenFile: Path,
        refusedDirs: List<Path> = OpenBaoSecretStore.SERVICE_ACCOUNT_DIRS,
    ): OpenBaoSecretStore = OpenBaoSecretStore(
        OpenBaoSettings(
            address = java.net.URI.create(stand.url),
            caFile = null,
            authMount = "kubernetes",
            role = "kore-credential-provider",
            tokenFile = tokenFile,
            kvMount = "secret",
            pathPrefix = "kore-workers",
            timeout = Duration.ofSeconds(3),
        ),
        refusedTokenDirs = refusedDirs,
    )

    @Test
    fun `reads the service account token again for each login`() {
        val tokenFile = writeToken(freshSecret())
        val store = store(tokenFile)
        stand.readBody = """{"data":{"data":{"value":"${freshSecret()}"}}}"""
        store.read("acme", "payments")
        val rotated = freshSecret()
        Files.writeString(tokenFile, rotated)

        store.read("acme", "payments")

        assertEquals(2, stand.logins.size)
        assertTrue(stand.logins.last().contains(rotated))
    }

    @Test
    fun `gives a store failure when the read stalls after its headers`() {
        stand.stalled = "read"

        val started = System.nanoTime()
        val failure = assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(6))
        assertTrue(failure.message.orEmpty().contains("did not answer within the time limit"))
    }

    @Test
    fun `gives a store failure when the login stalls after its headers`() {
        stand.stalled = "login"

        val started = System.nanoTime()
        val failure = assertThrows(StoreFailure::class.java) { store().read("acme", "payments") }

        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(6))
        assertTrue(failure.message.orEmpty().contains("did not answer within the time limit"))
    }

    @Test
    fun `gives up at the caller's deadline when the login stalls, and sends no read`() {
        stand.stalled = "login"
        val store = store()
        val deadline = Deadline.afterMillis(500)

        val started = System.nanoTime()
        val failure = assertThrows(StoreFailure::class.java) { store.read("acme", "payments", deadline) }

        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(2))
        assertTrue(failure.message.orEmpty().contains("did not answer within the time limit"))
        assertTrue(stand.requests.none { it.startsWith("GET") }, stand.requests.toString())
    }

    @Test
    fun `gives up at its own short timeout when the login stalls, with no caller deadline`() {
        stand.stalled = "login"

        val started = System.nanoTime()
        val failure = assertThrows(StoreFailure::class.java) { store(timeout = Duration.ofMillis(300)).read("acme", "payments") }

        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(2))
        assertTrue(failure.message.orEmpty().contains("did not answer within the time limit"))
    }
}

private class HttpsStandIn(bundle: Path) : AutoCloseable {
    private val server = HttpsServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val port: Int
        get() = server.address.port

    init {
        val blocks = pemBlocks(Files.readString(bundle))
        val certificate = certificateOf(blocks.single { it.first == "CERTIFICATE" }.second)
        val key = KeyFactory.getInstance("EC")
            .generatePrivate(PKCS8EncodedKeySpec(blocks.single { it.first == "PRIVATE KEY" }.second))
        val keys = KeyStore.getInstance("PKCS12").apply {
            load(null, null)
            setKeyEntry("server", key, CharArray(0), arrayOf(certificate))
        }
        val factory = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
            .apply { init(keys, CharArray(0)) }
        val context = SSLContext.getInstance("TLS").apply { init(factory.keyManagers, null, null) }
        server.httpsConfigurator = HttpsConfigurator(context)
        server.createContext("/") { exchange ->
            exchange.sendResponseHeaders(200, -1)
            exchange.close()
        }
        server.start()
    }

    override fun close() {
        server.stop(0)
    }
}

private class RecordingServer : AutoCloseable {
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val requests = CopyOnWriteArrayList<String>()
    val port: Int
        get() = server.address.port

    fun start() {
        server.createContext("/") { exchange ->
            requests += "${exchange.requestMethod} ${exchange.requestURI}"
            exchange.sendResponseHeaders(502, -1)
            exchange.close()
        }
        server.start()
    }

    override fun close() {
        server.stop(0)
    }
}

private class StoreFault : RuntimeException("the client has a fault")

private class FaultingHttpClient : java.net.http.HttpClient() {
    override fun cookieHandler(): java.util.Optional<java.net.CookieHandler> = java.util.Optional.empty()
    override fun connectTimeout(): java.util.Optional<Duration> = java.util.Optional.empty()
    override fun followRedirects(): Redirect = Redirect.NEVER
    override fun proxy(): java.util.Optional<java.net.ProxySelector> = java.util.Optional.empty()
    override fun sslContext(): javax.net.ssl.SSLContext = javax.net.ssl.SSLContext.getDefault()
    override fun sslParameters(): javax.net.ssl.SSLParameters = javax.net.ssl.SSLParameters()
    override fun authenticator(): java.util.Optional<java.net.Authenticator> = java.util.Optional.empty()
    override fun version(): Version = Version.HTTP_1_1
    override fun executor(): java.util.Optional<java.util.concurrent.Executor> = java.util.Optional.empty()

    override fun <T> send(request: java.net.http.HttpRequest, handler: java.net.http.HttpResponse.BodyHandler<T>): java.net.http.HttpResponse<T> =
        throw StoreFault()

    override fun <T> sendAsync(
        request: java.net.http.HttpRequest,
        handler: java.net.http.HttpResponse.BodyHandler<T>,
    ): java.util.concurrent.CompletableFuture<java.net.http.HttpResponse<T>> =
        java.util.concurrent.CompletableFuture.failedFuture(StoreFault())

    override fun <T> sendAsync(
        request: java.net.http.HttpRequest,
        handler: java.net.http.HttpResponse.BodyHandler<T>,
        pushPromiseHandler: java.net.http.HttpResponse.PushPromiseHandler<T>?,
    ): java.util.concurrent.CompletableFuture<java.net.http.HttpResponse<T>> =
        java.util.concurrent.CompletableFuture.failedFuture(StoreFault())
}

private class OpenBaoStandIn : AutoCloseable {
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val token = "token-${java.util.UUID.randomUUID()}"
    val requests = CopyOnWriteArrayList<String>()
    val logins = CopyOnWriteArrayList<String>()
    @Volatile var readStatus = 200
    @Volatile var readBody = ""
    @Volatile var readLocation: String? = null
    @Volatile var stalled = ""
    @Volatile var loginToken: String? = null
    private val release = CountDownLatch(1)

    val url: String
        get() = "http://127.0.0.1:${server.address.port}"

    fun start() {
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            requests += "${exchange.requestMethod} $path"
            val kind = when {
                exchange.requestMethod == "POST" && path == "/v1/auth/kubernetes/login" -> "login"
                exchange.requestMethod == "GET" && path.startsWith("/v1/secret/data/kore-workers/") -> "read"
                else -> ""
            }
            if (kind.isNotEmpty() && kind == stalled) {
                exchange.sendResponseHeaders(200, 1000)
                exchange.responseBody.write("{".toByteArray())
                exchange.responseBody.flush()
                release.await(10, TimeUnit.SECONDS)
                exchange.close()
                return@createContext
            }
            val answer: Triple<Int, String, String?> = when {
                exchange.requestMethod == "POST" && path == "/v1/auth/kubernetes/login" -> {
                    logins += String(exchange.requestBody.readBytes(), StandardCharsets.UTF_8)
                    Triple(200, ObjectMapper().writeValueAsString(mapOf("auth" to mapOf("client_token" to (loginToken ?: token)))), null)
                }
                exchange.requestMethod == "GET" && path.startsWith("/v1/secret/data/kore-workers/") ->
                    if (exchange.requestHeaders.getFirst("X-Vault-Token") == token) {
                        Triple(readStatus, readBody, readLocation)
                    } else {
                        Triple(403, "", null)
                    }
                else -> Triple(404, "", null)
            }
            answer.third?.let { exchange.responseHeaders.add("Location", it) }
            val bytes = answer.second.toByteArray(StandardCharsets.UTF_8)
            exchange.sendResponseHeaders(answer.first, if (bytes.isEmpty()) -1 else bytes.size.toLong())
            if (bytes.isNotEmpty()) exchange.responseBody.use { it.write(bytes) }
            exchange.close()
        }
        server.start()
    }

    override fun close() {
        release.countDown()
        server.stop(0)
    }
}
