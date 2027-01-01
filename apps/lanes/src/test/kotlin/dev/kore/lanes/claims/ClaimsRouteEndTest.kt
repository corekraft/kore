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
import org.springframework.jdbc.core.JdbcTemplate

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(
    FakeAuthorizerSeam::class,
    ClaimsFlagOnSeam::class,
    ClaimsStoreSeam::class,
    ClaimsGitHubSeam::class,
    SandboxAskFakeSeam::class,
)
class ClaimsRouteEndTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: ClaimStore

    @Autowired
    private lateinit var testJdbc: JdbcTemplate

    private val makeClaimToken = listOf("claims", "make-claim").joinToString("-")
    private val endToken = listOf("claims", "write-request-state").joinToString("-")

    @BeforeEach
    fun resetTheClaimsAndGrantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(makeClaimToken, "maker", setOf("make-claim"))
        authorizer.grant(endToken, "ender", setOf("write-request-state"))
        testJdbc.update("DELETE FROM claims")
        testJdbc.update("DELETE FROM claim_requests")
    }

    @Test
    fun `end with merged returns 200 and the claim shows endReason merged`() {
        val claimKey = createClaim(leaf = 1, key = "end-merged-key")

        val response = end(claimKey, """{"reason":"merged"}""", authorization = endToken)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).contains("\"key\":\"$claimKey\"")
        assertThat(response.body()).contains("\"endReason\":\"merged\"")
        assertThat(response.body()).contains("\"endedAt\":\"")
        assertThat(store.byKey(claimKey)?.endReason).isEqualTo(EndReason.MERGED)
    }

    @Test
    fun `after sandbox-gone, a new POST claims for the same leaf returns 201`() {
        val claimKey = createClaim(leaf = 2, key = "end-sandbox-gone-key")

        val ended = end(claimKey, """{"reason":"sandbox-gone"}""", authorization = endToken)
        assertThat(ended.statusCode()).isEqualTo(200)
        assertThat(ended.body()).contains("\"endReason\":\"sandbox-gone\"")

        val newClaim = call(
            "POST",
            "/claims",
            makeClaimToken,
            """{"leaf":2,"role":"worker"}""",
            "end-sandbox-gone-new-key",
        )
        assertThat(newClaim.statusCode()).isEqualTo(201)
    }

    @Test
    fun `end with given-back returns 400 bad-request and leaves the claim open`() {
        val claimKey = createClaim(leaf = 3, key = "end-given-back-key")

        val response = end(claimKey, """{"reason":"given-back"}""", authorization = endToken)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
        assertThat(store.byKey(claimKey)?.endedAt).isNull()
    }

    @Test
    fun `end with a token that holds make-claim and not write-request-state returns 403 and leaves the claim open`() {
        val claimKey = createClaim(leaf = 4, key = "end-forbidden-key")

        val response = end(claimKey, """{"reason":"merged"}""", authorization = makeClaimToken)

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
        assertThat(store.byKey(claimKey)?.endedAt).isNull()
    }

    @Test
    fun `end on a claim that already ended returns 409 claim-already-ended`() {
        val claimKey = createClaim(leaf = 5, key = "end-already-ended-key")
        val first = end(claimKey, """{"reason":"merged"}""", authorization = endToken)
        assertThat(first.statusCode()).isEqualTo(200)

        val second = end(claimKey, """{"reason":"sandbox-gone"}""", authorization = endToken)

        assertThat(second.statusCode()).isEqualTo(409)
        assertThat(second.body()).contains("\"code\":\"claim-already-ended\"")
        assertThat(store.byKey(claimKey)?.endReason).isEqualTo(EndReason.MERGED)
    }

    @Test
    fun `repeat end with the same reason returns 200 and writes no second end row`() {
        val claimKey = createClaim(leaf = 6, key = "end-repeat-key")
        val body = """{"reason":"merged"}"""

        val first = end(claimKey, body, authorization = endToken)
        assertThat(first.statusCode()).isEqualTo(200)
        val repeat = end(claimKey, body, authorization = endToken)

        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
        assertThat(testJdbc.queryForObject("SELECT count(*) FROM claims WHERE kind = 'end'", Int::class.java))
            .isEqualTo(1)
    }

    @Test
    fun `end on an unknown key returns 404 claim-not-found`() {
        val response = end("c-99999", """{"reason":"merged"}""", authorization = endToken)

        assertThat(response.statusCode()).isEqualTo(404)
        assertThat(response.body()).contains("\"code\":\"claim-not-found\"")
    }

    private fun createClaim(leaf: Int, key: String): String {
        val created = call("POST", "/claims", makeClaimToken, """{"leaf":$leaf,"role":"worker"}""", key)
        assertThat(created.statusCode()).isEqualTo(201)
        val regex = """"key":"(c-[0-9]+)"""".toRegex()
        return regex.find(created.body())?.groupValues?.get(1)
            ?: throw AssertionError("Could not extract claim key from ${created.body()}")
    }

    private fun end(claimKey: String, body: String, authorization: String?): HttpResponse<String> =
        call("POST", "/claims/$claimKey/end", authorization, body, null)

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
