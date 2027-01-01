package dev.kore.lanes.view

import org.springframework.web.util.HtmlUtils

class WeightDrawing(
    private val weights: ProductWeights,
) {
    fun render(product: String): String =
        when (val read = weights.read()) {
            is WeightsRead.Refused -> {
                "<section class=\"weight\"><p class=\"refused\">" +
                    "<code>${HtmlUtils.htmlEscape(read.code)}</code> " +
                    "${HtmlUtils.htmlEscape(read.message)}</p></section>"
            }

            is WeightsRead.Done -> {
                val weight = read.weights.firstOrNull { it.product == product }
                if (weight == null) {
                    "<section class=\"weight\"><p class=\"empty\">No weight yet.</p></section>"
                } else {
                    "<section class=\"weight\"><p class=\"weight-value\">Weight: ${weight.weight}</p>" +
                        "<p class=\"real-share\">Real share: ${weight.realShare}</p></section>"
                }
            }
        }
}
