package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditStore
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.UUID
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.groups.Tuple
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, WeightsFlagOnSeam::class)
class WeightsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var audits: AuditStore

    @Autowired
    private lateinit var store: WeightStore

    private val setWeightToken = listOf("weights", "set", "weight").joinToString("-")
    private val readToken = listOf("weights", "read").joinToString("-")
    private val orderQueueToken = listOf("weights", "order", "queue").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(setWeightToken, "caller", setOf("set-weight"))
        authorizer.grant(readToken, "caller", setOf("read"))
        authorizer.grant(orderQueueToken, "caller", setOf("order-queue"))
    }

    @Test
    fun `answers 204 to a set-weight call, and the list then shows the product with that weight`() {
        val put = put("/weights/route-alpha", setWeightToken, """{"weight":3,"reason":"owner sets alpha","version":0}""")
        val list = get("/weights", readToken)

        assertThat(put.statusCode()).isEqualTo(204)
        assertThat(list.statusCode()).isEqualTo(200)
        assertThat(list.body()).contains("\"product\":\"route-alpha\",\"weight\":3")
    }

    @Test
    fun `answers 204 to a second send of the same call with the same key, and the list counts one change`() {
        val key = UUID.randomUUID().toString()
        val body = """{"weight":3,"reason":"owner sets twice","version":0}"""

        val first = put("/weights/route-twice", setWeightToken, body, key)
        val second = put("/weights/route-twice", setWeightToken, body, key)
        val list = get("/weights", readToken)

        assertThat(first.statusCode()).isEqualTo(204)
        assertThat(second.statusCode()).isEqualTo(204)
        assertThat(list.body()).contains("\"product\":\"route-twice\"").contains("\"version\":1")
    }

    @Test
    fun `answers 409 with the code version-stale to a new key with an old version, and keeps the newer weight`() {
        put("/weights/route-late", setWeightToken, """{"weight":3,"reason":"first","version":0}""")
        put("/weights/route-late", setWeightToken, """{"weight":5,"reason":"second","version":1}""")

        val late = put("/weights/route-late", setWeightToken, """{"weight":3,"reason":"first","version":0}""")
        val list = get("/weights", readToken)

        assertThat(late.statusCode()).isEqualTo(409)
        assertThat(late.body()).contains("\"code\":\"version-stale\"")
        assertThat(list.body()).contains("\"product\":\"route-late\"").contains("\"weight\":5").contains("\"version\":2")
    }

    @Test
    fun `answers 400 with the code bad-request for a product that is not a slug and stores no weight`() {
        val response = put("/weights/Alpha", setWeightToken, """{"weight":3,"reason":"owner sets Alpha","version":0}""")
        val list = get("/weights", readToken)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"", "slug")
        assertThat(store.entries().none { it.product == "Alpha" }).isTrue()
        assertThat(audits.entries().none { it.subject == "weight/Alpha" }).isTrue()
        assertThat(list.body()).doesNotContain("\"product\":\"Alpha\"")
    }

    @Test
    fun `answers 204 to a set-weight call for the product lanes`() {
        val response = put("/weights/lanes", setWeightToken, """{"weight":3,"reason":"owner sets lanes","version":0}""")
        val list = get("/weights", readToken)

        assertThat(response.statusCode()).isEqualTo(204)
        assertThat(list.body()).contains("\"product\":\"lanes\",\"weight\":3")
    }

    @Test
    fun `answers 400 with the code bad-request when the Idempotency-Key header is missing`() {
        val response = put("/weights/route-no-key", setWeightToken, """{"weight":3,"reason":"r","version":0}""", null)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
    }

    @Test
    fun `answers 400 with the code weight-invalid for a weight of minus one and for a weight of one and a half`() {
        val minusOne = put("/weights/route-minus", setWeightToken, """{"weight":-1,"reason":"r","version":0}""")
        val oneAndAHalf = put("/weights/route-half", setWeightToken, """{"weight":1.5,"reason":"r","version":0}""")

        assertThat(minusOne.statusCode()).isEqualTo(400)
        assertThat(minusOne.body()).contains("\"code\":\"weight-invalid\"")
        assertThat(oneAndAHalf.statusCode()).isEqualTo(400)
        assertThat(oneAndAHalf.body()).contains("\"code\":\"weight-invalid\"")
    }

    @Test
    fun `answers 403 with the code forbidden when the token lacks the set-weight scope`() {
        val response = put("/weights/route-forbidden", orderQueueToken, """{"weight":3,"reason":"r","version":0}""")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `answers 401 with the code unauthorized when the set-weight call has no token`() {
        val response = put("/weights/route-anonymous", null, """{"weight":3,"reason":"r","version":0}""")

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `writes one audit entry with the value before, the value after and the reason for a change of weight`() {
        put("/weights/audit-alpha", setWeightToken, """{"weight":3,"reason":"audit-change-alpha","version":0}""")

        val entries = audits.entries().filter { it.reason == "audit-change-alpha" }
        assertThat(entries).extracting("caller", "subject", "before", "after")
            .containsExactly(Tuple("caller", "weight/audit-alpha", "0", "3"))
    }

    @Test
    fun `writes no second audit entry when the same call is sent twice with the same key`() {
        val key = UUID.randomUUID().toString()
        val body = """{"weight":2,"reason":"audit-repeat-beta","version":0}"""
        put("/weights/audit-beta", setWeightToken, body, key)
        put("/weights/audit-beta", setWeightToken, body, key)

        assertThat(audits.entries().filter { it.reason == "audit-repeat-beta" }).hasSize(1)
    }

    @Test
    fun `writes no audit entry for a stale call that is refused with 409`() {
        put("/weights/audit-late", setWeightToken, """{"weight":3,"reason":"audit-late-first","version":0}""")
        put("/weights/audit-late", setWeightToken, """{"weight":5,"reason":"audit-late-second","version":1}""")

        val late = put("/weights/audit-late", setWeightToken, """{"weight":7,"reason":"audit-late-stale","version":0}""")

        assertThat(late.statusCode()).isEqualTo(409)
        assertThat(audits.entries().filter { it.subject == "weight/audit-late" }).hasSize(2)
        assertThat(audits.entries().none { it.reason == "audit-late-stale" }).isTrue()
    }

    @Test
    fun `answers 400 and writes no audit entry when the body of a weight change has no reason`() {
        val response = put("/weights/audit-no-reason", setWeightToken, """{"weight":3,"version":0}""")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"", "reason")
        assertThat(audits.entries().filter { it.subject == "weight/audit-no-reason" }).isEmpty()
    }

    @Test
    fun `answers 400 and writes no audit entry for a reason with a joined token`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val response = put("/weights/audit-gamma", setWeightToken, """{"weight":3,"reason":"$token","version":0}""")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"reason-refused\"")
        assertThat(audits.entries().none { it.reason.contains(token) }).isTrue()
    }

    private fun put(
        path: String,
        authorization: String?,
        body: String,
        key: String? = UUID.randomUUID().toString(),
    ): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
            .PUT(HttpRequest.BodyPublishers.ofString(body))
        if (authorization != null) builder.header("Authorization", "Bearer $authorization")
        if (key != null) builder.header("Idempotency-Key", key)
        return send(builder.build())
    }

    private fun get(path: String, authorization: String): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Authorization", "Bearer $authorization")
            .GET()
            .build()
        return send(request)
    }

    private fun send(request: HttpRequest): HttpResponse<String> =
        HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
}
