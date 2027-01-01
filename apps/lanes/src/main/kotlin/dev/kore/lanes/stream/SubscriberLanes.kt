package dev.kore.lanes.stream

import java.util.concurrent.ArrayBlockingQueue
import org.slf4j.LoggerFactory

internal const val LANE_CAPACITY = 1000

private val log = LoggerFactory.getLogger("dev.kore.lanes.stream")

private object Stop

internal class SubscriberLanes {
    private val lock = Any()
    private val lanes = mutableListOf<SubscriberLane>()

    fun subscribe(listener: (StoredEvent) -> Unit, onEnded: () -> Unit): AutoCloseable {
        val lane = SubscriberLane(listener, onEnded)
        synchronized(lock) { lanes += lane }
        lane.start()
        return AutoCloseable {
            synchronized(lock) { lanes -= lane }
            lane.stop()
        }
    }

    fun publish(stored: StoredEvent) {
        synchronized(lock) {
            val full = lanes.filterNot { it.offer(stored) }
            lanes.removeAll(full)
            full.forEach { it.end() }
        }
    }

    private class SubscriberLane(
        private val listener: (StoredEvent) -> Unit,
        private val onEnded: () -> Unit,
    ) {
        private val queue = ArrayBlockingQueue<Any>(LANE_CAPACITY)
        private val worker =
            Thread.ofVirtual().name("lanes-event-listener").unstarted { deliver() }

        fun start() {
            worker.start()
        }

        fun offer(stored: StoredEvent): Boolean = queue.offer(stored)

        fun stop() {
            queue.clear()
            queue.offer(Stop)
        }

        fun end() {
            log.warn(
                "Lanes ends the stream of a caller, because its lane is full with {} events it has not read yet. The caller connects again with Last-Event-ID and loses no event. A caller that reads slowly fills its lane: fix the caller that reads slowly.",
                LANE_CAPACITY,
            )
            stop()
            Thread.ofVirtual().name("lanes-event-end").start { notifyEnded() }
        }

        private fun deliver() {
            while (true) {
                val item =
                    try {
                        queue.take()
                    } catch (interrupted: InterruptedException) {
                        Thread.currentThread().interrupt()
                        return
                    }
                when (item) {
                    Stop -> return
                    is StoredEvent -> notifyOne(item)
                }
            }
        }

        private fun notifyOne(stored: StoredEvent) {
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

        private fun notifyEnded() {
            try {
                onEnded()
            } catch (failure: Exception) {
                log.error(
                    "Ending the stream of a caller failed after its lane filled. The caller connects again with Last-Event-ID. Fix the cause that follows.",
                    failure,
                )
            }
        }
    }
}
