package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ProductLabelTest {
    @Test
    fun `reads a product label in capitals as its lower-case slug`() {
        assertThat(productSlugOf(listOf("product-Alpha"))).isEqualTo("alpha")
    }

    @Test
    fun `refuses a product label with an underscore`() {
        assertThat(productSlugOf(listOf("product-alpha_beta"))).isNull()
    }

    @Test
    fun `refuses a blank product label`() {
        assertThat(productSlugOf(listOf("product- "))).isNull()
    }
}
