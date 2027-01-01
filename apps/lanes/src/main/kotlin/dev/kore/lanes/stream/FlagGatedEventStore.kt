package dev.kore.lanes.stream

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn

class FlagGatedEventStore(
    private val flags: FlagSource,
    private val inner: EventStore,
) : EventStore {
    override fun append(event: NewEvent): StoredEvent? = if (isOn(FLAG, flags)) inner.append(event) else null

    override fun after(product: String, afterId: Long): List<StoredEvent> =
        if (isOn(FLAG, flags)) inner.after(product, afterId) else emptyList()

    override fun subscribe(listener: (StoredEvent) -> Unit, onEnded: () -> Unit): AutoCloseable =
        if (isOn(FLAG, flags)) inner.subscribe(listener, onEnded) else AutoCloseable {}

    companion object {
        const val FLAG = "lanes-weights"
    }
}
