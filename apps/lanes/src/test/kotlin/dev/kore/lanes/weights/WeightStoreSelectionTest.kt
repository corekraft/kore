package dev.kore.lanes.weights

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class WeightStoreSelectionTest {
    @Test
    fun `keeps the weights in memory when no database is set`() {
        assertThat(weightStoreOf(null)).isInstanceOf(InMemoryWeightStore::class.java)
    }

    @Test
    fun `keeps the weights in the database when a database is set`() {
        assertThat(weightStoreOf(ClaimsDatabase.migratedJdbc())).isInstanceOf(PostgresWeightStore::class.java)
    }
}
