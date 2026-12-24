package dev.kore.agentruntime.result

import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.util.Base64

class RelayAnswer(
    val status: Int,
    val body: ByteArray,
)

fun interface RelayTransport {
    fun send(
        sandboxId: String,
        method: String,
        path: String,
        body: ByteArray?,
        answerLimit: Int,
    ): RelayAnswer
}

sealed interface WorkState {
    data object Working : WorkState

    data class Waiting(val wait: Int) : WorkState

    data object NotStarted : WorkState

    data class Ended(val changes: List<FileChange>) : WorkState

    data object TooLarge : WorkState

    data object Unreadable : WorkState

    data object Busy : WorkState

    data object Unknown : WorkState

    data object AskAgain : WorkState

    data object SourceTooLarge : WorkState
}

class RelayClient(private val relay: RelayTransport) {
    fun start(
        sandboxId: String,
        ticket: Int,
        text: String,
        source: ByteArray,
    ): WorkState {
        val body =
            mapper.writeValueAsBytes(mapOf("ticket" to text, "source" to Base64.getEncoder().encodeToString(source)))
        if (body.size > REQUEST_LIMIT) return WorkState.SourceTooLarge
        return call(sandboxId, "PUT", ticket, body) { state(sandboxId, ticket) }
    }

    fun state(
        sandboxId: String,
        ticket: Int,
    ): WorkState = call(sandboxId, "GET", ticket, null) { ended(it.path("changes")) }

    private fun call(
        sandboxId: String,
        method: String,
        ticket: Int,
        body: ByteArray?,
        whenEnded: (JsonNode) -> WorkState,
    ): WorkState {
        val answer = relay.send(sandboxId, method, "/work/$ticket", body, ANSWER_LIMIT)
        return when (answer.status) {
            OK -> stateIn(answer.body, whenEnded)
            BAD_REQUEST -> WorkState.NotStarted
            PAYLOAD_TOO_LARGE -> WorkState.SourceTooLarge
            NOT_FOUND -> WorkState.Unknown
            CONFLICT -> WorkState.Busy
            else -> WorkState.AskAgain
        }
    }

    private fun stateIn(
        body: ByteArray,
        whenEnded: (JsonNode) -> WorkState,
    ): WorkState {
        if (body.size > ANSWER_LIMIT) return WorkState.TooLarge
        val answer =
            try {
                mapper.readTree(body)
            } catch (_: JacksonException) {
                return WorkState.Unreadable
            }
        return when (text(answer, "state")) {
            "working" -> WorkState.Working
            "waiting" -> waiting(answer.path("wait"))
            "notStarted" -> WorkState.NotStarted
            "tooLarge" -> WorkState.TooLarge
            "ended" -> whenEnded(answer)
            else -> WorkState.Unreadable
        }
    }

    private fun waiting(wait: JsonNode): WorkState =
        if (wait.isIntegralNumber) WorkState.Waiting(wait.asInt()) else WorkState.Unreadable

    private fun ended(changes: JsonNode): WorkState {
        if (!changes.isArray) return WorkState.Unreadable
        val read = changes.values().map(::change)
        val complete = read.filterNotNull()
        return if (complete.size == read.size) WorkState.Ended(complete) else WorkState.Unreadable
    }

    private fun change(entry: JsonNode): FileChange? {
        val path = text(entry, "path") ?: return null
        if (entry.path("deleted").let { it.isBoolean && it.asBoolean() }) return DeletedFile(path)
        val mode = text(entry, "mode") ?: return null
        val content = text(entry, "content") ?: return null
        return try {
            WrittenFile(path, mode, Base64.getDecoder().decode(content))
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun text(
        node: JsonNode,
        field: String,
    ): String? = node.path(field).let { if (it.isString) it.asString() else null }

    private companion object {
        const val OK = 200
        const val BAD_REQUEST = 400
        const val PAYLOAD_TOO_LARGE = 413
        const val NOT_FOUND = 404
        const val CONFLICT = 409
        const val ANSWER_LIMIT = 8 * 1024 * 1024
        const val REQUEST_LIMIT = 32 * 1024 * 1024
        val mapper: JsonMapper = JsonMapper.builder().build()
    }
}
