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
class SlotsRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: SlotStore

    @Autowired
    private lateinit var audits: AuditStore

    @Test
    fun `answers 404 to PUT and GET slots with the right scopes, and writes no slot or audit entry, while the flag is off`() {
        val setToken = listOf("slots", "off", "set").joinToString("-")
        val readToken = listOf("slots", "off", "read").joinToString("-")
        authorizer.grant(setToken, "caller", setOf("set-weight"))
        authorizer.grant(readToken, "caller", setOf("read"))
        val put =
            HttpRequest.newBuilder(URI.create("http://localhost:$port/slots"))
                .header("Authorization", "Bearer $setToken")
                .header("Content-Type", "application/json")
                .header("Idempotency-Key", "off-key")
                .PUT(HttpRequest.BodyPublishers.ofString("""{"total":4,"reason":"off","version":0}"""))
                .build()
        val get =
            HttpRequest.newBuilder(URI.create("http://localhost:$port/slots"))
                .header("Authorization", "Bearer $readToken")
                .GET()
                .build()

        val putResponse = HttpClient.newHttpClient().send(put, HttpResponse.BodyHandlers.ofString())
        val getResponse = HttpClient.newHttpClient().send(get, HttpResponse.BodyHandlers.ofString())

        assertThat(putResponse.statusCode()).isEqualTo(404)
        assertThat(getResponse.statusCode()).isEqualTo(404)
        assertThat(store.entries()).isEmpty()
        assertThat(audits.entries()).isEmpty()
    }
}
