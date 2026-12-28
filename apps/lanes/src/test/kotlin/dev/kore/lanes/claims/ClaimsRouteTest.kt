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
@Import(FakeAuthorizerSeam::class, ClaimsFlagOnSeam::class, ClaimsStoreSeam::class)
class ClaimsRouteTest {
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
    fun `answers 201 to the first call and 200 with the same key to a repeat`() {
        val body = createBody(leaf = 1, sandbox = "test-sandbox-1", role = "worker")
        val key = "test-key-1"

        val first = call("POST", "/claims", makeClaimToken, body, key)
        val repeat = call("POST", "/claims", makeClaimToken, body, key)

        assertThat(first.statusCode()).isEqualTo(201)
        assertThat(first.body()).contains("\"role\":\"worker\"")
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
    }

    @Test
    fun `answers 409 for a different sandbox with the same leaf`() {
        val body1 = createBody(leaf = 2, sandbox = "test-sandbox-1", role = "worker")
        val body2 = createBody(leaf = 2, sandbox = "test-sandbox-2", role = "worker")
        val key = "test-key-2"

        val first = call("POST", "/claims", makeClaimToken, body1, key)
        assertThat(first.statusCode()).isEqualTo(201)

        val different = call("POST", "/claims", makeClaimToken, body2, key)
        assertThat(different.statusCode()).isEqualTo(409)
        assertThat(different.body()).contains("\"code\":\"request-id-reused\"")
    }

    @Test
    fun `answers 401 when no token is provided`() {
        val body = createBody(leaf = 3, sandbox = "test-sandbox-3", role = "worker")
        val key = "test-key-3"

        val response = call("POST", "/claims", null, body, key)

        assertThat(response.statusCode()).isEqualTo(401)
    }

    @Test
    fun `answers 400 for a blank Idempotency-Key`() {
        val body = createBody(leaf = 4, sandbox = "test-sandbox-4", role = "worker")

        val response = call("POST", "/claims", makeClaimToken, body, "")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
    }

    @Test
    fun `answers 400 for an Idempotency-Key longer than 64 characters`() {
        val body = createBody(leaf = 5, sandbox = "test-sandbox-5", role = "worker")
        val longKey = "a".repeat(65)

        val response = call("POST", "/claims", makeClaimToken, body, longKey)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
    }

    private fun createBody(leaf: Int, sandbox: String, role: String) =
        """{"leaf":$leaf,"sandbox":"$sandbox","role":"$role"}"""

    private fun call(
        method: String,
        path: String,
        token: String?,
        body: String,
        idempotencyKey: String,
    ): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        if (idempotencyKey.isNotEmpty()) builder.header("Idempotency-Key", idempotencyKey)
        val publisher = HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
