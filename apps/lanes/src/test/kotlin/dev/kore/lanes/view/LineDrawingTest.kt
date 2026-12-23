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

class LineDrawingTest {
    private val now = Instant.parse("2026-12-23T09:00:00Z")
    private val source = FakeRequestSource()
    private val drawing = LineDrawing(source, Clock.fixed(now, ZoneOffset.UTC))

    @Test
    fun `draws two lines with five stations each for a fixture with two products`() {
        source.hold(listOf(request("alpha", "a-1", "first", Station.RECEIVED, minutesAgo = 5)))

        val lines = drawing.linesOf(listOf("alpha", "beta"))

        assertThat(lines.keys).containsExactly("alpha", "beta")
        lines.values.forEach { assertThat(stationsOf(it)).hasSize(5) }
    }

    @Test
    fun `draws a request in grilling as one dot in the second station, with the size and band that dotOf gives`() {
        source.hold(listOf(request("alpha", "a-1", "first", Station.GRILLING, minutesAgo = 5)))

        val stations = stationsOf(drawing.linesOf(listOf("alpha")).getValue("alpha"))

        assertThat(dotsIn(stations[0])).isZero()
        assertThat(dotsIn(stations[1])).isEqualTo(1)
        assertThat(stations[1]).contains("class=\"dot size-small colour-grey ring-dotted\"")
    }

    @Test
    fun `shows the second sign of each dot as text next to it`() {
        source.hold(
            listOf(
                request("alpha", "a-1", "first", Station.GRILLING, minutesAgo = 5),
                request("alpha", "a-2", "second", Station.LIVE, minutesAgo = 9),
            ),
        )

        val html = drawing.linesOf(listOf("alpha")).getValue("alpha")

        assertThat(html).contains("<span class=\"sign\">?</span>")
        assertThat(html.split("<span class=\"sign\">").size - 1).isEqualTo(dotsIn(html))
    }

    @Test
    fun `gives each dot the title of its request as its accessible name`() {
        source.hold(listOf(request("alpha", "a-1", "Grill the spend limit", Station.GRILLING, minutesAgo = 5)))

        val html = drawing.linesOf(listOf("alpha")).getValue("alpha")

        assertThat(html).contains("aria-label=\"Grill the spend limit\"")
        assertThat(html).contains("title=\"Grill the spend limit\"")
        assertThat(html).contains("href=\"/lanes/alpha#a-1\"")
    }

    @Test
    fun `escapes markup and quotes in a dot's title and in its request key, and shows the title as text`() {
        source.hold(listOf(request("alpha", "a\"1", "<b>x</b>", Station.GRILLING, minutesAgo = 5)))

        val html = drawing.linesOf(listOf("alpha")).getValue("alpha")

        assertThat(html)
            .contains("aria-label=\"&lt;b&gt;x&lt;/b&gt;\"")
            .contains("title=\"&lt;b&gt;x&lt;/b&gt;\"")
            .contains("#a%221")
            .doesNotContain("<b>x</b>")
            .doesNotContain("a\"1")
    }

    @Test
    fun `shows the code and the message of a refused read, and draws no dot`() {
        val refusing = object : RequestSource {
            override fun read(): RequestRead =
                RequestRead.Refused("source-down", "The request source is down. Retry the page in a minute.")
        }

        val html = LineDrawing(refusing, Clock.fixed(now, ZoneOffset.UTC)).linesOf(listOf("alpha")).getValue("alpha")

        assertThat(html).contains("source-down").contains("The request source is down. Retry the page in a minute.")
        assertThat(dotsIn(html)).isZero()
    }

    private fun request(
        product: String,
        key: String,
        title: String,
        station: Station,
        minutesAgo: Long,
    ) = SourceRequest(
        product = product,
        key = key,
        title = title,
        link = "https://example.test/$key",
        station = station,
        enteredAt = now.minusSeconds(minutesAgo * 60),
    )

    private fun stationsOf(html: String): List<String> = html.split("<section class=\"station\"").drop(1)

    private fun dotsIn(html: String): Int = html.split("class=\"dot ").size - 1
}
