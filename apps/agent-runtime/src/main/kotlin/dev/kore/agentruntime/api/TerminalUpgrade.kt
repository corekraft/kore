package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxTerminal
import jakarta.servlet.http.HttpUpgradeHandler
import jakarta.servlet.http.WebConnection
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

private const val CHUNK = 8192

class TerminalUpgrade : HttpUpgradeHandler {
    private lateinit var terminal: SandboxTerminal
    private val ended = AtomicBoolean()

    fun carry(terminal: SandboxTerminal) {
        this.terminal = terminal
    }

    override fun init(connection: WebConnection) {
        val caller = connection.inputStream
        val screen = connection.outputStream
        thread(isDaemon = true) { pass(caller, terminal.toSandbox, connection) }
        thread(isDaemon = true) { pass(terminal.fromSandbox, screen, connection) }
    }

    override fun destroy() = terminal.close()

    private fun pass(from: InputStream, to: OutputStream, connection: WebConnection) {
        val chunk = ByteArray(CHUNK)
        try {
            while (true) {
                val size = from.read(chunk)
                if (size < 0) break
                to.write(chunk, 0, size)
                to.flush()
            }
        } catch (_: IOException) {
        } finally {
            if (ended.compareAndSet(false, true)) {
                terminal.close()
                connection.close()
            }
        }
    }
}
