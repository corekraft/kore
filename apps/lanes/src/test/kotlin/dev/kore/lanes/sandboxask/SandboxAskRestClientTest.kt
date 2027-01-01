package dev.kore.lanes.sandboxask

import com.sun.net.httpserver.HttpServer
import java.io.IOException
import java.net.InetSocketAddress
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.concurrent.Executors
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions

class SandboxAskRestClientTest {
    private val http = mock(HttpClient::class.java)
    private val ask = SandboxAskRequest("lanes", "lanes", "leaf-31", false)
    private val callerSource = FakeAgentRuntimeCallerSource("runtime-token", "caller", "factory")

    private fun client(
        requestTimeout: Duration = Duration.ofSeconds(10),
        source: AgentRuntimeCallerSource = callerSource,
    ) = SandboxAskRestClient("https://agent-runtime.test", http, requestTimeout, source)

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
        val request = client(timeout).buildRequest("c-42", ask, callerSource.caller())

        assertThat(request.timeout()).hasValue(timeout)
    }

    @Test
    fun `sends the bearer token and the caller fields on the ask`() {
        answerWith(201, """{"id":"sbx-7"}""")
        val captor = ArgumentCaptor.forClass(HttpRequest::class.java)
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        given(response.statusCode()).willReturn(201)
        given(response.body()).willReturn("""{"id":"sbx-7"}""")
        given(http.send(captor.capture(), any<HttpResponse.BodyHandler<String>>())).willReturn(response)

        client().ask("c-42", ask)

        val request = captor.value
        assertThat(request.headers().firstValue("Authorization")).hasValue("Bearer runtime-token")
    }

    @Test
    fun `returns the sandbox id of a 201 answer`() {
        answerWith(201, """{"id":"sbx-7"}""")

        val result = client().ask("c-42", ask)

        assertThat(result).isEqualTo(SandboxAskResult.Done("sbx-7"))
    }

    @Test
    fun `refuses with credential-absent and sends no ask when no caller exists`() {
        val result = client(source = AbsentAgentRuntimeCallerSource()).ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("credential-absent")
        assertThat(result.message)
            .contains("agent-runtime token of the Lanes service client")
            .contains("request(lanes): the Lanes service projects a ServiceAccount token for the realm platform")
        assertThat(result.next).contains("identity-lead").contains("same Idempotency-Key")
        verifyNoInteractions(http)
    }

    @Test
    fun `maps a 202 answer to sandbox-waiting with the waitReason and step`() {
        answerWith(202, """{"step":"waiting","waitReason":"no capacity"}""")

        val result = client().ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("sandbox-waiting")
        assertThat(result.message).contains("no capacity").contains("waiting")
        assertThat(result.next).isEqualTo("Wait for capacity, then send the claim again with the same Idempotency-Key.")
    }

    @Test
    fun `maps 401 and 403 to sandbox-token-refused and names the service token`() {
        listOf(401, 403).forEach { status ->
            answerWith(status, """{"code":"UNAUTHORIZED","message":"the token is not valid","retry":false}""")

            val result = client().ask("c-42", ask) as SandboxAskResult.Refused

            assertThat(result.code).isEqualTo("sandbox-token-refused")
            assertThat(result.message)
                .contains(status.toString())
                .contains("UNAUTHORIZED")
                .contains("the token is not valid")
                .contains("agent-runtime token of the Lanes service client")
            assertThat(result.next)
                .isEqualTo(
                    "Ask identity-lead for the Lanes service token (request(lanes): the Lanes service projects a " +
                        "ServiceAccount token for the realm platform), then send the claim again with the same " +
                        "Idempotency-Key.",
                )
        }
    }

    @Test
    fun `maps 409 REQUEST_KEY_CONFLICT to sandbox-key-conflict with a next step for a new Idempotency-Key`() {
        answerWith(409, """{"code":"REQUEST_KEY_CONFLICT","message":"The first start has another signIn.","retry":false}""")

        val result = client().ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("sandbox-key-conflict")
        assertThat(result.message).isEqualTo("The first start has another signIn.")
        assertThat(result.next).isEqualTo("Send the claim again with a new Idempotency-Key.")
    }

    @Test
    fun `maps 409 SANDBOX_NOT_HELD to sandbox-ask-refused with the agent-runtime message and same-key next`() {
        answerWith(409, """{"code":"SANDBOX_NOT_HELD","message":"The sandbox is not held by this request.","retry":false}""")

        val result = client().ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("sandbox-ask-refused")
        assertThat(result.message).isEqualTo("The sandbox is not held by this request.")
        assertThat(result.next)
            .isEqualTo("Do the step that agent-runtime names, then send the claim again with the same Idempotency-Key.")
    }

    @Test
    fun `maps 404 STARTS_OFF to sandbox-starts-off and passes the agent-runtime message`() {
        answerWith(404, """{"code":"STARTS_OFF","message":"starts are off","retry":false}""")

        val result = client().ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("sandbox-starts-off")
        assertThat(result.message).isEqualTo("starts are off")
        assertThat(result.next)
            .isEqualTo("Turn the flags on as agent-runtime says, then send the claim again with the same Idempotency-Key.")
    }

    @Test
    fun `maps 422 FIELD_INVALID to sandbox-ask-refused with code, message and retry`() {
        answerWith(422, """{"code":"FIELD_INVALID","message":"field idea is wrong","retry":false,"detail":{"field":"idea"}}""")

        val result = client().ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("sandbox-ask-refused")
        assertThat(result.message)
            .contains("FIELD_INVALID")
            .contains("field idea is wrong")
            .contains("false")
        assertThat(result.next)
            .isEqualTo("Fix the cause that agent-runtime names, then send the claim again with a new Idempotency-Key.")
    }

    @Test
    fun `maps 502 ACTION_FAILED with retry true and false to the two next texts`() {
        answerWith(502, """{"code":"ACTION_FAILED","message":"cluster is down","retry":true}""")
        val retryable = client().ask("c-42", ask) as SandboxAskResult.Refused
        assertThat(retryable.code).isEqualTo("sandbox-action-failed")
        assertThat(retryable.message).isEqualTo("cluster is down")
        assertThat(retryable.next).isEqualTo("Send the claim again with the same Idempotency-Key.")

        answerWith(502, """{"code":"ACTION_FAILED","message":"cluster refuses","retry":false}""")
        val notRetryable = client().ask("c-42", ask) as SandboxAskResult.Refused
        assertThat(notRetryable.code).isEqualTo("sandbox-action-failed")
        assertThat(notRetryable.message).isEqualTo("cluster refuses")
        assertThat(notRetryable.next).isEqualTo("Send the claim again with a new Idempotency-Key.")

        answerWith(502, """{"code":"ACTION_FAILED","message":"cluster is down"}""")
        val retryAbsent = client().ask("c-42", ask) as SandboxAskResult.Refused
        assertThat(retryAbsent.code).isEqualTo("sandbox-action-failed")
        assertThat(retryAbsent.next).isEqualTo("Send the claim again with the same Idempotency-Key.")
    }

    @Test
    fun `maps other 5xx to sandbox-ask-failed and uses retry absent or false for the next text`() {
        answerWith(500, """{"code":"INTERNAL","message":"something broke","retry":true}""")
        val retryable = client().ask("c-42", ask) as SandboxAskResult.Refused
        assertThat(retryable.code).isEqualTo("sandbox-ask-failed")
        assertThat(retryable.message).contains("INTERNAL").contains("something broke").contains("true")
        assertThat(retryable.next).isEqualTo("Send the claim again with the same Idempotency-Key.")

        answerWith(503, """{"code":"INTERNAL","message":"something broke"}""")
        val noRetry = client().ask("c-42", ask) as SandboxAskResult.Refused
        assertThat(noRetry.code).isEqualTo("sandbox-ask-failed")
        assertThat(noRetry.next).isEqualTo("Send the claim again with the same Idempotency-Key.")

        answerWith(504, """{"code":"INTERNAL","message":"something broke","retry":false}""")
        val notRetryable = client().ask("c-42", ask) as SandboxAskResult.Refused
        assertThat(notRetryable.code).isEqualTo("sandbox-ask-failed")
        assertThat(notRetryable.next).isEqualTo("Send the claim again with a new Idempotency-Key.")
    }

    @Test
    fun `refuses when the answer has no sandbox id`() {
        answerWith(201, """{"step":"waiting","waitReason":"no capacity"}""")

        val result = client().ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.code).isEqualTo("sandbox-ask-bad-answer")
        assertThat(result.message).contains("id")
        assertThat(result.next)
            .isEqualTo("Check the agent-runtime version, then send the claim again with the same Idempotency-Key.")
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
                callerSource,
            )

            val result = client.ask("c-42", ask) as SandboxAskResult.Refused

            assertThat(result.code).isEqualTo("sandbox-ask-unavailable")
            assertThat(result.message).contains("127.0.0.1")
            assertThat(result.next)
                .isEqualTo("Check the base URL and the service, then send the claim again with the same Idempotency-Key.")
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun `releases a sandbox with DELETE and the bearer token`() {
        answerWith(204, "")
        val captor = ArgumentCaptor.forClass(HttpRequest::class.java)
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        given(response.statusCode()).willReturn(204)
        given(response.body()).willReturn("")
        given(http.send(captor.capture(), any<HttpResponse.BodyHandler<String>>())).willReturn(response)

        val result = client().release("sbx-7")

        assertThat(result).isEqualTo(SandboxReleaseResult.Done)
        val request = captor.value
        assertThat(request.method()).isEqualTo("DELETE")
        assertThat(request.uri().path).isEqualTo("/api/v1/agent-sandboxes/sbx-7")
        assertThat(request.headers().firstValue("Authorization")).hasValue("Bearer runtime-token")
        assertThat(request.timeout()).hasValue(Duration.ofSeconds(10))
    }

    @Test
    fun `refuses release when agent-runtime does not answer 2xx or no caller exists`() {
        answerWith(500, "failed")
        val refused = client().release("sbx-7")
        assertThat(refused).isInstanceOf(SandboxReleaseResult.Refused::class.java)

        val absent = client(source = AbsentAgentRuntimeCallerSource()).release("sbx-7")
        assertThat(absent).isInstanceOf(SandboxReleaseResult.Refused::class.java)
    }

    @Test
    fun `refuses ask and release with work-base-url-invalid before any token or request when the base address has a user part`() {
        assertRefusedBeforeAnyCall("https://user:secret@agent-runtime.test", "work-base-url-invalid")
    }

    @Test
    fun `refuses ask and release with work-base-url-invalid before any token or request when the base address has a query`() {
        assertRefusedBeforeAnyCall("https://agent-runtime.test?token=abc", "work-base-url-invalid")
    }

    @Test
    fun `refuses ask and release with work-base-url-invalid before any token or request when the base address has a fragment`() {
        assertRefusedBeforeAnyCall("https://agent-runtime.test#section-xyz", "work-base-url-invalid")
    }

    @Test
    fun `refuses ask and release with work-base-url-not-https before any token or request when the scheme is not allowed`() {
        assertRefusedBeforeAnyCall("ftp://agent-runtime.test", "work-base-url-not-https")
        assertRefusedBeforeAnyCall("http://agent-runtime.test", "work-base-url-not-https")
    }

    @Test
    fun `refuses ask and release with work-base-url-invalid before any token or request when the base address has no host`() {
        assertRefusedBeforeAnyCall("https:///api", "work-base-url-invalid")
        assertRefusedBeforeAnyCall("agent-runtime.test", "work-base-url-invalid")
    }

    @Test
    fun `refuses ask without echoing the user part of the base address`() {
        val source = mock(AgentRuntimeCallerSource::class.java)

        val result = SandboxAskRestClient("https://user:secret@agent-runtime.test", http, Duration.ofSeconds(10), source)
            .ask("c-42", ask) as SandboxAskResult.Refused

        assertThat(result.message).contains("user part").doesNotContain("secret")
    }

    private fun assertRefusedBeforeAnyCall(baseUrl: String, code: String) {
        val source = mock(AgentRuntimeCallerSource::class.java)
        val unsafe = SandboxAskRestClient(baseUrl, http, Duration.ofSeconds(10), source)

        val asked = unsafe.ask("c-42", ask) as SandboxAskResult.Refused
        val released = unsafe.release("sbx-7") as SandboxReleaseResult.Refused

        assertThat(asked.code).`as`(baseUrl).isEqualTo(code)
        assertThat(released.code).`as`(baseUrl).isEqualTo(code)
        verifyNoInteractions(source, http)
    }

    private companion object {
        const val SLOW_ANSWER_MILLIS = 500L
        const val SHORT_TIMEOUT_MILLIS = 100L
        const val CONNECT_TIMEOUT_SECONDS = 1L
    }
}
