package dev.kore.lanes.queues

interface QueueOrder {
    fun orderedLeaves(product: String): List<Int>
}

class EmptyQueueOrder : QueueOrder {
    override fun orderedLeaves(product: String): List<Int> = emptyList()
}
