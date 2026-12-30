package dev.kore.lanes.stream

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter
import tools.jackson.databind.json.JsonMapper

@RestController
class EventStreamController(
    private val store: EventStore,
    private val gate: BearerGate,
    private val flags: FlagSource,
) {
    private val openStreams = OpenStreams(MAX_OPEN_STREAMS)

    @GetMapping("/events/stream")
    fun stream(
        @RequestParam(required = false) product: String?,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(LAST_EVENT_ID, required = false) lastEventId: String?,
    ): ResponseEntity<*> {
        if (!isOn(FlagGatedEventStore.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) {
            return ResponseEntity.status(verdict.status).contentType(MediaType.APPLICATION_JSON).body(verdict.error)
        }
        val slug = product?.takeIf { SLUG.matches(it) }
            ?: return ResponseEntity.badRequest().contentType(MediaType.APPLICATION_JSON).body(missingOrBadProduct(product))
        val afterId =
            if (lastEventId == null) 0L else lastEventId.toLongOrNull()?.takeIf { it >= 0 }
                ?: return ResponseEntity.badRequest().contentType(MediaType.APPLICATION_JSON).body(invalidLastEventId(lastEventId))
        if (!openStreams.tryOpen()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).contentType(MediaType.APPLICATION_JSON).body(tooManyStreams())
        }
        return ResponseEntity.ok(streamOf(slug, afterId))
    }

    private fun streamOf(product: String, afterId: Long): SseEmitter {
        val emitter = SseEmitter(NO_TIMEOUT)
        val keepAlives = Executors.newSingleThreadScheduledExecutor { task -> Thread(task, "lanes-stream-keep-alive").apply { isDaemon = true } }
        val feed =
            EventFeed(store, product, afterId, { event ->
                synchronized(emitter) {
                    emitter.send(SseEmitter.event().id(event.id.toString()).name(event.kind).data(MAPPER.writeValueAsString(bodyOf(event))))
                }
            }, { error ->
                emitter.completeWithError(error)
            })
        val ended = AtomicBoolean(false)
        val endStream = {
            if (ended.compareAndSet(false, true)) {
                keepAlives.shutdownNow()
                feed.close()
                openStreams.release()
            }
        }
        emitter.onCompletion { endStream() }
        emitter.onTimeout { endStream() }
        emitter.onError { endStream() }
        keepAlives.scheduleAtFixedRate({ keepAlive(emitter, feed) }, KEEP_ALIVE_SECONDS, KEEP_ALIVE_SECONDS, TimeUnit.SECONDS)
        try {
            feed.start()
        } catch (failure: Exception) {
            endStream()
            throw failure
        }
        return emitter
    }

    private fun keepAlive(emitter: SseEmitter, feed: EventFeed) {
        try {
            synchronized(emitter) { emitter.send(SseEmitter.event().comment(KEEP_ALIVE)) }
        } catch (failure: Exception) {
            feed.close()
            emitter.completeWithError(failure)
        }
    }

    private fun bodyOf(event: StoredEvent): Map<String, Any?> =
        linkedMapOf(
            "id" to event.id.toString(),
            "kind" to event.kind,
            "product" to event.product,
            "at" to event.at,
            "detail" to event.detail,
        )

    private fun missingOrBadProduct(product: String?): ErrorBody =
        ErrorBody(
            code = "bad-request",
            message = if (product == null) {
                "The query product is missing. Lanes streams the events of one product, named in the query."
            } else {
                "The query product `$product` is not a slug. A slug holds lower-case letters, digits and hyphens, such as alpha."
            },
            next = "Send the query `?product=<slug>`, for example `?product=alpha`.",
        )

    private fun invalidLastEventId(value: String): ErrorBody =
        ErrorBody(
            code = "bad-request",
            message = "The header Last-Event-ID holds `$value`, which is not a whole number of zero or more. Lanes reads it as the id of the last event that the caller holds.",
            next = "Send the id of an event from the stream as a whole number, or leave the header out to read from the start.",
        )

    private fun tooManyStreams(): ErrorBody =
        ErrorBody(
            code = "too-many-streams",
            message = "Lanes already holds $MAX_OPEN_STREAMS open event streams, which is the most it allows at once. Lanes refused this stream.",
            next = "Close a stream that you no longer read, then connect again. Lanes admits a new stream when one of the open streams ends.",
        )

    private companion object {
        const val LAST_EVENT_ID = "Last-Event-ID"
        const val READ_SCOPE = "read"
        const val NO_TIMEOUT = -1L
        const val MAX_OPEN_STREAMS = 64
        const val KEEP_ALIVE_SECONDS = 20L
        const val KEEP_ALIVE = "keep-alive"
        val SLUG = Regex("[a-z0-9]+(-[a-z0-9]+)*")
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}

internal class OpenStreams(private val limit: Int) {
    private val count = AtomicInteger()

    fun tryOpen(): Boolean {
        while (true) {
            val open = count.get()
            if (open >= limit) return false
            if (count.compareAndSet(open, open + 1)) return true
        }
    }

    fun release() {
        count.decrementAndGet()
    }
}
