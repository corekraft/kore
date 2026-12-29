package dev.kore.lanes.claims

import dev.kore.lanes.github.FakeGitHubPort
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
@Import(FakeAuthorizerSeam::class, ClaimsFlagOnSeam::class, ClaimsStoreSeam::class, FakeGitHubPortSeam::class)
class ClaimsRouteStoredRefusalTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: ClaimStore

    @Autowired
    private lateinit var github: FakeGitHubPort

    private val makeClaimToken = listOf("claims", "make-claim").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(makeClaimToken, "caller", setOf("make-claim"))
        github.reset()
        github.hold(31, labels = listOf("ready-for-agent"))
        github.hold(32, labels = listOf("ready-for-agent"))
    }

    @Test
    fun `replays a stored refusal body and answers 409 request-id-reused when the same key asks for another leaf`() {
        val holderBody = createBody(leaf = 31, sandbox = "test-sandbox-holder", role = "worker")
        val holder = call("POST", "/claims", makeClaimToken, holderBody, "test-key-holder-31")
        assertThat(holder.statusCode()).isEqualTo(201)

        val refusedBody = createBody(leaf = 31, sandbox = "test-sandbox-refused", role = "worker")
        val refusedKey = "test-key-refused-31"
        val refused = call("POST", "/claims", makeClaimToken, refusedBody, refusedKey)
        assertThat(refused.statusCode()).isEqualTo(409)
        assertThat(refused.body()).contains("\"code\":\"leaf-already-claimed\"")

        store.end(extractClaimKey(holder.body()), EndReason.GIVEN_BACK)

        val replayed = call("POST", "/claims", makeClaimToken, refusedBody, refusedKey)
        assertThat(replayed.statusCode()).isEqualTo(409)
        assertThat(replayed.body()).isEqualTo(refused.body())

        val otherBody = createBody(leaf = 32, sandbox = "test-sandbox-refused", role = "worker")
        val reused = call("POST", "/claims", makeClaimToken, otherBody, refusedKey)
        assertThat(reused.statusCode()).isEqualTo(409)
        assertThat(reused.body()).contains("\"code\":\"request-id-reused\"")
    }

    private fun createBody(leaf: Int, sandbox: String, role: String) =
        """{"leaf":$leaf,"sandbox":"$sandbox","role":"$role"}"""

    private fun extractClaimKey(body: String): String {
        val regex = """"key":"(c-[0-9]+)"""".toRegex()
        return regex.find(body)?.groupValues?.get(1) ?: throw AssertionError("Could not extract claim key from $body")
    }

    private fun call(
        method: String,
        path: String,
        token: String?,
        body: String,
        idempotencyKey: String?,
    ): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        if (idempotencyKey != null) builder.header("Idempotency-Key", idempotencyKey)
        val publisher = HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
