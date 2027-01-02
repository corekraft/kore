package dev.kore.lanes.wayfinder.lanes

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
class ChangeGoalRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val changeToken = listOf("lanes", "open-lane").joinToString("-")
    private val readToken = listOf("lanes", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(changeToken, "caller", setOf("open-lane"))
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `answers 503 with the code not-enabled to a change that holds the open-lane scope while no Lanes database is set`() {
        val response = send(changeToken, """{"goal":"goal-2"}""")

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"not-enabled\"")
    }

    @Test
    fun `answers 403 with the code forbidden to a change that holds only the read scope`() {
        val response = send(readToken, """{"goal":"goal-2"}""")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `answers 400 with the code bad-request to a change that names no version`() {
        val response = send(changeToken, """{"goal":"goal-2"}""", query = "")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
    }

    private fun send(token: String, body: String, query: String = "?version=0"): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/wayfinder/lanes/lane-1/goal$query"))
            .header("Authorization", "Bearer $token")
            .header("Idempotency-Key", "key-1")
            .header("Content-Type", "application/json")
            .method("PUT", HttpRequest.BodyPublishers.ofString(body))
            .build()
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
    }
}
