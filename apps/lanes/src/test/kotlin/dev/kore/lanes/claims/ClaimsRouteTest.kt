package dev.kore.lanes.claims

import dev.kore.lanes.probe.ClaimsFlagOnSeam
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
import org.springframework.session.SessionRepository
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, ClaimsFlagOnSeam::class)
class ClaimsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var context: ApplicationContext

    private val token = "claims-route-token"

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
    fun `answers 201 for the first call with a key, and 200 with the same claim for a repeat of that key`() {
        authorizer.grant(token, setOf("make-claim"))

        val first = send("key-1")
        val repeat = send("key-1")

        assertThat(first.statusCode()).isEqualTo(201)
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
    }

    @Test
    fun `starts with a database and no session store`() {
        assertThat(context.getBeansOfType(SessionRepository::class.java)).isEmpty()
    }

    private fun send(key: String): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/claims"))
            .header("Content-Type", "application/json")
            .header("Authorization", "Bearer $token")
            .header("Idempotency-Key", key)
            .POST(HttpRequest.BodyPublishers.ofString("""{"leaf":11,"sandbox":"sbx-1","role":"worker"}"""))
            .build()
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
    }
}
