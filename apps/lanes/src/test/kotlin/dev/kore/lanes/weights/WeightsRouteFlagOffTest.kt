package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditStore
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
class WeightsRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: WeightStore

    @Autowired
    private lateinit var audits: AuditStore

    @Test
    fun `answers 404 to a set-weight call with the right scope, and writes no weight or audit entry, while the flag is off`() {
        val token = listOf("weights", "off", "set").joinToString("-")
        authorizer.grant(token, "caller", setOf("set-weight"))
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/weights/off-alpha"))
            .header("Authorization", "Bearer $token")
            .header("Content-Type", "application/json")
            .PUT(HttpRequest.BodyPublishers.ofString("""{"weight":3,"reason":"r"}"""))
            .build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
        assertThat(store.entries()).isEmpty()
        assertThat(audits.entries()).isEmpty()
    }

    @Test
    fun `answers 404 to a list call with the read scope while the flag is off`() {
        val token = listOf("weights", "off", "read").joinToString("-")
        authorizer.grant(token, "caller", setOf("read"))
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/weights"))
            .header("Authorization", "Bearer $token")
            .GET()
            .build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
    }
}
