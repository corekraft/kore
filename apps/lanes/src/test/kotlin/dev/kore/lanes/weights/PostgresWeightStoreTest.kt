package dev.kore.lanes.weights

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class PostgresWeightStoreTest {
    @Test
    fun `keeps each weight with its key, version and changed flag after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        PostgresWeightStore(jdbc).apply {
            append(WeightEntry("alpha", 3, "first", key = "key-1", version = 0))
            append(WeightEntry("alpha", 3, "same", key = "key-2", version = 1, changed = false))
        }

        assertThat(PostgresWeightStore(jdbc).entries()).containsExactly(
            WeightEntry("alpha", 3, "first", key = "key-1", version = 0),
            WeightEntry("alpha", 3, "same", key = "key-2", version = 1, changed = false),
        )
    }

    @Test
    fun `keeps the weights in the order they were appended`() {
        val store = PostgresWeightStore(ClaimsDatabase.migratedJdbc())
        store.append(WeightEntry("alpha", 3, "first"))
        store.append(WeightEntry("beta", 1, "second"))
        store.append(WeightEntry("alpha", 5, "third"))

        assertThat(store.entries().map { it.reason }).containsExactly("first", "second", "third")
    }

    @Test
    fun `reports the latest weight of each product as its current weight after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        PostgresWeightStore(jdbc).apply {
            append(WeightEntry("alpha", 3, "first"))
            append(WeightEntry("beta", 1, "second"))
            append(WeightEntry("alpha", 5, "third"))
        }

        assertThat(PostgresWeightStore(jdbc).currentWeights()).isEqualTo(mapOf("alpha" to 5L, "beta" to 1L))
    }

    @Test
    fun `keeps the caller of each weight after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        PostgresWeightStore(jdbc).append(WeightEntry("alpha", 3, "first", key = "key-1", version = 0, caller = "caller-a"))

        assertThat(PostgresWeightStore(jdbc).entries().single().caller).isEqualTo("caller-a")
    }

    @Test
    fun `keeps a weight with no key and no version as it was appended`() {
        val store = PostgresWeightStore(ClaimsDatabase.migratedJdbc())
        store.append(WeightEntry("alpha", 2, "no key"))

        assertThat(store.entries()).containsExactly(WeightEntry("alpha", 2, "no key"))
    }
}
