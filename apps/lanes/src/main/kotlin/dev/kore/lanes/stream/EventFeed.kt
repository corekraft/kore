package dev.kore.lanes.stream

import dev.kore.lanes.LanesSettings
import java.io.IOException
import org.slf4j.LoggerFactory

class EventFeed(
    private val store: EventStore,
    private val product: String,
    afterId: Long,
    private val send: (StoredEvent) -> Unit,
    private val onSendFailed: (Exception) -> Unit,
    private val heartbeat: (() -> Unit)? = null,
    private val heartbeatIntervalMillis: Long = LanesSettings.DEFAULT_EVENT_STREAM_KEEPALIVE_INTERVAL.toMillis(),
    private val onStreamEnded: () -> Unit = {},
) : AutoCloseable {
    private var sentUpTo = afterId
    private var closed = false
    private var subscription: AutoCloseable? = null
    private var heartbeatThread: Thread? = null

    @Synchronized
    fun start() {
        subscription = store.subscribe(listener = { onStored(it) }, onEnded = onStreamEnded)
        try {
            catchUp()
        } catch (failure: Exception) {
            close()
            throw failure
        }
        startHeartbeat()
    }

    private fun startHeartbeat() {
        val pulse = heartbeat ?: return
        if (closed) return
        heartbeatThread =
            Thread.ofVirtual()
                .name("lanes-event-feed-heartbeat-$product")
                .start {
                    try {
                        while (!isClosed()) {
                            Thread.sleep(heartbeatIntervalMillis)
                            keepAlive(pulse)
                        }
                    } catch (interrupted: InterruptedException) {
                        Thread.currentThread().interrupt()
                    }
                }
    }

    @Synchronized
    private fun isClosed(): Boolean = closed

    private fun keepAlive(pulse: () -> Unit) {
        try {
            synchronized(this) {
                if (closed) return
                pulse()
            }
        } catch (failure: IOException) {
            close()
        } catch (failure: IllegalStateException) {
            close()
        } catch (failure: Exception) {
            log.error(
                "Sending the keepalive of product {} failed. The feed stays open. If the same keepalive fails again, repair the cause in this log.",
                product,
                failure,
            )
        }
    }

    @Synchronized
    private fun onStored(stored: StoredEvent) {
        if (closed || stored.product != product || stored.id <= sentUpTo) return
        catchUp()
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
                    log.error("Sending event {} of product {} failed. Lanes ends the stream of this caller. The caller connects again with Last-Event-ID. If the same event fails again, repair the cause in this log.", event.id, product, failure)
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
        heartbeatThread?.interrupt()
        heartbeatThread = null
        subscription?.close()
    }

    private companion object {
        val STREAMED_KINDS = setOf("slot-free", "wake", "state-too-old")
        val log = LoggerFactory.getLogger("dev.kore.lanes.stream")
    }
}
