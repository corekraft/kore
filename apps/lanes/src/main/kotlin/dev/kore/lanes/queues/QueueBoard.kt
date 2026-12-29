package dev.kore.lanes.queues

data class ProductQueue(
    val product: String,
    val leaves: List<Int>,
)

sealed class SetQueueOutcome {
    data class Written(val queue: ProductQueue) : SetQueueOutcome()

    data class Unchanged(val queue: ProductQueue) : SetQueueOutcome()

    data class Repeated(val queue: ProductQueue) : SetQueueOutcome()

    object KeyReused : SetQueueOutcome()

    data class StaleVersion(val current: Long) : SetQueueOutcome()

    data class ForeignLeaf(val leaf: Int, val leafProduct: String) : SetQueueOutcome()
}

class QueueBoard(
    private val store: QueueStore,
    private val leafProducts: LeafProducts,
) {
    @Synchronized
    fun orderQueue(key: String, product: String, leaves: List<Int>, reason: String, version: Long): SetQueueOutcome {
        val entries = store.entries()
        val stored = entries.firstOrNull { it.key == key }
        if (stored != null) {
            val sameCall = stored.product == product && stored.leaves == leaves && stored.reason == reason &&
                stored.version == version
            return if (sameCall) SetQueueOutcome.Repeated(currentQueue(entries, product)) else SetQueueOutcome.KeyReused
        }
        val current = entries.count { it.product == product && it.changed }.toLong()
        if (version != current) return SetQueueOutcome.StaleVersion(current)
        val foreign = leaves.firstNotNullOfOrNull { leaf ->
            val leafProduct = leafProducts.productOf(leaf)
            if (leafProduct != null && leafProduct != product) leaf to leafProduct else null
        }
        if (foreign != null) return SetQueueOutcome.ForeignLeaf(foreign.first, foreign.second)
        val last = entries.lastOrNull { it.product == product && it.changed }
        if (last != null && last.leaves == leaves && last.reason == reason) {
            store.append(QueueEntry(product, leaves, reason, key, version, changed = false))
            return SetQueueOutcome.Unchanged(ProductQueue(product, leaves))
        }
        store.append(QueueEntry(product, leaves, reason, key, version))
        return SetQueueOutcome.Written(ProductQueue(product, leaves))
    }

    @Synchronized
    fun readQueue(product: String): ProductQueue = currentQueue(store.entries(), product)

    private fun currentQueue(entries: List<QueueEntry>, product: String): ProductQueue {
        val last = entries.lastOrNull { it.product == product && it.changed }
        return ProductQueue(product, last?.leaves ?: emptyList())
    }
}
