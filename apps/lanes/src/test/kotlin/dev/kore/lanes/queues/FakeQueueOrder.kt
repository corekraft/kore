package dev.kore.lanes.queues

class FakeQueueOrder : QueueOrder {
    private val orders = mutableMapOf<String, List<Int>>()

    fun hold(product: String, leaves: List<Int>) {
        orders[product] = leaves.toList()
    }

    override fun orderedLeaves(product: String): List<Int> = orders[product].orEmpty()
}
