package dev.kore.lanes.stream

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.weights.WeightsFlagOnSeam
import java.net.URI
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@Timeout(value = ROUTE_TEST_LIMIT_SECONDS, unit = TimeUnit.SECONDS, threadMode = Timeout.ThreadMode.SEPARATE_THREAD)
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
    private val tokenWithoutRead = listOf("stream", "no", "read").joinToString("-")

    @BeforeEach
    fun grantTheTokens() {
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
        authorizer.grant(tokenWithoutRead, "caller", setOf("set-weight"))
    }

    @Test
    fun `answers 401 with the code unauthorized when the stream call has no token`() {
        val response = get("/events/stream?product=route-anonymous", token = null, lastEventId = null)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `answers 401 with the code unauthorized when the stream call has a token that Lanes does not know`() {
        val unknownToken = listOf("unknown", "token", "that", "does", "not", "exist").joinToString("-")
        val response = get("/events/stream?product=route-unknown", token = unknownToken, lastEventId = null)

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `answers 401 as JSON to a client that accepts only an event stream`() {
        val response = get("/events/stream?product=route-accept", token = null, lastEventId = null, accept = "text/event-stream")

        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(response.headers().firstValue("Content-Type").orElse("")).contains("application/json")
        assertThat(response.body()).contains("\"code\":\"unauthorized\"")
    }

    @Test
    fun `answers 403 as JSON to a client that accepts only an event stream when the token lacks read`() {
        val response = get("/events/stream?product=route-forbidden", token = tokenWithoutRead, lastEventId = null, accept = "text/event-stream")

        assertThat(response.statusCode()).isEqualTo(403)
        assertThat(response.headers().firstValue("Content-Type").orElse("")).contains("application/json")
        assertThat(response.body()).contains("\"code\":\"forbidden\"")
    }

    @Test
    fun `answers 400 as JSON to a client that accepts only an event stream when the product is missing`() {
        val response = get("/events/stream", token = readToken, lastEventId = null, accept = "text/event-stream")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.headers().firstValue("Content-Type").orElse("")).contains("application/json")
        assertThat(response.body()).contains("\"code\":\"bad-request\"", "product")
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
    fun `streams the events of the product only, each as a server-sent event with its id and its kind`() {
        store.append(NewEvent("slot-free", "route-beta", "2026-12-23T09:00:00Z", mapOf("product" to "route-beta")))
        val alphaFirst = store.append(NewEvent("slot-free", "route-alpha", "2026-12-23T09:00:01Z", mapOf("product" to "route-alpha")))
        val alphaSecond = store.append(NewEvent("wake", "route-alpha", "2026-12-23T09:00:02Z", mapOf("product" to "route-alpha")))

        val lines = streamLines("route-alpha", lastEventId = null, count = 2)

        assertThat(lines).containsSubsequence(
            "id:${alphaFirst?.id}",
            "event:slot-free",
            "id:${alphaSecond?.id}",
            "event:wake",
        )
        assertThat(lines.joinToString("\n")).doesNotContain("route-beta")
    }

    @Test
    fun `sends the data of each event as JSON with its id as text, its kind, product, time and detail`() {
        val slotFree = store.append(NewEvent("slot-free", "route-data", "2026-12-23T09:00:00Z", mapOf("product" to "route-data")))

        val lines = streamLines("route-data", lastEventId = null, count = 1)

        assertThat(lines).contains(
            "data:{\"id\":\"${slotFree?.id}\",\"kind\":\"slot-free\",\"product\":\"route-data\",\"at\":\"2026-12-23T09:00:00Z\",\"detail\":{\"product\":\"route-data\"}}",
        )
    }

    @Test
    fun `does not send a claim-made event, which the queues contract does not name`() {
        store.append(NewEvent("claim-made", "route-kinds", "2026-12-23T09:00:00Z", mapOf("claim" to "k-1")))
        val slotFree = store.append(NewEvent("slot-free", "route-kinds", "2026-12-23T09:00:01Z", mapOf("product" to "route-kinds")))

        val lines = streamLines("route-kinds", lastEventId = null, count = 1)

        assertThat(lines.joinToString("\n")).doesNotContain("claim-made").contains("id:${slotFree?.id}", "event:slot-free")
    }

    @Test
    fun `after a reconnect with Last-Event-ID, delivers only the events after that id`() {
        val first = store.append(NewEvent("slot-free", "route-resume", "2026-12-23T09:00:00Z", mapOf("product" to "route-resume")))
        val later = store.append(NewEvent("wake", "route-resume", "2026-12-23T09:00:01Z", mapOf("product" to "route-resume")))

        val lines = streamLines("route-resume", lastEventId = first?.id.toString(), count = 1)

        assertThat(lines.first()).isEqualTo("id:${later?.id}")
    }

    @Test
    fun `sends a keepalive comment on an idle stream within the configured interval, so the caller sees the stream is alive`() {
        val line = firstLineStartingWith("route-idle", prefix = ":", seconds = 5)

        assertThat(line).contains("keepalive")
    }

    private fun firstLineStartingWith(product: String, prefix: String, seconds: Long): String {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=$product")).GET()
            .header("Authorization", "Bearer $readToken")
            .build()
        return withHttpClient { client ->
            CompletableFuture.supplyAsync {
                val response = client.send(request, HttpResponse.BodyHandlers.ofInputStream())
                response.body().bufferedReader().use { reader ->
                    generateSequence { reader.readLine() }.first { it.startsWith(prefix) }
                }
            }.get(seconds, TimeUnit.SECONDS)
        }
    }

    private fun get(path: String, token: String?, lastEventId: String?, accept: String? = null): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).GET()
        if (token != null) request.header("Authorization", "Bearer $token")
        if (lastEventId != null) request.header("Last-Event-ID", lastEventId)
        if (accept != null) request.header("Accept", accept)
        return withHttpClient { client ->
            boundedRead(REQUEST_LIMIT_MILLIS) { client.send(request.build(), HttpResponse.BodyHandlers.ofString()) }
        }
    }

    private fun streamLines(product: String, lastEventId: String?, count: Int): List<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=$product")).GET()
            .header("Authorization", "Bearer $readToken")
        if (lastEventId != null) request.header("Last-Event-ID", lastEventId)
        return withHttpClient { client ->
            CompletableFuture.supplyAsync {
                val response = client.send(request.build(), HttpResponse.BodyHandlers.ofInputStream())
                response.body().bufferedReader().use { reader ->
                    generateSequence { reader.readLine() }
                        .filter { it.startsWith("id:") || it.startsWith("event:") || it.startsWith("data:") }
                        .take(count * LINES_PER_MESSAGE)
                        .toList()
                }
            }.get(5, TimeUnit.SECONDS)
        }
    }

    private companion object {
        const val LINES_PER_MESSAGE = 3
    }
}
