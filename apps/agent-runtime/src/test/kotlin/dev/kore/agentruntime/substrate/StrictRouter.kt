package dev.kore.agentruntime.substrate

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.Socket

private val TARGET = Regex("ate-target-actor: [^/\\r\\n]+/([^\\r\\n]+)")
private val NO_SUCH_ACTOR = "HTTP/1.1 404 Not Found\r\ncontent-length: 15\r\n\r\nactor not found".toByteArray()

internal class StrictRouter(
    private val created: () -> Set<String>,
    private val answering: (String) -> InputStream,
) {
    var sent = ""
        private set

    var closed = false
        private set

    var opened = 0
        private set

    fun open(): Socket {
        opened++
        return connection()
    }

    private fun connection(): Socket =
        object : Socket() {
            private val out = ByteArrayOutputStream()

            override fun getOutputStream() = out

            override fun getInputStream(): InputStream {
                sent = out.toString()
                val target = TARGET.find(sent)?.groupValues?.get(1)
                return if (target != null && target in created()) answering(sent) else ByteArrayInputStream(NO_SUCH_ACTOR)
            }

            override fun setSoTimeout(timeout: Int) {}

            override fun close() {
                closed = true
            }
        }
}
