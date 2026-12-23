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
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class)
class ClaimsRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            val settings = ClaimsDatabase.settings()
            registry.add("lanes.database.url") { settings.url }
            registry.add("lanes.database.username") { settings.username }
            registry.add("lanes.database.password") { settings.password }
        }
    }

    @Test
    fun `answers 404 on POST claims while the lanes-claims flag is off`() {
        val token = "claims-off-token"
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
