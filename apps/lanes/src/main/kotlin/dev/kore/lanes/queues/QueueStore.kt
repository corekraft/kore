package dev.kore.lanes.queues

import java.util.concurrent.CopyOnWriteArrayList

data class QueueEntry(
    val product: String,
    val leaves: List<Int>,
    val reason: String,
    val key: String? = null,
    val version: Long? = null,
    val changed: Boolean = true,
)

interface QueueStore {
    fun append(entry: QueueEntry)

    fun entries(): List<QueueEntry>

    fun currentQueues(): Map<String, List<Int>> =
        entries().filter { it.changed }.associate { it.product to it.leaves }
}

class InMemoryQueueStore : QueueStore {
    private val log = CopyOnWriteArrayList<QueueEntry>()

    override fun append(entry: QueueEntry) {
        log.add(entry)
    }

    override fun entries(): List<QueueEntry> = log.toList()
}
