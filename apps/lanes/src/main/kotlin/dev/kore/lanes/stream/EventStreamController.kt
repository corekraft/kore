package dev.kore.lanes.stream

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import java.io.IOException
import org.springframework.http.HttpHeaders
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
    @GetMapping("/events/stream")
    fun stream(
        @RequestParam product: String,
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestHeader(LAST_EVENT_ID, required = false) lastEventId: String?,
    ): ResponseEntity<*> {
        if (!isOn(FlagGatedEventStore.FLAG, flags)) return ResponseEntity.notFound().build<Any>()
        val verdict = gate.check(authorization, READ_SCOPE)
        if (verdict is GateVerdict.Refused) return ResponseEntity.status(verdict.status).body(verdict.error)
        val afterId =
            if (lastEventId == null) 0L else lastEventId.toLongOrNull()?.takeIf { it >= 0 }
                ?: return ResponseEntity.badRequest().body(invalidLastEventId(lastEventId))
        return ResponseEntity.ok(streamOf(product, afterId))
    }

    private fun streamOf(product: String, afterId: Long): SseEmitter {
        val emitter = SseEmitter(NO_TIMEOUT)
        var sentUpTo = afterId
        fun send(events: List<StoredEvent>) {
            synchronized(emitter) {
                for (event in events) {
                    if (event.id <= sentUpTo) continue
                    try {
                        emitter.send(SseEmitter.event().id(event.id.toString()).name(event.kind).data(MAPPER.writeValueAsString(bodyOf(event))))
                    } catch (failure: IOException) {
                        return
                    }
                    sentUpTo = event.id
                }
            }
        }
        val subscription = store.subscribe { event -> if (event.product == product) send(listOf(event)) }
        emitter.onCompletion { subscription.close() }
        emitter.onTimeout { subscription.close() }
        emitter.onError { subscription.close() }
        send(store.after(product, afterId))
        return emitter
    }

    private fun bodyOf(event: StoredEvent): Map<String, Any?> =
        linkedMapOf(
            "id" to event.id,
            "kind" to event.kind,
            "product" to event.product,
            "at" to event.at,
            "detail" to event.detail,
        )

    private fun invalidLastEventId(value: String): ErrorBody =
        ErrorBody(
            code = "last-event-id-invalid",
            message = "The header Last-Event-ID holds `$value`, which is not a whole number of zero or more. Lanes reads it as the id of the last event that the caller holds.",
            next = "Send the id of an event from the stream as a whole number, or leave the header out to read from the start.",
        )

    private companion object {
        const val LAST_EVENT_ID = "Last-Event-ID"
        const val READ_SCOPE = "read"
        const val NO_TIMEOUT = -1L
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}
