package dev.kore.lanes.stream

import java.time.Clock
import org.slf4j.LoggerFactory

private val log = LoggerFactory.getLogger("dev.kore.lanes.stream")

class InMemoryEventStore(clock: Clock = Clock.systemUTC()) : EventStore {
    private val events = mutableListOf<StoredEvent>()
    private val listeners = mutableListOf<(StoredEvent) -> Unit>()
    private val byKey = mutableMapOf<String, StoredEvent>()
    private var lastId: Long = clock.millis() * ID_ROOM_PER_MILLISECOND

    override fun append(event: NewEvent): StoredEvent {
        val stored: StoredEvent
        val notify: List<(StoredEvent) -> Unit>
        synchronized(this) {
            event.key?.let { key -> byKey[key] }?.let { earlier ->
                if (earlier.sameContentAs(event)) return earlier
                throw IllegalArgumentException(
                    "The request key \"${event.key}\" was used for an event with other content. Send the same content with that key, or send the new content with a new key.",
                )
            }
            lastId += 1
            stored = StoredEvent(lastId, event.kind, event.product, event.at, event.detail)
            events += stored
            event.key?.let { byKey[it] = stored }
            notify = listeners.toList()
        }
        notify.forEach { notifyOne(it, stored) }
        return stored
    }

    private fun StoredEvent.sameContentAs(event: NewEvent): Boolean =
        kind == event.kind && product == event.product && at == event.at && detail == event.detail

    private fun notifyOne(listener: (StoredEvent) -> Unit, stored: StoredEvent) {
        try {
            listener(stored)
        } catch (failure: Exception) {
            log.error(
                "A listener of the event store failed on event {}. The event stays stored, and the other listeners still hear it. Fix the listener that threw. A stream that resumes with Last-Event-ID below its id sends it again. The cause follows.",
                stored.id,
                failure,
            )
        }
    }

    override fun after(product: String, afterId: Long): List<StoredEvent> =
        synchronized(this) { events.filter { it.product == product && it.id > afterId } }

    override fun subscribe(listener: (StoredEvent) -> Unit): AutoCloseable {
        synchronized(this) { listeners += listener }
        return AutoCloseable { synchronized(this) { listeners -= listener } }
    }

    private companion object {
        const val ID_ROOM_PER_MILLISECOND = 1_000_000L
    }
}
