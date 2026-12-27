package dev.kore.lanes.stream

import java.io.IOException

class EventFeed(
    private val store: EventStore,
    private val product: String,
    afterId: Long,
    private val send: (StoredEvent) -> Unit,
) : AutoCloseable {
    private var sentUpTo = afterId
    private var closed = false
    private var subscription: AutoCloseable? = null

    @Synchronized
    fun start() {
        subscription = store.subscribe { catchUp() }
        try {
            catchUp()
        } catch (failure: Exception) {
            close()
            throw failure
        }
    }

    @Synchronized
    fun catchUp() {
        if (closed) return
        for (event in store.after(product, sentUpTo)) {
            if (event.kind in STREAMED_KINDS) {
                try {
                    send(event)
                } catch (failure: IOException) {
                    close()
                    return
                } catch (failure: IllegalStateException) {
                    close()
                    return
                }
            }
            sentUpTo = event.id
        }
    }

    @Synchronized
    override fun close() {
        if (closed) return
        closed = true
        subscription?.close()
    }

    private companion object {
        val STREAMED_KINDS = setOf("slot-free", "wake", "state-too-old")
    }
}
