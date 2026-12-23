package dev.kore.lanes.stream

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.weights.WeightsFlagOnSeam
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, WeightsFlagOnSeam::class)
class EventStreamRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: EventStore

    private val readToken = listOf("stream", "read").joinToString("-")

    @BeforeEach
    fun grantTheReadToken() {
        authorizer.clear()
        authorizer.grant(readToken, setOf("read"))
    }

    @Test
    fun `answers 401 with the code unauthorized when the stream call has no token`() {
        val response = get("/events/stream?product=route-anonymous", token = null, lastEventId = null)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `answers 400 with the code bad-request when Last-Event-ID is not a whole number`() {
        val response = get("/events/stream?product=route-invalid", token = readToken, lastEventId = "abc")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"", "Last-Event-ID")
    }

    @Test
    fun `answers 400 with the code bad-request when the product is missing`() {
        val response = get("/events/stream", token = readToken, lastEventId = null)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"", "product")
    }

    @Test
    fun `answers 400 with the code bad-request when the product is not a slug`() {
        val response = get("/events/stream?product=Not%20A%20Slug", token = readToken, lastEventId = null)

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"", "slug")
    }

    @Test
    fun `streams the events of the product only, each as a server-sent event with its id`() {
        store.append(NewEvent("claim-made", "route-alpha", "2026-12-23T09:00:00Z", mapOf("claim" to "a-1")))
        store.append(NewEvent("claim-made", "route-beta", "2026-12-23T09:00:01Z", mapOf("claim" to "b-1")))
        val alphaSecond = store.append(NewEvent("slot-free", "route-alpha", "2026-12-23T09:00:02Z", mapOf("product" to "route-alpha")))

        val lines = streamDataLines("route-alpha", lastEventId = null, count = 2)

        assertThat(lines).hasSize(2)
        assertThat(lines[1]).contains("\"id\":\"${alphaSecond?.id}\"", "\"product\":\"route-alpha\"")
        assertThat(lines.joinToString("\n")).doesNotContain("route-beta")
    }

    @Test
    fun `after a reconnect with Last-Event-ID, delivers only the events after that id`() {
        val first = store.append(NewEvent("claim-made", "route-resume", "2026-12-23T09:00:00Z", mapOf("claim" to "r-1")))
        val later = store.append(NewEvent("claim-made", "route-resume", "2026-12-23T09:00:01Z", mapOf("claim" to "r-2")))

        val lines = streamDataLines("route-resume", lastEventId = first?.id.toString(), count = 1)

        assertThat(lines.single()).contains("\"id\":\"${later?.id}\"").doesNotContain("\"id\":\"${first?.id}\"")
    }

    private fun get(path: String, token: String?, lastEventId: String?): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).GET()
        if (token != null) request.header("Authorization", "Bearer $token")
        if (lastEventId != null) request.header("Last-Event-ID", lastEventId)
        return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun streamDataLines(product: String, lastEventId: String?, count: Int): List<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=$product")).GET()
            .header("Authorization", "Bearer $readToken")
        if (lastEventId != null) request.header("Last-Event-ID", lastEventId)
        return CompletableFuture.supplyAsync {
            val response = HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofInputStream())
            response.body().bufferedReader().use { reader ->
                generateSequence { reader.readLine() }.filter { it.startsWith("data:") }.take(count).toList()
            }
        }.get(5, TimeUnit.SECONDS)
    }
}
