package dev.kore.lanes.queues

import dev.kore.lanes.claims.FakeGitHubPortSeam
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.UUID
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import
import org.springframework.http.HttpStatus
import org.springframework.test.context.TestPropertySource

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, QueuesFlagOnSeam::class, QueueLeafProductsSeam::class, FakeGitHubPortSeam::class)
@TestPropertySource(
    properties = [
        "lanes.envoy-of.queue-alpha=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-forbidden=forbidden-envoy/lead",
        "lanes.envoy-of.queue-alpha-foreign=foreign-envoy/lead",
        "lanes.envoy-of.queue-alpha-stale=stale-envoy/lead",
        "lanes.envoy-of.queue-alpha-retry=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-auth=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-token=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-path=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-long-key=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-long-reason=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-blank-reason=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-bad-leaf=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-bad-version=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-view=alpha-envoy/lead",
    ],
)
class QueuesRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var flags: QueuesFlagOnSeam

    @Autowired
    private lateinit var store: QueueStore

    @Autowired
    private lateinit var github: FakeGitHubPort

    private val alphaWriteToken = listOf("queues", "alpha", "write").joinToString("-")
    private val betaWriteToken = listOf("queues", "beta", "write").joinToString("-")
    private val foreignWriteToken = listOf("queues", "foreign", "write").joinToString("-")
    private val staleWriteToken = listOf("queues", "stale", "write").joinToString("-")
    private val readToken = listOf("queues", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        flags.weightsOn = true
        flags.claimsOn = true
        github.reset()
        authorizer.clear()
        authorizer.grant(alphaWriteToken, "alpha-envoy/lead", setOf("order-queue"))
        authorizer.grant(betaWriteToken, "beta-envoy/lead", setOf("order-queue"))
        authorizer.grant(foreignWriteToken, "foreign-envoy/lead", setOf("order-queue"))
        authorizer.grant(staleWriteToken, "stale-envoy/lead", setOf("order-queue"))
        authorizer.grant(readToken, "reader", setOf("read"))
    }

    @Test
    fun `the envoy of alpha orders its queue and reads it back in that order`() {
        val order = put("/queues/queue-alpha", alphaWriteToken, """{"leaves":[12,11],"reason":"order alpha","version":0}""")
        val read = get("/queues/queue-alpha", readToken)

        assertThat(order.statusCode()).isEqualTo(200)
        assertThat(order.body()).isEqualTo("""{"product":"queue-alpha","leaves":[12,11],"version":1}""")
        assertThat(read.statusCode()).isEqualTo(200)
        assertThat(read.body())
            .isEqualTo("""{"product":"queue-alpha","leaves":[12,11],"version":1,"missingLabels":[],"roundAgeSeconds":0}""")
    }

    @Test
    fun `shows an ordered queue with a new open leaf last and names its missing labels`() {
        val product = "queue-alpha-view"
        github.hold(13, labels = listOf("product-$product", "rank:now"))

        val order = put("/queues/$product", alphaWriteToken, """{"leaves":[12,11],"reason":"order alpha","version":0}""")
        val read = get("/queues/$product", readToken)

        assertThat(order.statusCode()).isEqualTo(200)
        assertThat(read.statusCode()).isEqualTo(200)
        assertThat(read.body()).isEqualTo(
            """{"product":"$product","leaves":[12,11,13],"version":1,"missingLabels":[{"issue":13,"missing":["shape"]}],"roundAgeSeconds":0}""",
        )
    }

    @Test
    fun `GET uses the leaves and version of the stored queue without reading the order again`() {
        val storedStore = InMemoryQueueStore()
        val storedBoard = QueueBoard(storedStore, LeafProducts { LeafProduct.NoLabel })
        storedBoard.orderQueue("key-first", "alpha-race", listOf(12, 11), "first", 0)
        val orderThatFailsWhenRead = object : QueueOrder {
            override fun orderedLeaves(product: String): List<Int> =
                error("GET must use the leaves of the stored queue, not read the order again")
        }
        val reader = FakeAuthorizer().apply { grant("race-token", "racer", setOf("read")) }
        val controller = QueuesController(
            board = storedBoard,
            queueView = QueueView(orderThatFailsWhenRead, FakeGitHubPort()),
            envoys = EnvoyOf(emptyMap()),
            gate = BearerGate(reader),
            flags = { flagName -> flagName == "lanes-weights" || flagName == "lanes-claims" },
        )

        val response = controller.readQueue(product = "alpha-race", authorization = "Bearer race-token")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(QueueReadResponse("alpha-race", listOf(12, 11), 1, emptyList(), 0L))
    }

    @Test
    fun `answers 400 bad-request for a product that is not a slug and reads nothing from GitHub`() {
        github.hold(41, labels = listOf("product-a b", "shape:impl", "rank:now"))

        val response = get("/queues/a%20b", readToken)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"", "slug")
        assertThat(github.calls).isEmpty()
    }

    @Test
    fun `answers 503 with the refusal code when GitHub refuses the read of an open issue`() {
        val product = "queue-alpha-refusal"
        github.hold(31, labels = listOf("product-$product", "shape:impl", "rank:now"))
        github.refuseIssue("github-unavailable")

        val read = get("/queues/$product", readToken)

        assertThat(read.statusCode()).isEqualTo(503)
        assertThat(read.body()).contains("\"code\":\"github-unavailable\"")
        assertThat(read.body()).doesNotContain("\"leaves\"")
    }

    @Test
    fun `answers 503 not-enabled on GET while lanes-claims is off`() {
        flags.claimsOn = false
        try {
            val read = get("/queues/queue-alpha", readToken)

            assertThat(read.statusCode()).isEqualTo(503)
            assertThat(read.statusCode()).isNotEqualTo(200)
            assertThat(read.body()).contains("\"code\":\"not-enabled\"")
            assertThat(read.body()).contains("lanes-claims").contains("harness flag activate")
        } finally {
            flags.claimsOn = true
        }
    }

    @Test
    fun `refuses a GET with no token with 401 unauthorized`() {
        val refused = get("/queues/queue-alpha", null)

        assertThat(refused.statusCode()).isEqualTo(401)
        assertThat(refused.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `refuses a GET with a token that lacks the read scope with 403 forbidden`() {
        val refused = get("/queues/queue-alpha", alphaWriteToken)

        assertThat(refused.statusCode()).isEqualTo(403)
        assertThat(refused.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `refuses the envoy on PUT with a token that lacks the order-queue scope with 403 and stores nothing`() {
        val envoyWithoutOrderScope = listOf("queues", "alpha", "read-only").joinToString("-")
        authorizer.grant(envoyWithoutOrderScope, "alpha-envoy/lead", setOf("read"))

        val refused = put("/queues/queue-alpha-auth", envoyWithoutOrderScope, """{"leaves":[12,11],"reason":"no order scope","version":0}""")
        val read = get("/queues/queue-alpha-auth", readToken)

        assertThat(refused.statusCode()).isEqualTo(403)
        assertThat(refused.body()).contains("\"code\":\"forbidden\"")
        assertThat(store.entries().filter { it.product == "queue-alpha-auth" }).isEmpty()
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-auth","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
    }

    @Test
    fun `refuses the envoy of beta on the queue of alpha with 403 and writes nothing`() {
        val refused = put("/queues/queue-alpha-forbidden", betaWriteToken, """{"leaves":[12,11],"reason":"wrong envoy","version":0}""")
        val read = get("/queues/queue-alpha-forbidden", readToken)

        assertThat(refused.statusCode()).isEqualTo(403)
        assertThat(refused.body()).contains("\"code\":\"forbidden\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-forbidden","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
    }

    @Test
    fun `refuses a leaf of beta in the queue of alpha with 422 queue-foreign-leaf and stores no order`() {
        val refused = put("/queues/queue-alpha-foreign", foreignWriteToken, """{"leaves":[12,21],"reason":"foreign leaf","version":0}""")
        val read = get("/queues/queue-alpha-foreign", readToken)

        assertThat(refused.statusCode()).isEqualTo(422)
        assertThat(refused.body()).contains("\"code\":\"queue-foreign-leaf\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-foreign","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
    }

    @Test
    fun `refuses a new order with a stale version with 409 version-stale and keeps the stored order`() {
        val first = put("/queues/queue-alpha-stale", staleWriteToken, """{"leaves":[12,11],"reason":"first","version":0}""")
        val stale = put("/queues/queue-alpha-stale", staleWriteToken, """{"leaves":[11,12],"reason":"second","version":0}""")
        val read = get("/queues/queue-alpha-stale", readToken)

        assertThat(first.statusCode()).isEqualTo(200)
        assertThat(stale.statusCode()).isEqualTo(409)
        assertThat(stale.body()).contains("\"code\":\"version-stale\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-stale","leaves":[12,11],"version":1,"missingLabels":[],"roundAgeSeconds":0}""")
    }

    @Test
    fun `answers a repeat of a completed Idempotency-Key with the stored order while lanes-claims is off`() {
        val product = "queue-alpha-retry"
        val body = """{"leaves":[12,11],"reason":"order alpha retry","version":0}"""
        val first = put("/queues/$product", alphaWriteToken, body, key = "retry-key-1")
        assertThat(first.statusCode()).isEqualTo(200)
        val storedRows = store.entries().size

        flags.claimsOn = false
        try {
            val repeat = put("/queues/$product", alphaWriteToken, body, key = "retry-key-1")
            val fresh = put(
                "/queues/$product",
                alphaWriteToken,
                """{"leaves":[11],"reason":"new order while off","version":1}""",
                key = "retry-key-2",
            )
            val readWhileOff = get("/queues/$product", readToken)

            assertThat(repeat.statusCode()).isEqualTo(200)
            assertThat(repeat.body()).isEqualTo("""{"product":"queue-alpha-retry","leaves":[12,11],"version":1}""")
            assertThat(fresh.statusCode()).isEqualTo(503)
            assertThat(fresh.body()).contains("\"code\":\"not-enabled\"")
            assertThat(store.entries()).hasSize(storedRows)
            assertThat(readWhileOff.statusCode()).isEqualTo(503)
            assertThat(readWhileOff.body()).contains("\"code\":\"not-enabled\"")
        } finally {
            flags.claimsOn = true
        }
        val read = get("/queues/$product", readToken)
        assertThat(read.statusCode()).isEqualTo(200)
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-retry","leaves":[12,11],"version":1,"missingLabels":[],"roundAgeSeconds":0}""")
    }

    @Test
    fun `answers 404 to a repeat of a completed Idempotency-Key while lanes-weights is off`() {
        val product = "queue-alpha-retry"
        val body = """{"leaves":[12,11],"reason":"order alpha retry","version":0}"""
        val first = put("/queues/$product", alphaWriteToken, body, key = "retry-key-1")
        assertThat(first.statusCode()).isEqualTo(200)

        flags.weightsOn = false
        try {
            val repeat = put("/queues/$product", alphaWriteToken, body, key = "retry-key-1")

            assertThat(repeat.statusCode()).isEqualTo(404)
        } finally {
            flags.weightsOn = true
        }
    }

    @Test
    fun `refuses a reason with a token-like hash with 400 and stores no order`() {
        val product = "queue-alpha-token"
        val tokenHash = listOf("a1b2c3d4", "e5f6a7b8", "a1b2c3d4", "e5f6a7b8").joinToString("")
        val refused = put("/queues/$product", alphaWriteToken, """{"leaves":[11],"reason":"order with hash $tokenHash","version":0}""")
        val read = get("/queues/$product", readToken)

        assertThat(refused.statusCode()).isEqualTo(400)
        assertThat(refused.body()).contains("\"code\":\"bad-request\"")
        assertThat(refused.body()).contains("token-shape")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-token","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
        assertThat(store.entries().filter { it.product == product }).isEmpty()
    }

    @Test
    fun `refuses a reason with a private path with 400 and stores no order`() {
        val product = "queue-alpha-path"
        val privatePath = listOf("/home/", "user", "/secrets").joinToString("")
        val refused = put("/queues/$product", alphaWriteToken, """{"leaves":[11],"reason":"order at $privatePath","version":0}""")
        val read = get("/queues/$product", readToken)

        assertThat(refused.statusCode()).isEqualTo(400)
        assertThat(refused.body()).contains("\"code\":\"bad-request\"")
        assertThat(refused.body()).contains("private-path")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-path","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
        assertThat(store.entries().filter { it.product == product }).isEmpty()
    }

    @Test
    fun `refuses an Idempotency-Key longer than 64 characters with 400 and stores no order`() {
        val product = "queue-alpha-long-key"
        val longKey = "a".repeat(65)
        val refused = put("/queues/$product", alphaWriteToken, """{"leaves":[11],"reason":"order with long key","version":0}""", key = longKey)
        val read = get("/queues/$product", readToken)

        assertThat(refused.statusCode()).isEqualTo(400)
        assertThat(refused.body()).contains("\"code\":\"bad-request\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-long-key","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
        assertThat(store.entries().filter { it.product == product }).isEmpty()
    }

    @Test
    fun `refuses a reason longer than 200 characters with 400 and stores no order`() {
        val product = "queue-alpha-long-reason"
        val longReason = "a".repeat(201)
        val refused = put("/queues/$product", alphaWriteToken, """{"leaves":[11],"reason":"$longReason","version":0}""")
        val read = get("/queues/$product", readToken)

        assertThat(refused.statusCode()).isEqualTo(400)
        assertThat(refused.body()).contains("\"code\":\"bad-request\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-long-reason","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
        assertThat(store.entries().filter { it.product == product }).isEmpty()
    }

    @Test
    fun `refuses a blank reason with 400 and stores no order`() {
        val product = "queue-alpha-blank-reason"
        val refused = put("/queues/$product", alphaWriteToken, """{"leaves":[11],"reason":"   ","version":0}""")
        val read = get("/queues/$product", readToken)

        assertThat(refused.statusCode()).isEqualTo(400)
        assertThat(refused.body()).contains("\"code\":\"bad-request\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-blank-reason","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
        assertThat(store.entries().filter { it.product == product }).isEmpty()
    }

    @Test
    fun `refuses a leaf of 0 with 400 and stores no order`() {
        val product = "queue-alpha-bad-leaf"
        val refused = put("/queues/$product", alphaWriteToken, """{"leaves":[0],"reason":"order with bad leaf","version":0}""")
        val read = get("/queues/$product", readToken)

        assertThat(refused.statusCode()).isEqualTo(400)
        assertThat(refused.body()).contains("\"code\":\"bad-request\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-bad-leaf","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
        assertThat(store.entries().filter { it.product == product }).isEmpty()
    }

    @Test
    fun `refuses a negative version with 400 and stores no order`() {
        val product = "queue-alpha-bad-version"
        val refused = put("/queues/$product", alphaWriteToken, """{"leaves":[11],"reason":"order with bad version","version":-1}""")
        val read = get("/queues/$product", readToken)

        assertThat(refused.statusCode()).isEqualTo(400)
        assertThat(refused.body()).contains("\"code\":\"bad-request\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-bad-version","leaves":[],"version":0,"missingLabels":[],"roundAgeSeconds":0}""")
        assertThat(store.entries().filter { it.product == product }).isEmpty()
    }

    @Test
    fun `refuses a caller on a product that has no named envoy with 403`() {
        val refused = put("/queues/queue-no-envoy", alphaWriteToken, """{"leaves":[11],"reason":"no envoy","version":0}""")

        assertThat(refused.statusCode()).isEqualTo(403)
        assertThat(refused.body()).contains("\"code\":\"forbidden\"")
    }

    private fun put(
        path: String,
        authorization: String?,
        body: String,
        key: String = UUID.randomUUID().toString(),
    ): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
            .header("Idempotency-Key", key)
            .PUT(HttpRequest.BodyPublishers.ofString(body))
        if (authorization != null) builder.header("Authorization", "Bearer $authorization")
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun get(path: String, authorization: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .GET()
        if (authorization != null) builder.header("Authorization", "Bearer $authorization")
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}
