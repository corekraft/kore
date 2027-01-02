package dev.kore.lanes.work

import dev.kore.lanes.sandboxask.AgentRuntimeCaller
import java.io.IOException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions

class AgentRuntimeWorkRestClientTest {
    private val http = mock(HttpClient::class.java)
    private val caller = AgentRuntimeCaller("runtime-token", "lanes-client", "made-up-suborg")
    private val sandbox = "0b5b2d8e-7a7f-4c2e-9d55-0f3a1c2b4e6d"
    private val sha = "a".repeat(64)
    private val sent = ArgumentCaptor.forClass(HttpRequest::class.java)
    private val client = AgentRuntimeWorkRestClient("https://agent-runtime.test", http, Duration.ofSeconds(10))

    private fun answerWith(status: Int, body: String) {
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        given(response.statusCode()).willReturn(status)
        given(response.body()).willReturn(body)
        given(http.send(sent.capture(), any<HttpResponse.BodyHandler<String>>())).willReturn(response)
    }

    @Test
    fun `builds the give with POST, the bearer token, the Idempotency-Key and the ticket body`() {
        val request = client.giveRequest(caller, sandbox, "req-1", 42, sha)

        assertThat(request.method()).isEqualTo("POST")
        assertThat(request.uri().toString()).isEqualTo("https://agent-runtime.test/api/v1/agent-sandboxes/$sandbox/work")
        assertThat(request.headers().firstValue("Authorization")).hasValue("Bearer runtime-token")
        assertThat(request.headers().firstValue("Idempotency-Key")).hasValue("req-1")
        assertThat(client.giveBody(42, sha)).isEqualTo("""{"ticket":42,"sha256":"$sha"}""")
    }

    @Test
    fun `shows the state of a give that is checked`() {
        answerWith(200, """{"ticket":42,"state":"checked","code":null,"digest":"d-1"}""")

        assertThat(client.give(caller, sandbox, "req-1", 42, sha)).isEqualTo(WorkAnswer.Shown(42, "checked", "d-1"))
    }

    @Test
    fun `refuses a 200 give whose state is refused, with the code of the answer`() {
        answerWith(200, """{"ticket":42,"state":"refused","code":"RESULT_PATH","digest":null}""")

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("RESULT_PATH")
        assertThat(result.next).isEqualTo(
            "This ticket ends in this state, and a give of this ticket number returns this state again. " +
                "To go on, the person who holds the agent sandbox closes the red ticket with " +
                "POST /api/v1/agent-sandboxes/{id}/work/close and the body {\"ticket\": N}. " +
                "That route needs the flag agent-runtime.ticket-work-repeat. Then give another ticket of the queue.",
        )
    }

    @Test
    fun `refuses a give whose state is refused with RESULT_SECRET, and asks to end the sandbox and the session`() {
        answerWith(200, """{"ticket":42,"state":"refused","code":"RESULT_SECRET","digest":null}""")

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("RESULT_SECRET")
        assertThat(result.next).isEqualTo("End the agent sandbox, then end the session in the account settings.")
    }

    @Test
    fun `refuses a give answered 409 WORK_SECRET, and asks to end the sandbox and the session`() {
        answerWith(409, """{"code":"WORK_SECRET","message":"the result of an earlier ticket holds a secret","retry":false,"detail":{}}""")

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("WORK_SECRET")
        assertThat(result.next).isEqualTo("End the agent sandbox, then end the session in the account settings.")
    }

    @Test
    fun `refuses a give whose state is failed with WORK_NOT_STARTED, and asks for the same give again`() {
        answerWith(200, """{"ticket":42,"state":"failed","code":"WORK_NOT_STARTED","digest":null}""")

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("WORK_NOT_STARTED")
        assertThat(result.next)
            .isEqualTo("Send the same give again with the same Idempotency-Key. agent-runtime counts it once.")
    }

    @Test
    fun `refuses a give whose state is failed with another code, and says the ticket ends there`() {
        answerWith(200, """{"ticket":42,"state":"failed","code":"WORK_EMPTY","digest":null}""")

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("WORK_EMPTY")
        assertThat(result.next).isEqualTo(
            "This ticket ends in this state, and a give of this ticket number returns this state again. " +
                "To go on, the person who holds the agent sandbox closes the red ticket with " +
                "POST /api/v1/agent-sandboxes/{id}/work/close and the body {\"ticket\": N}. " +
                "That route needs the flag agent-runtime.ticket-work-repeat. Then give another ticket of the queue.",
        )
    }

    @Test
    fun `passes the code and message of a 403 refusal to the caller`() {
        answerWith(403, """{"code":"CONSENT_REFUSED","message":"the consent does not name the sandbox","retry":false,"detail":{}}""")

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("CONSENT_REFUSED")
        assertThat(result.message).contains("the consent does not name the sandbox")
        assertThat(result.next)
            .isEqualTo("Read the message and fix the cause. Then send the same give again with the same Idempotency-Key.")
    }

    @Test
    fun `passes a 403 refusal of a take without retry and asks to take the result again`() {
        answerWith(403, """{"code":"CONSENT_REFUSED","message":"the consent does not name the sandbox","retry":false,"detail":{}}""")

        val result = client.result(caller, sandbox, 42) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("CONSENT_REFUSED")
        assertThat(result.message).contains("the consent does not name the sandbox")
        assertThat(result.next).isEqualTo("Read the message and fix the cause. Then take the result again.")
    }

    @Test
    fun `refuses a give answer that holds no ticket and asks for the same Idempotency-Key`() {
        answerWith(200, """{"state":"working"}""")

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("work-give-bad-answer")
        assertThat(result.next)
            .isEqualTo("Check the agent-runtime version, then send the same give again with the same Idempotency-Key.")
    }

    @Test
    fun `refuses with ticket-work-unavailable when agent-runtime cannot be reached`() {
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willThrow(IOException("connection refused"))

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("ticket-work-unavailable")
        assertThat(result.message).contains("https://agent-runtime.test")
    }

    @Test
    fun `tells the caller to send a give again with the same Idempotency-Key after a time limit`() {
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willThrow(HttpTimeoutException("request timed out"))

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("ticket-work-unavailable")
        assertThat(result.next)
            .isEqualTo(
                "Check the base URL and the service. Send the same give again with the same Idempotency-Key. agent-runtime counts it once.",
            )
    }

    @Test
    fun `tells the caller to send a give again with the same Idempotency-Key after an interrupted call`() {
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willThrow(InterruptedException("interrupted"))

        try {
            val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

            assertThat(result.next)
                .isEqualTo("Send the same give again with the same Idempotency-Key. agent-runtime counts it once.")
        } finally {
            Thread.interrupted()
        }
    }

    @Test
    fun `refuses a give whose answer names another ticket, and shows no ticket of that answer`() {
        answerWith(200, """{"ticket":43,"state":"working","code":null,"digest":null}""")

        val result = client.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("work-give-wrong-ticket")
        assertThat(result.message).doesNotContain("43")
        assertThat(result.next).isEqualTo("Ask agent-runtime-lead what agent-runtime holds for this sandbox.")
    }

    @Test
    fun `refuses a take whose result names a ticket other than the one given to the sandbox`() {
        answerWith(200, """{"ticket":43,"base":"b-1","digest":"d-1","files":[]}""")

        val result = client.result(caller, sandbox, 42) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("work-result-wrong-ticket")
        assertThat(result.message).doesNotContain("43")
        assertThat(result.next).isEqualTo("Ask agent-runtime-lead what agent-runtime holds for this sandbox.")
    }

    @Test
    fun `makes no call to agent-runtime when its base URL is plain http to a host that is not cluster-internal`() {
        val plain = AgentRuntimeWorkRestClient("http://agent-runtime.example.com", http, Duration.ofSeconds(10))

        val result = plain.give(caller, sandbox, "req-1", 42, sha) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("work-base-url-not-https")
        verifyNoInteractions(http)
    }

    @Test
    fun `takes the result of a ticket with GET on the result route`() {
        val request = client.resultRequest(caller, sandbox)
        assertThat(request.method()).isEqualTo("GET")
        assertThat(request.uri().path).isEqualTo("/api/v1/agent-sandboxes/$sandbox/work/result")

        answerWith(200, """{"ticket":42,"base":"b-1","digest":"d-1","files":[]}""")

        assertThat(client.result(caller, sandbox, 42))
            .isEqualTo(WorkAnswer.Taken(42, "d-1", """{"ticket":42,"base":"b-1","digest":"d-1","files":[]}"""))
    }

    @Test
    fun `refuses a result answer that holds no digest`() {
        answerWith(200, """{"ticket":42}""")

        val result = client.result(caller, sandbox, 42) as WorkAnswer.Refused

        assertThat(result.code).isEqualTo("work-result-bad-answer")
    }
}
