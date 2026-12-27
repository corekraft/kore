package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxTerminal
import jakarta.servlet.ServletInputStream
import jakarta.servlet.ServletOutputStream
import jakarta.servlet.ReadListener
import jakarta.servlet.WriteListener
import jakarta.servlet.http.WebConnection
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.net.SocketTimeoutException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

private const val LABEL = "terminal build of the agent sandbox sbx-1"

private class Incoming(private val source: InputStream) : ServletInputStream() {
    override fun read(): Int = source.read()

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int = source.read(buffer, offset, length)

    override fun isFinished() = false

    override fun isReady() = true

    override fun setReadListener(listener: ReadListener) = Unit
}

private class Outgoing(private val target: ByteArrayOutputStream) : ServletOutputStream() {
    override fun write(byte: Int) = target.write(byte)

    override fun isReady() = true

    override fun setWriteListener(listener: WriteListener) = Unit
}

private class Failing(private val failure: IOException) : InputStream() {
    override fun read(): Int = throw failure
}

private class BytesThenFailing(private val bytes: ByteArray, private val failure: IOException) : InputStream() {
    private var sent = false

    override fun read(): Int = throw failure

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (sent) throw failure
        sent = true
        bytes.copyInto(buffer, offset)
        return bytes.size
    }
}

private class Session(
    caller: InputStream,
    sandbox: InputStream,
    toSandbox: ByteArrayOutputStream = ByteArrayOutputStream(),
) {
    val shown = ByteArrayOutputStream()
    private val closed = CountDownLatch(2)

    init {
        val terminal = object : SandboxTerminal {
            override val accept = "abc"
            override val fromSandbox = sandbox
            override val toSandbox = toSandbox

            override fun close() = closed.countDown()
        }
        val connection = object : WebConnection {
            override fun getInputStream() = Incoming(caller)

            override fun getOutputStream() = Outgoing(shown)

            override fun close() = closed.countDown()
        }
        val upgrade = TerminalUpgrade()
        upgrade.carry(terminal, LABEL)
        upgrade.init(connection)
    }

    fun ends() = assertTrue(closed.await(5, TimeUnit.SECONDS))
}

private fun silent(): InputStream = PipedInputStream(PipedOutputStream())

@ExtendWith(OutputCaptureExtension::class)
class TerminalUpgradeTest {
    @Test
    fun `the bytes pass both ways, and the end of the sandbox closes both sides`(output: CapturedOutput) {
        val typed = ByteArrayOutputStream()
        val arrived = CountDownLatch(1)
        val screen = PipedOutputStream()
        val keys = PipedOutputStream()
        val sandbox = object : ByteArrayOutputStream() {
            override fun flush() {
                typed.write(toByteArray())
                arrived.countDown()
            }
        }
        val session = Session(PipedInputStream(keys), PipedInputStream(screen), sandbox)

        keys.write("typed".toByteArray())
        keys.flush()
        assertTrue(arrived.await(5, TimeUnit.SECONDS))
        screen.write("screen".toByteArray())
        screen.close()

        session.ends()
        assertEquals("typed", typed.toString())
        assertEquals("screen", session.shown.toString())
        assertTrue(LABEL !in output.all, output.all)
    }

    @Test
    fun `a router that is silent past the idle limit ends the terminal, and the log names the setting`(
        output: CapturedOutput,
    ) {
        Session(silent(), Failing(SocketTimeoutException("Read timed out"))).ends()

        assertTrue("The $LABEL ended: the router sent nothing for agent-runtime.substrate.terminal-idle-seconds" in output.all, output.all)
    }

    @Test
    fun `a router that fails ends the terminal, and the log names the cause`(output: CapturedOutput) {
        Session(silent(), Failing(IOException("Connection reset"))).ends()

        assertTrue("The $LABEL ended: Connection reset" in output.all, output.all)
    }

    @Test
    fun `a stream that fails after its bytes passed logs the cause and none of the bytes`(output: CapturedOutput) {
        Session(silent(), BytesThenFailing("made-up-value".toByteArray(), IOException("Connection reset"))).ends()

        assertTrue("The $LABEL ended: Connection reset" in output.all, output.all)
        assertFalse("made-up-value" in output.all, output.all)
    }
}
