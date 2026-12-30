package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class QueuesConfigurationTest {
    @Test
    fun `keeps the queue orders in memory while lanes-weights is off, even with a database set`() {
        val store = durableQueueStore(flagOn = false, jdbc = ClaimsDatabase.migratedJdbc())

        assertThat(store).isInstanceOf(InMemoryQueueStore::class.java)
    }

    @Test
    fun `keeps the queue orders in memory while no database is set, even with lanes-weights on`() {
        val store = durableQueueStore(flagOn = true, jdbc = null)

        assertThat(store).isInstanceOf(InMemoryQueueStore::class.java)
    }

    @Test
    fun `keeps the queue orders in the database while lanes-weights is on and a database is set`() {
        val store = durableQueueStore(flagOn = true, jdbc = ClaimsDatabase.migratedJdbc())

        assertThat(store).isInstanceOf(JdbcQueueStore::class.java)
    }
}
