package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.result.DeletedFile
import dev.kore.agentruntime.result.WrittenFile
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.work.RelayErrored
import dev.kore.agentruntime.work.RelayFailed
import dev.kore.agentruntime.work.RelayRefused
import dev.kore.agentruntime.work.RelayState
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.Socket
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

private const val RELAY_LIMIT = 9 * 1024 * 1024
private const val MARKER = "made-up-relay-marker"
private const val WORKING = """{"state": "working"}"""

private class StandIn(private val incoming: InputStream) : Socket() {
    val sent = ByteArrayOutputStream()

    @Volatile
    var closed = false

    override fun getInputStream(): InputStream = incoming

    override fun getOutputStream() = sent

    override fun setSoTimeout(timeout: Int) {}

    override fun close() {
        closed = true
    }
}

private fun answer(status: String, body: String, extra: String = ""): ByteArray =
    "HTTP/1.1 $status\r\n${extra}content-length: ${body.toByteArray().size}\r\n\r\n$body".toByteArray()

class RouterWorkRelayTest {
    private lateinit var router: StandIn

    private fun relayAnswering(response: ByteArray): RouterWorkRelay {
        router = StandIn(ByteArrayInputStream(response))
        return RouterWorkRelay(
            RouterChannel({ router }, "router.invalid", AgentRuntimeSettings.Substrate(atespace = "trial-space")),
        )
    }

    @Test
    fun `a start sends the ticket and the base64 of the archive to the work route of the sandbox`() {
        val relay = relayAnswering(answer("200 OK", WORKING))

        assertEquals(RelayState.Working, relay.start("sandbox-7", "fix the test", byteArrayOf(1, 2, 3)))

        val sent = router.sent.toString()
        assertTrue(sent.startsWith("PUT /work/1 HTTP/1.1\r\nHost: router.invalid\r\n"), sent)
        assertTrue("\r\nate-target-actor: trial-space/sandbox-7\r\n" in sent, sent)
        assertTrue(sent.endsWith("""{"ticket":"fix the test","source":"AQID"}"""), sent)
        assertTrue(router.closed)
    }

    @Test
    fun `a start answered with working or notStarted returns that state and ignores its error text`() {
        val states = listOf("working" to RelayState.Working, "notStarted" to RelayState.NotStarted)

        states.forEach { (name, expected) ->
            val relay = relayAnswering(answer("200 OK", """{"state": "$name", "error": "$MARKER"}"""))

            assertEquals(expected, relay.start("sandbox-7", "fix", ByteArray(0)))
        }
    }

    @Test
    fun `a repeated start of work that ended returns working, so that the next read takes the result`() {
        val relay = relayAnswering(answer("200 OK", """{"state": "ended"}"""))

        assertEquals(RelayState.Working, relay.start("sandbox-7", "fix", ByteArray(0)))
        assertTrue(router.sent.toString().startsWith("PUT /work/1 HTTP/1.1\r\n"), router.sent.toString())
    }

    @Test
    fun `a read answered with a state that is not ended returns that state`() {
        val states = listOf(
            "waiting" to RelayState.Waiting,
            "working" to RelayState.Working,
            "notStarted" to RelayState.NotStarted,
            "unreadable" to RelayState.Unreadable,
            "tooLarge" to RelayState.TooLarge,
        )

        states.forEach { (name, expected) ->
            val relay = relayAnswering(answer("200 OK", """{"state": "$name", "error": "$MARKER"}"""))

            assertEquals(expected, relay.read("sandbox-7"))
        }
    }

    @Test
    fun `a read of an ended run returns each written file with its mode and its decoded content`() {
        val body = """{"state": "ended", "changes": [{"path": "src/Main.kt", "mode": "100644", "content": "aGVsbG8K"}]}"""
        val relay = relayAnswering(answer("200 OK", body))

        val written = (relay.read("sandbox-7") as RelayState.Ended).changes.single() as WrittenFile

        assertEquals("src/Main.kt", written.path)
        assertEquals("100644", written.mode)
        assertEquals("hello\n", written.content.decodeToString())
        val sent = router.sent.toString()
        assertTrue(sent.startsWith("GET /work/1 HTTP/1.1\r\n"), sent)
        assertTrue("\r\nate-target-actor: trial-space/sandbox-7\r\n" in sent, sent)
    }

    @Test
    fun `a read of an ended run returns each deleted file as a deleted change`() {
        val body = """{"state": "ended", "changes": [{"path": "old.txt", "deleted": true}]}"""
        val relay = relayAnswering(answer("200 OK", body))

        assertEquals(listOf(DeletedFile("old.txt")), (relay.read("sandbox-7") as RelayState.Ended).changes)
    }

    @Test
    fun `a read answered with 404 returns no state`() {
        val relay = relayAnswering(answer("404 Not Found", """{"error": "$MARKER"}"""))

        assertNull(relay.read("sandbox-7"))
    }

    @Test
    fun `a start answered with a status from 400 to 499 throws RelayRefused without keeping the answer`() {
        listOf("400 Bad Request", "409 Conflict", "413 Content Too Large").forEach { status ->
            val refused = assertThrows(RelayRefused::class.java) {
                relayAnswering(answer(status, MARKER)).start("sandbox-7", "fix", ByteArray(0))
            }

            assertFalse(MARKER in refused.stackTraceToString(), refused.stackTraceToString())
        }
    }

    @Test
    fun `a start answered with 500 throws RelayErrored without keeping the answer`() {
        val errored = assertThrows(RelayErrored::class.java) {
            relayAnswering(answer("500 Internal Server Error", MARKER)).start("sandbox-7", "fix", ByteArray(0))
        }

        assertFalse(MARKER in errored.stackTraceToString(), errored.stackTraceToString())
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `a start answered with 500 logs the status and never the body of the answer`(output: CapturedOutput) {
        assertThrows(RelayErrored::class.java) {
            relayAnswering(answer("500 Internal Server Error", MARKER)).start("sandbox-7", "fix", ByteArray(0))
        }

        assertTrue("status 500" in output.toString(), output.toString())
        assertFalse(MARKER in output.toString(), output.toString())
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `an answer whose body is not JSON logs the reason and never the body`(output: CapturedOutput) {
        assertThrows(RelayFailed::class.java) {
            relayAnswering(answer("200 OK", MARKER)).read("sandbox-7")
        }

        assertTrue("the body is not JSON" in output.toString(), output.toString())
        assertFalse(MARKER in output.toString(), output.toString())
    }

    @Test
    fun `a start answered with 503 and a read answered with any status but 200 or 404 throw RelayFailed`() {
        val started = assertThrows(RelayFailed::class.java) {
            relayAnswering(answer("503 Service Unavailable", MARKER)).start("sandbox-7", "fix", ByteArray(0))
        }
        assertFalse(MARKER in started.stackTraceToString(), started.stackTraceToString())

        listOf("400 Bad Request", "409 Conflict", "500 Internal Server Error").forEach { status ->
            val read = assertThrows(RelayFailed::class.java) { relayAnswering(answer(status, MARKER)).read("sandbox-7") }

            assertFalse(MARKER in read.stackTraceToString(), read.stackTraceToString())
        }
    }

    @Test
    fun `an answer in a form that is not known throws RelayFailed`() {
        val forms = listOf(
            """{"state": "frozen"}""",
            """{"state": "ended"}""",
            """{"state": "ended", "changes": "a.txt"}""",
            """{"state": "ended", "changes": [{"path": "a.txt", "deleted": false}]}""",
            """{"state": "ended", "changes": [{"path": "a.txt", "mode": "100644"}]}""",
            """{"state": "ended", "changes": [{"path": "a.txt", "deleted": true, "content": "aGk="}]}""",
            """{"state": 7}""",
            "[]",
            "{\"state\": \"working\", \"$MARKER",
        )

        forms.forEach { form ->
            val failed = assertThrows(RelayFailed::class.java) { relayAnswering(answer("200 OK", form)).read("sandbox-7") }

            assertFalse(MARKER in failed.stackTraceToString(), failed.stackTraceToString())
        }
    }

    @Test
    fun `a written file whose content is not base64 throws RelayFailed`() {
        val body = """{"state": "ended", "changes": [{"path": "a.txt", "mode": "100644", "content": "not base64!"}]}"""
        val relay = relayAnswering(answer("200 OK", body))

        assertThrows(RelayFailed::class.java) { relay.read("sandbox-7") }
    }

    @Test
    fun `an answer of 9 MiB is read`() {
        val body = WORKING + " ".repeat(RELAY_LIMIT - WORKING.length)
        val relay = relayAnswering(answer("200 OK", body))

        assertEquals(RelayState.Working, relay.read("sandbox-7"))
    }

    @Test
    fun `an answer over 9 MiB throws RelayFailed even when its text is valid`() {
        val size = RELAY_LIMIT + 1
        val head = "HTTP/1.1 200 OK\r\ncontent-length: $size\r\n\r\n".toByteArray()
        val relay = relayAnswering(head + ByteArray(size) { ' '.code.toByte() })

        assertThrows(RelayFailed::class.java) { relay.read("sandbox-7") }
    }

    @Test
    fun `a chunked answer throws RelayFailed`() {
        val relay = relayAnswering(answer("200 OK", WORKING, "transfer-encoding: chunked\r\n"))

        assertThrows(RelayFailed::class.java) { relay.read("sandbox-7") }
    }

    @Test
    fun `a connection that breaks during the answer throws RelayFailed`() {
        val broken = object : InputStream() {
            override fun read(): Int = throw IOException("connection reset")
        }
        router = StandIn(broken)
        val relay = RouterWorkRelay(RouterChannel({ router }, "router.invalid", AgentRuntimeSettings.Substrate()))

        assertThrows(RelayFailed::class.java) { relay.start("sandbox-7", "fix", ByteArray(0)) }
    }

    @Test
    fun `a router that takes no connection throws RelayFailed`() {
        val relay = RouterWorkRelay(
            RouterChannel({ throw IOException("refused") }, "router.invalid", AgentRuntimeSettings.Substrate()),
        )

        assertThrows(RelayFailed::class.java) { relay.read("sandbox-7") }
    }
}
