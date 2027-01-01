package dev.kore.lanes.probe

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
class ProbeRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Test
    fun `answers 404 on the probe route even with a token that holds the read scope`() {
        val token = listOf("probe", "read").joinToString("-")
        authorizer.grant(token, "caller", setOf("read"))

        val response = get(authorization = "Bearer $token")

        assertThat(response.statusCode()).isEqualTo(404)
    }

    @Test
    fun `answers 404 on the probe route with no token, so the route looks absent`() {
        val response = get(authorization = null)

        assertThat(response.statusCode()).isEqualTo(404)
    }

    private fun get(authorization: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port/probe/read")).GET()
        if (authorization != null) builder.header("Authorization", authorization)
        return HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
}
