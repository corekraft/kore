package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.SandboxTerminal
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.TerminalsFull
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.BufferedInputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.ConnectException
import java.net.Socket
import java.security.MessageDigest
import java.time.Duration
import java.util.Base64
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

private val CLOSE_WAIT = Duration.ofSeconds(1)
private val GIVEN_UP = Socket()
private val START_PAUSE = Duration.ofMillis(200)
private val CANNOT_CONNECT = setOf(502, 503)
private const val BODY_LIMIT = 65536
private const val ANSWER_LIMIT = 8 * 1024 * 1024
private const val DETAIL_LIMIT = 300
private const val HEADER_LINE_LIMIT = 8192
private const val HEADER_COUNT_LIMIT = 100
private val TERMINAL_NAME = Regex("[A-Za-z0-9][A-Za-z0-9_-]{0,62}")
private val SOCKET_KEY = Regex("[A-Za-z0-9+/]{22}==")
private const val WEBSOCKET_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

private const val STARTED_ACTOR = "of this start"
private const val READ_THE_ROUTER_LOG = "Read the log of atenet-router."

private class Limit(val seconds: Long, val setting: String, val starts: Boolean = false)

private fun acceptOf(key: String): String =
    Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1").digest((key + WEBSOCKET_GUID).toByteArray()))

internal class Answer(val status: Int, val headers: Map<String, String>, val rest: InputStream)

private class TooManyHeaders : Exception()

private class RoutedTerminal(
    override val accept: String,
    override val fromSandbox: InputStream,
    private val socket: Socket,
    private val release: () -> Unit,
) : SandboxTerminal {
    override val toSandbox: OutputStream = socket.getOutputStream()
    private val closed = AtomicBoolean()

    override fun close() {
        if (closed.compareAndSet(false, true)) release()
        socket.close()
    }
}

class RouterChannel(
    private val open: () -> Socket,
    private val host: String,
    private val settings: AgentRuntimeSettings.Substrate,
    private val startWaits: () -> Boolean = { false },
) : ActorChannel {
    private val json = JsonMapper.builder().build()
    private var sessions = 0
    private var agentSessions = 0

    private val usual = Limit(settings.timeoutSeconds, "agent-runtime.substrate.timeout-seconds")
    private val installing =
        Limit(settings.installTimeoutSeconds, "agent-runtime.substrate.install-timeout-seconds", starts = true)

    override fun run(actor: String, command: String): CommandResult = send(actor, command, usual)

    override fun install(actor: String, command: String): CommandResult = send(actor, command, installing)

    override fun awaitListening(actor: String) {
        if (!startWaits()) return
        untilListening(actor)
    }

    override fun awaitResumed(actor: String) {
        if (!startWaits()) return
        untilListening(actor)
    }

    private fun untilListening(actor: String) {
        val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(settings.startWaitSeconds)
        while (true) {
            val refusal = knock(actor, end) ?: return
            if (System.nanoTime() + START_PAUSE.toNanos() >= end) throw refusal
            try {
                Thread.sleep(START_PAUSE)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                throw refusal
            }
        }
    }

    private fun knock(actor: String, end: Long): SubstrateFailed? {
        val left = TimeUnit.NANOSECONDS.toSeconds(end - System.nanoTime()) + 1
        val limit = Limit(left, "agent-runtime.substrate.start-wait-seconds", starts = true)
        return try {
            reach(STARTED_ACTOR, command = false, limit) { socket ->
                socket.use {
                    val answer = ask(it, "GET /", actor, emptyList(), limit = limit)
                    if (answer.status !in CANNOT_CONNECT) return@use null
                    val detail = reason(answer).replace(actor, STARTED_ACTOR)
                    refused(STARTED_ACTOR, answer.status, detail, command = false)
                }
            }
        } catch (lost: SubstrateFailed) {
            if (generateSequence<Throwable>(lost) { it.cause }.none { it is ConnectException }) throw lost
            lost
        }
    }

    private fun send(actor: String, command: String, limit: Limit): CommandResult {
        val body = json.writeValueAsBytes(mapOf("command" to command))
        if (body.size > BODY_LIMIT) {
            throw SandboxActionUnavailable("blocked: the command is over $BODY_LIMIT bytes; send a shorter command")
        }
        val headers = listOf(
            "Content-Type: application/json",
            "Content-Length: ${body.size}",
            "Connection: close",
        )
        val shown = if (limit.starts) STARTED_ACTOR else actor
        val runs = !limit.starts
        return reach(shown, command = runs, limit) { socket ->
            socket.use {
                val answer = ask(it, "POST /commands", actor, headers, body, limit)
                val chunked = "transfer-encoding" in answer.headers
                if (chunked) throw refused(shown, answer.status, "a chunked answer.", runs)
                val length = answer.headers["content-length"]?.toIntOrNull() ?: (ANSWER_LIMIT + 1)
                val bytes = answer.rest.readNBytes(minOf(length, ANSWER_LIMIT + 1))
                if (bytes.size > ANSWER_LIMIT) throw tooLong(shown)
                val text = bytes.decodeToString().replace(actor, shown)
                if (answer.status != 200) throw refused(shown, answer.status, command = runs)
                val result = json.readTree(text)
                if (!result.path("exitCode").isInt) {
                    throw refused(shown, answer.status, "It sent no exit code.", runs)
                }
                CommandResult(
                    result.path("stdout").asString(""),
                    result.path("stderr").asString(""),
                    result.path("exitCode").asInt(),
                )
            }
        }
    }

    internal fun <T> exchange(actor: String, line: String, headers: List<String>, body: ByteArray, read: (Answer) -> T): T =
        reach(actor, command = false) { socket ->
            socket.use { read(ask(it, line, actor, headers, body)) }
        }

    override fun terminal(
        actor: String,
        name: String,
        key: String,
        rows: Int,
        cols: Int,
        person: Boolean,
    ): SandboxTerminal {
        if (!TERMINAL_NAME.matches(name)) {
            throw SandboxActionUnavailable(
                "blocked: the terminal name is not valid. Send 1 to 63 letters, digits, - and _, " +
                    "starting with a letter or a digit.",
            )
        }
        if (!SOCKET_KEY.matches(key)) {
            throw SandboxActionUnavailable(
                "blocked: the websocket key is not valid. Send the Sec-WebSocket-Key header of the request.",
            )
        }
        val headers = listOf(
            "Upgrade: websocket",
            "Connection: Upgrade",
            "Sec-WebSocket-Version: 13",
            "Sec-WebSocket-Key: $key",
        )
        take(person)
        return try {
            openTerminal(actor, name, key, rows, cols, headers) { free(person) }
        } catch (failure: Throwable) {
            free(person)
            throw failure
        }
    }

    @Synchronized
    private fun take(person: Boolean) {
        val ofAgents = settings.terminalSessions - 1
        val full = sessions >= settings.terminalSessions || (!person && agentSessions >= ofAgents)
        if (full) throw TerminalsFull(if (person) settings.terminalSessions else ofAgents, person)
        sessions++
        if (!person) agentSessions++
    }

    @Synchronized
    private fun free(person: Boolean) {
        sessions--
        if (!person) agentSessions--
    }

    private fun openTerminal(
        actor: String,
        name: String,
        key: String,
        rows: Int,
        cols: Int,
        headers: List<String>,
        free: () -> Unit,
    ): SandboxTerminal {
        return reach(actor, command = false) { socket ->
            try {
                val answer = ask(socket, "GET /terminal?name=$name&rows=$rows&cols=$cols", actor, headers)
                val accept = answer.headers["sec-websocket-accept"]
                if (answer.status != 101 || accept == null) {
                    throw refused(actor, answer.status, reason(answer), command = false)
                }
                if (accept != acceptOf(key)) {
                    throw SubstrateFailed(
                        "atenet-router answered a websocket accept that does not match the key for the actor " +
                            "$actor. Read the log of atenet-router.",
                        retry = false,
                    )
                }
                socket.soTimeout = (settings.terminalIdleSeconds * 1000).toInt()
                socket.keepAlive = true
                RoutedTerminal(accept, answer.rest, socket, free)
            } catch (failure: Exception) {
                socket.close()
                throw failure
            }
        }
    }

    private fun <T> reach(actor: String, command: Boolean, limit: Limit = usual, call: (Socket) -> T): T {
        val held = AtomicReference<Socket>()
        val exchange = FutureTask {
            val socket = open()
            if (!held.compareAndSet(null, socket)) {
                socket.close()
                throw IOException("the connection opened after the deadline")
            }
            call(socket)
        }
        Thread.ofVirtual().start(exchange)
        return try {
            exchange.get(limit.seconds, TimeUnit.SECONDS)
        } catch (_: TimeoutException) {
            val socket = giveUp(held)
            throw SubstrateFailed(
                "The exchange with atenet-router for the actor $actor did not end in " +
                    "${limit.seconds} seconds. Read the log of atenet-router, or raise ${limit.setting}.",
                mayHaveRun = command && socket != null,
            )
        } catch (failure: ExecutionException) {
            throw failed(actor, failure.cause ?: failure, held.get() != null, command)
        } catch (_: InterruptedException) {
            val socket = giveUp(held)
            Thread.currentThread().interrupt()
            if (command && socket != null) {
                throw SubstrateFailed(
                    "The call to atenet-router for the actor $actor was interrupted after it connected, " +
                        "so the command may have run. Check the sandbox before you send the command again.",
                    retry = false,
                    mayHaveRun = true,
                )
            }
            throw SubstrateFailed(
                "The call to atenet-router for the actor $actor was interrupted. Send it again.",
            )
        }
    }

    private fun giveUp(held: AtomicReference<Socket>): Socket? =
        held.getAndSet(GIVEN_UP)?.also { Thread.ofVirtual().start(it::close).join(CLOSE_WAIT) }

    private fun failed(actor: String, cause: Throwable, connected: Boolean, command: Boolean): Throwable = when {
        cause is IOException && !connected -> SubstrateFailed(
            "No connection to atenet-router for the actor $actor: ${cause.message}. " +
                "Check agent-runtime.substrate.router, router-credentials and router-ca.",
        ).apply { initCause(cause) }
        cause is IOException -> SubstrateFailed(
            "atenet-router did not answer for the actor $actor: ${cause.message}. " +
                "Check that the router allows the identity of agent-runtime.",
            mayHaveRun = command,
        )
        cause is JacksonException ->
            SubstrateFailed(
                "The actor $actor answered with text that is not JSON. Read the log of atenet-router.",
                mayHaveRun = command,
            )
        cause is TooManyHeaders -> SubstrateFailed(
            "atenet-router sent more than $HEADER_COUNT_LIMIT header lines for the actor $actor. " +
                "Read the log of atenet-router.",
            mayHaveRun = command,
        )
        else -> cause
    }

    private fun ask(
        socket: Socket,
        line: String,
        actor: String,
        headers: List<String>,
        body: ByteArray = ByteArray(0),
        limit: Limit = usual,
    ): Answer {
        socket.soTimeout = (limit.seconds * 1000).toInt()
        val head = listOf("$line HTTP/1.1", "Host: $host", "ate-target-actor: ${settings.atespace}/$actor") + headers
        val out = socket.getOutputStream()
        out.write(head.joinToString("\r\n", postfix = "\r\n\r\n").toByteArray() + body)
        out.flush()
        val input = BufferedInputStream(socket.getInputStream())
        val status = readLine(input).split(" ").getOrNull(1)?.toIntOrNull()
            ?: throw IOException("no HTTP answer")
        val lines = generateSequence { readLine(input).ifEmpty { null } }.take(HEADER_COUNT_LIMIT + 1).toList()
        if (lines.size > HEADER_COUNT_LIMIT) throw TooManyHeaders()
        val answered = lines.associate { it.substringBefore(':').lowercase() to it.substringAfter(':').trim() }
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

    private fun tooLong(actor: String) = SubstrateFailed(
        "The answer of the actor $actor is over $ANSWER_LIMIT bytes. " +
            if (actor == STARTED_ACTOR) READ_THE_ROUTER_LOG else "Reduce the output of the command.",
        retry = actor != STARTED_ACTOR,
        mayHaveRun = actor != STARTED_ACTOR,
    )

    private fun reason(answer: Answer): String {
        val length = answer.headers["content-length"]?.toIntOrNull() ?: return ""
        return answer.rest.readNBytes(minOf(length.coerceAtLeast(0), DETAIL_LIMIT)).decodeToString()
    }

    private fun refused(actor: String, status: Int, detail: String = "", command: Boolean = true): SubstrateFailed {
        val answered = "atenet-router answered $status for the actor $actor"
        val next = if (actor == STARTED_ACTOR) {
            READ_THE_ROUTER_LOG
        } else {
            "Run kubectl-ate get actor $actor -a ${settings.atespace} and read the log of atenet-router."
        }
        val said = if (detail.isBlank()) ". " else ": ${detail.take(DETAIL_LIMIT)} "
        return SubstrateFailed(
            "$answered$said$next",
            retry = command || status >= 500 || status == 408 || status == 429,
            mayHaveRun = command,
            withoutOutput = "$answered. $next",
        )
    }
}
