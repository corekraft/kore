package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxFiles
import dev.kore.agentruntime.sandbox.StartFileRefused

class StartWork private constructor(
    val ticket: Int,
    val brief: String,
    val state: String,
) {
    companion object {
        private val FIELDS = setOf("ticket", "brief", "state")

        fun of(work: Map<String, Any?>): StartWork {
            work.keys.firstOrNull { it !in FIELDS }?.let { field ->
                throw FieldInvalid(
                    field,
                    "The object work holds the field $field, which the start does not take. " +
                        "Send only the fields ticket, brief and state, such as {\"ticket\": 1234, \"brief\": \"Fix the page.\"}.",
                )
            }
            val ticket = work["ticket"]
            if (ticket !is Int || ticket < 1) {
                throw FieldInvalid(
                    "ticket",
                    "The field ticket in work is missing or not a positive whole number. " +
                        "Send a whole number from 1 up, such as {\"ticket\": 1234}.",
                )
            }
            val brief = work["brief"]
            if (brief !is String || brief.isBlank()) {
                throw FieldInvalid(
                    "brief",
                    "The field brief in work is missing or empty. Send the text of the brief, " +
                        "such as {\"brief\": \"Fix the sign-in page.\"}.",
                )
            }
            val state = when (val raw = work["state"]) {
                null -> ""
                is String -> raw
                else -> throw FieldInvalid(
                    "state",
                    "The field state in work is not text. Send the state as one string, or leave it out.",
                )
            }
            checked("brief", brief)
            checked("state", state)
            return StartWork(ticket, brief, state)
        }

        private fun checked(field: String, text: String) {
            try {
                SandboxFiles.checkText(field, text)
            } catch (refused: StartFileRefused) {
                throw FieldInvalid(refused.field, refused.message.orEmpty())
            }
        }
    }
}
