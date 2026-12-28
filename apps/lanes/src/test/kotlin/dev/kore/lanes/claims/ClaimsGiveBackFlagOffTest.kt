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
@Import(FakeAuthorizerSeam::class)
class ClaimsGiveBackFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val makeClaimToken = listOf("claims", "make-claim").joinToString("-")

    @Test
    fun `answers 404 on the give-back route even with a token that holds the make-claim scope`() {
        authorizer.grant(makeClaimToken, "caller", setOf("make-claim"))
        val body = """{"reason":"Worker is done"}"""

        val response = post(authorization = "Bearer $makeClaimToken", body = body, path = "/claims/c-123/give-back")

        assertThat(response.statusCode()).isEqualTo(404)
    }

    @Test
    fun `answers 404 on the give-back route with no token, so the route looks absent`() {
        val body = """{"reason":"Worker is done"}"""

        val response = post(authorization = null, body = body, path = "/claims/c-123/give-back")

        assertThat(response.statusCode()).isEqualTo(404)
    }

    private fun post(authorization: String?, body: String, path: String): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (authorization != null) builder.header("Authorization", authorization)
        val publisher = HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method("POST", publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
