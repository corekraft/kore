package dev.kore.lanes.stream

class InMemoryEventStore : EventStore {
    private val events = mutableListOf<StoredEvent>()
    private val listeners = mutableListOf<(StoredEvent) -> Unit>()

    override fun append(event: NewEvent): StoredEvent {
        val stored: StoredEvent
        val notify: List<(StoredEvent) -> Unit>
        synchronized(this) {
            stored = StoredEvent(events.size + 1L, event.kind, event.product, event.at, event.detail)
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
}
