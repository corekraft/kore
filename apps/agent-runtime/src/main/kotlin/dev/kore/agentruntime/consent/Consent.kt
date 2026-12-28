package dev.kore.agentruntime.consent

import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.time.format.DateTimeParseException
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class Consent(
    val number: Int,
    val person: String,
    val sandbox: String,
    val clients: Set<String>,
    val start: Instant,
    val end: Instant,
    val maxTickets: Int,
) {
    companion object {
        const val MOST_TICKETS = 25
        private val mapper = JsonMapper.builder().build()

        fun read(path: String): Consent? {
            if (path.isBlank()) return null
            val file = Path.of(path)
            if (!Files.exists(file)) return null
            return try {
                parse(Files.readString(file))
            } catch (unreadable: IOException) {
                throw IllegalStateException("The consent file $path cannot be read. Mount it, or leave agent-runtime.consent.file empty.", unreadable)
            } catch (invalid: IllegalArgumentException) {
                throw IllegalStateException("The consent file $path is not usable: ${invalid.message}", invalid)
            }
        }

        fun parse(text: String): Consent {
            require(text.isNotBlank()) { "It is empty. Write one JSON object with the fields number, person, sandbox, clients, start, end and maxTickets." }
            val node = try {
                mapper.readTree(text)
            } catch (invalid: JacksonException) {
                throw IllegalArgumentException("It is not JSON. Write one JSON object with the fields number, person, sandbox, clients, start, end and maxTickets.", invalid)
            }
            val number = node.whole("number", 1, "a whole number from 1 up, such as 1")
            val maxTickets = node.whole("maxTickets", 1, "a whole number from 1 to $MOST_TICKETS, such as $MOST_TICKETS")
            require(maxTickets <= MOST_TICKETS) {
                "The consent sets maxTickets to $maxTickets, which is more than $MOST_TICKETS. Set maxTickets from 1 to $MOST_TICKETS."
            }
            val start = node.instant("start")
            val end = node.instant("end")
            require(end.isAfter(start)) { "The consent ends at $end, which is not after its start $start. Set end later than start." }
            return Consent(
                number = number,
                person = node.text("person"),
                sandbox = node.text("sandbox"),
                clients = node.clients(),
                start = start,
                end = end,
                maxTickets = maxTickets,
            )
        }

        private fun JsonNode.whole(field: String, least: Int, hint: String): Int {
            val value = path(field)
            require(value.isInt && value.asInt() >= least) { "The consent field $field is not valid. Write it as $hint." }
            return value.asInt()
        }

        private fun JsonNode.text(field: String): String {
            val value = path(field)
            require(value.isString && value.asString().isNotBlank()) { "The consent field $field is missing or empty. Write it as a name, such as made-up-name." }
            return value.asString()
        }

        private fun JsonNode.instant(field: String): Instant {
            val value = text(field)
            return try {
                Instant.parse(value)
            } catch (invalid: DateTimeParseException) {
                throw IllegalArgumentException("The consent field $field is $value, which is not a time. Write it in UTC, such as 2027-01-10T09:00:00Z.", invalid)
            }
        }

        private fun JsonNode.clients(): Set<String> {
            val list = path("clients")
            require(list.isArray && list.size() > 0) { "The consent names no client. Write the field clients as a list of exact client ids, such as [\"agent-nonprod-lane\"]." }
            return list.values().map { client ->
                require(client.isString && client.asString().isNotBlank()) { "The field clients holds a value that is not a client id. Write each client id as text." }
                client.asString()
            }.toSet()
        }
    }
}
