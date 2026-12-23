package dev.kore.lanes.claims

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
import org.springframework.context.ApplicationContext
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class)
class ClaimsRouteWithoutDatabaseTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var context: ApplicationContext

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Test
    fun `starts with no claim store, and answers 404 on POST claims`() {
        assertThat(context.getBeansOfType(ClaimStore::class.java)).isEmpty()
        val token = "claims-no-database-token"
        authorizer.grant(token, setOf("make-claim"))

        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/claims"))
            .header("Content-Type", "application/json")
            .header("Authorization", "Bearer $token")
            .header("Idempotency-Key", "key-1")
            .POST(HttpRequest.BodyPublishers.ofString("""{"leaf":11,"sandbox":"sbx-1","role":"worker"}"""))
            .build()

        assertThat(HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(404)
    }
}
