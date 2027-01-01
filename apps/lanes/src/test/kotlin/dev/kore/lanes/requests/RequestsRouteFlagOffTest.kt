package dev.kore.lanes.requests

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.timeline.TimelineStore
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
import org.springframework.test.annotation.DirtiesContext

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class RequestsRouteFlagOffTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: RequestStore

    @Autowired
    private lateinit var timelineStore: TimelineStore

    @Test
    fun `answers 404 to a create call and to a read call with the right scopes, and writes no row, while the flag is off`() {
        val token = listOf("requests", "off").joinToString("-")
        authorizer.grant(token, "caller", setOf("write-request-state", "read"))
        val create = HttpRequest.newBuilder(URI.create("http://localhost:$port/requests"))
            .header("Authorization", "Bearer $token")
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString("""{"title":"An idea","product":"off-alpha","sourceLink":"https://example.test/off/1"}"""))
            .build()
        val read = HttpRequest.newBuilder(URI.create("http://localhost:$port/requests"))
            .header("Authorization", "Bearer $token")
            .GET()
            .build()
        val client = HttpClient.newHttpClient()

        assertThat(client.send(create, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(404)
        assertThat(client.send(read, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(404)
        assertThat(store.all()).isEmpty()
    }

    @Test
    fun `answers 404 to each state move call and writes no row, while the flag is off`() {
        val token = listOf("requests", "moves-off").joinToString("-")
        authorizer.grant(token, "caller", setOf("write-request-state", "read"))
        store.append(Request("off-moves-1", "An idea", "off-moves", "https://example.test/off/moves/1", state = "received"))
        val client = HttpClient.newHttpClient()

        val grilling = post(client, "/requests/off-moves-1/grilling", token, null)
        val specced = post(
            client,
            "/requests/off-moves-1/specced",
            token,
            """{"briefLink":"https://example.test/brief/1","specIssue":11}""",
        )
        val close = post(client, "/requests/off-moves-1/close", token, """{"reason":"vetoed","note":"The owner vetoed it."}""")

        assertThat(grilling.statusCode()).isEqualTo(404)
        assertThat(specced.statusCode()).isEqualTo(404)
        assertThat(close.statusCode()).isEqualTo(404)
        assertThat(store.all().map { it.state }).containsExactly("received")
    }

    @Test
    fun `answers 404 to a timeline read and writes no line, while the flag is off`() {
        val token = listOf("requests", "timeline-off").joinToString("-")
        authorizer.grant(token, "caller", setOf("read"))
        store.append(Request("off-timeline-1", "An idea", "off-timeline", "https://example.test/off/timeline/1", state = "received"))
        val request = HttpRequest.newBuilder(URI.create("http://localhost:$port/requests/off-timeline-1/timeline"))
            .header("Authorization", "Bearer $token")
            .GET()
            .build()

        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())

        assertThat(response.statusCode()).isEqualTo(404)
        assertThat(timelineStore.lines("off-timeline-1")).isEmpty()
        assertThat(store.all().map { it.key }).containsExactly("off-timeline-1")
    }

    private fun post(client: HttpClient, path: String, token: String, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Authorization", "Bearer $token")
            .header("Content-Type", "application/json")
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return client.send(builder.POST(publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
