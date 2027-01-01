package dev.kore.lanes.view

import dev.kore.lanes.requests.Request
import dev.kore.lanes.requests.RequestBook
import dev.kore.lanes.timeline.TimelineLine
import dev.kore.lanes.timeline.TimelineResult
import dev.kore.lanes.timeline.TimelineStore
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock

class ProductPageDrawingTest {
    private val requests = mock(RequestBook::class.java)
    private val timeline = mock(TimelineStore::class.java)
    private val lines = mock(LineDrawing::class.java)
    private val weights = mock(WeightDrawing::class.java)
    private val drawing = ProductPageDrawing(requests, timeline, lines, weights)

    init {
        given(lines.linesOf(listOf("alpha"))).willReturn(mapOf("alpha" to "<div class=\"line\">LINE</div>"))
        given(weights.render("alpha")).willReturn("<section class=\"weight\">WEIGHT</section>")
    }

    @Test
    fun `shows the weight part of the product with the line and the requests`() {
        given(requests.list("alpha", null)).willReturn(emptyList())

        assertThat(drawing.render("alpha")).isEqualTo(
            "<section class=\"weight\">WEIGHT</section><div class=\"line\">LINE</div>" +
                "<section class=\"requests\"></section>",
        )
    }

    @Test
    fun `draws the page byte-equal to the page before the weight part when the weights call is off`() {
        val offWeights = mock(ProductWeights::class.java)
        given(offWeights.read()).willReturn(WeightsRead.Off)
        val offDrawing = ProductPageDrawing(requests, timeline, lines, WeightDrawing(offWeights))
        given(requests.list("alpha", null)).willReturn(emptyList())

        assertThat(offDrawing.render("alpha")).isEqualTo(
            "<div class=\"line\">LINE</div><section class=\"requests\"></section>",
        )
    }

    @Test
    fun `shows each request of the product with its title as a link to its source, and its key`() {
        given(requests.list("alpha", null)).willReturn(
            listOf(
                request("alpha-1", "Grill the spend", "https://example.test/a-1"),
                request("alpha-2", "Ship it", "https://example.test/a-2"),
            ),
        )

        val html = drawing.render("alpha")

        assertThat(html)
            .contains("<div class=\"line\">LINE</div>")
            .contains("<a href=\"https://example.test/a-1\">Grill the spend</a>")
            .contains("<a href=\"#alpha-1\"><code>alpha-1</code></a>")
            .contains("<a href=\"https://example.test/a-2\">Ship it</a>")
            .contains("<a href=\"#alpha-2\"><code>alpha-2</code></a>")
    }

    @Test
    fun `shows the timeline of a request under its key, with one row for each line, so a dot's link opens it`() {
        given(requests.list("alpha", null)).willReturn(
            listOf(request("alpha-1", "Grill the spend", "https://example.test/a-1")),
        )
        given(timeline.lines("alpha-1")).willReturn(
            listOf(
                line(
                    at = "2026-12-23T08:00:00Z",
                    rule = "grill-on-entry",
                    event = "slot-free",
                    before = "received",
                    after = "grilling",
                    result = TimelineResult.FIRED,
                ),
                line(
                    at = "2026-12-23T08:30:00Z",
                    rule = "digest-daily",
                    event = "daily-digest-time",
                    before = null,
                    after = null,
                    result = TimelineResult.DRY_RUN,
                ),
            ),
        )

        val html = drawing.render("alpha")
        val section = html.substringAfter("id=\"alpha-1\"")

        assertThat(section.split("class=\"timeline-line\"").size - 1).isEqualTo(2)
        assertThat(section)
            .contains("2026-12-23T08:00:00Z")
            .contains("grill-on-entry")
            .contains("slot-free")
            .contains("received to grilling")
            .contains("fired")
            .contains("dry-run")
            .contains("none to none")
    }

    @Test
    fun `escapes markup and quotes in a request and in its timeline, and shows them as text`() {
        given(requests.list("alpha", null)).willReturn(
            listOf(request("a-1<", "<b>Grill \"x\"</b>", "https://example.test/a?x=1&y=\"2\"")),
        )
        given(timeline.lines("a-1<")).willReturn(
            listOf(
                line(
                    at = "2026-12-23T08:00:00Z",
                    rule = "<i>rule</i>",
                    event = "slot\"free",
                    before = "received",
                    after = "grilling",
                    result = TimelineResult.FIRED,
                ),
            ),
        )

        val html = drawing.render("alpha")

        assertThat(html)
            .contains("&lt;b&gt;Grill &quot;x&quot;&lt;/b&gt;")
            .contains("https://example.test/a?x=1&amp;y=&quot;2&quot;")
            .contains("&lt;i&gt;rule&lt;/i&gt;")
            .contains("slot&quot;free")
            .contains("<code>a-1&lt;</code>")
            .doesNotContain("<b>Grill")
            .doesNotContain("<i>rule</i>")
            .doesNotContain("<code>a-1<</code>")
    }

    @Test
    fun `shows No lines yet for a request with no line`() {
        given(requests.list("alpha", null)).willReturn(
            listOf(request("alpha-2", "Ship it", "https://example.test/a-2")),
        )
        given(timeline.lines("alpha-2")).willReturn(emptyList())

        val html = drawing.render("alpha")

        assertThat(html).contains("No lines yet.")
    }

    private fun request(key: String, title: String, link: String) =
        Request(
            key = key,
            title = title,
            product = "alpha",
            sourceLink = link,
            state = "received",
        )

    private fun line(
        at: String,
        rule: String,
        event: String,
        before: String?,
        after: String?,
        result: TimelineResult,
    ) =
        TimelineLine(
            lineId = "event-1:move-grilling",
            at = Instant.parse(at),
            rule = rule,
            event = event,
            before = before,
            after = after,
            result = result,
            text = "the request moved",
        )
}
