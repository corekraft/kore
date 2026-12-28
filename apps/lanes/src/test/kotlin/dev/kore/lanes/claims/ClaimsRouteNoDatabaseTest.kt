package dev.kore.lanes.claims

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
@Import(FakeAuthorizerSeam::class, ClaimsFlagOffSeam::class)
class ClaimsRouteNoDatabaseFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val makeClaimToken = listOf("claims", "make-claim").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(makeClaimToken, "caller", setOf("make-claim"))
    }

    @Test
    fun `answers 404 with no database and flag off`() {
        val body = """{"leaf":1,"sandbox":"test-sandbox","role":"worker"}"""
        val key = "test-key"

        val response = post(authorization = "Bearer $makeClaimToken", body = body, idempotencyKey = key)

        assertThat(response.statusCode()).isEqualTo(404)
    }

    private fun post(authorization: String, body: String, idempotencyKey: String): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/claims"))
            .header("Content-Type", "application/json")
            .header("Authorization", authorization)
            .header("Idempotency-Key", idempotencyKey)
        val publisher = HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method("POST", publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, ClaimsFlagOnSeam::class)
class ClaimsRouteNoDatabaseFlagOnTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val makeClaimToken = listOf("claims", "make-claim").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(makeClaimToken, "caller", setOf("make-claim"))
    }

    @Test
    fun `answers 503 with no database and flag on`() {
        val body = """{"leaf":1,"sandbox":"test-sandbox","role":"worker"}"""
        val key = "test-key"

        val response = post(authorization = "Bearer $makeClaimToken", body = body, idempotencyKey = key)

        assertThat(response.statusCode()).isEqualTo(503)
        assertThat(response.body()).contains("no-durable-store")
    }

    private fun post(authorization: String, body: String, idempotencyKey: String): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/claims"))
            .header("Content-Type", "application/json")
            .header("Authorization", authorization)
            .header("Idempotency-Key", idempotencyKey)
        val publisher = HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method("POST", publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
