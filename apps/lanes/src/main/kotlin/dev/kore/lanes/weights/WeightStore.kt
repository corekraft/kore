package dev.kore.lanes.weights

import java.util.concurrent.CopyOnWriteArrayList

data class WeightEntry(
    val product: String,
    val weight: Long,
    val reason: String,
    val key: String? = null,
    val version: Long? = null,
    val changed: Boolean = true,
) {
    var caller: String? = null
}

interface WeightStore {
    fun append(entry: WeightEntry)

    fun entries(): List<WeightEntry>

    fun currentWeights(): Map<String, Long> = entries().filter { it.changed }.associate { it.product to it.weight }
}

class InMemoryWeightStore : WeightStore {
    private val log = CopyOnWriteArrayList<WeightEntry>()

    override fun append(entry: WeightEntry) {
        log.add(entry)
    }

    override fun entries(): List<WeightEntry> = log.toList()
}
