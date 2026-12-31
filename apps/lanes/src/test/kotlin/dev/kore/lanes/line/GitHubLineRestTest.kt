package dev.kore.lanes.line

import dev.kore.lanes.credentials.CredentialUnreadable
import dev.kore.lanes.github.GitHubResult
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions

class GitHubLineRestTest {
    private val http = mock(HttpClient::class.java)
    private val baseUrl = "https://api.example.test"
    private val credential = "line-read-credential"

    private fun rest(credentialValue: () -> String?) =
        GitHubLineRest(
            baseUrl = baseUrl,
            repository = "corekraft/kore",
            credential = credentialValue,
            client = http,
        )

    private fun answerWith(status: Int, body: String = "[]"): HttpResponse<String> {
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        given(response.statusCode()).willReturn(status)
        given(response.body()).willReturn(body)
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willReturn(response)
        return response
    }

    private fun sentRequest(): HttpRequest {
        val captor = ArgumentCaptor.forClass(HttpRequest::class.java)
        verify(http).send(captor.capture(), any<HttpResponse.BodyHandler<String>>())
        return captor.value
    }

    @Test
    fun `reads a list with a GET and the bearer credential`() {
        answerWith(200, """[{"number":1}]""")

        val result = rest { credential }.get("pulls?state=open&per_page=100&page=1")

        assertThat(result).isInstanceOf(GitHubResult.Done::class.java)
        val request = sentRequest()
        assertThat(request.method()).isEqualTo("GET")
        assertThat(request.uri().toString()).isEqualTo("$baseUrl/repos/corekraft/kore/pulls?state=open&per_page=100&page=1")
        assertThat(request.headers().firstValue("Authorization")).hasValue("Bearer $credential")
    }

    @Test
    fun `refuses with github-unavailable when GitHub answers an error status`() {
        answerWith(500, """{"message":"Server Error"}""")

        val result = rest { credential }.get("issues/100/sub_issues?per_page=100&page=1")

        assertThat(result).isInstanceOfSatisfying(GitHubResult.Refused::class.java) { refused ->
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).contains("status 500")
        }
    }

    @Test
    fun `refuses with credential-absent and makes no call when the credential is absent`() {
        val result = rest { null }.get("pulls?state=open&per_page=100&page=1")

        assertThat(result).isInstanceOfSatisfying(GitHubResult.Refused::class.java) { refused ->
            assertThat(refused.code).isEqualTo("credential-absent")
            assertThat(refused.message)
                .contains("lanes-github")
                .contains("LANES_GITHUB")
                .contains("lanes.github.credential-file")
        }
        verifyNoInteractions(http)
    }

    @Test
    fun `refuses with credential-unreadable without a call when the credential cannot be read`() {
        val result = rest { throw CredentialUnreadable("/run/lanes/github") }.get("pulls?state=open&per_page=100&page=1")

        assertThat(result).isInstanceOfSatisfying(GitHubResult.Refused::class.java) { refused ->
            assertThat(refused.code).isEqualTo("credential-unreadable")
            assertThat(refused.message).contains("/run/lanes/github")
        }
        verifyNoInteractions(http)
    }
}
