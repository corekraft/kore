package dev.kore.lanes.sandboxask

import com.sun.net.httpserver.HttpServer
import java.io.IOException
import java.net.InetSocketAddress
import java.net.http.HttpClient
import java.net.http.HttpResponse
import java.time.Duration
import java.util.concurrent.Executors
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock

class SandboxAskRestClientTest {
    private val http = mock(HttpClient::class.java)
    private val ask = SandboxAskRequest("factory", "lanes", "lanes", "leaf-31", "caller", false)

    private fun client(requestTimeout: Duration = Duration.ofSeconds(10)) =
        SandboxAskRestClient("http://agent-runtime.test", http, requestTimeout)

    private fun answerWith(status: Int, body: String) {
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        given(response.statusCode()).willReturn(status)
        given(response.body()).willReturn(body)
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willReturn(response)
    }

    @Test
    fun `sets the request timeout from the given duration`() {
        val timeout = Duration.ofSeconds(7)
        val request = client(timeout).buildRequest("c-42", ask)

        assertThat(request.timeout()).hasValue(timeout)
    }

    @Test
    fun `returns the sandbox id of a 201 answer`() {
        answerWith(201, """{"id":"sbx-7"}""")

        val result = client().ask("c-42", ask)

        assertThat(result).isEqualTo(SandboxAskResult.Done("sbx-7"))
    }

    @Test
    fun `refuses with the code of the agent-runtime answer when it is not 2xx`() {
        answerWith(404, """{"code":"STARTS_OFF","message":"starts are off"}""")

        val result = client().ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("STARTS_OFF")
        assertThat(result.message).contains("404").contains("STARTS_OFF")
    }

    @Test
    fun `refuses when the answer has no sandbox id`() {
        answerWith(201, """{"step":"waiting","waitReason":"no capacity"}""")

        val result = client().ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("sandbox-ask-bad-answer")
        assertThat(result.message).contains("id")
    }

    @Test
    fun `refuses with the code sandbox-ask-unavailable when the answer is slower than the request timeout`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/api/v1/agent-sandboxes") { exchange ->
            try {
                Thread.sleep(SLOW_ANSWER_MILLIS)
                exchange.sendResponseHeaders(201, -1)
            } catch (_: IOException) {
            } finally {
                exchange.close()
            }
        }
        server.executor = Executors.newSingleThreadExecutor { task -> Thread(task).apply { isDaemon = true } }
        server.start()
        try {
            val client = SandboxAskRestClient(
                "http://127.0.0.1:${server.address.port}",
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(CONNECT_TIMEOUT_SECONDS)).build(),
                Duration.ofMillis(SHORT_TIMEOUT_MILLIS),
            )

            val result = client.ask("c-42", ask) as SandboxAskResult.Refused

            assertThat(result.code).isEqualTo("sandbox-ask-unavailable")
        } finally {
            server.stop(0)
        }
    }

    private companion object {
        const val SLOW_ANSWER_MILLIS = 500L
        const val SHORT_TIMEOUT_MILLIS = 100L
        const val CONNECT_TIMEOUT_SECONDS = 1L
    }
}
