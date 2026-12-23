package dev.kore.lanes.view

import dev.kore.lanes.line.LineRequest
import dev.kore.lanes.line.LineStation
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.dotOf
import dev.kore.lanes.line.lineOf
import org.springframework.web.util.HtmlUtils
import org.springframework.web.util.UriUtils
import java.nio.charset.StandardCharsets
import java.time.Clock

class LineDrawing(
    private val source: RequestSource,
    private val clock: Clock,
) {
    fun linesOf(products: List<String>): Map<String, String> =
        when (val read = source.read()) {
            is RequestRead.Refused -> {
                val message = "<p class=\"refused\"><code>${HtmlUtils.htmlEscape(read.code)}</code> " +
                    "${HtmlUtils.htmlEscape(read.message)}</p>"
                products.associateWith { message }
            }

            is RequestRead.Done -> {
                val now = clock.instant()
                products.associateWith { product -> drawLine(product, lineOf(product, read.requests, now)) }
            }
        }

    private fun drawLine(product: String, stations: List<LineStation>): String {
        val maxSpend = stations.flatMap { it.requests }.mapNotNull { it.spendCents }.maxOrNull() ?: 0L
        val sections = stations.joinToString("") { station ->
            val dots = station.requests.joinToString("") { dotCell(product, it, maxSpend) }
            "<section class=\"station\" data-station=\"${station.station.name}\">" +
                "<h2>${station.station.name.lowercase()}</h2><div class=\"dots\">$dots</div></section>"
        }
        return "<div class=\"line\" data-product=\"${HtmlUtils.htmlEscape(product)}\">$sections</div>"
    }

    private fun dotCell(product: String, line: LineRequest, maxSpend: Long): String {
        val dot = dotOf(line.spendCents, line.ageMinutes?.toInt(), line.normalAgeMinutes?.toInt(), maxSpend)
        val href = "/lanes/${UriUtils.encodePathSegment(product, StandardCharsets.UTF_8)}" +
            "#${UriUtils.encodeFragment(line.request.key, StandardCharsets.UTF_8)}"
        val title = HtmlUtils.htmlEscape(line.request.title)
        val classes = "dot size-${dot.size.name.lowercase()} colour-${dot.colour.name.lowercase()} " +
            "ring-${dot.ring.name.lowercase()}"
        return "<span class=\"dot-cell\"><a class=\"$classes\" href=\"$href\" aria-label=\"$title\" title=\"$title\"></a>" +
            "<span class=\"sign\">${HtmlUtils.htmlEscape(dot.sign)}</span></span>"
    }
}
