package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.Socket
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private class FakeRouter(answer: String) : Socket() {
    private val incoming = ByteArrayInputStream(answer.toByteArray())
    val sent = ByteArrayOutputStream()
    var closed = false

    override fun getInputStream(): InputStream = incoming

    override fun getOutputStream() = sent

    override fun setSoTimeout(timeout: Int) = Unit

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
        return RouterChannel({ router }, "router.invalid", AgentRuntimeSettings.Substrate(atespace = "trial-space"))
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
    fun `a terminal is the bytes of a websocket to the named actor`() {
        val channel = channel("HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: abc\r\n\r\nscreen")

        val terminal = channel.terminal("sandbox-7", "build", "a2V5", 40, 90)
        terminal.toActor.write("typed".toByteArray())

        assertEquals("abc", terminal.accept)
        assertEquals("screen", terminal.fromActor.readAllBytes().decodeToString())
        val sent = router.sent.toString()
        assertTrue(sent.startsWith("GET /terminal?name=build&rows=40&cols=90 HTTP/1.1\r\n"), sent)
        assertTrue("\r\nSec-WebSocket-Key: a2V5\r\n" in sent, sent)
        assertTrue(sent.endsWith("\r\n\r\ntyped"), sent)
    }

    @Test
    fun `a router that does not open the websocket is a failure and the connection closes`() {
        val channel = channel(answer("403 Forbidden", "no"))

        assertThrows(SubstrateFailed::class.java) { channel.terminal("sandbox-7", "main", "a2V5", 24, 80) }

        assertTrue(router.closed)
    }
}
