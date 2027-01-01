package dev.kore.lanes.stream

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.redaction.refusal
import dev.kore.lanes.security.FakeAuthorizer
import java.net.Socket
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, DisconnectFlagOnSeam::class, CountingEventStoreSeam::class)
class EventStreamLimitRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: CountingEventStore

    private val readToken = listOf("limit", "read").joinToString("-")

    @BeforeEach
    fun grantTheReadToken() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `refuses a stream over the limit with a 503 that says what to do, and admits one once a stream ends`() {
        val sockets = mutableListOf<Socket>()
        val client = HttpClient.newHttpClient()
        try {
            repeat(MAX_OPEN_STREAMS) { openStreamSocket(sockets, "limit-open", readToken) }
            awaitSubscriptions(MAX_OPEN_STREAMS)

            val request =
                HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=limit-refused"))
                    .header("Authorization", "Bearer $readToken")
                    .GET()
                    .build()
            val response = client.send(request, HttpResponse.BodyHandlers.ofInputStream())
            try {
                assertThat(response.statusCode()).isEqualTo(503)
                val body = response.body().bufferedReader().use { it.readText() }
                assertThat(body).contains("\"code\":\"too-many-streams\"", "open event streams", "Close a stream")
                assertThat(refusal(body)).isNull()
            } finally {
                response.body().close()
            }
        } finally {
            sockets.forEach { it.close() }
            client.close()
        }

        awaitSubscriptions(0)
        val afterEnd = HttpClient.newHttpClient()
        try {
            val request =
                HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=limit-after-end"))
                    .header("Authorization", "Bearer $readToken")
                    .GET()
                    .build()
            val response = afterEnd.send(request, HttpResponse.BodyHandlers.ofInputStream())
            try {
                assertThat(response.statusCode()).isEqualTo(200)
            } finally {
                response.body().close()
            }
        } finally {
            afterEnd.close()
        }
        awaitSubscriptions(0)
    }

    private fun openStreamSocket(sockets: MutableList<Socket>, product: String, token: String) {
        val socket = Socket("localhost", port)
        sockets += socket
        val request =
            "GET /events/stream?product=$product HTTP/1.1\r\n" +
                "Host: localhost\r\n" +
                "Authorization: Bearer $token\r\n" +
                "Accept: text/event-stream\r\n" +
                "\r\n"
        socket.getOutputStream().write(request.toByteArray())
        socket.getOutputStream().flush()
    }

    private fun awaitSubscriptions(expected: Int) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10)
        while (System.nanoTime() < deadline) {
            if (store.activeSubscriptions() == expected) return
            Thread.sleep(25)
        }
        assertThat(store.activeSubscriptions()).isEqualTo(expected)
    }

    private companion object {
        const val MAX_OPEN_STREAMS = 64
    }
}
