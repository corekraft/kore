package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.result.DeletedFile
import dev.kore.agentruntime.result.FileChange
import dev.kore.agentruntime.result.WrittenFile
import dev.kore.agentruntime.work.KNOWN_RELAY_CAUSES
import dev.kore.agentruntime.work.RelayErrored
import dev.kore.agentruntime.work.RelayFailed
import dev.kore.agentruntime.work.RelayRefused
import dev.kore.agentruntime.work.RelayState
import dev.kore.agentruntime.work.WorkRelay
import java.io.IOException
import java.util.Base64
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private const val ANSWER_LIMIT = 9 * 1024 * 1024
private const val WORK_ROUTE = "/work/"
private const val OK = 200
private const val NOT_FOUND = 404
private const val SERVER_ERROR = 500
private val CLIENT_ERRORS = 400..499

class RouterWorkRelay(
    private val channel: RouterChannel,
    private val requirePolicy: (String) -> Unit,
) : WorkRelay {
    private val json = JsonMapper.builder().build()
    private val log = LoggerFactory.getLogger(RouterWorkRelay::class.java)

    override fun start(sandbox: String, ticket: String, archive: ByteArray, run: Int): RelayState {
        val body = json.writeValueAsBytes(
            mapOf("ticket" to ticket, "source" to Base64.getEncoder().encodeToString(archive)),
        )
        val headers = listOf("Content-Type: application/json", "Content-Length: ${body.size}", "Connection: close")
        return route(sandbox, "PUT $WORK_ROUTE$run", headers, body) { answer ->
            when (answer.status) {
                OK -> {
                    val node = bodyOf(answer)
                    if (endedWithoutChanges(node)) RelayState.Working else state(node)
                }
                in CLIENT_ERRORS -> {
                    val code = refusalCode(answer)
                    log.warn(
                        "The relay answered status {} to the start with cause {}, so the start is refused",
                        answer.status,
                        code ?: "unknown",
                    )
                    throw RelayRefused(answer.status, code)
                }
                SERVER_ERROR -> {
                    log.warn("The relay answered status {} to the start, so the start failed", answer.status)
                    throw RelayErrored()
                }
                else -> {
                    log.warn("The relay answered status {} to the start, which the service does not take", answer.status)
                    throw RelayFailed()
                }
            }
        }
    }

    override fun read(sandbox: String, run: Int): RelayState? =
        route(sandbox, "GET $WORK_ROUTE$run", emptyList(), ByteArray(0)) { answer ->
            when (answer.status) {
                OK -> state(bodyOf(answer))
                NOT_FOUND -> null
                else -> {
                    log.warn("The relay answered status {} to the read, which the service does not take", answer.status)
                    throw RelayFailed()
                }
            }
        }

    override fun close(sandbox: String, run: Int) {
        route(sandbox, "POST $WORK_ROUTE$run/close", listOf("Content-Length: 0", "Connection: close"), ByteArray(0)) { answer ->
            if (answer.status != OK) {
                log.warn("The relay answered status {} to the close, so the close failed", answer.status)
                throw RelayFailed()
            }
        }
    }

    private fun <T> route(sandbox: String, line: String, headers: List<String>, body: ByteArray, read: (Answer) -> T): T {
        requirePolicy(sandbox)
        return try {
            channel.exchange(actorOf(sandbox), line, headers, body, read)
        } catch (error: SubstrateFailed) {
            log.warn("The relay could not be reached, so the call failed: cause {}", error.withoutOutput)
            throw RelayFailed()
        }
    }

    private fun failed(reason: String): RelayFailed {
        log.warn("The relay answer is unusable, so the call failed: {}", reason)
        return RelayFailed()
    }

    private fun bodyOf(answer: Answer): JsonNode {
        if ("transfer-encoding" in answer.headers) throw failed("the answer is chunked")
        val length =
            answer.headers["content-length"]?.toIntOrNull()?.takeIf { it >= 0 }
                ?: throw failed("the answer has no content-length")
        val bytes = answer.rest.readNBytes(minOf(length, ANSWER_LIMIT + 1))
        if (bytes.size > ANSWER_LIMIT) throw failed("the answer is over the size limit")
        return try {
            json.readTree(bytes.decodeToString())
        } catch (error: JacksonException) {
            throw failed("the body is not JSON, cause ${error.javaClass.simpleName}")
        }
    }

    private fun refusalCode(answer: Answer): String? =
        try {
            val code = bodyOf(answer).path("code")
            if (code.isString) code.asString("").takeIf { it in KNOWN_RELAY_CAUSES } else null
        } catch (unreadable: RelayFailed) {
            null
        } catch (broken: IOException) {
            null
        }

    private fun endedWithoutChanges(node: JsonNode): Boolean =
        node.path("state").asString("") == "ended" && node.path("changes").isMissingNode

    private fun state(node: JsonNode): RelayState =
        when (node.path("state").asString("")) {
            "working" -> RelayState.Working
            "waiting" -> RelayState.Waiting
            "notStarted" -> RelayState.NotStarted
            "unreadable" -> RelayState.Unreadable
            "tooLarge" -> RelayState.TooLarge
            "ended" -> RelayState.Ended(changes(node))
            else -> throw failed("the state is not a known state")
        }

    private fun changes(node: JsonNode): List<FileChange> {
        val entries = node.path("changes")
        if (!entries.isArray) throw failed("changes is not an array")
        return entries.values().map { change(it) }
    }

    private fun change(node: JsonNode): FileChange {
        if (!node.isObject) throw failed("a change is not an object")
        val names = node.properties().map { it.key }.toSet()
        val path = node.path("path")
        if (!path.isString) throw failed("a change has no path")
        val deleted = node.path("deleted")
        val mode = node.path("mode")
        val content = node.path("content")
        return when {
            names == setOf("path", "deleted") && deleted.isBoolean && deleted.booleanValue() ->
                DeletedFile(path.asString(""))
            names == setOf("path", "mode", "content") && mode.isString && content.isString ->
                WrittenFile(path.asString(""), mode.asString(""), decode(content.asString("")))
            else -> throw failed("a change has a shape that the service does not take")
        }
    }

    private fun decode(text: String): ByteArray =
        try {
            Base64.getDecoder().decode(text)
        } catch (_: IllegalArgumentException) {
            throw failed("a file content is not base64")
        }
}
