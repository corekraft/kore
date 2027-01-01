package dev.kore.lanes.weights

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class SlotStoreSelectionTest {
    @Test
    fun `keeps the slots in memory when no database is set`() {
        assertThat(slotStoreOf(null)).isInstanceOf(InMemorySlotStore::class.java)
    }

    @Test
    fun `keeps the slots in the database when a database is set`() {
        assertThat(slotStoreOf(ClaimsDatabase.migratedJdbc())).isInstanceOf(PostgresSlotStore::class.java)
    }
}
