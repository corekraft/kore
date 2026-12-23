package dev.kore.agentruntime.result

import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.net.InetAddress
import java.net.InetSocketAddress

class HttpGitHubTransportTest {
    private val asked = mutableListOf<String>()
    private val server =
        HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
            createContext("/") { exchange ->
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
                    exchange.responseHeaders.add("Location", "/there")
                    exchange.sendResponseHeaders(302, -1)
                } else {
                    val body = "answer".toByteArray()
                    exchange.sendResponseHeaders(if (path == "/absent") 404 else 200, body.size.toLong())
                    exchange.responseBody.write(body)
                }
                exchange.close()
            }
            start()
        }
    private val url = "http://${server.address.hostString}:${server.address.port}"

    @AfterEach
    fun stop() = server.stop(0)

    @Test
    fun `reads with no token and gives the status and the body of the answer`() {
        val github = HttpGitHubTransport(url)

        val answer = github.send("GET", "/absent", null)

        assertEquals(404 to "answer", answer.status to answer.body.decodeToString())
        assertEquals("GET|/absent|application/vnd.github+json|no token|", asked.single())
    }

    @Test
    fun `sends the token and the body that the caller gives`() {
        HttpGitHubTransport(url) { "made-up" }.send("POST", "/x", "{}".toByteArray())

        assertEquals("POST|/x|application/vnd.github+json|Bearer made-up|{}", asked.single())
    }

    @Test
    fun `follows the move of a tarball`() {
        assertEquals(200, HttpGitHubTransport(url).send("GET", "/moved", null).status)
    }

    @Test
    fun `answers with no status when GitHub does not answer`() {
        server.stop(0)

        assertEquals(0, HttpGitHubTransport(url).send("GET", "/x", null).status)
    }
}
