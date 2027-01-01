package dev.kore.lanes.queues

import dev.kore.lanes.claims.ClaimsDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class JdbcQueueStoreTest {
    @Test
    fun `keeps each order in the database and returns them in the order they were appended`() {
        val store = JdbcQueueStore(ClaimsDatabase.migratedJdbc())

        store.append(QueueEntry("alpha", listOf(12, 11), "first", "key-first", 0))
        store.append(QueueEntry("beta", emptyList(), "second", null, null, changed = false))

        assertThat(store.entries()).containsExactly(
            QueueEntry("alpha", listOf(12, 11), "first", "key-first", 0, changed = true),
            QueueEntry("beta", emptyList(), "second", null, null, changed = false),
        )
    }

    @Test
    fun `a new store over the same database reads the orders that an earlier store wrote`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        JdbcQueueStore(jdbc).append(QueueEntry("alpha", listOf(11, 12), "before restart", "key-before", 0))

        val afterRestart = JdbcQueueStore(jdbc)

        assertThat(afterRestart.entries()).containsExactly(
            QueueEntry("alpha", listOf(11, 12), "before restart", "key-before", 0, changed = true),
        )
        assertThat(afterRestart.currentQueues()).isEqualTo(mapOf("alpha" to listOf(11, 12)))
    }

    @Test
    fun `a queue board on a new store repeats an order from before the restart with its stored result`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val leafProducts = LeafProducts { leaf ->
            if (leaf == 11 || leaf == 12) LeafProduct.Labelled("alpha") else LeafProduct.NoLabel
        }
        QueueBoard(JdbcQueueStore(jdbc), leafProducts)
            .orderQueue("key-restart", "alpha", listOf(11, 12), "envoy", 0)

        val afterRestart = QueueBoard(JdbcQueueStore(jdbc), leafProducts)

        assertThat(afterRestart.replay("key-restart", "alpha", listOf(11, 12), "envoy", 0))
            .isEqualTo(SetQueueOutcome.Repeated(ProductQueue("alpha", listOf(11, 12), 1)))
        assertThat(afterRestart.readQueue("alpha")).isEqualTo(ProductQueue("alpha", listOf(11, 12), 1))
    }

    @Test
    fun `a queue board on a new store refuses a late order with the version from before the restart`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val leafProducts = LeafProducts { leaf ->
            if (leaf == 11 || leaf == 12) LeafProduct.Labelled("alpha") else LeafProduct.NoLabel
        }
        QueueBoard(JdbcQueueStore(jdbc), leafProducts)
            .orderQueue("key-first-order", "alpha", listOf(11, 12), "envoy", 0)

        val afterRestart = QueueBoard(JdbcQueueStore(jdbc), leafProducts)

        assertThat(afterRestart.orderQueue("key-late-order", "alpha", listOf(12, 11), "envoy", 0))
            .isEqualTo(SetQueueOutcome.StaleVersion(1))
        assertThat(afterRestart.readQueue("alpha")).isEqualTo(ProductQueue("alpha", listOf(11, 12), 1))
    }
}
