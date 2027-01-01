package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.result.DeletedFile
import dev.kore.agentruntime.result.WrittenFile
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.work.RelayErrored
import dev.kore.agentruntime.work.RelayFailed
import dev.kore.agentruntime.work.RelayRefused
import dev.kore.agentruntime.work.RelayState
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream
import java.io.SequenceInputStream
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

private fun answer(status: String, body: String, extra: String = ""): ByteArray =
    "HTTP/1.1 $status\r\n${extra}content-length: ${body.toByteArray().size}\r\n\r\n$body".toByteArray()

class RouterWorkRelayTest {
    private lateinit var router: StrictRouter

    private fun relayAnswering(response: ByteArray): RouterWorkRelay = relayAnsweringWith { ByteArrayInputStream(response) }

    private fun relayAnsweringWith(answering: () -> InputStream): RouterWorkRelay {
        router = StrictRouter({ setOf("sandbox-7") }) { answering() }
        return RouterWorkRelay(
            RouterChannel({ router.open() }, "router.invalid", AgentRuntimeSettings.Substrate(atespace = "trial-space")),
            { _ -> },
        )
    }

    @Test
    fun `a failed policy check stops the call before a connection opens and keeps the message of the check`() {
        router = StrictRouter({ setOf("sandbox-7") }) { ByteArrayInputStream(answer("200 OK", WORKING)) }
        val relay = RouterWorkRelay(
            RouterChannel({ router.open() }, "router.invalid", AgentRuntimeSettings.Substrate(atespace = "trial-space")),
        ) { throw SubstrateFailed("The actor sandbox-7 has no egress policy, so the service starts nothing in it.") }

        val failed = assertThrows(SubstrateFailed::class.java) { relay.start("7", "fix", ByteArray(0)) }

        assertEquals("The actor sandbox-7 has no egress policy, so the service starts nothing in it.", failed.message)
        assertEquals(0, router.opened)
    }

    @Test
    fun `a close sends a post to the close route of the run`() {
        val relay = relayAnswering(answer("200 OK", """{"state": "closed"}"""))

        relay.close("7", 2)

        assertTrue(router.sent.toString().startsWith("POST /work/2/close HTTP/1.1\r\n"), router.sent.toString())
    }

    @Test
    fun `a close that the relay does not take fails with RelayFailed`() {
        val relay = relayAnswering(answer("409 Conflict", """{"state": "x"}"""))

        assertThrows(RelayFailed::class.java) { relay.close("7", 2) }
    }

    @Test
    fun `a start sends the ticket and the base64 of the archive to the work route of the sandbox`() {
        val relay = relayAnswering(answer("200 OK", WORKING))

        assertEquals(RelayState.Working, relay.start("7", "fix the test", byteArrayOf(1, 2, 3)))

        val sent = router.sent.toString()
        assertTrue(sent.startsWith("PUT /work/1 HTTP/1.1\r\nHost: router.invalid\r\n"), sent)
        assertTrue("\r\nate-target-actor: trial-space/sandbox-7\r\n" in sent, sent)
        assertTrue(sent.endsWith("""{"ticket":"fix the test","source":"AQID"}"""), sent)
        assertTrue(router.closed)
    }

    @Test
    fun `a start and a read of a later run send its run number in the route`() {
        val relay = relayAnswering(answer("200 OK", WORKING))

        relay.start("7", "fix", ByteArray(0), 2)

        assertTrue(router.sent.toString().startsWith("PUT /work/2 HTTP/1.1\r\n"), router.sent.toString())
        val read = relayAnswering(answer("404 Not Found", ""))
        read.read("7", 3)
        assertTrue(router.sent.toString().startsWith("GET /work/3 HTTP/1.1\r\n"), router.sent.toString())
    }

    @Test
    fun `a start answered with working or notStarted returns that state and ignores its error text`() {
        val states = listOf("working" to RelayState.Working, "notStarted" to RelayState.NotStarted)

        states.forEach { (name, expected) ->
            val relay = relayAnswering(answer("200 OK", """{"state": "$name", "error": "$MARKER"}"""))

            assertEquals(expected, relay.start("7", "fix", ByteArray(0)))
        }
    }

    @Test
    fun `a repeated start of work that ended returns working, so that the next read takes the result`() {
        val relay = relayAnswering(answer("200 OK", """{"state": "ended"}"""))

        assertEquals(RelayState.Working, relay.start("7", "fix", ByteArray(0)))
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

            assertEquals(expected, relay.read("7"))
        }
    }

    @Test
    fun `a read of an ended run returns each written file with its mode and its decoded content`() {
        val body = """{"state": "ended", "changes": [{"path": "src/Main.kt", "mode": "100644", "content": "aGVsbG8K"}]}"""
        val relay = relayAnswering(answer("200 OK", body))

        val written = (relay.read("7") as RelayState.Ended).changes.single() as WrittenFile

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

        assertEquals(listOf(DeletedFile("old.txt")), (relay.read("7") as RelayState.Ended).changes)
    }

    @Test
    fun `a read answered with 404 returns no state`() {
        val relay = relayAnswering(answer("404 Not Found", """{"error": "$MARKER"}"""))

        assertNull(relay.read("7"))
    }

    @Test
    fun `a start answered with a status from 400 to 499 throws RelayRefused without keeping the answer`() {
        listOf("400 Bad Request", "409 Conflict", "413 Content Too Large").forEach { status ->
            val refused = assertThrows(RelayRefused::class.java) {
                relayAnswering(answer(status, MARKER)).start("7", "fix", ByteArray(0))
            }

            assertFalse(MARKER in refused.stackTraceToString(), refused.stackTraceToString())
        }
    }

    @Test
    fun `a start answered with 409 whose body names a code throws RelayRefused with that code as its cause`() {
        val refused = assertThrows(RelayRefused::class.java) {
            relayAnswering(answer("409 Conflict", """{"code": "CLAUDE_WORKING", "state": "refused"}""")).start("7", "fix", ByteArray(0))
        }

        assertEquals("CLAUDE_WORKING", refused.causeCode)
    }

    @Test
    fun `a start answered with 409 whose body names no code throws RelayRefused with no cause`() {
        val refused = assertThrows(RelayRefused::class.java) {
            relayAnswering(answer("409 Conflict", """{"state": "refused"}""")).start("7", "fix", ByteArray(0))
        }

        assertNull(refused.causeCode)
    }

    @Test
    fun `a start answered with 409 whose body breaks while it is read still throws RelayRefused with no cause`() {
        val broken = object : InputStream() {
            override fun read(): Int = throw IOException("connection reset")
        }
        val head = "HTTP/1.1 409 Conflict\r\ncontent-length: 20\r\n\r\n".toByteArray()
        val refused = assertThrows(RelayRefused::class.java) {
            relayAnsweringWith { SequenceInputStream(ByteArrayInputStream(head), broken) }.start("7", "fix", ByteArray(0))
        }

        assertNull(refused.causeCode)
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `a start answered with 409 logs the status and the cause, and never the rest of the body`(output: CapturedOutput) {
        assertThrows(RelayRefused::class.java) {
            relayAnswering(answer("409 Conflict", """{"code": "RUN_OPEN", "text": "$MARKER"}""")).start("7", "fix", ByteArray(0))
        }

        assertTrue("status 409" in output.toString(), output.toString())
        assertTrue("RUN_OPEN" in output.toString(), output.toString())
        assertFalse(MARKER in output.toString(), output.toString())
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `a start answered with 409 whose code is not in the fixed list logs unknown and keeps no cause`(output: CapturedOutput) {
        val refused = assertThrows(RelayRefused::class.java) {
            relayAnswering(answer("409 Conflict", """{"code": "made-up\n$MARKER"}""")).start("7", "fix", ByteArray(0))
        }

        assertNull(refused.causeCode)
        assertTrue("status 409" in output.toString(), output.toString())
        assertTrue("unknown" in output.toString(), output.toString())
        assertFalse(MARKER in output.toString(), output.toString())
        assertFalse("made-up" in output.toString(), output.toString())
    }

    @Test
    fun `a start answered with 500 throws RelayErrored without keeping the answer`() {
        val errored = assertThrows(RelayErrored::class.java) {
            relayAnswering(answer("500 Internal Server Error", MARKER)).start("7", "fix", ByteArray(0))
        }

        assertFalse(MARKER in errored.stackTraceToString(), errored.stackTraceToString())
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `a start answered with 500 logs the status and never the body of the answer`(output: CapturedOutput) {
        assertThrows(RelayErrored::class.java) {
            relayAnswering(answer("500 Internal Server Error", MARKER)).start("7", "fix", ByteArray(0))
        }

        assertTrue("status 500" in output.toString(), output.toString())
        assertFalse(MARKER in output.toString(), output.toString())
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `an answer whose body is not JSON logs the reason and never the body`(output: CapturedOutput) {
        assertThrows(RelayFailed::class.java) {
            relayAnswering(answer("200 OK", MARKER)).read("7")
        }

        assertTrue("the body is not JSON" in output.toString(), output.toString())
        assertFalse(MARKER in output.toString(), output.toString())
    }

    @Test
    fun `a start answered with 503 and a read answered with any status but 200 or 404 throw RelayFailed`() {
        val started = assertThrows(RelayFailed::class.java) {
            relayAnswering(answer("503 Service Unavailable", MARKER)).start("7", "fix", ByteArray(0))
        }
        assertFalse(MARKER in started.stackTraceToString(), started.stackTraceToString())

        listOf("400 Bad Request", "409 Conflict", "500 Internal Server Error").forEach { status ->
            val read = assertThrows(RelayFailed::class.java) { relayAnswering(answer(status, MARKER)).read("7") }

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
            val failed = assertThrows(RelayFailed::class.java) { relayAnswering(answer("200 OK", form)).read("7") }

            assertFalse(MARKER in failed.stackTraceToString(), failed.stackTraceToString())
        }
    }

    @Test
    fun `a written file whose content is not base64 throws RelayFailed`() {
        val body = """{"state": "ended", "changes": [{"path": "a.txt", "mode": "100644", "content": "not base64!"}]}"""
        val relay = relayAnswering(answer("200 OK", body))

        assertThrows(RelayFailed::class.java) { relay.read("7") }
    }

    @Test
    fun `an answer of 9 MiB is read`() {
        val body = WORKING + " ".repeat(RELAY_LIMIT - WORKING.length)
        val relay = relayAnswering(answer("200 OK", body))

        assertEquals(RelayState.Working, relay.read("7"))
    }

    @Test
    fun `an answer over 9 MiB throws RelayFailed even when its text is valid`() {
        val size = RELAY_LIMIT + 1
        val head = "HTTP/1.1 200 OK\r\ncontent-length: $size\r\n\r\n".toByteArray()
        val relay = relayAnswering(head + ByteArray(size) { ' '.code.toByte() })

        assertThrows(RelayFailed::class.java) { relay.read("7") }
    }

    @Test
    fun `a chunked answer throws RelayFailed`() {
        val relay = relayAnswering(answer("200 OK", WORKING, "transfer-encoding: chunked\r\n"))

        assertThrows(RelayFailed::class.java) { relay.read("7") }
    }

    @Test
    fun `a connection that breaks during the answer throws RelayFailed`() {
        val broken = object : InputStream() {
            override fun read(): Int = throw IOException("connection reset")
        }
        val relay = relayAnsweringWith { broken }

        assertThrows(RelayFailed::class.java) { relay.start("7", "fix", ByteArray(0)) }
    }

    @Test
    fun `a router that takes no connection throws RelayFailed`() {
        val relay = RouterWorkRelay(
            RouterChannel({ throw IOException("refused") }, "router.invalid", AgentRuntimeSettings.Substrate()),
            { _ -> },
        )

        assertThrows(RelayFailed::class.java) { relay.read("7") }
    }
}
