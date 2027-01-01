package dev.kore.lanes.queues

import java.util.concurrent.CopyOnWriteArrayList
import org.springframework.jdbc.core.JdbcTemplate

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

class QueueStoreRefused(message: String) : RuntimeException(message)

const val QUEUE_STORE_OFF_REFUSAL =
    "Queue orders live only in the queue database while a database is set, and the flag lanes-weights is off. Ask lanes-lead about lanes-weights; the flag stays off here until its criteria in apps/lanes/flags.yaml hold."

class FlagGatedQueueStore(
    private val flagOn: () -> Boolean,
    private val memory: QueueStore,
    private val durable: QueueStore?,
) : QueueStore {
    override fun append(entry: QueueEntry) {
        if (durable == null) {
            memory.append(entry)
        } else if (flagOn()) {
            durable.append(entry)
        } else {
            throw QueueStoreRefused(QUEUE_STORE_OFF_REFUSAL)
        }
    }

    override fun entries(): List<QueueEntry> =
        when {
            durable == null -> memory.entries()
            flagOn() -> durable.entries()
            else -> throw QueueStoreRefused(QUEUE_STORE_OFF_REFUSAL)
        }
}

class JdbcQueueStore(private val jdbc: JdbcTemplate) : QueueStore {
    override fun append(entry: QueueEntry) {
        jdbc.update(
            INSERT_SQL,
            entry.product,
            entry.leaves.joinToString(","),
            entry.reason,
            entry.key,
            entry.version,
            entry.changed,
        )
    }

    override fun entries(): List<QueueEntry> =
        jdbc.query(SELECT_SQL) { rs, _ ->
            QueueEntry(
                product = rs.getString("product"),
                leaves = parseLeaves(rs.getString("leaves")),
                reason = rs.getString("reason"),
                key = rs.getString("entry_key"),
                version = (rs.getObject("version") as? Number)?.toLong(),
                changed = rs.getBoolean("changed"),
            )
        }

    private fun parseLeaves(text: String): List<Int> =
        if (text.isEmpty()) emptyList() else text.split(",").map { it.toInt() }

    private companion object {
        const val INSERT_SQL =
            """
            INSERT INTO queue_entries (product, leaves, reason, entry_key, version, changed)
            VALUES (?, ?, ?, ?, ?, ?)
            """

        const val SELECT_SQL =
            """
            SELECT product, leaves, reason, entry_key, version, changed
            FROM queue_entries
            ORDER BY row_id
            """
    }
}
