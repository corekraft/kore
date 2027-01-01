package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.work.RelayFailed
import dev.kore.agentruntime.work.StoredTicketWork
import dev.kore.agentruntime.work.TicketSource
import dev.kore.agentruntime.work.TicketSources
import dev.kore.agentruntime.work.WorkRefusal
import dev.kore.agentruntime.work.WorkRefused
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.ServerSocket
import java.net.Socket
import java.nio.file.Files
import java.nio.file.Path
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.io.TempDir

private val IMAGE: Path = Path.of("image").toAbsolutePath()
private const val BASE = "1234567890abcdef1234567890abcdef12345678"
private const val LISTEN_SECONDS = 20L

private val LAUNCHER =
    """
    import sys
    sys.dont_write_bytecode = True
    sys.path.insert(0, sys.argv[1])
    import claude_input
    import relay
    import work

    PORT = int(sys.argv[2])
    FOLDER = sys.argv[3]
    CONTROL = sys.argv[4]


    def state():
        with open(CONTROL, encoding="utf-8") as file:
            return file.read().strip()


    class Claude:
        def ensure_waiting(self):
            if state() != "waiting":
                raise claude_input.NotWaiting("Claude Code does not wait for a ticket in terminal main.", "NO_CLAUDE_CODE")

        def say(self, sentence):
            with open(CONTROL, "w", encoding="utf-8") as file:
                file.write("working")

        def is_working(self):
            return state() == "working"


    relay.server(("127.0.0.1", PORT), "hc", ticket_work=work.Work(FOLDER, claude=Claude())).serve_forever()
    """.trimIndent()

class RelayProcessTest {
    @TempDir
    lateinit var volume: Path

    private val processes = mutableListOf<Process>()

    @AfterEach
    fun stopRelays() {
        processes.forEach { it.destroyForcibly() }
    }

    private fun control(): Path = volume.resolve("claude-state")

    private fun freePort(): Int = ServerSocket(0).use { it.localPort }

    private fun startRelay(port: Int) {
        val launcher = volume.resolve("launch-relay.py")
        Files.writeString(launcher, LAUNCHER)
        Files.writeString(control(), "absent")
        val process =
            ProcessBuilder(
                "python3",
                "-B",
                launcher.toString(),
                IMAGE.toString(),
                port.toString(),
                volume.resolve("ticket").toString(),
                control().toString(),
            ).redirectErrorStream(true)
                .redirectOutput(volume.resolve("relay.log").toFile())
                .start()
        processes += process
        waitUntilListening(port)
    }

    private fun waitUntilListening(port: Int) {
        val deadline = System.nanoTime() + LISTEN_SECONDS * 1_000_000_000L
        while (System.nanoTime() < deadline) {
            try {
                Socket("127.0.0.1", port).close()
                return
            } catch (_: IOException) {
                Thread.sleep(100)
            }
        }
        throw IllegalStateException("The relay process does not listen on port $port. Read ${volume.resolve("relay.log")}.")
    }

    private fun workAt(port: Int): StoredTicketWork {
        val channel =
            RouterChannel(
                { Socket("127.0.0.1", port) },
                "127.0.0.1",
                AgentRuntimeSettings.Substrate(atespace = "trial-space"),
            )
        val sources = TicketSources { TicketSource("Add the note", "Body text", BASE, zipOf("docs/note.md")) }
        return StoredTicketWork(volume, sources, RouterWorkRelay(channel) { _ -> }) { _, _ -> }
    }

    private fun zipOf(vararg names: String): ByteArray {
        val bytes = ByteArrayOutputStream()
        ZipOutputStream(bytes).use { zip ->
            names.forEach { name ->
                zip.putNextEntry(ZipEntry("top/$name"))
                zip.write("hello".toByteArray())
                zip.closeEntry()
            }
        }
        return bytes.toByteArray()
    }

    @Test
    fun `refuses a start while Claude Code does not wait, then starts the same ticket and reads waiting and working`() {
        val port = freePort()
        startRelay(port)
        val work = workAt(port)

        val refused = assertThrows<WorkRefused> { work.call("sb", 1) }
        assertEquals(WorkRefusal.CLAUDE_NOT_WAITING, refused.reason)
        assertFalse(Files.exists(volume.resolve("work/sb/work.json")))

        Files.writeString(control(), "waiting")
        assertEquals(WorkStatus(1, WorkState.WORKING, null, null), work.call("sb", 1))

        Files.writeString(control(), "waiting")
        assertEquals(WorkStatus(1, WorkState.WAITING, null, null), work.call("sb", 1))

        Files.writeString(control(), "working")
        assertEquals(WorkStatus(1, WorkState.WORKING, null, null), work.call("sb", 1))
    }

    @Test
    fun `a relay that is not listening throws RelayFailed and keeps its work file`() {
        val port = freePort()
        assertThrows<RelayFailed> { workAt(port).call("sb", 1) }
        assertTrue(Files.exists(volume.resolve("work/sb/work.json")))
    }
}
