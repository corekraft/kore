package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FlagGatedQueueStoreTest {
    @Test
    fun `keeps the order the same as today while lanes-weights is off, even with a database set`() {
        val memory = InMemoryQueueStore()
        val store = FlagGatedQueueStore({ false }, memory, JdbcQueueStore(ClaimsDatabase.migratedJdbc()))
        val entry = QueueEntry("alpha", listOf(11, 12), "envoy order", "key-off", 0)

        store.append(entry)

        assertThat(store.entries()).containsExactly(entry)
        assertThat(memory.entries()).containsExactly(entry)
    }

    @Test
    fun `reads an order written with lanes-weights off after lanes-weights is turned on`() {
        var flagOn = false
        val store = FlagGatedQueueStore({ flagOn }, InMemoryQueueStore(), JdbcQueueStore(ClaimsDatabase.migratedJdbc()))
        val entry = QueueEntry("alpha", listOf(11, 12), "envoy order", "key-written-off", 0)

        store.append(entry)
        flagOn = true

        assertThat(store.entries()).containsExactly(entry)
    }

    @Test
    fun `reads an order written with lanes-weights on after lanes-weights is turned off`() {
        var flagOn = true
        val store = FlagGatedQueueStore({ flagOn }, InMemoryQueueStore(), JdbcQueueStore(ClaimsDatabase.migratedJdbc()))
        val entry = QueueEntry("alpha", listOf(11, 12), "envoy order", "key-written-on", 0)

        store.append(entry)
        flagOn = false

        assertThat(store.entries()).containsExactly(entry)
    }

    @Test
    fun `reads the same order after a restart while lanes-weights is on`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val entry = QueueEntry("alpha", listOf(11, 12), "envoy order", "key-on", 0)
        FlagGatedQueueStore({ true }, InMemoryQueueStore(), JdbcQueueStore(jdbc)).append(entry)

        val afterRestart = FlagGatedQueueStore({ true }, InMemoryQueueStore(), JdbcQueueStore(jdbc))

        assertThat(afterRestart.entries()).containsExactly(entry)
    }
}
