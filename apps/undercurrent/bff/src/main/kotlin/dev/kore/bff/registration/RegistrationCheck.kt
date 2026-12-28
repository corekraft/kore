package dev.kore.bff.registration

import dev.kore.bff.cockpit.escapePointerToken
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeParseException
import tools.jackson.databind.JsonNode

data class RegistrationRefusal(
    val pointer: String,
    val rule: String,
    val fix: String,
)

private const val FIRST_PRINTABLE_CHARACTER = 0x20
private const val FIRST_YEAR = 1
private const val CONTROL_CHARACTER_RULE = "no-control-character"
private const val CONTROL_CHARACTER_FIX =
    "Remove the control character, such as a NUL, from the text. Send plain text."
private const val OBSERVED_AT_POINTER = "/observedAt"
private const val UNREADABLE_RULE = "observed-at-unreadable"
private const val UNREADABLE_FIX =
    "Send observedAt as a UTC time with at most nine digits after the point, ending in Z."
private const val YEAR_RULE = "observed-at-year"
private const val YEAR_FIX =
    "Send observedAt with a year from 0001 on, as a UTC time that ends in Z."
private const val FUTURE_RULE = "observed-at-in-future"
private const val FUTURE_FIX =
    "Send the time of the observation, which is at most five minutes ahead of the server clock."
private val MAX_CLOCK_SKEW: Duration = Duration.ofMinutes(5)

object RegistrationCheck {
    fun check(
        json: JsonNode,
        now: Instant,
    ): List<RegistrationRefusal> = walk(json, "") + observedAtRefusals(json, now)

    private fun observedAtRefusals(
        json: JsonNode,
        now: Instant,
    ): List<RegistrationRefusal> {
        val text = json.get("observedAt")?.takeIf { it.isString }?.asString()
        return if (text == null) emptyList() else refusalsOfObservedAt(text, now)
    }

    private fun instantOrNull(text: String): Instant? =
        try {
            Instant.parse(text)
        } catch (_: DateTimeParseException) {
            null
        }

    private fun refusalsOfObservedAt(
        text: String,
        now: Instant,
    ): List<RegistrationRefusal> {
        val observed =
            instantOrNull(text)
                ?: return listOf(
                    RegistrationRefusal(OBSERVED_AT_POINTER, UNREADABLE_RULE, UNREADABLE_FIX)
                )
        return when {
            observed.atOffset(ZoneOffset.UTC).year < FIRST_YEAR -> {
                listOf(RegistrationRefusal(OBSERVED_AT_POINTER, YEAR_RULE, YEAR_FIX))
            }

            observed.isAfter(now.plus(MAX_CLOCK_SKEW)) -> {
                listOf(RegistrationRefusal(OBSERVED_AT_POINTER, FUTURE_RULE, FUTURE_FIX))
            }

            else -> {
                emptyList()
            }
        }
    }

    private fun walk(
        node: JsonNode,
        pointer: String,
    ): List<RegistrationRefusal> =
        when {
            node.isString -> {
                listOfNotNull(refusalFor(node.asString(), pointer))
            }

            node.isObject -> {
                node.properties().flatMap { property ->
                    val child = pointer + "/" + escapePointerToken(property.key)
                    listOfNotNull(refusalFor(property.key, pointer)) + walk(property.value, child)
                }
            }

            node.isArray -> {
                node.mapIndexed { index, child -> walk(child, "$pointer/$index") }.flatten()
            }

            else -> {
                emptyList()
            }
        }

    private fun refusalFor(
        text: String,
        pointer: String,
    ): RegistrationRefusal? =
        if (text.any { it.code < FIRST_PRINTABLE_CHARACTER }) {
            RegistrationRefusal(pointer, CONTROL_CHARACTER_RULE, CONTROL_CHARACTER_FIX)
        } else {
            null
        }
}
