package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource

class FlagGatedQueueStoreTest {
    @Test
    fun `keeps version 1 after lanes-weights goes off and on, for the same store and after a restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val leaves = leafProducts()
        var flagOn = true
        val board = QueueBoard(
            FlagGatedQueueStore({ flagOn }, InMemoryQueueStore(), JdbcQueueStore(jdbc)),
            leaves,
        )

        assertThat(board.orderQueue("key-first", "alpha", listOf(11, 12), "envoy order", 0))
            .isEqualTo(SetQueueOutcome.Written(ProductQueue("alpha", listOf(11, 12), 1)))

        flagOn = false
        assertThatThrownBy { board.readQueue("alpha") }
            .isInstanceOf(QueueStoreRefused::class.java)
            .hasMessageContaining("lanes-lead")
            .hasMessageContaining("apps/lanes/flags.yaml")
        assertThatThrownBy {
            board.orderQueue("key-late-while-off", "alpha", listOf(12), "envoy order", 0)
        }
            .isInstanceOf(QueueStoreRefused::class.java)
            .hasMessageNotContaining("Turn lanes-weights on")

        val afterRestartWhileOff = QueueBoard(
            FlagGatedQueueStore({ flagOn }, InMemoryQueueStore(), JdbcQueueStore(jdbc)),
            leaves,
        )
        assertThatThrownBy { afterRestartWhileOff.readQueue("alpha") }
            .isInstanceOf(QueueStoreRefused::class.java)
        assertThatThrownBy {
            afterRestartWhileOff.orderQueue("key-late-after-restart-while-off", "alpha", listOf(12), "envoy order", 0)
        }
            .isInstanceOf(QueueStoreRefused::class.java)

        flagOn = true

        assertThat(board.readQueue("alpha")).isEqualTo(ProductQueue("alpha", listOf(11, 12), 1))
        assertThat(board.orderQueue("key-late-same-store", "alpha", listOf(12), "envoy order", 0))
            .isEqualTo(SetQueueOutcome.StaleVersion(1))

        val afterRestart = QueueBoard(
            FlagGatedQueueStore({ true }, InMemoryQueueStore(), JdbcQueueStore(jdbc)),
            leaves,
        )

        assertThat(afterRestart.readQueue("alpha")).isEqualTo(ProductQueue("alpha", listOf(11, 12), 1))
        assertThat(afterRestart.orderQueue("key-late-after-restart", "alpha", listOf(12), "envoy order", 0))
            .isEqualTo(SetQueueOutcome.StaleVersion(1))
    }

    @Test
    fun `refuses a read and an append and runs no SQL while lanes-weights is off with a database set`() {
        val unreachable = JdbcTemplate(DriverManagerDataSource(unreachableDatabaseUrl()))
        val memory = InMemoryQueueStore()
        val store = FlagGatedQueueStore({ false }, memory, JdbcQueueStore(unreachable))
        val board = QueueBoard(store, leafProducts())

        assertThatThrownBy { board.readQueue("alpha") }
            .isInstanceOf(QueueStoreRefused::class.java)
            .hasMessageContaining("lanes-lead")
            .hasMessageContaining("apps/lanes/flags.yaml")
            .hasMessageNotContaining("Turn lanes-weights on")
        assertThatThrownBy {
            board.orderQueue("key-off", "alpha", listOf(11, 12), "envoy order", 0)
        }
            .isInstanceOf(QueueStoreRefused::class.java)
            .hasMessageContaining("lanes-lead")
            .hasMessageContaining("apps/lanes/flags.yaml")
            .hasMessageNotContaining("Turn lanes-weights on")
        assertThat(memory.entries()).isEmpty()
    }

    @Test
    fun `uses memory when no database exists, as main does`() {
        val leaves = leafProducts()
        for (flagOn in listOf(true, false)) {
            val board = QueueBoard(
                FlagGatedQueueStore({ flagOn }, InMemoryQueueStore(), null),
                leaves,
            )

            assertThat(board.orderQueue("key-no-db", "alpha", listOf(11, 12), "envoy order", 0))
                .isEqualTo(SetQueueOutcome.Written(ProductQueue("alpha", listOf(11, 12), 1)))
            assertThat(board.readQueue("alpha")).isEqualTo(ProductQueue("alpha", listOf(11, 12), 1))
            assertThat(board.replay("key-no-db", "alpha", listOf(11, 12), "envoy order", 0))
                .isEqualTo(SetQueueOutcome.Repeated(ProductQueue("alpha", listOf(11, 12), 1)))
            assertThat(board.orderQueue("key-no-db-late", "alpha", listOf(12), "envoy order", 0))
                .isEqualTo(SetQueueOutcome.StaleVersion(1))
        }
    }

    private fun leafProducts(): LeafProducts = LeafProducts { leaf ->
        if (leaf == 11 || leaf == 12) LeafProduct.Labelled("alpha") else LeafProduct.NoLabel
    }

    private fun unreachableDatabaseUrl(): String =
        listOf("jdbc:postgresql://", "127.0.0.1", ":1", "/unreachable").joinToString("")
}
