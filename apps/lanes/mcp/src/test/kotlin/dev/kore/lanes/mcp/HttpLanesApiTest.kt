package dev.kore.lanes.mcp

import com.sun.net.httpserver.HttpHandler
import com.sun.net.httpserver.HttpServer
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.concurrent.atomic.AtomicReference
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class HttpLanesApiTest {
    private val route = ApiRoute("GET", "/claims/7")

    @Test
    fun `sends the token in the Authorization header as a bearer token, unchanged`() {
        val request = HttpLanesApi("https://lanes.test").httpRequestFor(route, authorizationHeaders("tok-1"))

        assertThat(request.headers().firstValue("Authorization")).contains("Bearer tok-1")
    }

    @Test
    fun `sends no Authorization header when the call holds no token`() {
        val request = HttpLanesApi("https://lanes.test").httpRequestFor(route, authorizationHeaders(null))

        assertThat(request.headers().firstValue("Authorization")).isEmpty()
    }

    @Test
    fun `joins lanesApiBase and the route path into the request address`() {
        val request = HttpLanesApi("https://lanes.test/").httpRequestFor(route, emptyMap())

        assertThat(request.uri().toString()).isEqualTo("https://lanes.test/claims/7")
    }

    @Test
    fun `refuses a token with a line break, and the error does not name the token`() {
        assertThatThrownBy { HttpLanesApi("https://lanes.test").httpRequestFor(route, authorizationHeaders("tok-line\nbreak")) }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("Authorization")
            .hasMessageNotContaining("tok-line")
    }

    @Test
    fun `refuses a token with a non-ASCII character, and the error does not name the token`() {
        assertThatThrownBy { HttpLanesApi("https://lanes.test").httpRequestFor(route, authorizationHeaders("tok\u200Bsecret-7f3a")) }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("Authorization")
            .hasMessageNotContaining("secret-7f3a")
    }

    @Test
    fun `send returns the status and body of the API answer, and the server receives the method and the Authorization header`() {
        val received = AtomicReference<Pair<String, String?>>()
        val server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
        server.createContext(
            "/claims/7",
            HttpHandler { exchange ->
                received.set(exchange.requestMethod to exchange.requestHeaders.getFirst("Authorization"))
                val bytes = FakeLanesApi.UNAUTHORIZED_BODY.toByteArray(Charsets.UTF_8)
                exchange.sendResponseHeaders(401, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
            },
        )
        server.start()
        try {
            val base = "http://127.0.0.1:${server.address.port}"

            val answer = HttpLanesApi(base).send(route, authorizationHeaders("tok-1"))

            assertThat(answer).isEqualTo(ApiAnswer(401, FakeLanesApi.UNAUTHORIZED_BODY))
            assertThat(received.get()).isEqualTo("GET" to "Bearer tok-1")
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun `sends the PUT body and the Idempotency-Key header to the API`() {
        val received = AtomicReference<List<String?>>()
        val server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
        server.createContext("/weights/alpha") { exchange ->
            received.set(
                listOf(
                    exchange.requestMethod,
                    exchange.requestHeaders.getFirst("Idempotency-Key"),
                    exchange.requestBody.readAllBytes().toString(Charsets.UTF_8),
                ),
            )
            exchange.sendResponseHeaders(204, -1)
            exchange.close()
        }
        server.start()
        try {
            val put = ApiRoute(
                "PUT",
                "/weights/alpha",
                mapOf("Content-Type" to "application/json", "Idempotency-Key" to "key-7f3a"),
                """{"weight":3,"reason":"more lanes","version":1}""",
            )
            val answer = HttpLanesApi("http://127.0.0.1:${server.address.port}").send(put, authorizationHeaders("tok-1"))
            assertThat(answer).isEqualTo(ApiAnswer(204, ""))
            assertThat(received.get()).containsExactly("PUT", "key-7f3a", """{"weight":3,"reason":"more lanes","version":1}""")
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun `refuses a call while lanesApiBase is blank, and names the setting`() {
        assertThatThrownBy { HttpLanesApi("").httpRequestFor(route, emptyMap()) }
            .isInstanceOf(IllegalStateException::class.java)
            .hasMessageContaining("lanesApiBase")
    }
}
