package dev.kore.lanes.view

import dev.kore.lanes.claims.ClaimsDatabase
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.weights.PostgresWeightStore
import dev.kore.lanes.weights.WeightEntry
import dev.kore.lanes.weights.WeightStore
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock

class WeightStoreProductCatalogTest {
    private val store = mock(WeightStore::class.java)
    private var flagOn = true
    private val flags: FlagSource = { flagName -> flagName == "lanes-weights" && flagOn }
    private val catalog = WeightStoreProductCatalog(store, flags)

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

    @Test
    fun `lists no product while lanes-weights is off`() {
        given(store.currentWeights()).willReturn(mapOf("alpha" to 3L))
        flagOn = false

        assertThat(catalog.products()).isEmpty()
    }

    @Test
    fun `hides the products of a Postgres weight store while lanes-weights is off and lists them again when it is on`() {
        val postgres = PostgresWeightStore(ClaimsDatabase.migratedJdbc())
        var on = true
        val postgresCatalog = WeightStoreProductCatalog(postgres) { flagName -> flagName == "lanes-weights" && on }
        postgres.append(WeightEntry(product = "alpha", weight = 3, reason = "first"))

        assertThat(postgresCatalog.products()).containsExactly("alpha")
        on = false
        assertThat(postgresCatalog.products()).isEmpty()
        on = true
        assertThat(postgresCatalog.products()).containsExactly("alpha")
    }
}
