package dev.kore.lanes.view

import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Station
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import java.time.Instant

class ProductPageDrawingTest {
    private val now = Instant.parse("2026-12-23T09:00:00Z")
    private val source = mock(RequestSource::class.java)
    private val timeline = mock(TimelineSource::class.java)
    private val lines = mock(LineDrawing::class.java)
    private val drawing = ProductPageDrawing(source, timeline, lines)

    init {
        given(lines.linesOf(listOf("alpha"))).willReturn(mapOf("alpha" to "<div class=\"line\">LINE</div>"))
    }

    @Test
    fun `shows each request of the product with its title as a link to its source, and its key`() {
        given(source.read()).willReturn(
            RequestRead.Done(
                listOf(
                    request("alpha", "a-1", "Grill the spend", "https://example.test/a-1"),
                    request("alpha", "a-2", "Ship it", "https://example.test/a-2"),
                    request("beta", "b-1", "Other product", "https://example.test/b-1"),
                ),
            ),
        )

        val html = drawing.render("alpha")

        assertThat(html)
            .contains("<a href=\"https://example.test/a-1\">Grill the spend</a>")
            .contains("<code>a-1</code>")
            .contains("<a href=\"https://example.test/a-2\">Ship it</a>")
            .doesNotContain("Other product")
    }

    @Test
    fun `shows the timeline of a request under its key, with one row for each line, so a dot's link opens it`() {
        given(source.read()).willReturn(
            RequestRead.Done(listOf(request("alpha", "a-1", "Grill the spend", "https://example.test/a-1"))),
        )
        given(timeline.linesOf("a-1")).willReturn(
            listOf(
                line(at = "2026-12-23T08:00:00Z", rule = "grill-on-entry", event = "slot-free", before = "received", after = "grilling", result = "fired"),
                line(at = "2026-12-23T08:30:00Z", rule = "digest-daily", event = "daily-digest-time", before = null, after = null, result = "dry-run"),
            ),
        )

        val html = drawing.render("alpha")
        val section = html.substringAfter("id=\"a-1\"")

        assertThat(section.substringBefore("</article>").split("class=\"timeline-line\"").size - 1).isEqualTo(2)
        assertThat(section)
            .contains("2026-12-23T08:00:00Z")
            .contains("grill-on-entry")
            .contains("slot-free")
            .contains("received to grilling")
            .contains("fired")
            .contains("dry-run")
    }

    @Test
    fun `escapes markup and quotes in a request's key, title and link, and in its timeline, and shows them as text`() {
        given(source.read()).willReturn(
            RequestRead.Done(
                listOf(request("alpha", "a-1<", "<b>Grill \"x\"</b>", "https://example.test/a?x=1&y=\"2\"")),
            ),
        )
        given(timeline.linesOf("a-1<")).willReturn(
            listOf(
                line(at = "2026-12-23<", rule = "<i>rule</i>", event = "slot\"free", before = "received", after = "grilling", result = "fired"),
            ),
        )

        val html = drawing.render("alpha")

        assertThat(html)
            .contains("&lt;b&gt;Grill &quot;x&quot;&lt;/b&gt;")
            .contains("https://example.test/a?x=1&amp;y=&quot;2&quot;")
            .contains("&lt;i&gt;rule&lt;/i&gt;")
            .contains("slot&quot;free")
            .contains("2026-12-23&lt;")
            .contains("<code>a-1&lt;</code>")
            .doesNotContain("<b>Grill")
            .doesNotContain("<i>rule</i>")
            .doesNotContain("<code>a-1<</code>")
    }

    @Test
    fun `shows No lines yet for a request with no line`() {
        given(source.read()).willReturn(
            RequestRead.Done(listOf(request("alpha", "a-2", "Ship it", "https://example.test/a-2"))),
        )

        val html = drawing.render("alpha")

        assertThat(html).contains("No lines yet.")
    }

    @Test
    fun `shows the code and the message of a refused read of the requests, and no request`() {
        given(source.read()).willReturn(
            RequestRead.Refused("source-down", "The request source is down. Retry the page in a minute."),
        )

        val html = drawing.render("alpha")

        assertThat(html)
            .contains("source-down")
            .contains("The request source is down. Retry the page in a minute.")
            .doesNotContain("<article")
    }

    private fun request(product: String, key: String, title: String, link: String) =
        SourceRequest(
            product = product,
            key = key,
            title = title,
            link = link,
            station = Station.GRILLING,
            enteredAt = now.minusSeconds(300),
        )

    private fun line(
        at: String,
        rule: String,
        event: String,
        before: String?,
        after: String?,
        result: String,
    ) = TimelineLine(at = at, rule = rule, event = event, before = before, after = after, result = result)
}
