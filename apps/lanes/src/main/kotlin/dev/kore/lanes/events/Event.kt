package dev.kore.lanes.events

data class Event(
    val id: String,
    val kind: String,
    val at: String,
    val detail: Map<String, Any?>,
)

fun interface EventHandler {
    fun handle(event: Event)
}

sealed interface EventResult {
    data object Accepted : EventResult

    data class Refused(val code: String, val message: String) : EventResult
}

interface EventPort {
    fun subscribe(handler: EventHandler)

    fun accept(event: Event): EventResult
}
