package dev.kore.lanes.stream

import java.io.IOException
import org.slf4j.LoggerFactory

class EventFeed(
    private val store: EventStore,
    private val product: String,
    afterId: Long,
    private val send: (StoredEvent) -> Unit,
    private val onSendFailed: (Exception) -> Unit,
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
                    log.error("Sending event {} of product {} failed. The feed ends the response. The caller connects again with Last-Event-ID. If the same event fails again, repair the cause in this log.", event.id, product, failure)
                    close()
                    onSendFailed(failure)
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
        val log = LoggerFactory.getLogger("dev.kore.lanes.stream")
    }
}
