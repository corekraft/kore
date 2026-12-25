package dev.kore.lanes.weights

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class InMemoryWeightStoreTest {
    private val store = InMemoryWeightStore()

    @Test
    fun `keeps an earlier weight after a later one is appended`() {
        store.append(WeightEntry("alpha", 3, "first"))
        store.append(WeightEntry("alpha", 5, "second"))

        assertThat(store.entries()).containsExactly(
            WeightEntry("alpha", 3, "first"),
            WeightEntry("alpha", 5, "second"),
        )
    }

    @Test
    fun `reports the latest weight of each product as its current weight`() {
        store.append(WeightEntry("alpha", 3, "first"))
        store.append(WeightEntry("beta", 1, "second"))
        store.append(WeightEntry("alpha", 5, "third"))

        assertThat(store.currentWeights()).isEqualTo(mapOf("alpha" to 5L, "beta" to 1L))
    }

    @Test
    fun `reports the latest change as the current weight, not an entry marked as no change`() {
        store.append(WeightEntry("alpha", 3, "first"))
        store.append(WeightEntry("alpha", 5, "second"))
        store.append(WeightEntry("alpha", 3, "stale", key = "key-1", version = 2, changed = false))

        assertThat(store.currentWeights()).isEqualTo(mapOf("alpha" to 5L))
    }

    @Test
    fun `reports no current weight before any weight is appended`() {
        assertThat(store.currentWeights()).isEmpty()
    }
}
