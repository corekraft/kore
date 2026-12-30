package dev.kore.lanes.stream

import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import org.slf4j.LoggerFactory

class EventFeed(
    private val store: EventStore,
    private val product: String,
    afterId: Long,
    private val send: (StoredEvent) -> Unit,
    private val onSendFailed: (Exception) -> Unit,
    private val heartbeat: (() -> Unit)? = null,
    private val heartbeatIntervalMillis: Long = DEFAULT_HEARTBEAT_INTERVAL_MILLIS,
) : AutoCloseable {
    private var sentUpTo = afterId
    private var closed = false
    private var subscription: AutoCloseable? = null
    private var heartbeatTask: ScheduledFuture<*>? = null

    @Synchronized
    fun start() {
        subscription = store.subscribe { catchUp() }
        try {
            catchUp()
        } catch (failure: Exception) {
            close()
            throw failure
        }
        scheduleHeartbeat()
    }

    private fun scheduleHeartbeat() {
        val pulse = heartbeat ?: return
        if (closed) return
        heartbeatTask =
            HEARTBEATS.scheduleAtFixedRate(
                { keepAlive(pulse) },
                heartbeatIntervalMillis,
                heartbeatIntervalMillis,
                TimeUnit.MILLISECONDS,
            )
    }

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
        heartbeatTask?.cancel(false)
        heartbeatTask = null
        subscription?.close()
    }

    private companion object {
        const val DEFAULT_HEARTBEAT_INTERVAL_MILLIS = 500L
        val STREAMED_KINDS = setOf("slot-free", "wake", "state-too-old")
        val log = LoggerFactory.getLogger("dev.kore.lanes.stream")
        val HEARTBEATS: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor { task ->
            Thread(task, "lanes-event-feed-heartbeat").apply { isDaemon = true }
        }
    }
}
