package dev.kore.lanes.queues

import dev.kore.lanes.probe.FakeAuthorizerSeam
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
import org.springframework.test.context.TestPropertySource

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, QueuesFlagOnSeam::class, QueueLeafProductsSeam::class)
@TestPropertySource(
    properties = [
        "lanes.envoy-of.queue-alpha=alpha-envoy/lead",
        "lanes.envoy-of.queue-alpha-forbidden=forbidden-envoy/lead",
        "lanes.envoy-of.queue-alpha-foreign=foreign-envoy/lead",
        "lanes.envoy-of.queue-alpha-stale=stale-envoy/lead",
    ],
)
class QueuesRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val alphaWriteToken = listOf("queues", "alpha", "write").joinToString("-")
    private val betaWriteToken = listOf("queues", "beta", "write").joinToString("-")
    private val foreignWriteToken = listOf("queues", "foreign", "write").joinToString("-")
    private val staleWriteToken = listOf("queues", "stale", "write").joinToString("-")
    private val readToken = listOf("queues", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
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
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha","leaves":[12,11],"version":1}""")
    }

    @Test
    fun `refuses the envoy of beta on the queue of alpha with 403 and writes nothing`() {
        val refused = put("/queues/queue-alpha-forbidden", betaWriteToken, """{"leaves":[12,11],"reason":"wrong envoy","version":0}""")
        val read = get("/queues/queue-alpha-forbidden", readToken)

        assertThat(refused.statusCode()).isEqualTo(403)
        assertThat(refused.body()).contains("\"code\":\"forbidden\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-forbidden","leaves":[],"version":0}""")
    }

    @Test
    fun `refuses a leaf of beta in the queue of alpha with 422 queue-foreign-leaf and stores no order`() {
        val refused = put("/queues/queue-alpha-foreign", foreignWriteToken, """{"leaves":[12,21],"reason":"foreign leaf","version":0}""")
        val read = get("/queues/queue-alpha-foreign", readToken)

        assertThat(refused.statusCode()).isEqualTo(422)
        assertThat(refused.body()).contains("\"code\":\"queue-foreign-leaf\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-foreign","leaves":[],"version":0}""")
    }

    @Test
    fun `refuses a new order with a stale version with 409 version-stale and keeps the stored order`() {
        val first = put("/queues/queue-alpha-stale", staleWriteToken, """{"leaves":[12,11],"reason":"first","version":0}""")
        val stale = put("/queues/queue-alpha-stale", staleWriteToken, """{"leaves":[11,12],"reason":"second","version":0}""")
        val read = get("/queues/queue-alpha-stale", readToken)

        assertThat(first.statusCode()).isEqualTo(200)
        assertThat(stale.statusCode()).isEqualTo(409)
        assertThat(stale.body()).contains("\"code\":\"version-stale\"")
        assertThat(read.body()).isEqualTo("""{"product":"queue-alpha-stale","leaves":[12,11],"version":1}""")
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

    private fun get(path: String, authorization: String): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Authorization", "Bearer $authorization")
            .GET()
            .build()
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
    }
}
