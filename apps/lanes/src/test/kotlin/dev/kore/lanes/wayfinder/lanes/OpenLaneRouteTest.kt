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
class OpenLaneRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val orderToken = listOf("lanes", "order-queue").joinToString("-")
    private val readToken = listOf("lanes", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(orderToken, "caller", setOf("order-queue"))
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `answers 503 with the code not-enabled to an open that holds the order-queue scope while no Lanes database is set`() {
        val response = post(authorization = "Bearer $orderToken", body = """{"product":"alpha","goal":"goal-1"}""")

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"not-enabled\"")
    }

    @Test
    fun `answers 403 with the code forbidden to an open that holds only the read scope`() {
        val response = post(authorization = "Bearer $readToken", body = """{"product":"alpha","goal":"goal-1"}""")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `answers 503 with the code not-enabled to a list that holds the read scope while no Lanes database is set`() {
        val response = get(authorization = "Bearer $readToken", query = "?product=alpha")

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("\"code\":\"not-enabled\"")
    }

    private fun post(authorization: String, body: String): HttpResponse<String> =
        send(
            HttpRequest.newBuilder(URI.create("http://localhost:$port/wayfinder/lanes"))
                .header("Authorization", authorization)
                .header("Idempotency-Key", "key-1")
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)),
        )

    private fun get(authorization: String, query: String): HttpResponse<String> =
        send(HttpRequest.newBuilder(URI.create("http://localhost:$port/wayfinder/lanes$query")).header("Authorization", authorization).GET())

    private fun send(builder: HttpRequest.Builder): HttpResponse<String> =
        HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
}
