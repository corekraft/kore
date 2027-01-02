package dev.kore.lanes.wayfinder.goals

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.wayfinder.WayfinderFlagOnSeam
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
@Import(FakeAuthorizerSeam::class, WayfinderFlagOnSeam::class)
class GoalsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val acceptToken = listOf("goals", "accept").joinToString("-")
    private val readToken = listOf("goals", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(acceptToken, "caller", setOf("accept-work"))
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `answers 503 with the code not-enabled when a create holds accept-work and no database is set`() {
        val response = post(acceptToken)

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"not-enabled\"")
    }

    @Test
    fun `answers 403 with the code forbidden when a create holds only read`() {
        val response = post(readToken)

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `answers 503 with the code not-enabled when the list is read and no database is set`() {
        val response = get(readToken)

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"not-enabled\"")
    }

    private fun post(token: String): HttpResponse<String> =
        HttpClient.newHttpClient().send(
            HttpRequest.newBuilder(URI.create("http://localhost:$port/wayfinder/goals"))
                .header("Authorization", "Bearer $token")
                .header("Idempotency-Key", "key-route")
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(BODY))
                .build(),
            HttpResponse.BodyHandlers.ofString(),
        )

    private fun get(token: String): HttpResponse<String> =
        HttpClient.newHttpClient().send(
            HttpRequest.newBuilder(URI.create("http://localhost:$port/wayfinder/goals?product=kore"))
                .header("Authorization", "Bearer $token")
                .GET()
                .build(),
            HttpResponse.BodyHandlers.ofString(),
        )

    private companion object {
        const val BODY = """{"product":"kore","title":"Ship it","capability":"lanes/wayfinder","version":0}"""
    }
}
