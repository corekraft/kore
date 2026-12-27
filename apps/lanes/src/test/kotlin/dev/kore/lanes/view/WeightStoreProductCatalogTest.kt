package dev.kore.lanes.view

import dev.kore.lanes.weights.WeightStore
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock

class WeightStoreProductCatalogTest {
    private val store = mock(WeightStore::class.java)
    private val catalog = WeightStoreProductCatalog(store)

    @Test
    fun `lists the products of the current weights in name order, and keeps a product whose weight is zero`() {
        given(store.currentWeights()).willReturn(mapOf("beta" to 0L, "alpha" to 3L))

        assertThat(catalog.products()).containsExactly("alpha", "beta")
    }

    @Test
    fun `lists no product while no weight is set`() {
        given(store.currentWeights()).willReturn(emptyMap())

        assertThat(catalog.products()).isEmpty()
    }
}
