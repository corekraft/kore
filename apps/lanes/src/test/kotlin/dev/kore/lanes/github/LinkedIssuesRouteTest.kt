package dev.kore.lanes.github

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, LinkedIssuesFlagOnSeam::class)
class LinkedIssuesRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val readToken = listOf("linked", "read").joinToString("-")
    private val claimToken = listOf("linked", "claim").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
        authorizer.grant(claimToken, "caller", setOf("make-claim"))
    }

    @Test
    fun `answers the pull requests that link an issue with the product label, with that issue only`() {
        val response = send("product=alpha", readToken)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).contains("\"number\":30", "\"number\":11", "Make the claim")
        assertThat(response.body()).doesNotContain("\"number\":12", "Show the weights")
    }

    @Test
    fun `answers 401 to a call with no token`() {
        val response = send("product=alpha", null)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `answers 403 to a token without the read scope`() {
        val response = send("product=alpha", claimToken)

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    private fun send(query: String, token: String?): HttpResponse<String> {
        val builder =
            HttpRequest.newBuilder(URI.create("http://localhost:$port/pull-requests/linked-issues?$query"))
                .GET()
        if (token != null) builder.header("Authorization", "Bearer $token")
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}
