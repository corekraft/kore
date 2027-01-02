package dev.kore.lanes.wayfinder

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class)
class WayfinderRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Test
    fun `answers 404 on the wayfinder route even with a token that holds the read scope`() {
        val token = listOf("wayfinder", "read").joinToString("-")
        authorizer.grant(token, "caller", setOf("read"))

        val response = get(authorization = "Bearer $token")

        assertThat(response.statusCode()).isEqualTo(404)
    }

    @Test
    fun `answers 404 on the wayfinder route with no token, so the route looks absent`() {
        val response = get(authorization = null)

        assertThat(response.statusCode()).isEqualTo(404)
    }

    @Test
    fun `answers 404 to a start POST with no token, so the security chain passes it to the route`() {
        val response = send("POST", "/wayfinder/slices/define-kinds/start", authorization = null)

        assertThat(response.statusCode()).isEqualTo(404)
    }

    private fun get(authorization: String?) = send("GET", "/wayfinder", authorization)

    private fun send(method: String, path: String, authorization: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).method(method, HttpRequest.BodyPublishers.noBody())
        if (authorization != null) builder.header("Authorization", authorization)
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}
