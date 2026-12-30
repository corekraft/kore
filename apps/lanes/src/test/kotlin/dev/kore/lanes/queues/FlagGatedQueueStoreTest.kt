package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource

class FlagGatedQueueStoreTest {
    @Test
    fun `keeps the order in memory with no SQL while lanes-weights is off, even with a database set`() {
        val memory = InMemoryQueueStore()
        val unreachable = JdbcTemplate(DriverManagerDataSource("jdbc:postgresql://127.0.0.1:1/unreachable", "lanes", "lanes"))
        val store = FlagGatedQueueStore({ false }, memory, JdbcQueueStore(unreachable))
        val entry = QueueEntry("alpha", listOf(11, 12), "envoy order", "key-off", 0)

        store.append(entry)

        assertThat(store.entries()).containsExactly(entry)
        assertThat(memory.entries()).containsExactly(entry)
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
