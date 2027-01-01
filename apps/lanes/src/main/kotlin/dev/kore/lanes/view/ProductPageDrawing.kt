package dev.kore.lanes.view

import dev.kore.lanes.requests.Request
import dev.kore.lanes.requests.RequestBook
import dev.kore.lanes.timeline.TimelineLine
import dev.kore.lanes.timeline.TimelineResult
import dev.kore.lanes.timeline.TimelineStore
import org.springframework.web.util.HtmlUtils
import org.springframework.web.util.UriUtils
import java.nio.charset.StandardCharsets

class ProductPageDrawing(
    private val requests: RequestBook,
    private val timeline: TimelineStore,
    private val lines: LineDrawing,
    private val weights: WeightDrawing,
) {
    fun render(product: String): String {
        val weight = weights.render(product)
        val line = lines.linesOf(listOf(product)).getValue(product)
        val articles = requests.list(product, null).joinToString("") { articleOf(it) }
        return "$weight$line<section class=\"requests\">$articles</section>"
    }

    private fun articleOf(request: Request): String {
        val rows = timeline.lines(request.key)
        val keyHtml = HtmlUtils.htmlEscape(request.key)
        val keyFragment = UriUtils.encodeFragment(request.key, StandardCharsets.UTF_8)
        val title = HtmlUtils.htmlEscape(request.title)
        val link = HtmlUtils.htmlEscape(request.sourceLink)
        val body = if (rows.isEmpty()) {
            "<p class=\"empty\">No lines yet.</p>"
        } else {
            "<table class=\"timeline\">${rows.joinToString("") { rowOf(it) }}</table>"
        }
        return "<article id=\"$keyHtml\" class=\"request\"><h2><a href=\"$link\">$title</a></h2>" +
            "<p class=\"key\"><a href=\"#$keyFragment\"><code>$keyHtml</code></a></p>$body</article>"
    }

    private fun rowOf(row: TimelineLine): String {
        val before = HtmlUtils.htmlEscape(row.before ?: "none")
        val after = HtmlUtils.htmlEscape(row.after ?: "none")
        val result = HtmlUtils.htmlEscape(resultText(row.result))
        return "<tr class=\"timeline-line\"><td>${HtmlUtils.htmlEscape(row.at.toString())}</td>" +
            "<td>${HtmlUtils.htmlEscape(row.rule)}</td><td>${HtmlUtils.htmlEscape(row.event)}</td>" +
            "<td>$before to $after</td><td>$result</td></tr>"
    }

    private fun resultText(result: TimelineResult): String = result.name.lowercase().replace('_', '-')
}
