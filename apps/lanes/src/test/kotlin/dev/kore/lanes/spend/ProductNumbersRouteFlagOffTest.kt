package dev.kore.lanes.spend

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.requests.Request
import dev.kore.lanes.requests.RequestStore
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class)
class ProductNumbersRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var requestStore: RequestStore

    @Autowired
    private lateinit var spendStore: SpendStore

    @Test
    fun `answers 404 to the numbers call and writes nothing while the lanes-requests flag is off`() {
        val token = listOf("numbers", "off").joinToString("-")
        authorizer.grant(token, "caller", setOf("read"))
        requestStore.append(
            Request("off-numbers-1", "An idea", "off-numbers", "https://example.test/off/numbers/1", state = "received"),
        )
        spendStore.append(
            SpendRecord(
                request = "off-numbers-1",
                leaf = 11,
                kind = "sandbox",
                amountCents = 100,
                currency = "USD",
                source = "sandbox run",
                entryId = "entry-off-numbers",
                at = Instant.parse("2026-01-01T00:00:00Z"),
            ),
        )
        val requestsBefore = requestStore.all()
        val spendBefore = spendStore.all()
        val request =
            HttpRequest.newBuilder(URI.create("http://localhost:$port/products/off-numbers/numbers"))
                .header("Authorization", "Bearer $token")
                .GET()
                .build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
        assertThat(response.body()).isEmpty()
        assertThat(requestStore.all()).isEqualTo(requestsBefore)
        assertThat(spendStore.all()).isEqualTo(spendBefore)
    }
}
