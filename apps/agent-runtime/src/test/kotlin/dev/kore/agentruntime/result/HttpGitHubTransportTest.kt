package dev.kore.agentruntime.result

import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.URI
import java.nio.file.Path
import java.security.KeyStore
import java.time.Duration
import java.util.concurrent.CompletableFuture
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import kotlin.concurrent.thread

private const val STORE_PASSWORD = "changeit"
private const val STALL_MILLIS = 3_000L
private val STALL_LIMIT: Duration = Duration.ofSeconds(1)
private val ANSWER_LIMIT: Duration = Duration.ofSeconds(60)

class HttpGitHubTransportTest {
    @TempDir
    lateinit var folder: Path

    private val asked = mutableListOf<String>()
    private val askedElsewhere = mutableListOf<String>()
    private val elsewhere =
        serving { exchange ->
            askedElsewhere += exchange.requestURI.toString()
            exchange.sendResponseHeaders(200, -1)
        }
    private val server =
        serving { exchange ->
            val path = exchange.requestURI.toString()
            val headers = exchange.requestHeaders
            asked += listOf(
                exchange.requestMethod,
                path,
                headers.getFirst("Accept"),
                headers.getFirst("Authorization") ?: "no token",
                exchange.requestBody.readBytes().decodeToString(),
            ).joinToString("|")
            if (path == "/moved") {
                exchange.responseHeaders.add("Location", "${originOf(elsewhere)}/there")
                exchange.sendResponseHeaders(302, -1)
            } else if (path == "/large") {
                exchange.sendResponseHeaders(200, 0)
                exchange.responseBody.write(ByteArray(GITHUB_ANSWER_BYTES + 1))
            } else if (path == "/stall") {
                exchange.sendResponseHeaders(200, 0)
                exchange.responseBody.write("partial".toByteArray())
                exchange.responseBody.flush()
                Thread.sleep(STALL_MILLIS)
            } else {
                val body = "answer".toByteArray()
                exchange.sendResponseHeaders(if (path == "/absent") 404 else 200, body.size.toLong())
                exchange.responseBody.write(body)
            }
        }
    private val origin = originOf(server)

    private fun serving(answer: (com.sun.net.httpserver.HttpExchange) -> Unit): HttpServer =
        HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
            createContext("/") { exchange ->
                answer(exchange)
                exchange.close()
            }
            start()
        }

    private fun originOf(of: HttpServer) = URI.create("http://${of.address.hostString}:${of.address.port}")

    private fun reaching(
        target: URI,
        bearer: () -> String? = { null },
    ) = HttpGitHubTransport(target, GitHubHosts(target, target), ANSWER_LIMIT, bearer)

    @AfterEach
    fun stop() {
        server.stop(0)
        elsewhere.stop(0)
    }

    @Test
    fun `permits GitHub and its source host over TLS, and no other host`() {
        assertEquals("https://api.github.com", GitHubHosts.PUBLIC.api.toString())
        assertEquals("https://codeload.github.com", GitHubHosts.PUBLIC.source.toString())
        val listed = javaClass.getResource("/github-hosts.txt")?.readText().orEmpty()
        assertEquals("api.github.com\ncodeload.github.com\n", listed)
    }

    @Test
    fun `a host list with a missing host says which one to add`() {
        val refused = assertThrows(IllegalStateException::class.java) { GitHubHosts.of(listOf("api.github.com")) }

        assertTrue("starts with codeload." in refused.message.orEmpty(), refused.message)
    }

    @Test
    fun `reads with no token and gives the status and the body of the answer`() {
        val github = reaching(origin)

        val answer = github.send("GET", "/absent", null)

        assertEquals(404 to "answer", answer.status to answer.body.decodeToString())
        assertEquals("GET|/absent|application/vnd.github+json|no token|", asked.single())
    }

    @Test
    fun `sends the token and the body that the caller gives`() {
        reaching(origin) { "made-up" }.send("POST", "/x", "{}".toByteArray())

        assertEquals("POST|/x|application/vnd.github+json|Bearer made-up|{}", asked.single())
    }

    @Test
    fun `follows no redirect to another host`() {
        val answer = reaching(origin) { "made-up" }.send("GET", "/moved", null)

        assertEquals(302, answer.status)
        assertEquals(emptyList<String>(), askedElsewhere)
    }

    @Test
    fun `stops reading an answer over the size limit and gives no body`() {
        val answer = reaching(origin).send("GET", "/large", null)

        assertEquals(0 to 0, answer.status to answer.body.size)
        assertNotNull(answer.failure)
    }

    @Test
    fun `when an answer exceeds the byte limit, the response has retry false`() {
        val answer = reaching(origin).send("GET", "/large", null)

        assertEquals(false, answer.retry)
    }

    @Test
    fun `ends an answer whose body stalls past the time limit with a failure that names the host`() {
        val started = System.nanoTime()

        val answer = HttpGitHubTransport(origin, GitHubHosts(origin, origin), STALL_LIMIT).send("GET", "/stall", null)

        val seconds = (System.nanoTime() - started) / 1_000_000_000.0
        val message = answer.failure?.message.orEmpty()
        assertNotNull(answer.failure)
        assertTrue("${origin.host} port ${origin.port}" in message, message)
        assertTrue(seconds < STALL_MILLIS / 1_000.0, "the send returned after $seconds seconds")
    }

    @Test
    fun `refuses an origin that is not on the list, and sends no request`() {
        val github = HttpGitHubTransport(origin) { "made-up" }

        val refused = assertThrows(IllegalArgumentException::class.java) { github.send("GET", "/x", null) }

        assertEquals(emptyList<String>(), asked)
        assertTrue("https://api.github.com" in refused.message.orEmpty(), refused.message)
    }

    @Test
    fun `refuses an origin that only looks like a listed one, before it asks for the token`() {
        val lookalikes =
            listOf(
                "https://api.github.com:8443",
                "http://api.github.com",
                "https://api.github.com.invalid",
                "https://lookalike-api.github.com",
                "https://api.github.com@elsewhere.invalid",
            )
        for (other in lookalikes) {
            val github = HttpGitHubTransport(URI.create(other)) { error("no token is asked for") }

            assertThrows(IllegalArgumentException::class.java, { github.send("GET", "/x", null) }, other)
        }
    }

    @Test
    fun `refuses a path that would change the host of the request`() {
        assertThrows(IllegalArgumentException::class.java) {
            reaching(origin) { "made-up" }.send("GET", "@elsewhere.invalid/x", null)
        }
    }

    @Test
    fun `a failed connect names the host, the port and the address, and no range of GitHub`() {
        val port = server.address.port
        server.stop(0)
        val github = reaching(URI.create("http://localhost:$port"))

        val failed = assertThrows(GitHubUnreachable::class.java) { github.send("GET", "/x", null) }

        val message = failed.message.orEmpty()
        assertTrue("localhost port $port at 127.0.0.1" in message, message)
        assertTrue("A possible cause is the network policy" in message, message)
        assertTrue("Report that address" in message, message)
        assertFalse("/" in message, message)
        assertNotNull(failed.cause)
    }

    @Test
    fun `a name with no address names the DNS failure, not the egress setting`() {
        val github = reaching(URI.create("https://github.invalid"))

        val failed = assertThrows(GitHubUnreachable::class.java) { github.send("GET", "/x", null) }

        val message = failed.message.orEmpty()
        assertTrue("no address for github.invalid" in message, message)
        assertTrue("DNS" in message, message)
        assertTrue("egressAllow" !in message, message)
    }

    @Test
    fun `refuses a certificate that no trusted authority signed, and sends no request`() {
        val context = selfSigned()
        context.serverSocketFactory.createServerSocket().use { listening: ServerSocket ->
            listening.bind(InetSocketAddress("localhost", 0))
            val handshake =
                CompletableFuture.supplyAsync {
                    runCatching { (listening.accept() as SSLSocket).use { it.startHandshake() } }.isSuccess
                }
            val github = reaching(URI.create("https://localhost:${listening.localPort}")) { "made-up" }

            val failed = assertThrows(GitHubUnreachable::class.java) { github.send("GET", "/x", null) }

            assertTrue("TLS handshake" in failed.message.orEmpty(), failed.message)
            assertTrue("certificate" in failed.message.orEmpty(), failed.message)
            assertTrue("egressAllow" !in failed.message.orEmpty(), failed.message)
            assertNotNull(failed.cause)
            assertEquals(false, handshake.get())
        }
    }

    @Test
    fun `answers with no status and the cause when the connection closes with no answer`() {
        ServerSocket(0, 1, InetAddress.getLoopbackAddress()).use { listening ->
            thread { runCatching { while (true) listening.accept().close() } }
            val github = reaching(URI.create("http://127.0.0.1:${listening.localPort}"))

            val answer = github.send("POST", "/x", "{}".toByteArray())

            assertEquals(0, answer.status)
            val message = answer.failure?.message.orEmpty()
            assertTrue("127.0.0.1 port ${listening.localPort}" in message, message)
            assertTrue("may or may not have been done" in message, message)
        }
    }

    @Test
    fun `refuses a call to a third host, and sends it nothing`() {
        val third = HttpGitHubTransport(originOf(elsewhere), GitHubHosts(origin, origin)) { "made-up" }

        assertThrows(IllegalArgumentException::class.java) { third.send("GET", "/x", null) }

        assertEquals(emptyList<String>(), askedElsewhere)
    }

    private fun selfSigned(): SSLContext {
        val file = folder.resolve("identity.p12").toFile()
        val keytool = "${System.getProperty("java.home")}/bin/keytool"
        val made =
            ProcessBuilder(
                keytool, "-genkeypair", "-alias", "id", "-keyalg", "EC", "-groupname", "secp256r1",
                "-dname", "CN=localhost", "-ext", "SAN=dns:localhost", "-storetype", "PKCS12",
                "-keystore", file.path, "-storepass", STORE_PASSWORD,
            ).inheritIO().start().waitFor()
        check(made == 0)
        val keys = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
        keys.init(KeyStore.getInstance(file, STORE_PASSWORD.toCharArray()), STORE_PASSWORD.toCharArray())
        return SSLContext.getInstance("TLS").apply { init(keys.keyManagers, null, null) }
    }
}
