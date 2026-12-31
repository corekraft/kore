package dev.kore.lanes.stream

import java.time.Clock

class InMemoryEventStore(clock: Clock = Clock.systemUTC()) : EventStore {
    private val events = mutableListOf<StoredEvent>()
    private val lanes = SubscriberLanes()
    private val byKey = mutableMapOf<String, StoredEvent>()
    private var lastId: Long = clock.millis() * ID_ROOM_PER_MILLISECOND

    override fun append(event: NewEvent): StoredEvent {
        synchronized(this) {
            event.key?.let { key -> byKey[key] }?.let { earlier ->
                if (earlier.sameContentAs(event)) return earlier
                throw IllegalArgumentException(
                    "The request key \"${event.key}\" was used for an event with other content. Send the same content with that key, or send the new content with a new key.",
                )
            }
            lastId += 1
            val stored = StoredEvent(lastId, event.kind, event.product, event.at, event.detail)
            events += stored
            event.key?.let { byKey[it] = stored }
            lanes.publish(stored)
            return stored
        }
    }

    private fun StoredEvent.sameContentAs(event: NewEvent): Boolean =
        kind == event.kind && product == event.product && at == event.at && detail == event.detail

    override fun after(product: String, afterId: Long): List<StoredEvent> =
        synchronized(this) { events.filter { it.product == product && it.id > afterId } }

    override fun subscribe(listener: (StoredEvent) -> Unit, onEnded: () -> Unit): AutoCloseable =
        lanes.subscribe(listener, onEnded)

    private companion object {
        const val ID_ROOM_PER_MILLISECOND = 1_000_000L
    }
}
