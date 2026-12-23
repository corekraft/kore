package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxTerminal
import jakarta.servlet.ServletInputStream
import jakarta.servlet.ServletOutputStream
import jakarta.servlet.ReadListener
import jakarta.servlet.WriteListener
import jakarta.servlet.http.WebConnection
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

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

class TerminalUpgradeTest {
    @Test
    fun `the bytes pass both ways, and the end of the sandbox closes both sides`() {
        val typed = ByteArrayOutputStream()
        val shown = ByteArrayOutputStream()
        val screen = PipedOutputStream()
        val closed = CountDownLatch(2)
        val arrived = CountDownLatch(1)
        val terminal = object : SandboxTerminal {
            override val accept = "abc"
            override val fromSandbox = PipedInputStream(screen)
            override val toSandbox = object : ByteArrayOutputStream() {
                override fun flush() {
                    typed.write(toByteArray())
                    arrived.countDown()
                }
            }

            override fun close() {
                closed.countDown()
            }
        }
        val silent = PipedOutputStream()
        val keyboard = PipedInputStream(silent)
        val connection = object : WebConnection {
            override fun getInputStream() = Incoming(keyboard)

            override fun getOutputStream() = Outgoing(shown)

            override fun close() = closed.countDown()
        }
        val upgrade = TerminalUpgrade()
        upgrade.carry(terminal)

        upgrade.init(connection)
        silent.write("typed".toByteArray())
        silent.flush()
        assertTrue(arrived.await(5, TimeUnit.SECONDS))
        screen.write("screen".toByteArray())
        screen.close()

        assertTrue(closed.await(5, TimeUnit.SECONDS))
        assertEquals("typed", typed.toString())
        assertEquals("screen", shown.toString())
    }
}
