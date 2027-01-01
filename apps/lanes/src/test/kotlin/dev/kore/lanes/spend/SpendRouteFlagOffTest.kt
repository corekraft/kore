package dev.kore.lanes.spend

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.requests.RequestsFlagOnSeam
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
@Import(FakeAuthorizerSeam::class, RequestsFlagOnSeam::class)
class SpendRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: SpendStore

    @Test
    fun `answers 404 to a spend call and writes no row while lanes-requests is on and lanes-spend is off`() {
        val token = listOf("spend", "off").joinToString("-")
        authorizer.grant(token, "caller", setOf("record-spend"))
        val request =
            HttpRequest.newBuilder(URI.create("http://localhost:$port/spend"))
                .header("Authorization", "Bearer $token")
                .header("Content-Type", "application/json")
                .POST(
                    HttpRequest.BodyPublishers.ofString(
                        """{"request":"off-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run","entryId":"entry-off"}""",
                    ),
                )
                .build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
        assertThat(response.body()).isEmpty()
        assertThat(store.all()).isEmpty()
    }
}
