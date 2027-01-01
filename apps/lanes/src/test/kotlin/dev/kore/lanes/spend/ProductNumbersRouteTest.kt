package dev.kore.lanes.spend

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.requests.RequestStore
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
@Import(FakeAuthorizerSeam::class, SpendFlagOnSeam::class)
class ProductNumbersRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var requestStore: RequestStore

    @Autowired
    private lateinit var spendStore: SpendStore

    private val writeToken = listOf("numbers", "write").joinToString("-")
    private val readToken = listOf("numbers", "read").joinToString("-")
    private val spendToken = listOf("numbers", "spend").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(writeToken, "caller", setOf("write-request-state"))
        authorizer.grant(readToken, "caller", setOf("read"))
        authorizer.grant(spendToken, "caller", setOf("record-spend"))
    }

    @Test
    fun `shows the sum and the spend of each request of the product`() {
        createRequest("alpha", "First idea", "https://example.test/alpha/1")
        createRequest("alpha", "Second idea", "https://example.test/alpha/2")
        recordSpend("alpha-1", 100, "entry-alpha-1")
        recordSpend("alpha-2", 250, "entry-alpha-2")

        val response = call("GET", "/products/alpha/numbers", readToken)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).isEqualTo(
            """{"spendCents":350,"currency":"USD","byRequest":[{"key":"alpha-1","title":"First idea","spendCents":100},{"key":"alpha-2","title":"Second idea","spendCents":250}],"currencies":{"USD":350},"ideaToLive":null}""",
        )
    }

    @Test
    fun `gives a product with no request a spend of zero`() {
        val response = call("GET", "/products/numbers-none/numbers", readToken)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).isEqualTo(
            """{"spendCents":0,"currency":null,"byRequest":[],"currencies":{},"ideaToLive":null}""",
        )
    }

    @Test
    fun `gives the same numbers on a repeat call and writes no row`() {
        createRequest("numbers-repeat", "An idea", "https://example.test/numbers/repeat/1")
        recordSpend("numbers-repeat-1", 75, "entry-numbers-repeat")
        val requestsBefore = requestStore.all().size
        val spendBefore = spendStore.all().size

        val first = call("GET", "/products/numbers-repeat/numbers", readToken)
        val second = call("GET", "/products/numbers-repeat/numbers", readToken)

        assertThat(first.statusCode()).isEqualTo(200)
        assertThat(second.statusCode()).isEqualTo(200)
        assertThat(second.body()).isEqualTo(first.body())
        assertThat(first.body()).contains("\"spendCents\":75")
        assertThat(requestStore.all()).hasSize(requestsBefore)
        assertThat(spendStore.all()).hasSize(spendBefore)
    }

    @Test
    fun `gives a null spend and a null currency when the product spends in two currencies`() {
        createRequest("numbers-mixed", "First mixed idea", "https://example.test/numbers/mixed/1")
        createRequest("numbers-mixed", "Second mixed idea", "https://example.test/numbers/mixed/2")
        recordSpend("numbers-mixed-1", 100, "entry-numbers-mixed-1")
        recordSpend("numbers-mixed-2", 40, "entry-numbers-mixed-2", currency = "CAD")

        val response = call("GET", "/products/numbers-mixed/numbers", readToken)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).isEqualTo(
            """{"spendCents":null,"currency":null,"byRequest":[{"key":"numbers-mixed-1","title":"First mixed idea","spendCents":100},{"key":"numbers-mixed-2","title":"Second mixed idea","spendCents":40}],"currencies":{"USD":100,"CAD":40},"ideaToLive":null}""",
        )
    }

    @Test
    fun `answers 401 without a token and 403 without the read scope`() {
        val anonymous = call("GET", "/products/numbers-auth/numbers", null)
        val wrongScope = call("GET", "/products/numbers-auth/numbers", writeToken)

        assertThat(anonymous.statusCode()).isEqualTo(401)
        assertThat(anonymous.body()).contains("\"code\":\"unauthorized\"")
        assertThat(wrongScope.statusCode()).isEqualTo(403)
        assertThat(wrongScope.body()).contains("\"code\":\"forbidden\"")
    }

    private fun createRequest(product: String, title: String, sourceLink: String) {
        val response =
            call(
                "POST",
                "/requests",
                writeToken,
                """{"title":"$title","product":"$product","sourceLink":"$sourceLink"}""",
            )
        assertThat(response.statusCode()).isEqualTo(201)
    }

    private fun recordSpend(request: String, amountCents: Long, entryId: String, currency: String = "USD") {
        val response =
            call(
                "POST",
                "/spend",
                spendToken,
                """{"request":"$request","leaf":11,"kind":"sandbox","amountCents":$amountCents,"currency":"$currency","source":"sandbox run","entryId":"$entryId"}""",
            )
        assertThat(response.statusCode()).isEqualTo(201)
    }

    private fun call(method: String, path: String, token: String?, body: String? = null): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        val publisher =
            if (body == null) {
                HttpRequest.BodyPublishers.noBody()
            } else {
                HttpRequest.BodyPublishers.ofString(body)
            }
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
