package dev.kore.lanes.work

import dev.kore.lanes.sandboxask.AgentRuntimeCaller
import java.io.IOException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock

class AgentRuntimeWorkRestClientTest {
    private val http = mock(HttpClient::class.java)
    private val caller = AgentRuntimeCaller("runtime-token", "lanes-client", "made-up-suborg")
    private val sha = "a".repeat(64)
    private val sent = ArgumentCaptor.forClass(HttpRequest::class.java)
    private val client = AgentRuntimeWorkRestClient("http://agent-runtime.test", http, Duration.ofSeconds(10))

    private fun answerWith(status: Int, body: String) {
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        given(response.statusCode()).willReturn(status)
        given(response.body()).willReturn(body)
        given(http.send(sent.capture(), any<HttpResponse.BodyHandler<String>>())).willReturn(response)
    }

    @Test
    fun `builds the give with POST, the bearer token, the Idempotency-Key and the ticket body`() {
        val request = client.giveRequest(caller, "sbx-1", "req-1", 42, sha)

        assertThat(request.method()).isEqualTo("POST")
        assertThat(request.uri().toString()).isEqualTo("http://agent-runtime.test/api/v1/agent-sandboxes/sbx-1/work")
        assertThat(request.headers().firstValue("Authorization")).hasValue("Bearer runtime-token")
        assertThat(request.headers().firstValue("Idempotency-Key")).hasValue("req-1")
        assertThat(client.giveBody(42, sha)).isEqualTo("""{"ticket":42,"sha256":"$sha"}""")
    }

    @Test
    fun `shows the state of a give that works, waits or is checked`() {
        answerWith(200, """{"ticket":42,"state":"checked","code":null,"digest":"d-1"}""")

        assertThat(client.give(caller, "sbx-1", "req-1", 42, sha)).isEqualTo(WorkAnswer.Shown(42, "checked", "d-1"))
    }

    @Test
    fun `refuses a 200 give whose state is refused, with the code of the answer`() {
        answerWith(200, """{"ticket":42,"state":"refused","code":"RESULT_PATH","digest":null}""")

        val result = client.give(caller, "sbx-1", "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("RESULT_PATH")
    }

    @Test
    fun `passes the code and message of a 403 refusal to the caller`() {
        answerWith(403, """{"code":"CONSENT_REFUSED","message":"the consent does not name the sandbox","retry":false,"detail":{}}""")

        val result = client.give(caller, "sbx-1", "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("CONSENT_REFUSED")
        assertThat(result.message).contains("the consent does not name the sandbox")
    }

    @Test
    fun `refuses with ticket-work-unavailable when agent-runtime cannot be reached`() {
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willThrow(IOException("connection refused"))

        val result = client.give(caller, "sbx-1", "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("ticket-work-unavailable")
        assertThat(result.message).contains("http://agent-runtime.test")
    }

    @Test
    fun `takes the result of a ticket with GET on the result route`() {
        val request = client.resultRequest(caller, "sbx-1")
        assertThat(request.method()).isEqualTo("GET")
        assertThat(request.uri().path).isEqualTo("/api/v1/agent-sandboxes/sbx-1/work/result")

        answerWith(200, """{"ticket":42,"base":"b-1","digest":"d-1","files":[]}""")

        assertThat(client.result(caller, "sbx-1"))
            .isEqualTo(WorkAnswer.Taken(42, "d-1", """{"ticket":42,"base":"b-1","digest":"d-1","files":[]}"""))
    }

    @Test
    fun `refuses a result answer that holds no digest`() {
        answerWith(200, """{"ticket":42}""")

        val result = client.result(caller, "sbx-1") as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("work-result-bad-answer")
    }
}
