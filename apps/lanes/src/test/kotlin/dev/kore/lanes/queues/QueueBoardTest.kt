package dev.kore.lanes.queues

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class QueueBoardTest {
    private val store = InMemoryQueueStore()
    private val leaves = LeafProducts { leaf ->
        when (leaf) {
            11, 12 -> "alpha"
            21 -> "beta"
            else -> null
        }
    }
    private val board = QueueBoard(store, leaves)

    @Test
    fun `orders the queue of a product at version 0 and reports the ordered leaves`() {
        val outcome = board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        assertThat(outcome).isEqualTo(SetQueueOutcome.Written(ProductQueue("alpha", listOf(12, 11))))
        assertThat(store.entries()).containsExactly(QueueEntry("alpha", listOf(12, 11), "order alpha", key = "key-1", version = 0))
    }

    @Test
    fun `answers a repeat of a completed key as repeated and writes no second entry`() {
        board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        val repeat = board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)

        assertThat(repeat).isEqualTo(SetQueueOutcome.Repeated(ProductQueue("alpha", listOf(12, 11))))
        assertThat(store.entries()).hasSize(1)
    }

    @Test
    fun `refuses a leaf of another product as a foreign leaf and writes nothing`() {
        val outcome = board.orderQueue("key-1", "alpha", listOf(12, 21), "order alpha", 0)

        assertThat(outcome).isEqualTo(SetQueueOutcome.ForeignLeaf(leaf = 21, leafProduct = "beta"))
        assertThat(store.entries()).isEmpty()
    }

    @Test
    fun `reports an empty queue when the product is not yet ordered`() {
        assertThat(board.readQueue("alpha")).isEqualTo(ProductQueue("alpha", emptyList()))
    }

    @Test
    fun `keeps the key of a repeat of the same leaves and reason without adding a version`() {
        board.orderQueue("key-1", "alpha", listOf(12, 11), "order alpha", 0)
        val unchanged = board.orderQueue("key-2", "alpha", listOf(12, 11), "order alpha", 1)
        val next = board.orderQueue("key-3", "alpha", listOf(11, 12), "new order", 1)

        assertThat(unchanged).isEqualTo(SetQueueOutcome.Unchanged(ProductQueue("alpha", listOf(12, 11))))
        assertThat(next).isEqualTo(SetQueueOutcome.Written(ProductQueue("alpha", listOf(11, 12))))
        assertThat(store.entries().count { it.changed }).isEqualTo(2)
    }
}
