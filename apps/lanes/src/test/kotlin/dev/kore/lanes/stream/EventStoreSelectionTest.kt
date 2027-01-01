package dev.kore.lanes.stream

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class EventStoreSelectionTest {
    @Test
    fun `keeps the events in memory when no database is set`() {
        assertThat(eventStoreOf(null)).isInstanceOf(InMemoryEventStore::class.java)
    }

    @Test
    fun `keeps the events in the database when a database is set`() {
        assertThat(eventStoreOf(ClaimsDatabase.migratedJdbc())).isInstanceOf(PostgresEventStore::class.java)
    }
}
