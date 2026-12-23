package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.ActorTerminal
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.BufferedInputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.Socket
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

private const val ANSWER_LIMIT = 8 * 1024 * 1024
private const val DETAIL_LIMIT = 300
private const val HEADER_LINE_LIMIT = 8192

private class Answer(val status: Int, val headers: Map<String, String>, val rest: InputStream)

private class RoutedTerminal(
    override val accept: String,
    override val fromActor: InputStream,
    private val socket: Socket,
) : ActorTerminal {
    override val toActor: OutputStream = socket.getOutputStream()

    override fun close() = socket.close()
}

class RouterChannel(
    private val open: () -> Socket,
    private val host: String,
    private val settings: AgentRuntimeSettings.Substrate,
) : ActorChannel {
    private val json = JsonMapper.builder().build()

    override fun run(actor: String, command: String): CommandResult {
        val body = json.writeValueAsBytes(mapOf("command" to command))
        val headers = listOf(
            "Content-Type: application/json",
            "Content-Length: ${body.size}",
            "Connection: close",
        )
        return reach(actor) { socket ->
            socket.use {
                val answer = ask(it, "POST /commands", actor, headers, body)
                val length = answer.headers["content-length"]?.toIntOrNull() ?: ANSWER_LIMIT
                val text = answer.rest.readNBytes(minOf(length, ANSWER_LIMIT)).decodeToString()
                if (answer.status != 200) throw refused(actor, answer.status, text)
                val result = json.readTree(text)
                CommandResult(
                    result.path("stdout").asString(""),
                    result.path("stderr").asString(""),
                    result.path("exitCode").asInt(),
                )
            }
        }
    }

    override fun terminal(actor: String, name: String, key: String, rows: Int, cols: Int): ActorTerminal {
        val headers = listOf(
            "Upgrade: websocket",
            "Connection: Upgrade",
            "Sec-WebSocket-Version: 13",
            "Sec-WebSocket-Key: $key",
        )
        return reach(actor) { socket ->
            try {
                val answer = ask(socket, "GET /terminal?name=$name&rows=$rows&cols=$cols", actor, headers)
                val accept = answer.headers["sec-websocket-accept"]
                if (answer.status != 101 || accept == null) throw refused(actor, answer.status, "")
                socket.soTimeout = 0
                RoutedTerminal(accept, answer.rest, socket)
            } catch (failure: Exception) {
                socket.close()
                throw failure
            }
        }
    }

    private fun <T> reach(actor: String, call: (Socket) -> T): T =
        try {
            call(open())
        } catch (failure: IOException) {
            throw SubstrateFailed(
                "atenet-router did not answer for the actor $actor: ${failure.message}. " +
                    "Check agent-runtime.substrate.router and that the router allows the identity of agent-runtime.",
            )
        } catch (_: JacksonException) {
            throw SubstrateFailed("The actor $actor answered with text that is not JSON. Send the command again.")
        }

    private fun ask(
        socket: Socket,
        line: String,
        actor: String,
        headers: List<String>,
        body: ByteArray = ByteArray(0),
    ): Answer {
        socket.soTimeout = (settings.timeoutSeconds * 1000).toInt()
        val head = listOf("$line HTTP/1.1", "Host: $host", "ate-target-actor: ${settings.atespace}/$actor") + headers
        val out = socket.getOutputStream()
        out.write(head.joinToString("\r\n", postfix = "\r\n\r\n").toByteArray() + body)
        out.flush()
        val input = BufferedInputStream(socket.getInputStream())
        val status = readLine(input).split(" ").getOrNull(1)?.toIntOrNull()
            ?: throw IOException("no HTTP answer")
        val answered = generateSequence { readLine(input).ifEmpty { null } }
            .associate { it.substringBefore(':').lowercase() to it.substringAfter(':').trim() }
        return Answer(status, answered, input)
    }

    private fun readLine(input: InputStream): String {
        val line = StringBuilder()
        while (true) {
            val next = input.read()
            if (next < 0 || next == '\n'.code) return line.toString().trimEnd('\r')
            if (line.length >= HEADER_LINE_LIMIT) throw IOException("a header line is too long")
            line.append(next.toChar())
        }
    }

    private fun refused(actor: String, status: Int, detail: String) = SubstrateFailed(
        "atenet-router answered $status for the actor $actor: ${detail.take(DETAIL_LIMIT)} " +
            "Run kubectl-ate get actor $actor -a ${settings.atespace} and read the log of atenet-router.",
    )
}
