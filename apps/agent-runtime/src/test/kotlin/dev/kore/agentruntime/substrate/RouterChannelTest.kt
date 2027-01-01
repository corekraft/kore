package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.TerminalsFull
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.net.Socket
import java.time.Duration
import java.io.IOException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTimeoutPreemptively
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.ThrowingSupplier

private const val RFC_KEY = "dGhlIHNhbXBsZSBub25jZQ=="
private const val RFC_ACCEPT = "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
private const val ACCEPTED = "HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: $RFC_ACCEPT\r\n\r\n"

private class FakeRouter(private val incoming: InputStream) : Socket() {
    constructor(answer: String) : this(ByteArrayInputStream(answer.toByteArray()))

    val sent = ByteArrayOutputStream()
    @Volatile
    var closed = false
    var lastTimeout = -1

    override fun getInputStream(): InputStream = incoming

    override fun getOutputStream() = sent

    override fun setSoTimeout(timeout: Int) {
        lastTimeout = timeout
    }

    var keptAlive = false

    override fun setKeepAlive(on: Boolean) {
        keptAlive = on
    }

    override fun close() {
        closed = true
    }
}

private fun answer(status: String, body: String, extra: String = "") =
    "HTTP/1.1 $status\r\n${extra}content-length: ${body.length}\r\n\r\n$body"

class RouterChannelTest {
    private lateinit var router: FakeRouter

    private fun channel(response: String): RouterChannel {
        router = FakeRouter(response)
        return RouterChannel(
            { router },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalIdleSeconds = 60),
        )
    }

    @Test
    fun `a command goes to the named actor through the router and returns its output and exit code`() {
        val channel = channel(answer("200 OK", """{"stdout": "out\n", "stderr": "err\n", "exitCode": 3}"""))

        assertEquals(CommandResult("out\n", "err\n", 3), channel.run("sandbox-7", "uname -r"))

        val sent = router.sent.toString()
        assertTrue(sent.startsWith("POST /commands HTTP/1.1\r\nHost: router.invalid\r\n"), sent)
        assertTrue("\r\nate-target-actor: trial-space/sandbox-7\r\n" in sent, sent)
        assertTrue(sent.endsWith("""{"command":"uname -r"}"""), sent)
        assertTrue(router.closed)
    }

    @Test
    fun `an answer of the router that is not 200 is a failure that says what to check`() {
        val channel = channel(answer("503 Service Unavailable", "no healthy upstream"))

        val failed = assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }

        assertTrue("503" in failed.message.orEmpty() && "atenet-router" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `the output of a command is in no error text of a bad answer`() {
        val marker = "made-up-output-marker"
        val bad = listOf(
            answer("503 Service Unavailable", "no upstream $marker"),
            answer("200 OK", """{"stdout": "$marker"}"""),
            answer("200 OK", "not JSON $marker"),
            answer("200 OK", """{"stdout": "$marker", """),
        )

        bad.forEach { response ->
            val failed = assertThrows(SubstrateFailed::class.java) { channel(response).run("sandbox-7", "true") }

            assertFalse(marker in failed.stackTraceToString(), failed.message)
            assertTrue("sandbox-7" in failed.message.orEmpty() && failed.mayHaveRun, failed.message)
        }
    }

    @Test
    fun `an answer with more than 100 header lines ends the call`() {
        val channel = channel(answer("200 OK", """{"exitCode": 0}""", "x: y\r\n".repeat(100)))

        val failed = assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }

        val named = "atenet-router sent more than 100 header lines for the actor sandbox-7."
        assertTrue(named in failed.message.orEmpty() && failed.mayHaveRun, failed.message)
    }

    @Test
    fun `an answer with 100 header lines is read`() {
        val channel = channel(answer("200 OK", """{"exitCode": 0}""", "x: y\r\n".repeat(99)))

        assertEquals(0, channel.run("sandbox-7", "true").exitCode)
    }

    @Test
    fun `the log text of an answer that is not 200 holds the status and none of the answer`() {
        val channel = channel(answer("500 Internal Server Error", "made-up-value"))

        val failed = assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }

        assertFalse("made-up-value" in failed.message.orEmpty(), failed.message)
        assertTrue("atenet-router answered 500" in failed.withoutOutput, failed.withoutOutput)
        assertFalse("made-up-value" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `an answer with no exit code is a failure of a command that may have run`() {
        val channel = channel(answer("200 OK", "{}"))

        assertTrue(assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }.mayHaveRun)
    }

    @Test
    fun `an answer with no exit code names none of the answer in the text that logs carry`() {
        val channel = channel(answer("200 OK", """{"stdout": "made-up-value"}"""))

        val failed = assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }

        assertTrue(failed.mayHaveRun, failed.withoutOutput)
        assertTrue("atenet-router answered 200" in failed.withoutOutput, failed.withoutOutput)
        assertFalse("made-up-value" in failed.withoutOutput, failed.withoutOutput)
    }

    @Test
    fun `a router that takes no connection is a failure of a command that did not run`() {
        val settings = AgentRuntimeSettings.Substrate()
        val channel = RouterChannel({ throw IOException("refused") }, "router.invalid", settings)

        val failed = assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }

        assertTrue(!failed.mayHaveRun && failed.retry, failed.message)
    }

    @Test
    fun `a command too long for the sandbox is refused before it is sent`() {
        val channel = channel("")

        val refused = assertThrows(SandboxActionUnavailable::class.java) { channel.run("sandbox-7", "x".repeat(65536)) }

        assertTrue("send a shorter command" in refused.message.orEmpty() && router.sent.size() == 0, refused.message)
    }

    private val oneSecond = AgentRuntimeSettings.Substrate(timeoutSeconds = 1)

    @Test
    fun `a peer that sends one byte at a time ends at the deadline, and the command may have run`() {
        lateinit var trickle: FakeRouter
        trickle = FakeRouter(object : InputStream() {
            override fun read(): Int {
                if (trickle.closed) throw IOException("closed")
                Thread.sleep(50)
                return 'a'.code
            }

            override fun read(buffer: ByteArray, offset: Int, length: Int): Int = 1.also { buffer[offset] = read().toByte() }
        })
        val channel = RouterChannel({ trickle }, "router.invalid", oneSecond)

        val failed = assertTimeoutPreemptively(Duration.ofSeconds(5), ThrowingSupplier {
            assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }
        })

        assertTrue(failed.mayHaveRun && trickle.closed, failed.message)
        assertTrue("raise agent-runtime.substrate.timeout-seconds" in failed.message.orEmpty(), failed.message)
    }

    private val slowInstall = AgentRuntimeSettings.Substrate(timeoutSeconds = 1, installTimeoutSeconds = 10)

    private fun answersAfter(millis: Long): FakeRouter {
        val body = answer("200 OK", """{"stdout": "ok", "stderr": "", "exitCode": 0}""").toByteArray()
        return FakeRouter(object : ByteArrayInputStream(body) {
            private var waited = false

            override fun read(): Int {
                if (!waited) Thread.sleep(millis).also { waited = true }
                return super.read()
            }

            override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
                if (!waited) Thread.sleep(millis).also { waited = true }
                return super.read(buffer, offset, length)
            }
        })
    }

    @Test
    fun `the install step waits for its own limit, longer than the limit of a command`() {
        val slow = answersAfter(1500)
        val channel = RouterChannel({ slow }, "router.invalid", slowInstall)

        assertEquals(CommandResult("ok", "", 0), channel.install("sandbox-7", "install"))
        assertEquals(10_000, slow.lastTimeout)

        val command = RouterChannel({ answersAfter(1500) }, "router.invalid", slowInstall)
        assertThrows(SubstrateFailed::class.java) { command.run("sandbox-7", "true") }
    }

    @Test
    fun `an install over its limit names the setting of the install step`() {
        val shortInstall = AgentRuntimeSettings.Substrate(installTimeoutSeconds = 1)
        val channel = RouterChannel({ answersAfter(3000) }, "router.invalid", shortInstall)

        val failed = assertThrows(SubstrateFailed::class.java) { channel.install("sandbox-7", "install") }

        val message = failed.message.orEmpty()
        assertTrue("raise agent-runtime.substrate.install-timeout-seconds" in message, message)
        assertTrue("sandbox-7" !in message && failed.retry && !failed.mayHaveRun, message)
    }

    private fun lostInstall(channel: RouterChannel, again: Boolean) {
        val failed = assertThrows(SubstrateFailed::class.java) { channel.install("sandbox-7", "install") }
        val message = failed.message.orEmpty().take(2000)
        assertTrue("sandbox-7" !in message && "kubectl" !in message && "of the command" !in message, message)
        assertTrue(failed.retry == again && !failed.mayHaveRun, message)
    }

    @Test
    fun `a failed install names no actor and no command of a caller, and says if a new start can help`() {
        lostInstall(channel(answer("503 Service Unavailable", "no actor sandbox-7 yet")), again = true)
        lostInstall(channel(answer("403 Forbidden", "denied")), again = false)
        lostInstall(channel(answer("200 OK", "{}")), again = false)
        lostInstall(channel(answer("200 OK", "", "transfer-encoding: chunked\r\n")), again = false)
        lostInstall(channel(answer("200 OK", "a".repeat(8 * 1024 * 1024 + 1))), again = false)
        lostInstall(channel(answer("200 OK", "not json")), again = true)
        lostInstall(channel(""), again = true)
        lostInstall(RouterChannel({ throw IOException("refused") }, "router.invalid", slowInstall), again = true)
        Thread.currentThread().interrupt()
        lostInstall(channel(""), again = true)
        assertTrue(Thread.interrupted())
    }

    @Test
    fun `an answer over the limit, with a length or with none, or a chunked one is named`() {
        val long = " ".repeat(8 * 1024 * 1024 + 1)
        listOf("\r\n$long", "content-length: ${long.length}\r\n\r\n$long", "transfer-encoding: chunked\r\n\r\n")
            .zip(listOf("Reduce the output", "Reduce the output", "chunked"))
            .forEach { (rest, named) ->
                val failed = assertThrows(SubstrateFailed::class.java) {
                    channel("HTTP/1.1 200 OK\r\n$rest").run("sandbox-7", "yes")
                }

                assertTrue(named in failed.message.orEmpty(), failed.message?.take(200))
            }
    }

    @Test
    fun `a connection that opens after the deadline sends no command`() {
        val late = FakeRouter(answer("200 OK", "{}"))
        val channel = RouterChannel({ late.also { Thread.sleep(2000) } }, "router.invalid", oneSecond)

        val failed = assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "true") }

        assertTrue(!failed.mayHaveRun && failed.retry, failed.message)
        val end = System.nanoTime() + Duration.ofSeconds(5).toNanos()
        while (!late.closed && System.nanoTime() < end) Thread.sleep(20)
        assertTrue(late.closed)
        assertEquals("", late.sent.toString())
    }

    @Test
    fun `a router whose websocket accept does not match the key is refused, and the connection closes`() {
        val channel = channel("HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: abc\r\n\r\n")

        val failed = assertThrows(SubstrateFailed::class.java) { channel.terminal("sandbox-7", "main", RFC_KEY, 24, 80) }

        assertTrue(router.closed && !failed.retry && !failed.mayHaveRun, failed.message)
    }

    @Test
    fun `a caller interrupted while the router is silent closes the connection`() {
        val silent = FakeRouter(PipedInputStream(PipedOutputStream()))
        val channel = RouterChannel({ silent }, "router.invalid", AgentRuntimeSettings.Substrate(atespace = "trial-space"))
        val caller = Thread.currentThread()
        Thread.ofPlatform().start {
            Thread.sleep(200)
            caller.interrupt()
        }

        val failed = assertThrows(SubstrateFailed::class.java) { channel.terminal("sandbox-7", "main", RFC_KEY, 24, 80) }
        Thread.interrupted()

        assertTrue(silent.closed && !failed.mayHaveRun, failed.message)
    }

    @Test
    fun `an interrupted command that reached the router may have run, and is not sent again`() {
        val silent = FakeRouter(PipedInputStream(PipedOutputStream()))
        val channel = RouterChannel({ silent }, "router.invalid", AgentRuntimeSettings.Substrate(atespace = "trial-space"))
        val caller = Thread.currentThread()
        Thread.ofPlatform().start {
            Thread.sleep(200)
            caller.interrupt()
        }

        val failed = assertThrows(SubstrateFailed::class.java) { channel.run("sandbox-7", "uname -r") }
        Thread.interrupted()

        assertTrue(failed.mayHaveRun && !failed.retry && "may have run" in failed.message.orEmpty(), failed.message)
        assertEquals(1, Regex("POST /commands").findAll(silent.sent.toString()).count())
    }

    @Test
    fun `a terminal is the bytes of a websocket to the named actor`() {
        val channel = channel("HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: $RFC_ACCEPT\r\n\r\nscreen")

        val terminal = channel.terminal("sandbox-7", "build", RFC_KEY, 40, 90)
        terminal.toSandbox.write("typed".toByteArray())

        assertEquals(RFC_ACCEPT, terminal.accept)
        assertEquals("screen", terminal.fromSandbox.readAllBytes().decodeToString())
        val sent = router.sent.toString()
        assertTrue(sent.startsWith("GET /terminal?name=build&rows=40&cols=90 HTTP/1.1\r\n"), sent)
        assertTrue("\r\nate-target-actor: trial-space/sandbox-7\r\n" in sent, sent)
        assertTrue("\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n" in sent && sent.endsWith("\r\n\r\ntyped"), sent)
        assertEquals(60_000, router.lastTimeout)
        assertTrue(router.keptAlive)
    }

    @Test
    fun `a terminal past the session cap is refused, and a closed terminal frees its session`() {
        var opened = 0
        val channel = RouterChannel(
            {
                opened++
                FakeRouter(ACCEPTED)
            },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalSessions = 2),
        )
        val first = channel.terminal("sandbox-7", "main", RFC_KEY, 24, 80)

        assertThrows(TerminalsFull::class.java) { channel.terminal("sandbox-8", "main", RFC_KEY, 24, 80) }
        assertEquals(1, opened)

        first.close()
        channel.terminal("sandbox-8", "main", RFC_KEY, 24, 80)
    }

    @Test
    fun `a terminal that fails to open frees its session for the next one`() {
        val answers = ArrayDeque(listOf("HTTP/1.1 403 Forbidden\r\ncontent-length: 2\r\n\r\nno", ACCEPTED))
        val channel = RouterChannel(
            { FakeRouter(answers.removeFirst()) },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalSessions = 2),
        )
        assertThrows(SubstrateFailed::class.java) { channel.terminal("sandbox-7", "main", RFC_KEY, 24, 80) }

        channel.terminal("sandbox-8", "main", RFC_KEY, 24, 80)
    }

    @Test
    fun `one terminal session stays free for the person when agent clients use all others`() {
        val channel = RouterChannel(
            { FakeRouter(ACCEPTED) },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalSessions = 2),
        )
        channel.terminal("sandbox-7", "main", RFC_KEY, 24, 80)

        assertThrows(TerminalsFull::class.java) { channel.terminal("sandbox-8", "main", RFC_KEY, 24, 80) }
        val person = channel.terminal("sandbox-9", "main", RFC_KEY, 24, 80, person = true)
        assertThrows(TerminalsFull::class.java) {
            channel.terminal("sandbox-10", "main", RFC_KEY, 24, 80, person = true)
        }

        person.close()
        assertThrows(TerminalsFull::class.java) { channel.terminal("sandbox-8", "main", RFC_KEY, 24, 80) }
        channel.terminal("sandbox-10", "main", RFC_KEY, 24, 80, person = true)
    }

    @Test
    fun `a refused agent client is told the slots of agent clients and no count of open terminals`() {
        val channel = RouterChannel(
            { FakeRouter(ACCEPTED) },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalSessions = 3),
        )
        channel.terminal("sandbox-9", "main", RFC_KEY, 24, 80, person = true)
        channel.terminal("sandbox-7", "main", RFC_KEY, 24, 80)
        channel.terminal("sandbox-8", "main", RFC_KEY, 24, 80)

        val refused = assertThrows(TerminalsFull::class.java) {
            channel.terminal("sandbox-10", "main", RFC_KEY, 24, 80)
        }

        assertEquals(
            "blocked: no terminal slot is free for agent clients. The number of terminal slots for agent clients " +
                "is 2. Send the call again after a terminal of the service closes, or ask the owner of agent-runtime " +
                "to raise agent-runtime.substrate.terminal-sessions.",
            refused.message,
        )
    }

    @Test
    fun `closing a terminal twice frees one session, not two`() {
        val channel = RouterChannel(
            { FakeRouter(ACCEPTED) },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalSessions = 2),
        )
        val first = channel.terminal("sandbox-7", "main", RFC_KEY, 24, 80)
        first.close()
        first.close()

        channel.terminal("sandbox-8", "main", RFC_KEY, 24, 80)
        assertThrows(TerminalsFull::class.java) { channel.terminal("sandbox-9", "main", RFC_KEY, 24, 80) }
    }

    @Test
    fun `a terminal name or key that is not a token sends nothing to the router`() {
        val channel = channel("")

        assertThrows(SandboxActionUnavailable::class.java) { channel.terminal("sandbox-7", "main\r\nX: y", "dGhlIHNhbXBsZSBub25jZQ==", 24, 80) }
        assertThrows(SandboxActionUnavailable::class.java) { channel.terminal("sandbox-7", "main", "dGhlIHNhbXBsZSBub25jZQ== x", 24, 80) }

        assertEquals("", router.sent.toString())
        assertFalse(router.closed)
    }

    @Test
    fun `a router that refuses the websocket gives its reason, and the call is not sent again`() {
        val channel = channel(answer("403 Forbidden", "agent-runtime may not reach this actor"))

        val failed = assertThrows(SubstrateFailed::class.java) { channel.terminal("sandbox-7", "main", "dGhlIHNhbXBsZSBub25jZQ==", 24, 80) }

        assertTrue(router.closed && !failed.retry && !failed.mayHaveRun, failed.message)
        assertTrue("agent-runtime may not reach this actor" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `a router that sheds load for a terminal may be sent again`() {
        val channel = channel(answer("429 Too Many Requests", "busy"))

        val failed = assertThrows(SubstrateFailed::class.java) { channel.terminal("sandbox-7", "main", "dGhlIHNhbXBsZSBub25jZQ==", 24, 80) }

        assertTrue(failed.retry && !failed.mayHaveRun, failed.message)
    }

    @Test
    fun `a router that fails on its side for a terminal may be sent again`() {
        val channel = channel(answer("502 Bad Gateway", "relay is down"))

        val failed = assertThrows(SubstrateFailed::class.java) { channel.terminal("sandbox-7", "main", "dGhlIHNhbXBsZSBub25jZQ==", 24, 80) }

        assertTrue(failed.retry && !failed.mayHaveRun, failed.message)
    }
}
