package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.SandboxTerminal
import jakarta.servlet.http.HttpUpgradeHandler
import jakarta.servlet.http.WebConnection
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.SocketTimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import org.slf4j.LoggerFactory

private const val CHUNK = 8192
private const val CALLER_SILENT =
    "the caller sent nothing, not even a websocket pong, for the connection timeout of the HTTP server"
private const val ROUTER_SILENT = "the router sent nothing for agent-runtime.substrate.terminal-idle-seconds"

class TerminalUpgrade : HttpUpgradeHandler {
    private val log = LoggerFactory.getLogger(TerminalUpgrade::class.java)
    private lateinit var terminal: SandboxTerminal
    private lateinit var label: String
    private val ended = AtomicBoolean()

    fun carry(terminal: SandboxTerminal, label: String) {
        this.terminal = terminal
        this.label = label
    }

    override fun init(connection: WebConnection) {
        val caller = connection.inputStream
        val screen = connection.outputStream
        thread(isDaemon = true) { pass(caller, terminal.toSandbox, connection, CALLER_SILENT) }
        thread(isDaemon = true) { pass(terminal.fromSandbox, screen, connection, ROUTER_SILENT) }
    }

    override fun destroy() = terminal.close()

    private fun pass(from: InputStream, to: OutputStream, connection: WebConnection, silence: String) {
        val chunk = ByteArray(CHUNK)
        var failure: IOException? = null
        try {
            while (true) {
                val size = try {
                    from.read(chunk)
                } catch (timeout: SocketTimeoutException) {
                    throw IOException(silence, timeout)
                }
                if (size < 0) break
                to.write(chunk, 0, size)
                to.flush()
            }
        } catch (error: IOException) {
            failure = error
        } finally {
            if (ended.compareAndSet(false, true)) {
                failure?.let { log.warn("The $label ended: ${it.message}. Open the terminal again.", it) }
                terminal.close()
                connection.close()
            }
        }
    }
}
