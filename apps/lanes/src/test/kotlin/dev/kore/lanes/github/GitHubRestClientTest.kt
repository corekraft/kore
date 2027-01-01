package dev.kore.lanes.github

import com.sun.net.httpserver.HttpServer
import java.io.IOException
import java.net.InetSocketAddress
import java.net.http.HttpClient
import java.net.http.HttpHeaders
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.concurrent.Executors
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify

class GitHubRestClientTest {
    private val http = mock(HttpClient::class.java)
    private val credential = FakeCredential.value
    private val baseUrl = "https://api.example.test"

    private fun client(credential: String?) = GitHubRestClient(baseUrl, "corekraft/kore", credential, http)

    private fun answerWith(status: Int, body: String = ""): HttpResponse<String> {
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
    fun `sends no Authorization header when the client has no credential`() {
        answerWith(200, "{}")

        client(null).get("issues/11")

        assertThat(sentRequest().headers().firstValue("Authorization")).isEmpty
    }

    @Test
    fun `sends the credential as a bearer header when the client has one`() {
        answerWith(200, "{}")

        client(credential).get("issues/11")

        assertThat(sentRequest().headers().firstValue("Authorization")).hasValue("Bearer $credential")
    }

    @Test
    fun `sends the request to the repository path under the base address`() {
        answerWith(200, "{}")

        client(null).get("issues/11")

        assertThat(sentRequest().uri().toString())
            .isEqualTo("$baseUrl/repos/corekraft/kore/issues/11")
    }

    @Test
    fun `sets a 10 second timeout on the GET request`() {
        answerWith(200, "{}")

        client(null).get("issues/11")

        assertThat(sentRequest().timeout()).hasValue(Duration.ofSeconds(10))
    }

    @Test
    fun `sets a 10 second timeout on the GraphQL POST request`() {
        answerWith(200, "{}")

        client(null).graphql("query { }")

        assertThat(sentRequest().timeout()).hasValue(Duration.ofSeconds(10))
    }

    @Test
    fun `fails with GitHubRequestFailed when GitHub does not answer within the request timeout`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange ->
            try {
                Thread.sleep(NEVER_ANSWER_MILLIS)
            } catch (_: InterruptedException) {
            } finally {
                exchange.close()
            }
        }
        server.executor = Executors.newSingleThreadExecutor { task -> Thread(task).apply { isDaemon = true } }
        server.start()
        try {
            val timeoutClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build()
            val failing =
                GitHubRestClient(
                    baseUrl = "http://127.0.0.1:${server.address.port}",
                    repository = "corekraft/kore",
                    credential = null,
                    client = timeoutClient,
                    requestTimeout = SHORT_REQUEST_TIMEOUT,
                )

            assertThatThrownBy { failing.get("issues/11") }
                .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                    assertThat(failure.status).isNull()
                    assertThat(failure.path).isEqualTo("/repos/corekraft/kore/issues/11")
                }
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun `parses the body of a 2xx answer`() {
        answerWith(200, """{"number":11}""")

        val node = client(null).get("issues/11")

        assertThat(node!!.path("number").asInt()).isEqualTo(11)
    }

    @Test
    fun `returns null for a 404 answer`() {
        answerWith(404, """{"message":"Not Found"}""")

        assertThat(client(null).get("issues/11")).isNull()
    }

    @Test
    fun `refuses a required read that GitHub answers 404 with a failure that holds the status 404`() {
        answerWith(404, """{"message":"Not Found"}""")

        assertThatThrownBy { client(null).required("issues/11/parent") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.status).isEqualTo(404)
                assertThat(failure.path).isEqualTo("/repos/corekraft/kore/issues/11/parent")
            }
    }

    @Test
    fun `throws a failure that holds the status for any other answer`() {
        answerWith(500, """{"message":"Server Error"}""")

        assertThatThrownBy { client(null).get("issues/11") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.status).isEqualTo(500)
                assertThat(failure.path).isEqualTo("/repos/corekraft/kore/issues/11")
            }
    }

    @Test
    fun `throws a failure with no status when the send does not reach GitHub`() {
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willThrow(IOException("refused"))

        assertThatThrownBy { client(null).get("issues/11") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.status).isNull()
            }
    }

    @Test
    fun `keeps the answer headers on the failure of a non-2xx answer`() {
        val response = answerWith(403, """{"message":"rate limit"}""")
        given(response.headers())
            .willReturn(HttpHeaders.of(mapOf("x-ratelimit-remaining" to listOf("0")), { _, _ -> true }))

        assertThatThrownBy { client(null).get("issues/11") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.headers!!.firstValue("x-ratelimit-remaining")).hasValue("0")
            }
    }

    @Test
    fun `throws a failure with no status when a 2xx body is not JSON`() {
        answerWith(200, "not json")

        assertThatThrownBy { client(null).get("issues/11") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.status).isNull()
            }
    }

    @Test
    fun `keeps the GitHub type and message when the answer holds errors`() {
        answerWith(200, """{"errors":[{"type":"GRAPHQL_PARSE_FAILED","message":"Parse error"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error GRAPHQL_PARSE_FAILED \"Parse error\". Compare the query with the GitHub schema and limits, then read again.")
            }
    }

    @Test
    fun `names the type unknown and keeps the message when GitHub sends no type`() {
        answerWith(200, """{"errors":[{"message":"error"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error unknown \"error\". Compare the query with the GitHub schema and limits, then read again.")
            }
    }

    @Test
    fun `tells the reader to check the credential on FORBIDDEN`() {
        answerWith(200, """{"errors":[{"type":"FORBIDDEN","message":"Forbidden"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error FORBIDDEN \"Forbidden\". Check that the credential can read the repository, then read again.")
            }
    }

    @Test
    fun `tells the reader to check the credential on NOT_FOUND`() {
        answerWith(200, """{"errors":[{"type":"NOT_FOUND","message":"Not found"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error NOT_FOUND \"Not found\". Check that the credential can read the repository, then read again.")
            }
    }

    @Test
    fun `tells the reader to wait on RATE_LIMITED`() {
        answerWith(200, """{"errors":[{"type":"RATE_LIMITED","message":"Rate limit exceeded"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error RATE_LIMITED \"Rate limit exceeded\". GitHub limits the request rate. Wait, then read again.")
            }
    }

    @Test
    fun `tells the reader to wait on RATE_LIMIT`() {
        answerWith(200, """{"errors":[{"type":"RATE_LIMIT","message":"Rate limit"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error RATE_LIMIT \"Rate limit\". GitHub limits the request rate. Wait, then read again.")
            }
    }

    @Test
    fun `tells the reader to compare the query on MAX_NODE_LIMIT_EXCEEDED`() {
        answerWith(200, """{"errors":[{"type":"MAX_NODE_LIMIT_EXCEEDED","message":"Node limit exceeded"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error MAX_NODE_LIMIT_EXCEEDED \"Node limit exceeded\". Compare the query with the GitHub schema and limits, then read again.")
            }
    }

    @Test
    fun `keeps the type and the fix when GitHub sends no message`() {
        answerWith(200, """{"errors":[{"type":"CUSTOM_ERROR"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error CUSTOM_ERROR. Compare the query with the GitHub schema and limits, then read again.")
            }
    }

    @Test
    fun `keeps one line of at most 200 characters of the GitHub message`() {
        val jsonMessage = "A".repeat(150) + "\\n  \\t  " + "B".repeat(100)
        answerWith(200, """{"errors":[{"type":"ERROR","message":"$jsonMessage"}]}""")

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                val condensedMessage = "A".repeat(150) + " " + "B".repeat(49)
                assertThat(failure.message).isEqualTo("GitHub POST /graphql: GraphQL error ERROR \"$condensedMessage\". Compare the query with the GitHub schema and limits, then read again.")
            }
    }

    @Test
    fun `the failure keeps the body of the GitHub answer`() {
        @Suppress("UNCHECKED_CAST")
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        given(response.statusCode()).willReturn(403)
        given(response.body()).willReturn("""{"message":"You have exceeded a secondary rate limit"}""")
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>())).willReturn(response)

        assertThatThrownBy { client(null).graphql("query { }") }
            .isInstanceOfSatisfying(GitHubRequestFailed::class.java) { failure ->
                assertThat(failure.status).isEqualTo(403)
                assertThat(failure.body).contains("secondary rate limit")
            }
    }

    private companion object {
        const val NEVER_ANSWER_MILLIS = 5_000L
        val SHORT_REQUEST_TIMEOUT: Duration = Duration.ofMillis(200)
    }
}
