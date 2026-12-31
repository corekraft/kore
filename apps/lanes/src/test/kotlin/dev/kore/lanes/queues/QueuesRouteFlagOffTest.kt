package dev.kore.lanes.queues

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
class QueuesRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: QueueStore

    @Test
    fun `answers 404 to queue calls and writes nothing while the lanes-weights flag is off`() {
        val token = listOf("queues", "off").joinToString("-")
        authorizer.grant(token, "alpha-envoy/lead", setOf("order-queue", "read"))
        val order = HttpRequest.newBuilder(URI.create("http://localhost:$port/queues/alpha"))
            .header("Authorization", "Bearer $token")
            .header("Content-Type", "application/json")
            .header("Idempotency-Key", "queue-off-key")
            .PUT(HttpRequest.BodyPublishers.ofString("""{"leaves":[12,11],"reason":"off","version":0}"""))
            .build()
        val read = HttpRequest.newBuilder(URI.create("http://localhost:$port/queues/alpha"))
            .header("Authorization", "Bearer $token")
            .GET()
            .build()

        val putResponse = HttpClient.newHttpClient().send(order, HttpResponse.BodyHandlers.ofString())
        val getResponse = HttpClient.newHttpClient().send(read, HttpResponse.BodyHandlers.ofString())

        assertThat(putResponse.statusCode()).isEqualTo(404)
        assertThat(getResponse.statusCode()).isEqualTo(404)
        assertThat(store.entries()).isEmpty()
    }
}
