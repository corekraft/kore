package dev.kore.lanes.stream

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.concurrent.CopyOnWriteArrayList
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

private val log = LoggerFactory.getLogger("dev.kore.lanes.stream")

class PostgresEventStore(
    private val jdbc: JdbcTemplate,
    private val keptLimit: Int = DEFAULT_KEPT_LIMIT,
) : EventStore {
    private val listeners = CopyOnWriteArrayList<(StoredEvent) -> Unit>()
    private val json = ObjectMapper()

    init {
        require(keptLimit >= 1) {
            "The limit of kept events is $keptLimit. Set it to one or more, so that the newest event stays stored."
        }
    }

    @Synchronized
    override fun append(event: NewEvent): StoredEvent {
        event.key?.let { key -> storedByKey(key) }?.let { earlier ->
            if (earlier.sameContentAs(event)) return earlier
            throw IllegalArgumentException(
                "The request key \"${event.key}\" was used for an event with other content. Send the same content with that key, or send the new content with a new key.",
            )
        }
        val stored = insert(event)
        jdbc.update(DROP_OLDEST_SQL, keptLimit)
        listeners.toList().forEach { notifyOne(it, stored) }
        return stored
    }

    override fun after(product: String, afterId: Long): List<StoredEvent> =
        jdbc.query(AFTER_SQL, eventRow, product, afterId)

    override fun subscribe(listener: (StoredEvent) -> Unit): AutoCloseable {
        listeners += listener
        return AutoCloseable { listeners -= listener }
    }

    private fun storedByKey(key: String): StoredEvent? = jdbc.query(BY_KEY_SQL, eventRow, key).singleOrNull()

    private fun insert(event: NewEvent): StoredEvent {
        val id =
            jdbc.queryForObject(
                INSERT_SQL,
                Long::class.java,
                event.kind,
                event.product,
                event.at,
                json.writeValueAsString(event.detail),
                event.key,
            )!!
        return StoredEvent(id, event.kind, event.product, event.at, event.detail)
    }

    private val eventRow =
        RowMapper { rs, _ ->
            StoredEvent(
                id = rs.getLong("row_id"),
                kind = rs.getString("kind"),
                product = rs.getString("product"),
                at = rs.getString("recorded_at"),
                detail = readDetail(rs.getString("detail")),
            )
        }

    private fun StoredEvent.sameContentAs(event: NewEvent): Boolean =
        kind == event.kind && product == event.product && at == event.at &&
            detail == normalDetail(event.detail)

    private fun normalDetail(detail: Map<String, Any?>): Map<String, Any?> =
        readDetail(json.writeValueAsString(detail))

    private fun readDetail(text: String): Map<String, Any?> =
        json.readValue(text, object : TypeReference<Map<String, Any?>>() {})

    private fun notifyOne(listener: (StoredEvent) -> Unit, stored: StoredEvent) {
        try {
            listener(stored)
        } catch (failure: Exception) {
            log.error(
                "A listener of the event store failed on event {}. The event stays stored, and the other listeners still hear it. Fix the listener that threw. The cause follows.",
                stored.id,
                failure,
            )
        }
    }

    companion object {
        const val DEFAULT_KEPT_LIMIT = 100_000

        private const val INSERT_SQL =
            "INSERT INTO stream_events (kind, product, recorded_at, detail, request_key) VALUES (?, ?, ?, CAST(? AS jsonb), ?) RETURNING row_id"
        private const val BY_KEY_SQL =
            "SELECT row_id, kind, product, recorded_at, CAST(detail AS text) AS detail FROM stream_events WHERE request_key = ?"
        private const val AFTER_SQL =
            "SELECT row_id, kind, product, recorded_at, CAST(detail AS text) AS detail FROM stream_events WHERE product = ? AND row_id > ? ORDER BY row_id"
        private const val DROP_OLDEST_SQL =
            "DELETE FROM stream_events WHERE row_id IN (SELECT row_id FROM stream_events ORDER BY row_id DESC OFFSET ?)"
    }
}

fun eventStoreOf(jdbc: JdbcTemplate?): EventStore = if (jdbc == null) InMemoryEventStore() else PostgresEventStore(jdbc)
