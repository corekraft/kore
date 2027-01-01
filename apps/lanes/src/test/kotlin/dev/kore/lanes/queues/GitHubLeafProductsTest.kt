package dev.kore.lanes.queues

import dev.kore.lanes.github.FakeGitHubPort
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubLeafProductsTest {
    @Test
    fun `reads product-Alpha as alpha and product-under_score as NoLabel`() {
        val port = FakeGitHubPort().apply {
            hold(11, labels = listOf("product-Alpha"))
            hold(12, labels = listOf("product-under_score"))
        }
        val products = GitHubLeafProducts(port)

        assertThat(products.productOf(11)).isEqualTo(LeafProduct.Labelled("alpha"))
        assertThat(products.productOf(12)).isEqualTo(LeafProduct.NoLabel)
    }
}
