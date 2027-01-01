package dev.kore.lanes.requests

import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import dev.kore.lanes.timeline.TimelineLine
import dev.kore.lanes.timeline.TimelineLog
import dev.kore.lanes.timeline.TimelineResult
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, RequestsFlagOnSeam::class)
class RequestsRouteTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: RequestStore

    @Autowired
    private lateinit var timeline: TimelineLog

    private val writeToken = listOf("requests", "write").joinToString("-")
    private val readToken = listOf("requests", "read").joinToString("-")
    private val weightToken = listOf("requests", "weight").joinToString("-")

    @BeforeEach
    fun grantTheTokensOfEachTest() {
        authorizer.clear()
        authorizer.grant(writeToken, "caller", setOf("write-request-state"))
        authorizer.grant(readToken, "caller", setOf("read"))
        authorizer.grant(weightToken, "caller", setOf("set-weight"))
    }

    @Test
    fun `answers 201 to the first call and 200 with the same key to a repeat, and reads the request by its key`() {
        val body = createBody(product = "route-first", sourceLink = "https://example.test/route/first/1")

        val first = call("POST", "/requests", writeToken, body)
        val repeat = call("POST", "/requests", writeToken, body)
        val read = call("GET", "/requests/route-first-1", readToken, null)
        val missing = call("GET", "/requests/route-first-9", readToken, null)

        assertThat(first.statusCode()).isEqualTo(201)
        assertThat(first.body()).contains("\"key\":\"route-first-1\"", "\"state\":\"received\"")
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
        assertThat(read.body()).contains("\"title\":\"An idea\"")
        assertThat(missing.statusCode()).isEqualTo(404)
        assertThat(missing.body()).contains("\"code\":\"request-not-found\"")
    }

    @Test
    fun `answers 400 for an empty title, 403 without the write scope, and 401 without a token, and writes no row for any of them`() {
        val link = "https://example.test/route/refused/1"

        assertThat(call("POST", "/requests", writeToken, createBody(title = "", product = "route-empty", sourceLink = link)).statusCode())
            .isEqualTo(400)
        assertThat(call("POST", "/requests", weightToken, createBody(product = "route-forbidden", sourceLink = link)).statusCode())
            .isEqualTo(403)
        assertThat(call("POST", "/requests", null, createBody(product = "route-anonymous", sourceLink = link)).statusCode())
            .isEqualTo(401)
        for (product in listOf("route-empty", "route-forbidden", "route-anonymous")) {
            assertThat(call("GET", "/requests?product=$product", readToken, null).body())
                .describedAs("the list of $product after its refused call")
                .isEqualTo("[]")
        }
    }

    @Test
    fun `lists the requests of a product, and the state filter narrows the list`() {
        call("POST", "/requests", writeToken, createBody(product = "route-list", sourceLink = "https://example.test/route/list/1"))

        val list = call("GET", "/requests?product=route-list", readToken, null)
        val closed = call("GET", "/requests?product=route-list&state=closed", readToken, null)

        assertThat(list.body()).contains("\"key\":\"route-list-1\"")
        assertThat(closed.body()).isEqualTo("[]")
    }

    @Test
    fun `answers 401 to a read with no token, and 403 to a read with only the write scope`() {
        call("POST", "/requests", writeToken, createBody(product = "route-reads", sourceLink = "https://example.test/route/reads/1"))

        assertThat(call("GET", "/requests?product=route-reads", null, null).statusCode()).isEqualTo(401)
        assertThat(call("GET", "/requests/route-reads-1", null, null).statusCode()).isEqualTo(401)
        assertThat(call("GET", "/requests?product=route-reads", writeToken, null).statusCode()).isEqualTo(403)
        assertThat(call("GET", "/requests/route-reads-1", writeToken, null).statusCode()).isEqualTo(403)
    }

    @Test
    fun `moves a received request to grilling, to specced and to closed, and keeps each earlier row`() {
        val product = "route-moves"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/moves/1"))

        val grilling = call("POST", "/requests/$key/grilling", writeToken, null)
        val specced = call(
            "POST",
            "/requests/$key/specced",
            writeToken,
            """{"briefLink":"https://example.test/brief/1","specIssue":11}""",
        )
        val closed = call(
            "POST",
            "/requests/$key/close",
            writeToken,
            """{"reason":"vetoed","note":"The owner vetoed it."}""",
        )

        assertThat(grilling.statusCode()).isEqualTo(200)
        assertThat(grilling.body()).contains("\"state\":\"grilling\"")
        assertThat(specced.statusCode()).isEqualTo(200)
        assertThat(specced.body()).contains(
            "\"state\":\"specced\"",
            "\"briefLink\":\"https://example.test/brief/1\"",
            "\"specIssue\":11",
        )
        assertThat(closed.statusCode()).isEqualTo(200)
        assertThat(closed.body()).contains(
            "\"state\":\"closed\"",
            "\"endReason\":\"vetoed\"",
            "\"note\":\"The owner vetoed it.\"",
        )
        assertThat(store.all().filter { it.key == key }.map { it.state })
            .containsExactly("received", "grilling", "specced", "closed")
        assertThat(store.all().last { it.key == key }.note).isEqualTo("The owner vetoed it.")
    }

    @Test
    fun `answers 409 state-move-invalid to specced from received`() {
        val product = "route-specced-early"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/early/1"))

        val response = call(
            "POST",
            "/requests/$key/specced",
            writeToken,
            """{"briefLink":"https://example.test/brief/1","specIssue":11}""",
        )

        assertThat(response.statusCode()).isEqualTo(409)
        assertThat(response.body()).contains("\"code\":\"state-move-invalid\"")
        assertThat(store.all().filter { it.key == key }.map { it.state }).containsExactly("received")
    }

    @Test
    fun `answers 400 to spec issue 18446744073709551627 and writes no row`() {
        val product = "route-specced-overflow"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/overflow/1"))
        call("POST", "/requests/$key/grilling", writeToken, null)

        val response = call(
            "POST",
            "/requests/$key/specced",
            writeToken,
            """{"briefLink":"https://example.test/brief/1","specIssue":18446744073709551627}""",
        )

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
        assertThat(store.all().filter { it.key == key }.map { it.state }).containsExactly("received", "grilling")
    }

    @Test
    fun `answers 400 to close with the reason other`() {
        val product = "route-close-other"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/close/1"))

        val response = call(
            "POST",
            "/requests/$key/close",
            writeToken,
            """{"reason":"other","note":"Another reason."}""",
        )

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).contains("\"code\":\"bad-request\"")
        assertThat(store.all().filter { it.key == key }.map { it.state }).containsExactly("received")
    }

    @Test
    fun `answers 200 to a repeat specced call with the same values and writes no row, and 409 to other values`() {
        val product = "route-specced-repeat"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/repeat/1"))
        call("POST", "/requests/$key/grilling", writeToken, null)
        val spec = """{"briefLink":"https://example.test/brief/1","specIssue":11}"""

        val first = call("POST", "/requests/$key/specced", writeToken, spec)
        val repeat = call("POST", "/requests/$key/specced", writeToken, spec)
        val other = call(
            "POST",
            "/requests/$key/specced",
            writeToken,
            """{"briefLink":"https://example.test/brief/2","specIssue":12}""",
        )

        assertThat(first.statusCode()).isEqualTo(200)
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
        assertThat(other.statusCode()).isEqualTo(409)
        assertThat(other.body()).contains("\"code\":\"state-move-invalid\"")
        assertThat(store.all().filter { it.key == key }.map { it.state })
            .containsExactly("received", "grilling", "specced")
    }

    @Test
    fun `answers 200 to a repeat close with the same reason and note and 409 to another reason or note, and writes no row`() {
        val product = "route-close-repeat"
        val key = "$product-1"
        val close = """{"reason":"vetoed","note":"The owner vetoed it."}"""
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/close-repeat/1"))
        val first = call("POST", "/requests/$key/close", writeToken, close)

        val repeat = call("POST", "/requests/$key/close", writeToken, close)
        val otherReason = call("POST", "/requests/$key/close", writeToken, """{"reason":"duplicate","note":"The owner vetoed it."}""")
        val otherNote = call("POST", "/requests/$key/close", writeToken, """{"reason":"vetoed","note":"Another note."}""")

        assertThat(first.statusCode()).isEqualTo(200)
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
        assertThat(otherReason.statusCode()).isEqualTo(409)
        assertThat(otherReason.body()).contains("\"code\":\"state-move-invalid\"")
        assertThat(otherNote.statusCode()).isEqualTo(409)
        assertThat(otherNote.body()).contains("\"code\":\"state-move-invalid\"")
        assertThat(store.all().filter { it.key == key }.map { it.state }).containsExactly("received", "closed")
    }

    @Test
    fun `answers 200 to a repeat grilling call and writes no row`() {
        val product = "route-grilling-repeat"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/grilling-repeat/1"))
        val first = call("POST", "/requests/$key/grilling", writeToken, null)

        val repeat = call("POST", "/requests/$key/grilling", writeToken, null)

        assertThat(first.statusCode()).isEqualTo(200)
        assertThat(repeat.statusCode()).isEqualTo(200)
        assertThat(repeat.body()).isEqualTo(first.body())
        assertThat(store.all().filter { it.key == key }.map { it.state }).containsExactly("received", "grilling")
    }

    @Test
    fun `answers 400 to a close note that holds a token or holds 501 characters, and writes no row`() {
        val product = "route-close-note"
        val key = "$product-1"
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/close-note/1"))

        val withToken = call("POST", "/requests/$key/close", writeToken, """{"reason":"vetoed","note":"use $token"}""")
        val tooLong = call("POST", "/requests/$key/close", writeToken, """{"reason":"vetoed","note":"${"z".repeat(501)}"}""")

        assertThat(withToken.statusCode()).isEqualTo(400)
        assertThat(withToken.body()).contains("\"code\":\"bad-request\"")
        assertThat(tooLong.statusCode()).isEqualTo(400)
        assertThat(tooLong.body()).contains("\"code\":\"bad-request\"")
        assertThat(store.all().filter { it.key == key }.map { it.state }).containsExactly("received")
    }

    @Test
    fun `answers null in note to a close call with no note`() {
        val product = "route-close-no-note"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/close-no-note/1"))

        val closed = call("POST", "/requests/$key/close", writeToken, """{"reason":"duplicate"}""")

        assertThat(closed.statusCode()).isEqualTo(200)
        assertThat(closed.body()).contains("\"note\":null")
        assertThat(store.all().last { it.key == key }.note).isNull()
    }

    @Test
    fun `answers 404 to a move of an unknown key and 401, 403 to each move without the write scope`() {
        val spec = """{"briefLink":"https://example.test/brief/1","specIssue":11}"""
        val close = """{"reason":"vetoed","note":"The owner vetoed it."}"""
        val moves = listOf(
            Triple("/requests/route-missing-1/grilling", writeToken, null),
            Triple("/requests/route-missing-1/specced", writeToken, spec),
            Triple("/requests/route-missing-1/close", writeToken, close),
        )
        for ((path, token, body) in moves) {
            assertThat(call("POST", path, token, body).statusCode()).describedAs("404 for $path").isEqualTo(404)
            assertThat(call("POST", path, null, body).statusCode()).describedAs("401 for $path").isEqualTo(401)
            assertThat(call("POST", path, readToken, body).statusCode()).describedAs("403 for $path").isEqualTo(403)
        }
    }

    @Test
    fun `returns the one line of a request with its six fields and the result in lower case`() {
        val product = "route-timeline-one"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/timeline/one/1"))
        timeline.addLine(key, timelineLine(lineId = "event-1:move-grilling"))

        val response = call("GET", "/requests/$key/timeline", readToken, null)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).isEqualTo(
            """[{"at":"2026-12-23T12:00:00Z","rule":"move-grilling","event":"ci-finished","before":"received","after":"grilling","result":"fired"}]""",
        )
    }

    @Test
    fun `returns the lines of a request in the order that they were added`() {
        val product = "route-timeline-order"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/timeline/order/1"))
        timeline.addLine(key, timelineLine(lineId = "event-1:first", rule = "first-rule"))
        timeline.addLine(
            key,
            timelineLine(
                lineId = "event-2:second",
                at = Instant.parse("2026-12-23T12:01:00Z"),
                rule = "second-rule",
                before = null,
                after = null,
                result = TimelineResult.DRY_RUN,
            ),
        )

        val response = call("GET", "/requests/$key/timeline", readToken, null)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).isEqualTo(
            """[{"at":"2026-12-23T12:00:00Z","rule":"first-rule","event":"ci-finished","before":"received","after":"grilling","result":"fired"},{"at":"2026-12-23T12:01:00Z","rule":"second-rule","event":"ci-finished","before":null,"after":null,"result":"dry-run"}]""",
        )
    }

    @Test
    fun `returns an empty list for a request with no timeline line`() {
        val product = "route-timeline-empty"
        val key = "$product-1"
        call("POST", "/requests", writeToken, createBody(product = product, sourceLink = "https://example.test/route/timeline/empty/1"))

        val response = call("GET", "/requests/$key/timeline", readToken, null)

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.body()).isEqualTo("[]")
    }

    @Test
    fun `returns 404 request-not-found for the timeline of an unknown key, and 401 and 403 without the read scope`() {
        val unknown = call("GET", "/requests/route-missing-1/timeline", readToken, null)
        val missingToken = call("GET", "/requests/route-missing-1/timeline", null, null)
        val wrongScope = call("GET", "/requests/route-missing-1/timeline", writeToken, null)

        assertThat(unknown.statusCode()).isEqualTo(404)
        assertThat(unknown.body()).contains("\"code\":\"request-not-found\"")
        assertThat(missingToken.statusCode()).isEqualTo(401)
        assertThat(wrongScope.statusCode()).isEqualTo(403)
    }

    private fun timelineLine(
        lineId: String,
        at: Instant = Instant.parse("2026-12-23T12:00:00Z"),
        rule: String = "move-grilling",
        event: String = "ci-finished",
        before: String? = "received",
        after: String? = "grilling",
        result: TimelineResult = TimelineResult.FIRED,
    ) =
        TimelineLine(
            lineId = lineId,
            at = at,
            rule = rule,
            event = event,
            before = before,
            after = after,
            result = result,
            text = "the request moved",
        )

    private fun createBody(title: String = "An idea", product: String, sourceLink: String) =
        """{"title":"$title","product":"$product","sourceLink":"$sourceLink"}"""

    private fun call(method: String, path: String, token: String?, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path"))
            .header("Content-Type", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(body)
        return HttpClient.newHttpClient().send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }
}
