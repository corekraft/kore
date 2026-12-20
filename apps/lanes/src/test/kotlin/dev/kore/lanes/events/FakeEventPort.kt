package dev.kore.lanes.events

class FakeEventPort : EventPort {
    private val handlers = mutableListOf<EventHandler>()

    override fun subscribe(handler: EventHandler) {
        handlers += handler
    }

    override fun accept(event: Event): EventResult {
        EventValidator.refusalOf(event)?.let { return it }
        handlers.forEach { it.handle(event) }
        return EventResult.Accepted
    }

    fun push(events: List<Event>): List<EventResult> = events.map { accept(it) }
}
