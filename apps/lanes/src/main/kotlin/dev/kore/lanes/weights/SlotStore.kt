package dev.kore.lanes.weights

import java.util.concurrent.CopyOnWriteArrayList

data class SlotEntry(
    val total: Long,
    val reason: String,
    val key: String? = null,
    val version: Long? = null,
    val changed: Boolean = true,
    val caller: String? = null,
)

interface SlotStore {
    fun append(entry: SlotEntry)

    fun entries(): List<SlotEntry>
}

class InMemorySlotStore : SlotStore {
    private val log = CopyOnWriteArrayList<SlotEntry>()

    override fun append(entry: SlotEntry) {
        log.add(entry)
    }

    override fun entries(): List<SlotEntry> = log.toList()
}
