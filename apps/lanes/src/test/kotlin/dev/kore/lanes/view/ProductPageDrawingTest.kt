package dev.kore.lanes.view

import dev.kore.lanes.line.FakeRequestSource
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import dev.kore.lanes.line.Station
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ProductPageDrawingTest {
    private val now = Instant.parse("2026-12-23T09:00:00Z")
    private val requests = FakeRequestSource()
    private val timeline = FakeTimelineSource()
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val drawing = ProductPageDrawing(requests, timeline, LineDrawing(requests, clock))

    @Test
    fun `shows each request of the product with its title as a link to its source, and its key`() {
        requests.hold(
            listOf(
                request("alpha", "a-1", "Grill the spend", "https://example.test/a-1"),
                request("alpha", "a-2", "Ship it", "https://example.test/a-2"),
                request("beta", "b-1", "Other product", "https://example.test/b-1"),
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
    fun `shows the timeline of a request under its key, with one row for each line, when a dot links to it`() {
        requests.hold(listOf(request("alpha", "a-1", "Grill the spend", "https://example.test/a-1")))
        timeline.hold(
            "a-1",
            listOf(
                line(at = "2026-12-23T08:00:00Z", rule = "grill-on-entry", event = "slot-free", before = "received", after = "grilling", result = "fired"),
                line(at = "2026-12-23T08:30:00Z", rule = "digest-daily", event = "daily-digest-time", before = null, after = null, result = "dry-run"),
            ),
        )

        val html = drawing.render("alpha")
        val section = html.substringAfter("id=\"a-1\"")

        assertThat(html).contains("href=\"/lanes/alpha#a-1\"")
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
    fun `shows No lines yet for a request with no line`() {
        requests.hold(listOf(request("alpha", "a-2", "Ship it", "https://example.test/a-2")))

        val html = drawing.render("alpha")

        assertThat(html).contains("No lines yet.")
    }

    @Test
    fun `shows the code and the message of a refused read of the requests, and no request`() {
        val refusing = object : RequestSource {
            override fun read(): RequestRead =
                RequestRead.Refused("source-down", "The request source is down. Retry the page in a minute.")
        }

        val html = ProductPageDrawing(refusing, timeline, LineDrawing(refusing, clock)).render("alpha")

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
