package dev.kore.lanes.stream

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class)
class EventStreamRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: EventStore

    private val readToken = listOf("stream", "flag", "off").joinToString("-")

    @BeforeEach
    fun grantTheReadToken() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
    }

    @Test
    fun `answers 404 to a stream call while the flag lanes-weights is off, even with a valid token`() {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=flag-off"))
            .header("Authorization", "Bearer $readToken")
            .GET()
            .build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
    }

    @Test
    fun `stores no event while the flag lanes-weights is off`() {
        val stored = store.append(NewEvent("claim-made", "flag-off", "2026-12-23T09:00:00Z", mapOf("claim" to "f-1")))

        assertThat(stored).isNull()
    }
}
