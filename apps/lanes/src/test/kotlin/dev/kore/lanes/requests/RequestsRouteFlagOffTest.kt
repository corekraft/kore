package dev.kore.lanes.requests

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
class RequestsRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: RequestStore

    @Test
    fun `answers 404 to a create call and to a read call with the right scopes, and writes no row, while the flag is off`() {
        val token = listOf("requests", "off").joinToString("-")
        authorizer.grant(token, "caller", setOf("write-request-state", "read"))
        val create = HttpRequest.newBuilder(URI.create("http://localhost:$port/requests"))
            .header("Authorization", "Bearer $token")
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString("""{"title":"An idea","product":"off-alpha","sourceLink":"https://example.test/off/1"}"""))
            .build()
        val read = HttpRequest.newBuilder(URI.create("http://localhost:$port/requests"))
            .header("Authorization", "Bearer $token")
            .GET()
            .build()
        val client = HttpClient.newHttpClient()

        assertThat(client.send(create, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(404)
        assertThat(client.send(read, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(404)
        assertThat(store.all()).isEmpty()
    }
}
