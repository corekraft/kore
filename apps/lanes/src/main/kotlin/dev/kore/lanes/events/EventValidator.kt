package dev.kore.lanes.events

import java.time.Instant

object EventValidator {
    fun refusalOf(event: Event): EventResult.Refused? {
        val fields =
            EventKinds.fieldsOf(event.kind)
                ?: return refuse(
                    "event-kind-unknown",
                    "Event \"${event.id}\" has the kind \"${event.kind}\", which is none of the ${EventKinds.names.size} kinds. Use one of: ${EventKinds.names.joinToString(", ")}.",
                )
        if (event.id.isBlank()) {
            return refuse("event-field-invalid", "An event has an id that is empty. Give each event an id that is not empty, such as the delivery id of its source.")
        }
        if (!isUtcTime(event.at)) {
            return refuse(
                "event-field-invalid",
                "Event \"${event.id}\" has the time \"${event.at}\", which is not a UTC time. Write the time in ISO 8601 and end it with Z, such as 2026-12-20T09:00:00Z.",
            )
        }
        fields.keys.firstOrNull { it !in event.detail }?.let { name ->
            return refuse(
                "event-field-missing",
                "Event \"${event.id}\" of kind \"${event.kind}\" has no detail field \"$name\". Give it each field of the kind: ${fields.keys.joinToString(", ")}. Use null for a field that has no value.",
            )
        }
        event.detail.keys.firstOrNull { it !in fields }?.let { name ->
            return refuse(
                "event-field-unknown",
                "Event \"${event.id}\" of kind \"${event.kind}\" has the detail field \"$name\", which the kind does not declare. Use only: ${fields.keys.joinToString(", ")}.",
            )
        }
        for ((name, type) in fields) {
            val value = event.detail[name]
            if (!type.accepts(value)) {
                return refuse(
                    "event-field-invalid",
                    "Event \"${event.id}\" of kind \"${event.kind}\" has the detail field \"$name\" with the value \"$value\", but the field needs ${type.describe()}. Change the value in the event.",
                )
            }
        }
        return null
    }

    private fun isUtcTime(text: String): Boolean = text.endsWith("Z") && runCatching { Instant.parse(text) }.isSuccess

    private fun refuse(code: String, message: String): EventResult.Refused = EventResult.Refused(code, message)
}
