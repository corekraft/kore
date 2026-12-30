package dev.kore.lanes.queues

interface QueueOrder {
    fun orderedLeaves(product: String): List<Int>
}

class QueueBoardOrder(private val board: QueueBoard) : QueueOrder {
    override fun orderedLeaves(product: String): List<Int> = board.readQueue(product).leaves
}

class EmptyQueueOrder : QueueOrder {
    override fun orderedLeaves(product: String): List<Int> = emptyList()
}
