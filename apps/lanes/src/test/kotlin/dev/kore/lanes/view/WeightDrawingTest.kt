package dev.kore.lanes.view

import dev.kore.lanes.weights.ProductWeight
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock

class WeightDrawingTest {
    private val weights = mock(ProductWeights::class.java)
    private val drawing = WeightDrawing(weights)

    @Test
    fun `shows the weight, the share and the real share of the product from the weights call`() {
        given(weights.read()).willReturn(
            WeightsRead.Done(
                listOf(
                    ProductWeight(product = "beta", weight = 1, share = 0.25, realShare = 0.25, version = 1),
                    ProductWeight(product = "alpha", weight = 3, share = 0.75, realShare = 1.0 / 3.0, version = 1),
                ),
            ),
        )

        assertThat(drawing.render("alpha")).isEqualTo(
            "<section class=\"weight\"><p class=\"weight-value\">Weight: 3</p>" +
                "<p class=\"share\">Share: 75 %</p>" +
                "<p class=\"real-share\">Real share: 33 %</p></section>",
        )
    }

    @Test
    fun `shows Weights are off when the weights call is off`() {
        given(weights.read()).willReturn(WeightsRead.Off)

        assertThat(drawing.render("alpha"))
            .isEqualTo("<section class=\"weight\"><p class=\"off\">Weights are off</p></section>")
    }

    @Test
    fun `shows No weight yet for a product that the weights call does not list`() {
        given(weights.read()).willReturn(
            WeightsRead.Done(
                listOf(ProductWeight(product = "beta", weight = 3, share = 1.0, realShare = 0.5, version = 1)),
            ),
        )

        assertThat(drawing.render("alpha"))
            .isEqualTo("<section class=\"weight\"><p class=\"empty\">No weight yet.</p></section>")
    }

    @Test
    fun `escapes the code and the message of a refused weights call and shows them`() {
        given(weights.read()).willReturn(
            WeightsRead.Refused(code = "github-<down>", message = "GitHub is <b>down</b>."),
        )

        assertThat(drawing.render("alpha")).isEqualTo(
            "<section class=\"weight\"><p class=\"refused\"><code>github-&lt;down&gt;</code> " +
                "GitHub is &lt;b&gt;down&lt;/b&gt;.</p></section>",
        )
    }
}
