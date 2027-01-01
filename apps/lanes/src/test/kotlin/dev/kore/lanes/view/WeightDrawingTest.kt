package dev.kore.lanes.view

import dev.kore.lanes.github.missingLeafNextStep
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
    fun `renders nothing when the weights call is off, so the page has no weight section`() {
        given(weights.read()).willReturn(WeightsRead.Off)

        assertThat(drawing.render("alpha")).isEmpty()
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
    fun `escapes the code, the message and the next step of a refused weights call and shows them`() {
        given(weights.read()).willReturn(
            WeightsRead.Refused(
                code = "github-<down>",
                message = "GitHub is <b>down</b>.",
                next = "Run <fix> & retry.",
            ),
        )

        assertThat(drawing.render("alpha")).isEqualTo(
            "<section class=\"weight\"><p class=\"refused\"><code>github-&lt;down&gt;</code> " +
                "GitHub is &lt;b&gt;down&lt;/b&gt;. Run &lt;fix&gt; &amp; retry.</p></section>",
        )
    }

    @Test
    fun `shows the next step of a refused weights call whose next step names the leaf with no issue`() {
        given(weights.read()).willReturn(
            WeightsRead.Refused(
                code = "issue-not-found",
                message = "Lanes could not read the leaf.",
                next = missingLeafNextStep(7),
            ),
        )

        assertThat(drawing.render("alpha")).isEqualTo(
            "<section class=\"weight\"><p class=\"refused\"><code>issue-not-found</code> " +
                "Lanes could not read the leaf. Leaf 7 has no issue on GitHub. " +
                "End its claim, or have the envoy remove it from the queue, then call this route again.</p></section>",
        )
    }

    @Test
    fun `shows the next step of a refused weights call whose next step names another fix`() {
        given(weights.read()).willReturn(
            WeightsRead.Refused(
                code = "no-durable-store",
                message = "This Lanes install has no claim database.",
                next = "Set the setting spring.datasource.url to the claim database, restart the service, " +
                    "then call this route again.",
            ),
        )

        assertThat(drawing.render("alpha")).isEqualTo(
            "<section class=\"weight\"><p class=\"refused\"><code>no-durable-store</code> " +
                "This Lanes install has no claim database. Set the setting spring.datasource.url to the claim " +
                "database, restart the service, then call this route again.</p></section>",
        )
    }
}
