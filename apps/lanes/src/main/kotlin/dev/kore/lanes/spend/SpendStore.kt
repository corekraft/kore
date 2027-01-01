package dev.kore.lanes.spend

import java.time.Instant
import java.util.concurrent.CopyOnWriteArrayList

data class SpendRecord(
    val request: String,
    val leaf: Int?,
    val kind: String,
    val amountCents: Long,
    val currency: String,
    val source: String,
    val entryId: String?,
    val at: Instant,
)

interface SpendStore {
    fun append(record: SpendRecord)

    fun all(): List<SpendRecord>
}

class InMemorySpendStore : SpendStore {
    private val rows = CopyOnWriteArrayList<SpendRecord>()

    override fun append(record: SpendRecord) {
        rows.add(record)
    }

    override fun all(): List<SpendRecord> = rows.toList()
}
