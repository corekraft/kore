package dev.kore.agentruntime.sandbox

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.SocketTimeoutException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTimeoutPreemptively
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

private class MovingClock(var now: Instant = Instant.parse("2026-12-23T08:00:00Z")) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

@ExtendWith(OutputCaptureExtension::class)
class PersonTerminalsTest {
    private val done = CopyOnWriteArrayList<String>()
    private val clock = MovingClock()
    private var writes = true
    private val terminals = PersonTerminals(
        PersonAudit { event, sandboxId ->
            if (!writes) throw AuditNotWritten()
            done += "audit $event $sandboxId"
        },
        clock,
    )

    private fun terminal(
        label: String = "one",
        shown: InputStream = ByteArrayInputStream(byteArrayOf(1)),
        onClose: () -> Unit = {},
    ) =
        object : SandboxTerminal {
            override val accept = "abc"
            override val fromSandbox = shown
            override val toSandbox = ByteArrayOutputStream()

            override fun close() {
                done += "closed $label"
                onClose()
            }
        }

    private fun open(
        id: String = "sbx-1",
        label: String = "one",
        session: String = "made-up-session",
        shown: InputStream = ByteArrayInputStream(byteArrayOf(1)),
        onClose: () -> Unit = {},
    ) =
        terminals.open(id, session) {
            done += "opened $label"
            terminal(label, shown, onClose)
        }

    @Test
    fun `the audit line of the open is written before the terminal opens`() {
        open()

        assertEquals(listOf("audit open sbx-1", "opened one"), done)
    }

    @Test
    fun `with no audit line, no terminal opens`() {
        writes = false

        assertThrows(AuditNotWritten::class.java) { open() }

        assertEquals(emptyList<String>(), done)
        writes = true
        open()
    }

    @Test
    fun `a second terminal of the same agent sandbox is refused while one is open`() {
        open()

        assertThrows(PersonTerminalOpen::class.java) { open(label = "two") }

        assertEquals(listOf("audit open sbx-1", "opened one"), done)
    }

    @Test
    fun `closing the terminal writes one audit line and frees the place once`() {
        val first = open()

        first.close()
        open(label = "two")
        first.close()

        assertThrows(PersonTerminalOpen::class.java) { open(label = "three") }
        assertEquals(1, done.count { it == "audit close sbx-1" })
    }

    @ParameterizedTest(name = "frees the place when the sandbox side ends by {0}, while the caller still hangs")
    @ValueSource(strings = ["a close of the router", "the idle limit", "a failure"])
    fun sandboxSideEnds(end: String) {
        val shown = when (end) {
            "a close of the router" -> ByteArrayInputStream(ByteArray(0))
            else -> object : InputStream() {
                override fun read(): Int =
                    throw if (end == "the idle limit") SocketTimeoutException("idle") else IOException("reset")
            }
        }
        val first = open(shown = shown)

        runCatching { first.fromSandbox.read(ByteArray(16)) }

        open(label = "two")
        assertEquals(1, done.count { it == "audit close sbx-1" })
    }

    @Test
    fun `an open that fails frees the place and writes the close line`() {
        assertThrows(IOException::class.java) {
            terminals.open("sbx-1", "made-up-session") { throw IOException("no actor") }
        }

        assertEquals(listOf("audit open sbx-1", "audit close sbx-1"), done)
        open()
    }

    @Test
    fun `the terminal is closed when its agent sandbox ends`() {
        open()
        open("sbx-2", "two")

        terminals.close("sbx-1")

        assertEquals(listOf("closed one"), done.filter { it.startsWith("closed") })
    }

    @Test
    fun `a terminal is closed when its agent sandbox no longer admits the person`() {
        open()
        open("sbx-2", "two")

        terminals.closeStale { it != "sbx-2" }

        assertEquals(listOf("closed two"), done.filter { it.startsWith("closed") })
    }

    @Test
    fun `a terminal is closed one hour after it opens`() {
        open()

        clock.now += Duration.ofMinutes(59)
        terminals.closeStale { true }
        assertEquals(emptyList<String>(), done.filter { it.startsWith("closed") })

        clock.now += Duration.ofMinutes(1)
        terminals.closeStale { true }

        assertEquals(listOf("closed one"), done.filter { it.startsWith("closed") })
    }

    @Test
    fun `a terminal whose session has ended is closed by the session check`() {
        open(session = "made-up-session")
        open("sbx-2", "two", session = "made-up-other-session")

        terminals.closeEnded { _, session -> session == "made-up-session" }

        assertEquals(listOf("closed one"), done.filter { it.startsWith("closed") })
    }

    @Test
    fun `a terminal whose session is still active stays open through the session check`() {
        open(session = "made-up-session")

        terminals.closeEnded { _, _ -> false }

        assertEquals(emptyList<String>(), done.filter { it.startsWith("closed") })
    }

    @Test
    fun `a stop of the service closes each terminal`() {
        open()
        open("sbx-2", "two")

        terminals.closeAll()

        assertEquals(setOf("closed one", "closed two"), done.filter { it.startsWith("closed") }.toSet())
    }

    @Test
    fun `a close whose audit line is not written says the fix`(output: CapturedOutput) {
        val first = open()
        writes = false

        first.close()

        assertTrue("set the logger dev.kore.agentruntime.audit to INFO" in output.all, output.all)
    }

    @Test
    fun `the refusal of a second terminal says what to do when the connection is lost`() {
        open()

        val refused = assertThrows(PersonTerminalOpen::class.java) { open(label = "two") }

        val message = refused.message.orEmpty()
        assertTrue("If its connection is lost, wait 2 minutes and open it again." in message, message)
    }

    @ParameterizedTest(name = "a close that {0} holds no caller, stops no other close and logs no output")
    @ValueSource(strings = ["throws", "never returns"])
    fun badClose(
        close: String,
        output: CapturedOutput,
    ) {
        val stuck = CountDownLatch(1)
        open("sbx-1", "one") { if (close == "throws") throw IOException("made-up-output") else stuck.await() }
        open("sbx-2", "two")

        assertTimeoutPreemptively(Duration.ofSeconds(10)) { terminals.closeAll() }

        assertEquals(setOf("closed one", "closed two"), done.filter { it.startsWith("closed") }.toSet())
        assertTrue("sbx-1" in output.all, output.all)
        assertTrue("read the log of atenet-router" in output.all, output.all)
        assertFalse("made-up-output" in output.all, output.all)
        if (close == "throws") assertTrue("java.io.IOException" in output.all, output.all)
        open("sbx-1", "three")
        stuck.countDown()
    }
}
