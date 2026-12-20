package dev.kore.lanes.events

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

object FixtureEvents {
    private const val RESOURCE = "/events/fixtures.json"

    fun load(): List<Event> {
        val text =
            checkNotNull(FixtureEvents::class.java.getResource(RESOURCE)) {
                "No fixture file at $RESOURCE on the test classpath. Put the file at apps/lanes/src/test/resources/events/fixtures.json."
            }.readText()
        val root = JsonMapper.builder().build().readTree(text)
        check(root.isArray) { "The fixture file at $RESOURCE must hold a JSON array of events." }
        return buildList {
            for (node in root) {
                add(eventOf(node))
            }
        }
    }

    private fun eventOf(node: JsonNode): Event =
        Event(
            id = node.get("id").asString(),
            kind = node.get("kind").asString(),
            at = node.get("at").asString(),
            detail = node.get("detail").properties().associate { (name, value) -> name to valueOf(value) },
        )

    private fun valueOf(value: JsonNode): Any? =
        when {
            value.isNull -> null
            value.isNumber -> value.asInt()
            value.isString -> value.asString()
            else -> throw IllegalStateException("A fixture detail value must be a whole number, text or null. Change it in the fixture file.")
        }
}
