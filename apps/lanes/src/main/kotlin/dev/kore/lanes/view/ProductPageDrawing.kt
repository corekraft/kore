package dev.kore.lanes.view

import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import org.springframework.web.util.HtmlUtils

class ProductPageDrawing(
    private val source: RequestSource,
    private val timeline: TimelineSource,
    private val lines: LineDrawing,
) {
    fun render(product: String): String {
        val line = lines.linesOf(listOf(product)).getValue(product)
        return when (val read = source.read()) {
            is RequestRead.Refused -> {
                val refusal = "<p class=\"refused\"><code>${HtmlUtils.htmlEscape(read.code)}</code> " +
                    "${HtmlUtils.htmlEscape(read.message)}</p>"
                "$line$refusal"
            }

            is RequestRead.Done -> {
                val articles = read.requests.filter { it.product == product }.joinToString("") { articleOf(it) }
                "$line<section class=\"requests\">$articles</section>"
            }
        }
    }

    private fun articleOf(request: SourceRequest): String {
        val rows = timeline.linesOf(request.key)
        val body = if (rows.isEmpty()) {
            "<p class=\"empty\">No lines yet.</p>"
        } else {
            "<table class=\"timeline\">${rows.joinToString("") { rowOf(it) }}</table>"
        }
        val key = HtmlUtils.htmlEscape(request.key)
        val title = HtmlUtils.htmlEscape(request.title)
        val link = HtmlUtils.htmlEscape(request.link)
        return "<article id=\"$key\"><h2><a href=\"$link\">$title</a></h2>" +
            "<p class=\"key\"><code>$key</code></p>$body</article>"
    }

    private fun rowOf(row: TimelineLine): String {
        val states = "${HtmlUtils.htmlEscape(row.before ?: "none")} to ${HtmlUtils.htmlEscape(row.after ?: "none")}"
        return "<tr class=\"timeline-line\"><td>${HtmlUtils.htmlEscape(row.at)}</td>" +
            "<td>${HtmlUtils.htmlEscape(row.rule)}</td><td>${HtmlUtils.htmlEscape(row.event)}</td>" +
            "<td>$states</td><td>${HtmlUtils.htmlEscape(row.result)}</td></tr>"
    }
}
