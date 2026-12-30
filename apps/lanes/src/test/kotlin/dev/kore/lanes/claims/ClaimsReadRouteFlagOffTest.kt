package dev.kore.lanes.claims

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, FakeGitHubPortSeam::class)
class ClaimsReadRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val readToken = listOf("claims", "read").joinToString("-")

    @Test
    fun `answers 404 on claim-list route with flag off`() {
        authorizer.grant(readToken, "caller", setOf("read"))

        val response = get("/claims", readToken)

        assertThat(response.statusCode()).isEqualTo(404)
    }

    @Test
    fun `answers 404 on get-claim route with flag off`() {
        authorizer.grant(readToken, "caller", setOf("read"))

        val response = get("/claims/c-1", readToken)

        assertThat(response.statusCode()).isEqualTo(404)
    }

    private fun get(path: String, token: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
            .GET()
        if (token != null) builder.header("Authorization", "Bearer $token")
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}
