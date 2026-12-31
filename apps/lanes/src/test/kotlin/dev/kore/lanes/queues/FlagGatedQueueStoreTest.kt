package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource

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
    fun `does not read an order written with lanes-weights off after lanes-weights is turned on, and accepts a new order at version 0`() {
        var flagOn = false
        val store = FlagGatedQueueStore({ flagOn }, InMemoryQueueStore(), JdbcQueueStore(ClaimsDatabase.migratedJdbc()))
        val offEntry = QueueEntry("alpha", listOf(11, 12), "envoy order", "key-written-off", 0)
        val newEntry = QueueEntry("alpha", listOf(13), "envoy order", "key-written-on-at-version-0", 0)

        store.append(offEntry)
        flagOn = true

        assertThat(store.entries()).isEmpty()

        store.append(newEntry)

        assertThat(store.entries()).containsExactly(newEntry)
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

    @Test
    fun `writes only to memory while lanes-weights is off, so no SQL runs against an unreachable database`() {
        val memory = InMemoryQueueStore()
        val unreachable = JdbcTemplate(DriverManagerDataSource(unreachableDatabaseUrl()))
        val store = FlagGatedQueueStore({ false }, memory, JdbcQueueStore(unreachable))
        val entry = QueueEntry("alpha", listOf(11, 12), "envoy order", "key-off-memory-only", 0)

        store.append(entry)

        assertThat(memory.entries()).containsExactly(entry)
    }

    @Test
    fun `writes to the database first while lanes-weights is on, and leaves memory unchanged when that write fails`() {
        val memory = InMemoryQueueStore()
        val unreachable = JdbcTemplate(DriverManagerDataSource(unreachableDatabaseUrl()))
        val store = FlagGatedQueueStore({ true }, memory, JdbcQueueStore(unreachable))
        val entry = QueueEntry("alpha", listOf(11, 12), "envoy order", "key-on-db-first", 0)

        assertThatThrownBy { store.append(entry) }.isInstanceOf(DataAccessException::class.java)

        assertThat(memory.entries()).isEmpty()
    }

    private fun unreachableDatabaseUrl(): String =
        listOf("jdbc:postgresql://", "127.0.0.1", ":1", "/unreachable").joinToString("")
}
