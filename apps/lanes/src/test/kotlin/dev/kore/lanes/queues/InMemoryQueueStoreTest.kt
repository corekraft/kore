package dev.kore.lanes.queues

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class InMemoryQueueStoreTest {
    private val store = InMemoryQueueStore()

    @Test
    fun `keeps each order and reports the latest ordered leaves of each product`() {
        store.append(QueueEntry("alpha", listOf(12, 11), "first"))
        store.append(QueueEntry("beta", listOf(21), "second"))
        store.append(QueueEntry("alpha", listOf(11, 12), "third"))

        assertThat(store.entries()).containsExactly(
            QueueEntry("alpha", listOf(12, 11), "first"),
            QueueEntry("beta", listOf(21), "second"),
            QueueEntry("alpha", listOf(11, 12), "third"),
        )
        assertThat(store.currentQueues()).isEqualTo(
            mapOf("alpha" to listOf(11, 12), "beta" to listOf(21)),
        )
    }

    @Test
    fun `reports no current queue before any order is appended`() {
        assertThat(store.currentQueues()).isEmpty()
        assertThat(store.entries()).isEmpty()
    }
}
