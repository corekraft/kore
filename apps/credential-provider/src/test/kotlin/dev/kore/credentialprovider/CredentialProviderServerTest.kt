package dev.kore.credentialprovider

import io.grpc.ManagedChannel
import io.grpc.Status
import io.grpc.StatusRuntimeException
import io.grpc.netty.GrpcSslContexts
import io.grpc.netty.NettyChannelBuilder
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import org.junit.jupiter.api.io.TempDir
import substrate.credprovider.v1.CredentialProviderGrpc
import substrate.credprovider.v1.FetchSecretRequest
import substrate.credprovider.v1.FetchSecretResponse
import java.io.IOException
import java.net.ServerSocket
import java.net.SocketTimeoutException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.cert.Certificate
import java.security.cert.X509Certificate
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.net.ssl.KeyManager
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLServerSocket
import javax.net.ssl.SSLSession
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory

class CredentialProviderServerTest {
    @TempDir
    lateinit var dir: Path

    @Test
    fun `refuses a client with a different SPIFFE identity`() {
        val pki = TestPki(dir)
        val wrong = pki.clientCredentials("spiffe://cluster.local/ns/other/sa/other")
        val grants = FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600)))
        val store = storeHolding(freshSecret())

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, grants, store, wrong) {
                it.fetchSecret(request("alpha"))
            }
        }

        assertEquals(Status.Code.PERMISSION_DENIED, error.status.code)
        assertNull(error.status.description)
        assertTrue(grants.asked.isEmpty(), grants.asked.toString())
        assertTrue(store.reads.isEmpty(), store.reads.toString())
    }

    @Test
    fun `refuses a client with no certificate, before any fetch`() {
        val pki = TestPki(dir)
        val grants = FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600)))
        val store = storeHolding(freshSecret())

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, grants, store, null) {
                it.fetchSecret(request("alpha"))
            }
        }

        assertNotEquals(Status.Code.OK, error.status.code)
        assertTrue(grants.asked.isEmpty(), grants.asked.toString())
        assertTrue(store.reads.isEmpty(), store.reads.toString())
    }

    @Test
    fun `writes a refusal line for a client certificate that the client CA refuses, and the line holds no certificate`() {
        val pki = TestPki(dir)
        val other = TestPki(Files.createDirectory(dir.resolve("other-ca-for-line")))
        val foreign = other.clientCredentials(CLIENT_IDENTITY)
        val lines = mutableListOf<String>()

        assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))), storeHolding(freshSecret()), foreign, lines) {
                it.fetchSecret(request("alpha"))
            }
        }

        val refusals = lines.filter { it.startsWith("A client certificate was refused") }
        assertTrue(refusals.isNotEmpty(), lines.toString())
        val refusal = refusals.distinct().single()
        val fixedText = Regex(
            "A client certificate was refused by the client CA: [A-Za-z]+\\. " +
                "Check that the client certificate is signed by the CA in " +
                Regex.escape(ProviderSettings.CLIENT_CA) +
                " and has not expired\\.",
        )
        assertTrue(fixedText.matches(refusal), refusal)
    }

    @Test
    fun `gives PERMISSION_DENIED to a refused fetch`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, FakeGrants(), storeHolding(freshSecret()), right) { it.fetchSecret(request("alpha")) }
        }

        assertEquals(Status.Code.PERMISSION_DENIED, error.status.code)
        assertEquals("the fetch is refused", error.status.description)
    }

    @Test
    fun `gives UNAVAILABLE with no message to a provider fault, and writes the fault to the log`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        val grants = FakeGrants().apply { failure = IllegalStateException("grants is down") }
        val lines = mutableListOf<String>()

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, grants, storeHolding(freshSecret()), right, lines) { it.fetchSecret(request("alpha")) }
        }

        assertEquals(Status.Code.UNAVAILABLE, error.status.code)
        assertNull(error.status.description)
        assertTrue(lines.any { it.contains("Report this fault") }, lines.toString())
    }

    @Test
    fun `refuses a client certificate from another CA, so it gets no value`() {
        val pki = TestPki(dir)
        val other = TestPki(Files.createDirectory(dir.resolve("other-ca")))
        val foreign = other.clientCredentials(CLIENT_IDENTITY)

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))), storeHolding(freshSecret()), foreign) {
                it.fetchSecret(request("alpha"))
            }
        }

        assertNotEquals(Status.Code.OK, error.status.code)
    }

    @Test
    fun `writes a line that names the client SPIFFE ID setting when the client identity is wrong`() {
        val pki = TestPki(dir)
        val wrong = pki.clientCredentials("spiffe://cluster.local/ns/other/sa/other")
        val lines = mutableListOf<String>()

        assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, FakeGrants(), storeHolding(freshSecret()), wrong, lines) { it.fetchSecret(request("alpha")) }
        }

        assertTrue(lines.any { it.contains(ProviderSettings.CLIENT_SPIFFE_ID) }, lines.toString())
    }

    @Test
    fun `answers UNAVAILABLE within the fetch limit when a port stalls, and writes that the caller got no value`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        withFetch(pki, FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))), storeHolding(freshSecret()), right) {
            it.fetchSecret(request("alpha"))
        }
        val release = CountDownLatch(1)
        val lateStore = LateStore(release)
        val lines = mutableListOf<String>()
        var started = 0L

        try {
            val error = assertThrows(StatusRuntimeException::class.java) {
                withFetch(pki, FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))), lateStore, right, lines) {
                    started = System.nanoTime()
                    it.fetchSecret(request("alpha"))
                }
            }

            assertEquals(Status.Code.UNAVAILABLE, error.status.code)
            assertNull(error.status.description)
            assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(4))
            assertTrue(lines.any { it.contains("got no value") }, lines.toString())
            release.countDown()
            assertTrue(lateStore.returned.await(5, TimeUnit.SECONDS), "the store did not answer after the limit")
            Thread.sleep(200)
            assertFalse(lines.any { it.contains("result=value") }, lines.toString())
        } finally {
            release.countDown()
        }
    }

    @Test
    fun `stops a stalled Grants call at the fetch limit, so no store is asked after it`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        val grants = StoppableGrants()
        val store = storeHolding(freshSecret())
        val lines = mutableListOf<String>()

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, grants, store, right, lines) { it.fetchSecret(request("alpha")) }
        }

        assertEquals(Status.Code.UNAVAILABLE, error.status.code)
        assertTrue(grants.stopped.await(1, TimeUnit.SECONDS), "the Grants call kept running after the fetch limit")
        assertTrue(store.reads.isEmpty(), store.reads.toString())
        assertFalse(lines.any { it.contains("credential decision") }, lines.toString())
    }

    @Test
    fun `reads the bundle file again for new connections`() {
        val pki = TestPki(dir)
        val other = TestPki(Files.createDirectory(dir.resolve("rotated-bundle")))
        val client = pki.clientCredentials(CLIENT_IDENTITY)
        val secret = freshSecret()
        val grants = FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600)))
        val running = startIfEnabled(settingsOf(serverEnv(pki)), grants, storeHolding(secret)) {}!!

        try {
            assertEquals(secret, fetchOn(running.port, pki, client).opaqueBytes.toStringUtf8())

            Files.copy(other.bundle, pki.bundle, StandardCopyOption.REPLACE_EXISTING)

            assertEquals(secret, fetchTrusting(running.port, other.caCert, client).opaqueBytes.toStringUtf8())
            assertThrows(StatusRuntimeException::class.java) { fetchOn(running.port, pki, client) }
        } finally {
            running.close()
        }
    }

    @Test
    fun `refuses to start when the OpenBao CA file cannot be read, and names the setting`() {
        val pki = TestPki(dir)
        val openBao = settingsOf(serverEnv(pki)).openBao!!.copy(caFile = dir.resolve("no-such-openbao-ca.pem"))

        val failure = assertThrows(IllegalStateException::class.java) { openBaoStoreOf(openBao) }

        assertTrue(failure.message!!.contains(ProviderSettings.OPENBAO_CA_FILE), failure.message)
    }

    @Test
    fun `refuses to start when the TLS bundle file is missing, and names the setting`() {
        val pki = TestPki(dir)
        val env = serverEnv(pki) + (ProviderSettings.TLS_BUNDLE to dir.resolve("no-such-bundle.pem").toString())

        val failure = assertThrows(IllegalStateException::class.java) {
            startIfEnabled(settingsOf(env), FakeGrants(), FakeStore()) {}
        }

        assertTrue(failure.message!!.contains(ProviderSettings.TLS_BUNDLE), failure.message)
    }

    @Test
    fun `refuses to start when the TLS bundle holds a key that does not match its certificate, and names the setting`() {
        val pki = TestPki(dir)
        val other = TestPki(Files.createDirectory(dir.resolve("other-bundle")))
        val mixed = Files.writeString(
            dir.resolve("mixed-bundle.pem"),
            Files.readString(pki.bundle).substringBefore("-----BEGIN PRIVATE KEY-----") +
                "-----BEGIN PRIVATE KEY-----" + Files.readString(other.bundle).substringAfter("-----BEGIN PRIVATE KEY-----"),
        )
        val env = serverEnv(pki) + (ProviderSettings.TLS_BUNDLE to mixed.toString())

        val failure = assertThrows(IllegalStateException::class.java) {
            startIfEnabled(settingsOf(env), FakeGrants(), FakeStore()) {}
        }

        assertTrue(failure.message!!.contains(ProviderSettings.TLS_BUNDLE), failure.message)
        assertTrue(failure.message!!.contains("does not match"), failure.message)
    }

    @Test
    fun `refuses to start when the TLS bundle holds an Ed25519 key, and names the setting`() {
        val pki = TestPki(dir)
        val ed25519 = KeyPairGenerator.getInstance("Ed25519").generateKeyPair().private.encoded
        val keyPem = "-----BEGIN PRIVATE KEY-----\n" +
            Base64.getMimeEncoder(64, "\n".toByteArray()).encodeToString(ed25519) +
            "\n-----END PRIVATE KEY-----\n"
        val ed25519Bundle = Files.writeString(
            dir.resolve("ed25519-bundle.pem"),
            Files.readString(pki.bundle).substringBefore("-----BEGIN PRIVATE KEY-----") + keyPem,
        )
        val env = serverEnv(pki) + (ProviderSettings.TLS_BUNDLE to ed25519Bundle.toString())

        val failure = assertThrows(IllegalStateException::class.java) {
            startIfEnabled(settingsOf(env), FakeGrants(), FakeStore()) {}
        }

        assertTrue(failure.message!!.contains(ProviderSettings.TLS_BUNDLE), failure.message)
        assertTrue(failure.message!!.contains("neither EC nor RSA"), failure.message)
    }

    @Test
    fun `refuses to start when the client CA file holds no certificate, and names the setting`() {
        val pki = TestPki(dir)
        val emptyCa = Files.writeString(dir.resolve("empty-ca.pem"), "not a certificate")
        val env = serverEnv(pki) + (ProviderSettings.CLIENT_CA to emptyCa.toString())

        val failure = assertThrows(IllegalStateException::class.java) {
            startIfEnabled(settingsOf(env), FakeGrants(), FakeStore()) {}
        }

        assertTrue(failure.message!!.contains(ProviderSettings.CLIENT_CA), failure.message)
    }

    @Test
    fun `refuses to start on a port that is in use, and names the setting`() {
        val pki = TestPki(dir)

        ServerSocket(0).use { taken ->
            val env = serverEnv(pki) + (ProviderSettings.PORT to taken.localPort.toString())
            val failure = assertThrows(IllegalStateException::class.java) {
                startIfEnabled(ProviderSettings.from(env), FakeGrants(), FakeStore()) {}
            }

            assertTrue(failure.message!!.contains(ProviderSettings.PORT), failure.message)
        }
    }

    @Test
    fun `refuses a client that offers only TLS one point two`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        val grants = FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600)))
        val store = storeHolding(freshSecret())
        val running = startIfEnabled(settingsOf(serverEnv(pki)), grants, store) {}!!
        val builder = GrpcSslContexts.forClient().trustManager(pki.caCert).protocols("TLSv1.2")
        builder.keyManager(right.first, *right.second)
        val channel = NettyChannelBuilder.forAddress("localhost", running.port).sslContext(builder.build()).build()

        try {
            val error = assertThrows(StatusRuntimeException::class.java) {
                CredentialProviderGrpc.newBlockingStub(channel).fetchSecret(request("alpha"))
            }

            assertEquals(Status.Code.UNAVAILABLE, error.status.code)
            assertTrue(grants.asked.isEmpty(), grants.asked.toString())
            assertTrue(store.reads.isEmpty(), store.reads.toString())
        } finally {
            channel.shutdownNow()
            running.close()
        }
    }

    @Test
    fun `reads the client CA file again for new connections`() {
        val pki = TestPki(dir)
        val other = TestPki(Files.createDirectory(dir.resolve("rotated")))
        val oldClient = pki.clientCredentials(CLIENT_IDENTITY)
        val newClient = other.clientCredentials(CLIENT_IDENTITY)
        val secret = freshSecret()
        val grants = FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600)))
        val running = startIfEnabled(settingsOf(serverEnv(pki)), grants, storeHolding(secret)) {}!!

        try {
            assertEquals(secret, fetchOn(running.port, pki, oldClient).opaqueBytes.toStringUtf8())

            Files.copy(other.caFile, pki.caFile, StandardCopyOption.REPLACE_EXISTING)

            assertEquals(secret, fetchOn(running.port, pki, newClient).opaqueBytes.toStringUtf8())
            assertThrows(StatusRuntimeException::class.java) { fetchOn(running.port, pki, oldClient) }
        } finally {
            running.close()
        }
    }

    @Test
    fun `names the client CA setting when the CA file goes bad after start, and writes no refusal line for it`() {
        val pki = TestPki(dir)
        val client = pki.clientCredentials(CLIENT_IDENTITY)
        val grants = FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600)))
        val lines = mutableListOf<String>()
        val running = startIfEnabled(settingsOf(serverEnv(pki)), grants, storeHolding(freshSecret())) { lines += it }!!

        try {
            Files.writeString(pki.caFile, "-----BEGIN CERTIFICATE-----\nQUFBQQ==\n-----END CERTIFICATE-----\n")

            assertThrows(StatusRuntimeException::class.java) { fetchOn(running.port, pki, client) }

            assertTrue(lines.any { it.contains(ProviderSettings.CLIENT_CA) }, lines.toString())
            assertFalse(lines.any { it.startsWith("A client certificate was refused") }, lines.toString())
        } finally {
            running.close()
        }
    }

    @Test
    fun `answers the value to a client with the right identity`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        val secret = freshSecret()

        val response = withFetch(pki, FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))), storeHolding(secret), right) {
            it.fetchSecret(request("alpha"))
        }

        assertEquals(secret, response.opaqueBytes.toStringUtf8())
    }

    @Test
    fun `starts no server while the setting is off`() {
        val pki = TestPki(dir)

        val running = startIfEnabled(ProviderSettings.from(serverEnv(pki, enabled = "false")), FakeGrants(), FakeStore()) {}

        assertNull(running)
    }

    @Test
    fun `refuses to resume a TLS session, so each connection runs a full handshake`() {
        val pki = TestPki(dir)
        val client = pki.clientCredentials(CLIENT_IDENTITY)
        val running = startIfEnabled(settingsOf(serverEnv(pki)), FakeGrants(), FakeStore()) {}!!

        try {
            val (first, second) = sessionsOfTwoConnections(clientContext(pki, client), running.port)

            assertNotEquals(first.creationTime, second.creationTime, "the second connection resumed the first TLS session")
        } finally {
            running.close()
        }
    }

    @Test
    fun `sees a resumed TLS session as resumed, so the refusal above can fail`() {
        val pki = TestPki(dir)
        val client = pki.clientCredentials(CLIENT_IDENTITY)

        ResumingStandIn(client).use { standIn ->
            val (first, second) = sessionsOfTwoConnections(clientContext(pki, client), standIn.port)

            assertEquals(first.creationTime, second.creationTime, "the stand-in did not resume the session, so the check cannot see a resumed one")
        }
    }

    @Test
    fun `closes a connection once it passes its maximum age`() {
        val pki = TestPki(dir)
        val client = pki.clientCredentials(CLIENT_IDENTITY)
        val running = startIfEnabled(settingsOf(serverEnv(pki)), FakeGrants(), FakeStore(), maxConnectionAge = Duration.ofMillis(500)) {}!!
        val socket = connect(clientContext(pki, client), running.port)

        try {
            assertTrue(drain(socket, Duration.ofSeconds(15)), "the connection stayed open past its maximum age")
        } finally {
            socket.close()
            running.close()
        }
    }

    @Test
    fun `keeps a connection open under the default maximum age, so the age test above can fail`() {
        val pki = TestPki(dir)
        val client = pki.clientCredentials(CLIENT_IDENTITY)
        val running = startIfEnabled(settingsOf(serverEnv(pki)), FakeGrants(), FakeStore()) {}!!
        val socket = connect(clientContext(pki, client), running.port)

        try {
            assertFalse(drain(socket, Duration.ofSeconds(2)), "the connection closed under the default maximum age")
        } finally {
            socket.close()
            running.close()
        }
    }

    @Test
    fun `refuses a client certificate with a second URI name, even when the SPIFFE ID is one of them`() {
        val pki = TestPki(dir)
        val double = pki.clientCredentials(CLIENT_IDENTITY, "spiffe://cluster.local/ns/other/sa/other")
        val grants = FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600)))
        val store = storeHolding(freshSecret())
        val lines = mutableListOf<String>()

        val error = assertThrows(StatusRuntimeException::class.java) {
            withFetch(pki, grants, store, double, lines) { it.fetchSecret(request("alpha")) }
        }

        assertEquals(Status.Code.PERMISSION_DENIED, error.status.code)
        assertTrue(grants.asked.isEmpty(), grants.asked.toString())
        assertTrue(store.reads.isEmpty(), store.reads.toString())
        assertTrue(lines.any { it.contains("exactly one URI name") }, lines.toString())
    }

    @Test
    fun `writes no decision line after the fetch limit, even when Grants answers late`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        val release = CountDownLatch(1)
        val lateGrants = LateGrants(release, identity("alpha", endsAt = Instant.now().plusSeconds(3600)))
        val lines = mutableListOf<String>()

        try {
            val error = assertThrows(StatusRuntimeException::class.java) {
                withFetch(pki, lateGrants, storeHolding(freshSecret()), right, lines) { it.fetchSecret(request("alpha")) }
            }

            assertEquals(Status.Code.UNAVAILABLE, error.status.code)
            release.countDown()
            assertTrue(lateGrants.returned.await(5, TimeUnit.SECONDS), "Grants did not answer after the limit")
            Thread.sleep(200)
            assertFalse(lines.any { it.contains("credential decision") }, lines.toString())
        } finally {
            release.countDown()
        }
    }

    @Test
    @Timeout(5)
    fun `gives up on a fetch that never finishes after its decision line, and writes that the caller got no value`() {
        val lines = mutableListOf<String>()
        val service = CredentialProviderService(providerOver(FakeGrants(), FakeStore(), lines)) { lines.add(it) }
        val neverFinishes = CompletableFuture<FetchResult>()

        val answer = service.finishedAnswer(neverFinishes, request("alpha"))

        assertNull(answer)
        assertTrue(neverFinishes.isCancelled, "the fetch kept running after its limit")
        assertTrue(lines.any { it.contains("the caller got no value") }, lines.toString())
    }

    @Test
    @Timeout(15)
    fun `answers the value when its decision line is written after the fetch limit, and writes no timeout line`() {
        val pki = TestPki(dir)
        val right = pki.clientCredentials(CLIENT_IDENTITY)
        val secret = freshSecret()
        val lines = mutableListOf<String>()
        val holdUntil = System.nanoTime() + Duration.ofMillis(4000).toNanos()
        val running = startIfEnabled(
            settingsOf(serverEnv(pki)),
            FakeGrants("alpha" to identity("alpha", endsAt = Instant.now().plusSeconds(3600))),
            storeHolding(secret),
        ) { line ->
            if (line.contains("credential decision")) {
                while (System.nanoTime() < holdUntil) Thread.sleep(50)
            }
            lines.add(line)
        }!!
        val channel = channel(running.port, pki, right)

        try {
            val response = CredentialProviderGrpc.newBlockingStub(channel).fetchSecret(request("alpha"))

            assertEquals(secret, response.opaqueBytes.toStringUtf8())
            assertTrue(lines.any { it.contains("credential decision") }, lines.toString())
            assertFalse(lines.any { it.contains("did not finish") }, lines.toString())
        } finally {
            channel.shutdownNow()
            running.close()
        }
    }

    @Test
    fun `escapes each line break in the URI and the actor of a timed-out fetch, so the log keeps one line`() {
        val line = limitLine("ate-secret://kore/acme/pay\nments", "spiffe://substrate-actor.local/actor/a\r\nb")

        assertFalse(line.contains('\n') || line.contains('\r'), line)
        assertTrue(line.contains("pay\\nments"), line)
        assertTrue(line.contains("actor/a\\r\\nb"), line)
    }

    private fun clientContext(pki: TestPki, client: Pair<PrivateKey, Array<X509Certificate>>): SSLContext {
        val trusted = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
            load(null, null)
            setCertificateEntry("client-ca", pki.caCert)
        }
        val trustFactory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(trusted) }
        return SSLContext.getInstance("TLSv1.3").apply { init(keyManagersOf(client), trustFactory.trustManagers, null) }
    }

    private fun sessionsOfTwoConnections(context: SSLContext, port: Int): Pair<SSLSession, SSLSession> {
        val first = connect(context, port)
        drain(first, Duration.ofMillis(500))
        val firstSession = first.session
        first.close()

        val second = connect(context, port)
        val secondSession = second.session
        second.close()
        return firstSession to secondSession
    }

    private fun connect(context: SSLContext, port: Int): SSLSocket {
        val socket = context.socketFactory.createSocket("localhost", port) as SSLSocket
        socket.sslParameters = socket.sslParameters.apply { applicationProtocols = arrayOf("h2") }
        socket.startHandshake()
        assertEquals("h2", socket.applicationProtocol, "the server did not agree to HTTP/2")
        socket.outputStream.write(HTTP2_PREFACE)
        socket.outputStream.flush()
        return socket
    }

    private fun drain(socket: SSLSocket, within: Duration): Boolean {
        socket.soTimeout = within.toMillis().toInt()
        val input = socket.inputStream
        return try {
            while (input.read() >= 0) {
            }
            true
        } catch (stalled: SocketTimeoutException) {
            false
        } catch (closed: IOException) {
            true
        }
    }

    private fun serverEnv(pki: TestPki, enabled: String = "true") = mapOf(
        "KORE_CREDENTIAL_PROVIDER_ENABLED" to enabled,
        "KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE" to pki.bundle.toString(),
        "KORE_CREDENTIAL_PROVIDER_CLIENT_CA" to pki.caFile.toString(),
        "KORE_CREDENTIAL_PROVIDER_ATESPACE" to ATESPACE,
        "KORE_CREDENTIAL_PROVIDER_GRANTS_URL" to "https://127.0.0.1:9",
        "KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS" to "https://127.0.0.1:9",
        "KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE" to Files.createTempFile("token", "").toString(),
    )

    private fun <T> withFetch(
        pki: TestPki,
        grants: WorkerGrants,
        store: SecretStore,
        client: Pair<PrivateKey, Array<X509Certificate>>?,
        lines: MutableList<String> = mutableListOf(),
        block: (CredentialProviderGrpc.CredentialProviderBlockingStub) -> T,
    ): T {
        val running = startIfEnabled(settingsOf(serverEnv(pki)), grants, store) { lines.add(it) }!!
        val channel = channel(running.port, pki, client)
        try {
            return block(CredentialProviderGrpc.newBlockingStub(channel))
        } finally {
            channel.shutdownNow()
            running.close()
        }
    }

    private fun settingsOf(env: Map<String, String>): ProviderSettings = ProviderSettings.from(env).copy(port = 0)

    private fun fetchTrusting(port: Int, serverCa: X509Certificate, client: Pair<PrivateKey, Array<X509Certificate>>): FetchSecretResponse {
        val builder = GrpcSslContexts.forClient().trustManager(serverCa).protocols("TLSv1.3")
        builder.keyManager(client.first, *client.second)
        val channel = NettyChannelBuilder.forAddress("localhost", port).sslContext(builder.build()).build()
        try {
            return CredentialProviderGrpc.newBlockingStub(channel).fetchSecret(request("alpha"))
        } finally {
            channel.shutdownNow()
        }
    }

    private fun fetchOn(port: Int, pki: TestPki, client: Pair<PrivateKey, Array<X509Certificate>>): FetchSecretResponse {
        val channel = channel(port, pki, client)
        try {
            return CredentialProviderGrpc.newBlockingStub(channel).fetchSecret(request("alpha"))
        } finally {
            channel.shutdownNow()
        }
    }

    private fun channel(port: Int, pki: TestPki, client: Pair<PrivateKey, Array<X509Certificate>>?): ManagedChannel {
        val builder = GrpcSslContexts.forClient().trustManager(pki.caCert).protocols("TLSv1.3")
        if (client != null) builder.keyManager(client.first, *client.second)
        return NettyChannelBuilder.forAddress("localhost", port).sslContext(builder.build()).build()
    }

    private fun request(sandboxId: String): FetchSecretRequest = FetchSecretRequest.newBuilder()
        .setUri(URI)
        .setActorSpiffeId(actorOf(sandboxId))
        .build()

    private companion object {
        const val CLIENT_IDENTITY = "spiffe://cluster.local/ns/ate-system/sa/atenet-egress"
    }
}

private class StoppableGrants : WorkerGrants {
    val stopped = CountDownLatch(1)

    override fun findBySandbox(sandboxId: String, deadline: Deadline): WorkerIdentity? {
        try {
            Thread.sleep(10_000)
            return identity(sandboxId, endsAt = Instant.now().plusSeconds(3600))
        } finally {
            stopped.countDown()
        }
    }
}

private val HTTP2_PREFACE: ByteArray =
    "PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n".toByteArray() + byteArrayOf(0, 0, 0, 4, 0, 0, 0, 0, 0)

private fun keyManagersOf(client: Pair<PrivateKey, Array<X509Certificate>>): Array<KeyManager> {
    val keys = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
        load(null, null)
        setKeyEntry("client", client.first, CharArray(0), arrayOf<Certificate>(*client.second))
    }
    return KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(keys, CharArray(0)) }.keyManagers
}

private class ResumingStandIn(client: Pair<PrivateKey, Array<X509Certificate>>) : AutoCloseable {
    private val server: SSLServerSocket = SSLContext.getInstance("TLSv1.3")
        .apply { init(keyManagersOf(client), null, null) }
        .serverSocketFactory
        .createServerSocket(0) as SSLServerSocket
    val port: Int = server.localPort

    init {
        server.sslParameters = server.sslParameters.apply { applicationProtocols = arrayOf("h2") }
        Thread {
            repeat(2) {
                (server.accept() as SSLSocket).use { socket ->
                    socket.startHandshake()
                    socket.soTimeout = 300
                    try {
                        while (socket.inputStream.read() >= 0) {
                        }
                    } catch (timeout: SocketTimeoutException) {
                    } catch (closed: IOException) {
                    }
                }
            }
        }.apply { isDaemon = true; start() }
    }

    override fun close() {
        server.close()
    }
}

private class LateStore(private val release: CountDownLatch) : SecretStore {
    val returned = CountDownLatch(1)

    override fun read(suborg: String, grantName: String, deadline: Deadline): ByteArray? {
        awaitRelease(release)
        returned.countDown()
        return freshSecret().toByteArray()
    }
}

private class LateGrants(private val release: CountDownLatch, private val answer: WorkerIdentity) : WorkerGrants {
    val returned = CountDownLatch(1)

    override fun findBySandbox(sandboxId: String, deadline: Deadline): WorkerIdentity? {
        awaitRelease(release)
        returned.countDown()
        return answer
    }
}

private fun awaitRelease(release: CountDownLatch) {
    while (release.count > 0) {
        try {
            release.await()
        } catch (interrupted: InterruptedException) {
            continue
        }
    }
}
