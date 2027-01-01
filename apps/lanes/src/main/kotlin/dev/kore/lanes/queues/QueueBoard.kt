package dev.kore.lanes.queues

import org.springframework.dao.DuplicateKeyException

data class ProductQueue(
    val product: String,
    val leaves: List<Int>,
    val version: Long,
)

sealed class SetQueueOutcome {
    data class Written(val queue: ProductQueue) : SetQueueOutcome()

    data class Unchanged(val queue: ProductQueue) : SetQueueOutcome()

    data class Repeated(val queue: ProductQueue) : SetQueueOutcome()

    object KeyReused : SetQueueOutcome()

    data class StaleVersion(val current: Long) : SetQueueOutcome()

    data class ForeignLeaf(val leaf: Int, val leafProduct: String) : SetQueueOutcome()

    data class LeafUnreadable(val leaf: Int, val code: String, val message: String) : SetQueueOutcome()
}

class QueueBoard(
    private val store: QueueStore,
    private val leafProducts: LeafProducts,
) {
    @Synchronized
    fun replay(key: String, product: String, leaves: List<Int>, reason: String, version: Long): SetQueueOutcome? =
        completedOutcome(store.entries(), key, product, leaves, reason, version)

    @Synchronized
    fun orderQueue(key: String, product: String, leaves: List<Int>, reason: String, version: Long): SetQueueOutcome =
        try {
            writeQueue(key, product, leaves, reason, version)
        } catch (violation: DuplicateKeyException) {
            if (!violation.namesConstraint(CHANGED_VERSION_CONSTRAINT)) throw violation
            writeQueue(key, product, leaves, reason, version)
        }

    private fun DuplicateKeyException.namesConstraint(constraint: String): Boolean =
        mostSpecificCause.message.orEmpty().contains(constraint)

    private fun writeQueue(key: String, product: String, leaves: List<Int>, reason: String, version: Long): SetQueueOutcome {
        val entries = store.entries()
        completedOutcome(entries, key, product, leaves, reason, version)?.let { return it }
        val current = entries.count { it.product == product && it.changed }.toLong()
        if (version != current) return SetQueueOutcome.StaleVersion(current)
        for (leaf in leaves) {
            when (val leafProduct = leafProducts.productOf(leaf)) {
                is LeafProduct.Labelled ->
                    if (leafProduct.product != product) return SetQueueOutcome.ForeignLeaf(leaf, leafProduct.product)
                is LeafProduct.Unreadable ->
                    return SetQueueOutcome.LeafUnreadable(leaf, leafProduct.code, leafProduct.message)
                LeafProduct.NoLabel -> Unit
            }
        }
        val last = entries.lastOrNull { it.product == product && it.changed }
        if (last != null && last.leaves == leaves && last.reason == reason) {
            store.append(QueueEntry(product, leaves, reason, key, version, changed = false))
            return SetQueueOutcome.Unchanged(ProductQueue(product, leaves, version))
        }
        store.append(QueueEntry(product, leaves, reason, key, version))
        return SetQueueOutcome.Written(ProductQueue(product, leaves, version + 1))
    }

    private fun completedOutcome(
        entries: List<QueueEntry>,
        key: String,
        product: String,
        leaves: List<Int>,
        reason: String,
        version: Long,
    ): SetQueueOutcome? {
        val stored = entries.firstOrNull { it.key == key } ?: return null
        val sameCall = stored.product == product && stored.leaves == leaves && stored.reason == reason &&
            stored.version == version
        return if (sameCall) {
            val resultVersion = if (stored.changed) (stored.version ?: 0L) + 1 else (stored.version ?: 0L)
            SetQueueOutcome.Repeated(ProductQueue(product, stored.leaves, resultVersion))
        } else {
            SetQueueOutcome.KeyReused
        }
    }

    @Synchronized
    fun readQueue(product: String): ProductQueue = currentQueue(store.entries(), product)

    private fun currentQueue(entries: List<QueueEntry>, product: String): ProductQueue {
        val changed = entries.filter { it.product == product && it.changed }
        val last = changed.lastOrNull()
        return ProductQueue(product, last?.leaves ?: emptyList(), changed.size.toLong())
    }

    private companion object {
        const val CHANGED_VERSION_CONSTRAINT = "queue_entries_product_version_changed"
    }
}
