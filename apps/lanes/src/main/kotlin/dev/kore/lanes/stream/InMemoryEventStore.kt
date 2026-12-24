package dev.kore.lanes.stream

import java.time.Clock

class InMemoryEventStore(clock: Clock = Clock.systemUTC()) : EventStore {
    private val events = mutableListOf<StoredEvent>()
    private val listeners = mutableListOf<(StoredEvent) -> Unit>()
    private var lastId: Long = clock.millis() * ID_ROOM_PER_MILLISECOND

    override fun append(event: NewEvent): StoredEvent {
        val stored: StoredEvent
        val notify: List<(StoredEvent) -> Unit>
        synchronized(this) {
            lastId += 1
            stored = StoredEvent(lastId, event.kind, event.product, event.at, event.detail)
            events += stored
            notify = listeners.toList()
        }
        notify.forEach { it(stored) }
        return stored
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
