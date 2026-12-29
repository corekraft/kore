package dev.kore.lanes.requests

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
@Import(FakeAuthorizerSeam::class, RequestsFlagOnSeam::class)
class RequestsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    private val writeToken = listOf("requests", "write").joinToString("-")
    private val readToken = listOf("requests", "read").joinToString("-")
    private val weightToken = listOf("requests", "weight").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(writeToken, "caller", setOf("write-request-state"))
        authorizer.grant(readToken, "caller", setOf("read"))
        authorizer.grant(weightToken, "caller", setOf("set-weight"))
    }

    @Test
    fun `answers 201 to the first call and 200 with the same key to a repeat, and reads the request by its key`() {
        val body = createBody(product = "route-first", sourceLink = "https://example.test/route/first/1")

        val first = call("POST", "/requests", writeToken, body)
        val repeat = call("POST", "/requests", writeToken, body)
        val read = call("GET", "/requests/route-first-1", readToken, null)
        val missing = call("GET", "/requests/route-first-9", readToken, null)

        assertThat(first.statusCode()).isEqualTo(201)
        assertThat(first.body()).contains("\"key\":\"route-first-1\"", "\"state\":\"received\"")
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
        assertThat(read.body()).contains("\"title\":\"An idea\"")
        assertThat(missing.statusCode()).isEqualTo(404)
        assertThat(missing.body()).contains("\"code\":\"request-not-found\"")
    }

    @Test
    fun `answers 400 for an empty title, 403 without the write scope, and 401 without a token, and writes no row for any of them`() {
        val link = "https://example.test/route/refused/1"

        assertThat(call("POST", "/requests", writeToken, createBody(title = "", product = "route-empty", sourceLink = link)).statusCode())
            .isEqualTo(400)
        assertThat(call("POST", "/requests", weightToken, createBody(product = "route-forbidden", sourceLink = link)).statusCode())
            .isEqualTo(403)
        assertThat(call("POST", "/requests", null, createBody(product = "route-anonymous", sourceLink = link)).statusCode())
            .isEqualTo(401)
        for (product in listOf("route-empty", "route-forbidden", "route-anonymous")) {
            assertThat(call("GET", "/requests?product=$product", readToken, null).body())
                .describedAs("the list of $product after its refused call")
                .isEqualTo("[]")
        }
    }

    @Test
    fun `lists the requests of a product, and the state filter narrows the list`() {
        call("POST", "/requests", writeToken, createBody(product = "route-list", sourceLink = "https://example.test/route/list/1"))

        val list = call("GET", "/requests?product=route-list", readToken, null)
        val closed = call("GET", "/requests?product=route-list&state=closed", readToken, null)

        assertThat(list.body()).contains("\"key\":\"route-list-1\"")
        assertThat(closed.body()).isEqualTo("[]")
    }

    @Test
    fun `answers 401 to a read with no token, and 403 to a read with only the write scope`() {
        call("POST", "/requests", writeToken, createBody(product = "route-reads", sourceLink = "https://example.test/route/reads/1"))

        assertThat(call("GET", "/requests?product=route-reads", null, null).statusCode()).isEqualTo(401)
        assertThat(call("GET", "/requests/route-reads-1", null, null).statusCode()).isEqualTo(401)
        assertThat(call("GET", "/requests?product=route-reads", writeToken, null).statusCode()).isEqualTo(403)
        assertThat(call("GET", "/requests/route-reads-1", writeToken, null).statusCode()).isEqualTo(403)
    }

    private fun createBody(title: String = "An idea", product: String, sourceLink: String) =
        """{"title":"$title","product":"$product","sourceLink":"$sourceLink"}"""

    private fun call(method: String, path: String, token: String?, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
