package dev.kore.lanes.claims

import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.queues.QueueBoard
import dev.kore.lanes.sandboxask.FakeSandboxAskPort
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.security.ProductClaim
import dev.kore.lanes.weights.WeightEntry
import dev.kore.lanes.weights.WeightStore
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
@Import(
    FakeAuthorizerSeam::class,
    ClaimsAndWeightsFlagOnSeam::class,
    ClaimsStoreSeam::class,
    ClaimsGitHubSeam::class,
    SandboxAskFakeSeam::class,
)
class ClaimsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: ClaimStore

    @Autowired
    private lateinit var github: FakeGitHubPort

    @Autowired
    private lateinit var testJdbc: org.springframework.jdbc.core.JdbcTemplate

    @Autowired
    private lateinit var weights: WeightStore

    @Autowired
    private lateinit var queueBoard: QueueBoard

    @Autowired
    private lateinit var sandboxAsk: FakeSandboxAskPort

    private val makeClaimToken = listOf("claims", "make-claim").joinToString("-")
    private val readToken = listOf("claims", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(makeClaimToken, "caller", setOf("make-claim"))
        authorizer.grant(readToken, "caller", setOf("read"))
        github.reset()
        holdEligibleLeaves()
        weights.entries().map { it.product }.distinct().forEach { weights.append(WeightEntry(it, 0, "test reset")) }
        testJdbc.update("DELETE FROM claims")
    }

    private fun holdEligibleLeaves() {
        (1..30).forEach { number ->
            github.hold(
                number = number,
                state = IssueState.OPEN,
                labels = listOf("ready-for-agent"),
                subIssueCount = 0,
                openBlockers = emptyList(),
            )
        }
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
    fun `answers 200 for the same holder on the same leaf and role with a new key and starts no second sandbox`() {
        val body = createBody(leaf = 2, sandbox = "test-sandbox-1", role = "worker")
        val firstKey = "test-key-first"
        val secondKey = "test-key-second"

        val first = call("POST", "/claims", makeClaimToken, body, firstKey)
        assertThat(first.statusCode()).isEqualTo(201)
        val sandboxesAfterFirst = sandboxAsk.sandboxes.size

        val second = call("POST", "/claims", makeClaimToken, body, secondKey)
        assertThat(second.statusCode()).isEqualTo(200)
        assertThat(second.body()).isEqualTo(first.body())
        assertThat(sandboxAsk.sandboxes).hasSize(sandboxesAfterFirst)
    }

    @Test
    fun `answers 409 request-id-reused when another holder sends the same key`() {
        val otherToken = listOf("claims", "other-holder").joinToString("-")
        authorizer.grant(otherToken, "other-holder", setOf("make-claim"))
        val body = createBody(leaf = 6, sandbox = "test-sandbox-6", role = "worker")
        val key = "test-key-other-holder"

        val first = call("POST", "/claims", makeClaimToken, body, key)
        assertThat(first.statusCode()).isEqualTo(201)
        val claimKey = extractClaimKey(first.body())
        val sandboxesAfterFirst = sandboxAsk.sandboxes.size

        val other = call("POST", "/claims", otherToken, body, key)

        assertThat(other.statusCode()).isEqualTo(409)
        assertThat(other.body()).contains("\"code\":\"request-id-reused\"")
        assertThat(other.body()).doesNotContain(claimKey)
        assertThat(sandboxAsk.sandboxes).hasSize(sandboxesAfterFirst)
    }

    @Test
    fun `answers 409 leaf-already-claimed and no claim or sandbox id to another holder on the same leaf and role`() {
        val otherToken = listOf("claims", "other-holder").joinToString("-")
        authorizer.grant(otherToken, "other-holder", setOf("make-claim"))
        val body = createBody(leaf = 7, sandbox = "test-sandbox-7", role = "worker")

        val first = call("POST", "/claims", makeClaimToken, body, "test-key-holder-one")
        assertThat(first.statusCode()).isEqualTo(201)
        val claimKey = extractClaimKey(first.body())
        val sandboxesAfterFirst = sandboxAsk.sandboxes.size

        val other = call("POST", "/claims", otherToken, body, "test-key-holder-two")

        assertThat(other.statusCode()).isEqualTo(409)
        assertThat(other.body()).contains("\"code\":\"leaf-already-claimed\"")
        assertThat(other.body()).doesNotContain(claimKey)
        assertThat(other.body()).doesNotContain("sbx-")
        assertThat(sandboxAsk.sandboxes).hasSize(sandboxesAfterFirst)
    }

    @Test
    fun `answers 409 for leaf-already-claimed when another role tries to claim the same leaf with a new key`() {
        val body1 = createBody(leaf = 8, sandbox = "test-sandbox-1", role = "worker")
        val body2 = createBody(leaf = 8, sandbox = "test-sandbox-2", role = "envoy")
        val firstKey = "test-key-first-leaf"
        val secondKey = "test-key-second-leaf"

        val first = call("POST", "/claims", makeClaimToken, body1, firstKey)
        assertThat(first.statusCode()).isEqualTo(201)

        val different = call("POST", "/claims", makeClaimToken, body2, secondKey)
        assertThat(different.statusCode()).isEqualTo(409)
        assertThat(different.body()).contains("\"code\":\"leaf-already-claimed\"")
    }

    @Test
    fun `answers 409 for request-id-reused when the same key opens a different claim`() {
        val body1 = createBody(leaf = 3, sandbox = "test-sandbox-1", role = "worker")
        val body2 = createBody(leaf = 4, sandbox = "test-sandbox-2", role = "worker")
        val key = "test-key-reused"

        val first = call("POST", "/claims", makeClaimToken, body1, key)
        assertThat(first.statusCode()).isEqualTo(201)

        val different = call("POST", "/claims", makeClaimToken, body2, key)
        assertThat(different.statusCode()).isEqualTo(409)
        assertThat(different.body()).contains("\"code\":\"request-id-reused\"")
    }

    @Test
    fun `answers 401 when no token is provided`() {
        val body = createBody(leaf = 7, sandbox = "test-sandbox-7", role = "worker")
        val key = "test-key-7"

        val response = call("POST", "/claims", null, body, key)

        assertThat(response.statusCode()).isEqualTo(401)

        val bodyForOtherSandbox = createBody(leaf = 7, sandbox = "test-sandbox-7-other", role = "worker")
        val newKey = "test-key-7-other"
        val validResponse = call("POST", "/claims", makeClaimToken, bodyForOtherSandbox, newKey)

        assertThat(validResponse.statusCode()).isEqualTo(201)
    }

    @Test
    fun `answers 401 when the token is unknown to Lanes`() {
        val body = createBody(leaf = 9, sandbox = "test-sandbox-11", role = "worker")
        val key = "test-key-11"
        val unknownToken = listOf("unknown", "token", "that", "does", "not", "exist").joinToString("-")

        val response = call("POST", "/claims", unknownToken, body, key)

        assertThat(response.statusCode()).isEqualTo(401)

        val bodyForOtherSandbox = createBody(leaf = 9, sandbox = "test-sandbox-11-other", role = "worker")
        val newKey = "test-key-11-other"
        val validResponse = call("POST", "/claims", makeClaimToken, bodyForOtherSandbox, newKey)

        assertThat(validResponse.statusCode()).isEqualTo(201)
    }

    @Test
    fun `answers 401 with unknown token`() {
        val body = createBody(leaf = 8, sandbox = "test-sandbox-8", role = "worker")
        val key = "test-key-8"
        val unknownToken = listOf("unknown", "token").joinToString("-")

        val response = call("POST", "/claims", unknownToken, body, key)

        assertThat(response.statusCode()).isEqualTo(401)
    }

    @Test
    fun `answers 400 for a blank Idempotency-Key`() {
        val body = createBody(leaf = 4, sandbox = "test-sandbox-4", role = "worker")

        val response = call("POST", "/claims", makeClaimToken, body, "")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"message\":\"Idempotency-Key is blank or longer than 64 characters\"")
    }

    @Test
    fun `answers 400 for an Idempotency-Key longer than 64 characters`() {
        val body = createBody(leaf = 5, sandbox = "test-sandbox-5", role = "worker")
        val longKey = "a".repeat(65)

        val response = call("POST", "/claims", makeClaimToken, body, longKey)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"message\":\"Idempotency-Key is blank or longer than 64 characters\"")
    }

    @Test
    fun `answers 400 when no Idempotency-Key is provided`() {
        val body = createBody(leaf = 6, sandbox = "test-sandbox-6", role = "worker")

        val response = call("POST", "/claims", makeClaimToken, body, null)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"message\":\"Idempotency-Key header is missing\"")
    }

    @Test
    fun `give-back of an open claim returns 200 with endReason and endedAt`() {
        val makeClaimBody = createBody(leaf = 10, sandbox = "test-sandbox-10", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-10")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val giveBackBody = """{"reason":"Worker is done"}"""

        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(200)
        assertThat(giveBackResponse.body()).contains("\"endReason\":\"given-back\"")
        assertThat(giveBackResponse.body()).contains("\"endedAt\":\"")
    }

    @Test
    fun `after give-back, a new claim for the same leaf returns 201`() {
        val makeClaimBody = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-11")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val giveBackBody = """{"reason":"Worker is done"}"""

        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")
        assertThat(giveBackResponse.statusCode()).isEqualTo(200)

        val newMakeClaimBody = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "envoy")
        val newClaimResponse = call("POST", "/claims", makeClaimToken, newMakeClaimBody, "test-key-11-new")

        assertThat(newClaimResponse.statusCode()).isEqualTo(201)
    }

    @Test
    fun `second give-back of the same claim returns 200 and writes no new row`() {
        val makeClaimBody = createBody(leaf = 12, sandbox = "test-sandbox-12", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-12")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val giveBackBody = """{"reason":"Worker is done"}"""

        val firstGiveBack = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")
        assertThat(firstGiveBack.statusCode()).isEqualTo(200)

        val secondGiveBack = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")

        assertThat(secondGiveBack.statusCode()).isEqualTo(200)
        assertThat(secondGiveBack.body()).isEqualTo(firstGiveBack.body())
    }

    @Test
    fun `give-back with an empty reason returns 400`() {
        val makeClaimBody = createBody(leaf = 13, sandbox = "test-sandbox-13", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-13")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val giveBackBody = """{"reason":""}"""

        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(400)
        assertThat(giveBackResponse.body()).contains("\"code\":\"bad-request\"")

        val claimAfter = store.byKey(claimKey)
        assertThat(claimAfter?.endedAt).isNull()
    }

    @Test
    fun `give-back with a reason that is too long returns 400`() {
        val makeClaimBody = createBody(leaf = 14, sandbox = "test-sandbox-14", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-14")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val tooLongReason = "a".repeat(201)
        val giveBackBody = """{"reason":"$tooLongReason"}"""

        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(400)
        assertThat(giveBackResponse.body()).contains("\"code\":\"bad-request\"")

        val claimAfter = store.byKey(claimKey)
        assertThat(claimAfter?.endedAt).isNull()
    }

    @Test
    fun `give-back with a reason containing a token-like hash returns 400 with redaction refusal`() {
        val makeClaimBody = createBody(leaf = 18, sandbox = "test-sandbox-18", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-18")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val tokenHash = listOf("a1b2c3d4", "e5f6a7b8", "a1b2c3d4", "e5f6a7b8").joinToString("")
        val giveBackBody = """{"reason":"Worker failed with hash $tokenHash"}"""

        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(400)
        assertThat(giveBackResponse.body()).contains("\"code\":\"bad-request\"")
        assertThat(giveBackResponse.body()).contains("Remove each token-like text, such as a hash of 32 or more hex characters, and each private path")

        val claimAfter = store.byKey(claimKey)
        assertThat(claimAfter?.endedAt).isNull()
    }

    @Test
    fun `give-back with a reason containing a private path returns 400 with redaction refusal`() {
        val makeClaimBody = createBody(leaf = 19, sandbox = "test-sandbox-19", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-19")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val privatePath = listOf("/home/", "user", "/secrets").joinToString("")
        val giveBackBody = """{"reason":"Error at $privatePath in config"}"""

        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(400)
        assertThat(giveBackResponse.body()).contains("\"code\":\"bad-request\"")
        assertThat(giveBackResponse.body()).contains("Remove each token-like text, such as a hash of 32 or more hex characters, and each private path")

        val claimAfter = store.byKey(claimKey)
        assertThat(claimAfter?.endedAt).isNull()
    }

    @Test
    fun `give-back with no token returns 401`() {
        val makeClaimBody = createBody(leaf = 15, sandbox = "test-sandbox-15", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-15")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val giveBackBody = """{"reason":"Worker is done"}"""

        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", null, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(401)
    }

    @Test
    fun `give-back with an unknown token returns 401`() {
        val makeClaimBody = createBody(leaf = 16, sandbox = "test-sandbox-16", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-16")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        val giveBackBody = """{"reason":"Worker is done"}"""

        val unknownToken = listOf("unknown", "token").joinToString("-")
        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", unknownToken, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(401)
    }

    @Test
    fun `give-back with an unknown key returns 404 with claim-not-found`() {
        val giveBackBody = """{"reason":"Worker is done"}"""

        val giveBackResponse = call("POST", "/claims/c-99999/give-back", makeClaimToken, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(404)
        assertThat(giveBackResponse.body()).contains("\"code\":\"claim-not-found\"")
    }

    @Test
    fun `give-back on a claim already ended with a different reason returns 409 with claim-already-ended`() {
        val makeClaimBody = createBody(leaf = 17, sandbox = "test-sandbox-17", role = "worker")
        val createResponse = call("POST", "/claims", makeClaimToken, makeClaimBody, "test-key-17")
        assertThat(createResponse.statusCode()).isEqualTo(201)

        val claimKey = extractClaimKey(createResponse.body())
        store.end(claimKey, EndReason.MERGED)

        val giveBackBody = """{"reason":"Worker is done"}"""
        val giveBackResponse = call("POST", "/claims/$claimKey/give-back", makeClaimToken, giveBackBody, "")

        assertThat(giveBackResponse.statusCode()).isEqualTo(409)
        assertThat(giveBackResponse.body()).contains("\"code\":\"claim-already-ended\"")
    }

    @Test
    fun `after two claims on leaves 11 and 12, GET claim-list with open=true lists both`() {
        val body11 = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "worker")
        val body12 = createBody(leaf = 12, sandbox = "test-sandbox-12", role = "worker")

        call("POST", "/claims", makeClaimToken, body11, "test-key-11-read")
        call("POST", "/claims", makeClaimToken, body12, "test-key-12-read")

        val list = call("GET", "/claims?open=true", readToken, "", "")

        assertThat(list.statusCode()).isEqualTo(200)
        assertThat(list.body()).contains("\"leaf\":11")
        assertThat(list.body()).contains("\"leaf\":12")
    }

    @Test
    fun `after claim on 11 is given back, GET claim-list with open=true lists only claim on 12`() {
        val body11 = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "worker")
        val body12 = createBody(leaf = 12, sandbox = "test-sandbox-12", role = "worker")

        val claim11 = call("POST", "/claims", makeClaimToken, body11, "test-key-11-giveback")
        val claim12 = call("POST", "/claims", makeClaimToken, body12, "test-key-12-giveback")

        val claimKey11 = extractClaimKey(claim11.body())
        call("POST", "/claims/$claimKey11/give-back", makeClaimToken, """{"reason":"Done"}""", "")

        val list = call("GET", "/claims?open=true", readToken, "", "")

        assertThat(list.statusCode()).isEqualTo(200)
        assertThat(list.body()).contains("\"leaf\":12")
        assertThat(list.body()).doesNotContain("\"leaf\":11")
    }

    @Test
    fun `GET claim-list with leaf filter lists the claim history newest first`() {
        val body = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "worker")

        val claim1 = call("POST", "/claims", makeClaimToken, body, "test-key-11-history-1")
        val claimKey1 = extractClaimKey(claim1.body())
        call("POST", "/claims/$claimKey1/give-back", makeClaimToken, """{"reason":"Done"}""", "")

        val claim2 = call("POST", "/claims", makeClaimToken, body, "test-key-11-history-2")
        val claimKey2 = extractClaimKey(claim2.body())

        val list = call("GET", "/claims?leaf=11", readToken, "", "")

        assertThat(list.statusCode()).isEqualTo(200)
        val body_text = list.body()
        val firstClaimKey = body_text.indexOf("\"key\":\"" + claimKey2)
        val secondClaimKey = body_text.indexOf("\"key\":\"" + claimKey1)
        assertThat(firstClaimKey).isNotNegative()
        assertThat(firstClaimKey).isLessThan(secondClaimKey)
    }

    @Test
    fun `fake GitHub port with leaf 11 labeled product-alpha makes GET claim-list with product=alpha list claim on 11`() {
        github.hold(1001, labels = listOf("product-alpha", "ready-for-agent"))
        github.hold(1002, labels = listOf("product-beta", "ready-for-agent"))

        val body11 = createBody(leaf = 1001, sandbox = "test-sandbox-1001", role = "worker")
        val body12 = createBody(leaf = 1002, sandbox = "test-sandbox-1002", role = "worker")

        call("POST", "/claims", makeClaimToken, body11, "test-key-1001-product")
        call("POST", "/claims", makeClaimToken, body12, "test-key-1002-product")

        val list = call("GET", "/claims?product=alpha", readToken, "", "")

        assertThat(list.statusCode()).isEqualTo(200)
        assertThat(list.body()).contains("\"leaf\":1001")
        assertThat(list.body()).doesNotContain("\"leaf\":1002")
    }

    @Test
    fun `GET claim by key returns 200 with the claim`() {
        val body = createBody(leaf = 21, sandbox = "test-sandbox-21", role = "worker")
        val created = call("POST", "/claims", makeClaimToken, body, "test-key-21-read")
        assertThat(created.statusCode()).isEqualTo(201)
        val claimKey = extractClaimKey(created.body())

        val response = call("GET", "/claims/$claimKey", readToken, "", "")

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).contains("\"key\":\"$claimKey\"")
        assertThat(response.body()).contains("\"leaf\":21")
        assertThat(response.body()).contains("\"sandbox\":\"sbx-")
        assertThat(response.body()).contains("\"role\":\"worker\"")
        assertThat(response.body()).contains("\"endedAt\":null")
    }

    @Test
    fun `GET claim with make-claim only token returns 403`() {
        val response = call("GET", "/claims/c-1", makeClaimToken, "", "")

        assertThat(response.statusCode()).isEqualTo(403)
    }

    @Test
    fun `GET claim-list with make-claim only token returns 403`() {
        val response = call("GET", "/claims", makeClaimToken, "", "")

        assertThat(response.statusCode()).isEqualTo(403)
    }

    @Test
    fun `GET claim with unknown key returns 404 with claim-not-found`() {
        val response = call("GET", "/claims/c-99999", readToken, "", "")

        assertThat(response.statusCode()).isEqualTo(404)
        assertThat(response.body()).contains("\"code\":\"claim-not-found\"")
    }

    @Test
    fun `GET claim without token returns 401`() {
        val response = call("GET", "/claims/c-1", null, "", "")

        assertThat(response.statusCode()).isEqualTo(401)
    }

    @Test
    fun `GET claim with unknown token returns 401`() {
        val unknownToken = listOf("unknown", "token").joinToString("-")
        val response = call("GET", "/claims/c-1", unknownToken, "", "")

        assertThat(response.statusCode()).isEqualTo(401)
    }

    @Test
    fun `GET claim-list without token returns 401`() {
        val response = call("GET", "/claims", null, "", "")

        assertThat(response.statusCode()).isEqualTo(401)
    }

    @Test
    fun `GET claim-list with unknown token returns 401`() {
        val unknownToken = listOf("unknown", "token").joinToString("-")
        val response = call("GET", "/claims", unknownToken, "", "")

        assertThat(response.statusCode()).isEqualTo(401)
    }

    @Test
    fun `GET claim-list with product filter that GitHub refuses returns 503 with GitHub error`() {
        val body1 = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "worker")
        val body2 = createBody(leaf = 12, sandbox = "test-sandbox-12", role = "worker")
        call("POST", "/claims", makeClaimToken, body1, "test-key-11-gh-refuse")
        call("POST", "/claims", makeClaimToken, body2, "test-key-12-gh-refuse")

        github.refuseIssue("credential-absent")

        val list = call("GET", "/claims?product=alpha", readToken, "", "")

        assertThat(list.statusCode()).isEqualTo(503)
        assertThat(list.body()).contains("\"code\":\"credential-absent\"")
    }

    @Test
    fun `GET claim-list with product filter when GitHub is unavailable returns 503 with a next step to retry later`() {
        val body = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "worker")
        call("POST", "/claims", makeClaimToken, body, "test-key-11-gh-unavailable")

        github.refuseIssue("github-unavailable")

        val list = call("GET", "/claims?product=alpha", readToken, "", "")

        assertThat(list.statusCode()).isEqualTo(503)
        assertThat(list.body()).contains("\"code\":\"github-unavailable\"")
        assertThat(list.body()).contains("\"next\":\"GitHub did not answer the request. Retry this route later.\"")
    }

    @Test
    fun `GET claim-list with product filter when too-many-blockers returns 503 with a next step to shorten the blocker list`() {
        val body = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "worker")
        call("POST", "/claims", makeClaimToken, body, "test-key-11-gh-blockers")

        github.refuseIssue("too-many-blockers")

        val list = call("GET", "/claims?product=alpha", readToken, "", "")

        assertThat(list.statusCode()).isEqualTo(503)
        assertThat(list.body()).contains("\"code\":\"too-many-blockers\"")
        assertThat(list.body()).contains("\"next\":\"Shorten the blocker list of the issue on GitHub, then call this route again.\"")
    }

    @Test
    fun `GET claim-list with product filter skips claim on unknown leaf and lists others`() {
        val body1 = createBody(leaf = 11, sandbox = "test-sandbox-11", role = "worker")
        val body2 = createBody(leaf = 12, sandbox = "test-sandbox-12", role = "worker")
        call("POST", "/claims", makeClaimToken, body1, "test-key-11-unknown")
        call("POST", "/claims", makeClaimToken, body2, "test-key-12-unknown")

        github.hold(12, labels = listOf("product-alpha"))

        val list = call("GET", "/claims?product=alpha", readToken, "", "")

        assertThat(list.statusCode()).isEqualTo(200)
        assertThat(list.body()).contains("\"leaf\":12")
        assertThat(list.body()).doesNotContain("\"leaf\":11")
    }

    @Test
    fun `GET claim-list with invalid leaf parameter returns 400 with bad-request`() {
        val response = call("GET", "/claims?leaf=abc", readToken, "", "")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
    }

    @Test
    fun `GET claim-list with invalid open parameter returns 400 with bad-request`() {
        val response = call("GET", "/claims?open=maybe", readToken, "", "")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
    }

    @Test
    fun `answers 400 when leaf is 0 or -1`() {
        val zero = call(
            "POST",
            "/claims",
            makeClaimToken,
            createBody(leaf = 0, sandbox = "test-sandbox-zero", role = "worker"),
            "test-key-leaf-zero",
        )
        val negative = call(
            "POST",
            "/claims",
            makeClaimToken,
            createBody(leaf = -1, sandbox = "test-sandbox-negative", role = "worker"),
            "test-key-leaf-negative",
        )

        assertThat(zero.statusCode()).isEqualTo(400)
        assertThat(zero.body()).contains("\"code\":\"bad-request\"")
        assertThat(negative.statusCode()).isEqualTo(400)
        assertThat(negative.body()).contains("\"code\":\"bad-request\"")
    }

    @Test
    fun `a new key for an open claim stores that claim, and a repeat after give-back returns the first claim`() {
        val body = createBody(leaf = 1, sandbox = "test-sandbox-1", role = "worker")

        val first = call("POST", "/claims", makeClaimToken, body, "repeat-key-1")
        assertThat(first.statusCode()).isEqualTo(201)
        val firstClaimKey = extractClaimKey(first.body())

        val second = call("POST", "/claims", makeClaimToken, body, "repeat-key-2")
        assertThat(second.statusCode()).isEqualTo(200)
        assertThat(second.body()).isEqualTo(first.body())

        val giveBack = call(
            "POST",
            "/claims/$firstClaimKey/give-back",
            makeClaimToken,
            """{"reason":"Worker is done"}""",
            "",
        )
        assertThat(giveBack.statusCode()).isEqualTo(200)

        val retry = call("POST", "/claims", makeClaimToken, body, "repeat-key-2")
        assertThat(retry.statusCode()).isEqualTo(200)
        assertThat(extractClaimKey(retry.body())).isEqualTo(firstClaimKey)

        val open = call("GET", "/claims?open=true&leaf=1", readToken, "", "")
        assertThat(open.statusCode()).isEqualTo(200)
        assertThat(open.body()).doesNotContain("\"sandbox\":\"test-sandbox-1\"")
        assertThat(open.body()).doesNotContain("\"key\":\"$firstClaimKey\"")
    }

    @Test
    fun `replays a stored refusal after the leaf is closed`() {
        store.open(11, "sbx-holder", Role.WORKER, "holder-key-11", "caller")
        store.open(11, "sbx-refused", Role.WORKER, "refused-key", "caller")
        github.hold(number = 11, state = IssueState.CLOSED)
        val refusedBody = createBody(leaf = 11, sandbox = "test-sandbox-2", role = "worker")

        val replayed = call("POST", "/claims", makeClaimToken, refusedBody, "refused-key")
        assertThat(replayed.statusCode()).isEqualTo(409)
        assertThat(replayed.body()).contains("\"code\":\"leaf-already-claimed\"")
    }

    @Test
    fun `a repeat of the next-claim key after give-back answers 200 with the first claim and opens no new claim`() {
        github.hold(1, labels = listOf("ready-for-agent", "product-next-claim-product"))
        weights.append(WeightEntry("next-claim-product", 1, "test"))
        queueBoard.orderQueue("next-claim-queue-order", "next-claim-product", listOf(1), "test", 0)
        val body = """{"product":"next-claim-product","sandbox":"test-sandbox-next-claim"}"""
        val key = "next-claim-key-1"

        val first = call("POST", "/next-claim", makeClaimToken, body, key)
        assertThat(first.statusCode()).isEqualTo(201)
        val claimKey = extractClaimKey(first.body())

        val giveBack = call(
            "POST",
            "/claims/$claimKey/give-back",
            makeClaimToken,
            """{"reason":"Worker is done"}""",
            "",
        )
        assertThat(giveBack.statusCode()).isEqualTo(200)

        val repeat = call("POST", "/next-claim", makeClaimToken, body, key)
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(extractClaimKey(repeat.body())).isEqualTo(claimKey)

        val open = call("GET", "/claims?open=true&leaf=1", readToken, "", "")
        assertThat(open.statusCode()).isEqualTo(200)
        assertThat(open.body()).doesNotContain("\"sandbox\":\"test-sandbox-next-claim\"")
    }

    @Test
    fun `a new next-claim key for an open claim stores that claim, and a repeat after give-back returns the first claim`() {
        github.hold(1, labels = listOf("ready-for-agent", "product-next-claim-open-product"))
        weights.append(WeightEntry("next-claim-open-product", 1, "test"))
        queueBoard.orderQueue("next-claim-open-order", "next-claim-open-product", listOf(1), "test", 0)
        val body = """{"product":"next-claim-open-product","sandbox":"test-sandbox-next-claim-open"}"""
        val firstKey = "next-claim-open-key-a"
        val secondKey = "next-claim-open-key-b"

        val first = call("POST", "/next-claim", makeClaimToken, body, firstKey)
        assertThat(first.statusCode()).isEqualTo(201)
        val claimKey = extractClaimKey(first.body())

        val second = call("POST", "/next-claim", makeClaimToken, body, secondKey)
        assertThat(second.statusCode()).isEqualTo(200)
        assertThat(second.body()).isEqualTo(first.body())

        val giveBack = call(
            "POST",
            "/claims/$claimKey/give-back",
            makeClaimToken,
            """{"reason":"Worker is done"}""",
            "",
        )
        assertThat(giveBack.statusCode()).isEqualTo(200)

        val repeat = call("POST", "/next-claim", makeClaimToken, body, secondKey)
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(extractClaimKey(repeat.body())).isEqualTo(claimKey)

        val open = call("GET", "/claims?open=true&leaf=1", readToken, "", "")
        assertThat(open.statusCode()).isEqualTo(200)
        assertThat(open.body()).doesNotContain("\"sandbox\":\"test-sandbox-next-claim-open\"")
    }

    @Test
    fun `answers 409 request-id-reused when a next-claim key is used for another product`() {
        github.hold(1, labels = listOf("ready-for-agent", "product-next-claim-alpha"))
        github.hold(2, labels = listOf("ready-for-agent", "product-next-claim-beta"))
        weights.append(WeightEntry("next-claim-alpha", 2, "test"))
        weights.append(WeightEntry("next-claim-beta", 1, "test"))
        queueBoard.orderQueue("next-claim-alpha-order", "next-claim-alpha", listOf(1), "test", 0)
        queueBoard.orderQueue("next-claim-beta-order", "next-claim-beta", listOf(2), "test", 0)
        val sandbox = "test-sandbox-next-claim-product"
        val alphaBody = """{"product":"next-claim-alpha","sandbox":"$sandbox"}"""
        val betaBody = """{"product":"next-claim-beta","sandbox":"$sandbox"}"""
        val key = "next-claim-product-key"

        val first = call("POST", "/next-claim", makeClaimToken, alphaBody, key)
        assertThat(first.statusCode()).isEqualTo(201)

        val reused = call("POST", "/next-claim", makeClaimToken, betaBody, key)
        assertThat(reused.statusCode()).isEqualTo(409)
        assertThat(reused.body()).contains("\"code\":\"request-id-reused\"")
    }

    @Test
    fun `stores the leaf-already-claimed refusal and replays it after the holding claim ends with no new claim or ask`() {
        val holder = call(
            "POST",
            "/claims",
            makeClaimToken,
            createBody(leaf = 25, sandbox = "test-sandbox-25", role = "worker"),
            "holder-key-25",
        )
        assertThat(holder.statusCode()).isEqualTo(201)
        val holderClaimKey = extractClaimKey(holder.body())
        val asksAfterHolder = sandboxAsk.asks.size
        val refusedKey = "refused-key-25"
        val refusedBody = createBody(leaf = 25, sandbox = "test-sandbox-25", role = "envoy")

        val refused = call("POST", "/claims", makeClaimToken, refusedBody, refusedKey)
        assertThat(refused.statusCode()).isEqualTo(409)
        assertThat(refused.body()).contains("\"code\":\"leaf-already-claimed\"")
        assertThat(sandboxAsk.asks).hasSize(asksAfterHolder)

        val givenBack = call(
            "POST",
            "/claims/$holderClaimKey/give-back",
            makeClaimToken,
            """{"reason":"Worker is done"}""",
            "",
        )
        assertThat(givenBack.statusCode()).isEqualTo(200)

        val repeat = call("POST", "/claims", makeClaimToken, refusedBody, refusedKey)
        assertThat(repeat.statusCode()).isEqualTo(409)
        assertThat(repeat.body()).isEqualTo(refused.body())
        assertThat(store.list(ClaimFilter(open = true, leaf = 25))).isEmpty()
        assertThat(sandboxAsk.asks).hasSize(asksAfterHolder)
    }

    @Test
    fun `stores the sandbox-held-by-another refusal and replays it after the holder gives the claim back`() {
        val product = "next-claim-other-holder-product"
        github.hold(24, labels = listOf("ready-for-agent", "product-$product"))
        weights.append(WeightEntry(product, 1, "test"))
        queueBoard.orderQueue("next-claim-other-holder-order", product, listOf(24), "test", 0)
        val otherToken = listOf("claims", "next-claim-other-holder").joinToString("-")
        authorizer.grant(otherToken, "other-holder", setOf("make-claim"))
        val body = """{"product":"$product","sandbox":"test-sandbox-other-holder"}"""

        val holder = call("POST", "/next-claim", makeClaimToken, body, "next-claim-other-holder-key-a")
        assertThat(holder.statusCode()).isEqualTo(201)
        val holderClaimKey = extractClaimKey(holder.body())

        val refused = call("POST", "/next-claim", otherToken, body, "next-claim-other-holder-key-b")
        assertThat(refused.statusCode()).isEqualTo(409)
        assertThat(refused.body()).contains("\"code\":\"leaf-already-claimed\"")

        val givenBack = call(
            "POST",
            "/claims/$holderClaimKey/give-back",
            makeClaimToken,
            """{"reason":"Worker is done"}""",
            "",
        )
        assertThat(givenBack.statusCode()).isEqualTo(200)

        val repeat = call("POST", "/next-claim", otherToken, body, "next-claim-other-holder-key-b")
        assertThat(repeat.statusCode()).isEqualTo(409)
        assertThat(repeat.body()).contains("\"code\":\"leaf-already-claimed\"")
        assertThat(store.list(ClaimFilter(open = true, leaf = 24))).isEmpty()
        assertThat(store.byLeaf(24)).hasSize(1)
    }

    @Test
    fun `stores the reason of a give-back with the end of the claim, and the holder as the one who ended it`() {
        val claimKey = makeClaimFor(leaf = 6, key = "give-back-reason-6")

        val giveBack = call("POST", "/claims/$claimKey/give-back", makeClaimToken, """{"reason":"Worker is done"}""", "")

        assertThat(giveBack.statusCode()).isEqualTo(200)
        assertThat(endRow(claimKey, "reason_text")).isEqualTo("Worker is done")
        assertThat(endRow(claimKey, "ended_by")).isEqualTo("caller")
    }

    @Test
    fun `refuses a second make-claim caller with 403, leaves the claim open, and names no holder`() {
        val claimKey = makeClaimFor(leaf = 2, key = "give-back-other-2")
        val otherToken = listOf("claims", "other-caller").joinToString("-")
        authorizer.grant(otherToken, "other-azp/other-sub", setOf("make-claim"))

        val giveBack = call("POST", "/claims/$claimKey/give-back", otherToken, """{"reason":"Worker is done"}""", "")

        assertThat(giveBack.statusCode()).isEqualTo(403)
        assertThat(giveBack.body()).contains("\"code\":\"forbidden\"")
        assertThat(giveBack.body()).doesNotContain("caller").doesNotContain("other-azp")
        assertThat(store.byKey(claimKey)?.endedAt).isNull()
    }

    @Test
    fun `refuses a give-back by a caller who is not permitted after the holder gave the claim back, with 403`() {
        val claimKey = makeClaimFor(leaf = 3, key = "give-back-after-3")
        val holderGiveBack = call("POST", "/claims/$claimKey/give-back", makeClaimToken, """{"reason":"Worker is done"}""", "")
        assertThat(holderGiveBack.statusCode()).isEqualTo(200)
        val otherToken = listOf("claims", "other-caller").joinToString("-")
        authorizer.grant(otherToken, "other-azp/other-sub", setOf("make-claim"))

        val response = call("POST", "/claims/$claimKey/give-back", otherToken, """{"reason":"Worker is done"}""", "")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(endRow(claimKey, "ended_by")).isEqualTo("caller")
    }

    @Test
    fun `lets the envoy of the product give back its claim, and stores the envoy as the one who ended it`() {
        val claimKey = nextClaimFor(product = "envoy-alpha", leaf = 26, key = "envoy-alpha-key")
        val envoyToken = listOf("claims", "envoy", "alpha").joinToString("-")
        authorizer.grant(envoyToken, "envoy-azp/envoy-sub", setOf("order-queue"), ProductClaim.One("envoy-alpha"))

        val giveBack = call("POST", "/claims/$claimKey/give-back", envoyToken, """{"reason":"Worker is done"}""", "")

        assertThat(giveBack.statusCode()).isEqualTo(200)
        assertThat(endRow(claimKey, "ended_by")).isEqualTo("envoy-azp/envoy-sub")
    }

    @Test
    fun `refuses the envoy of another product with 403, and the claim stays open`() {
        val claimKey = nextClaimFor(product = "envoy-beta", leaf = 27, key = "envoy-beta-key")
        val otherEnvoy = listOf("claims", "envoy", "gamma").joinToString("-")
        authorizer.grant(otherEnvoy, "gamma-azp/gamma-sub", setOf("order-queue"), ProductClaim.One("envoy-gamma"))

        val giveBack = call("POST", "/claims/$claimKey/give-back", otherEnvoy, """{"reason":"Worker is done"}""", "")

        assertThat(giveBack.statusCode()).isEqualTo(403)
        assertThat(store.byKey(claimKey)?.endedAt).isNull()
    }

    @Test
    fun `refuses an order-queue token that holds no product claim with 403`() {
        val claimKey = nextClaimFor(product = "envoy-missing", leaf = 28, key = "envoy-missing-key")
        val envoyToken = listOf("claims", "envoy", "missing").joinToString("-")
        authorizer.grant(envoyToken, "envoy-azp/envoy-sub", setOf("order-queue"))

        val giveBack = call("POST", "/claims/$claimKey/give-back", envoyToken, """{"reason":"Worker is done"}""", "")

        assertThat(giveBack.statusCode()).isEqualTo(403)
        assertThat(store.byKey(claimKey)?.endedAt).isNull()
    }

    @Test
    fun `a name in the body of a give-back does not give a second caller the right to give back`() {
        val claimKey = makeClaimFor(leaf = 4, key = "give-back-name-4")
        val otherToken = listOf("claims", "other-caller").joinToString("-")
        authorizer.grant(otherToken, "other-azp/other-sub", setOf("make-claim"))

        val giveBack = call(
            "POST",
            "/claims/$claimKey/give-back",
            otherToken,
            """{"reason":"Worker is done","holder":"caller"}""",
            "",
        )

        assertThat(giveBack.statusCode()).isEqualTo(403)
        assertThat(store.byKey(claimKey)?.endedAt).isNull()
    }

    @Test
    fun `a name in the body of a claim does not change its holder`() {
        val response = call(
            "POST",
            "/claims",
            makeClaimToken,
            """{"leaf":5,"role":"worker","holder":"other-azp/other-sub"}""",
            "name-in-body-5",
        )

        assertThat(response.statusCode()).isEqualTo(201)
        assertThat(store.byKey(extractClaimKey(response.body()))?.holder).isEqualTo("caller")
    }

    private fun makeClaimFor(leaf: Int, key: String): String {
        val response = call(
            "POST",
            "/claims",
            makeClaimToken,
            createBody(leaf = leaf, sandbox = "test-sandbox-$leaf", role = "worker"),
            key,
        )
        assertThat(response.statusCode()).isEqualTo(201)
        return extractClaimKey(response.body())
    }

    private fun nextClaimFor(product: String, leaf: Int, key: String): String {
        github.hold(leaf, labels = listOf("ready-for-agent", "product-$product"))
        weights.append(WeightEntry(product, 1, "test"))
        queueBoard.orderQueue("$key-order", product, listOf(leaf), "test", 0)
        val response = call(
            "POST",
            "/next-claim",
            makeClaimToken,
            """{"product":"$product","sandbox":"test-sandbox-$product"}""",
            key,
        )
        assertThat(response.statusCode()).isEqualTo(201)
        return extractClaimKey(response.body())
    }

    private fun endRow(claimKey: String, column: String): String? =
        testJdbc.queryForObject(
            "SELECT $column FROM claims WHERE kind = 'end' AND claim_key = ?",
            String::class.java,
            claimKey,
        )

    private fun createBody(leaf: Int, sandbox: String, role: String) =
        """{"leaf":$leaf,"role":"$role"}"""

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
