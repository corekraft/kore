package dev.kore.lanes.stream

data class NewEvent(
    val kind: String,
    val product: String,
    val at: String,
    val detail: Map<String, Any?>,
    val key: String? = null,
)

data class StoredEvent(
    val id: Long,
    val kind: String,
    val product: String,
    val at: String,
    val detail: Map<String, Any?>,
)

interface EventStore {
    fun append(event: NewEvent): StoredEvent?

    fun after(product: String, afterId: Long): List<StoredEvent>

    fun subscribe(listener: (StoredEvent) -> Unit, onEnded: () -> Unit = {}): AutoCloseable
}
