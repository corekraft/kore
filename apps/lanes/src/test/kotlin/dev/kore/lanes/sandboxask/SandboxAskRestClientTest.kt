package dev.kore.lanes.sandboxask

import java.net.http.HttpClient
import java.net.http.HttpResponse
import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock

class SandboxAskRestClientTest {
    private val http = mock(HttpClient::class.java)
    private val ask = SandboxAskRequest("factory", "lanes", "lanes", "leaf-31", "caller", false)

    private fun client() = SandboxAskRestClient("http://agent-runtime.test", http)

    private fun answerWith(status: Int, body: String) {
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        given(response.statusCode()).willReturn(status)
        given(response.body()).willReturn(body)
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willReturn(response)
    }

    @Test
    fun `sets the request timeout to 120 seconds`() {
        val request = client().buildRequest("c-42", ask)

        assertThat(request.timeout()).hasValue(Duration.ofSeconds(120))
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
}
