package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditStore
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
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

    private val setWeightToken = listOf("weights", "set", "weight").joinToString("-")
    private val readToken = listOf("weights", "read").joinToString("-")
    private val orderQueueToken = listOf("weights", "order", "queue").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(setWeightToken, setOf("set-weight"))
        authorizer.grant(readToken, setOf("read"))
        authorizer.grant(orderQueueToken, setOf("order-queue"))
    }

    @Test
    fun `answers 204 to a set-weight call, and the list then shows the product with that weight`() {
        val put = put("/weights/route-alpha", setWeightToken, """{"weight":3,"reason":"owner sets alpha"}""")
        val list = get("/weights", readToken)

        assertThat(put.statusCode()).isEqualTo(204)
        assertThat(list.statusCode()).isEqualTo(200)
        assertThat(list.body()).contains("\"product\":\"route-alpha\",\"weight\":3")
    }

    @Test
    fun `answers 400 with the code weight-invalid for a weight of minus one and for a weight of one and a half`() {
        val minusOne = put("/weights/route-minus", setWeightToken, """{"weight":-1,"reason":"r"}""")
        val oneAndAHalf = put("/weights/route-half", setWeightToken, """{"weight":1.5,"reason":"r"}""")

        assertThat(minusOne.statusCode()).isEqualTo(400)
        assertThat(minusOne.body()).contains("\"code\":\"weight-invalid\"")
        assertThat(oneAndAHalf.statusCode()).isEqualTo(400)
        assertThat(oneAndAHalf.body()).contains("\"code\":\"weight-invalid\"")
    }

    @Test
    fun `answers 403 with the code forbidden when the token lacks the set-weight scope`() {
        val response = put("/weights/route-forbidden", orderQueueToken, """{"weight":3,"reason":"r"}""")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `answers 401 with the code unauthorized when the set-weight call has no token`() {
        val response = put("/weights/route-anonymous", null, """{"weight":3,"reason":"r"}""")

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `writes one audit entry with the value before, the value after and the reason for a change of weight`() {
        put("/weights/audit-alpha", setWeightToken, """{"weight":3,"reason":"audit-change-alpha"}""")

        val entries = audits.entries().filter { it.reason == "audit-change-alpha" }
        assertThat(entries).extracting("caller", "subject", "before", "after")
            .containsExactly(Tuple("set-weight", "weight/audit-alpha", "0", "3"))
    }

    @Test
    fun `writes no second audit entry when the same call is sent twice`() {
        put("/weights/audit-beta", setWeightToken, """{"weight":2,"reason":"audit-repeat-beta"}""")
        put("/weights/audit-beta", setWeightToken, """{"weight":2,"reason":"audit-repeat-beta"}""")

        assertThat(audits.entries().filter { it.reason == "audit-repeat-beta" }).hasSize(1)
    }

    @Test
    fun `answers 400 and writes no audit entry for a reason with a joined token`() {
        val token = listOf("ghp", "abcdefghijklmnopqrstuvwxyz0123").joinToString("_")
        val response = put("/weights/audit-gamma", setWeightToken, """{"weight":3,"reason":"$token"}""")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"reason-refused\"")
        assertThat(audits.entries().none { it.reason.contains(token) }).isTrue()
    }

    private fun put(path: String, authorization: String?, body: String): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
            .PUT(HttpRequest.BodyPublishers.ofString(body))
        if (authorization != null) builder.header("Authorization", "Bearer $authorization")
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
