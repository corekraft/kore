package dev.kore.agentruntime.work

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.io.TempDir

private const val BASE = "0123456789abcdef0123456789abcdef01234567"

class StoredTicketWorkBeforeStartTest {
    @TempDir
    lateinit var volume: Path

    private val events = mutableListOf<String>()

    private fun recordOnDisk(sandbox: String): Boolean = Files.exists(volume.resolve("work").resolve(sandbox).resolve("work.json"))

    private val relay = object : WorkRelay {
        override fun start(sandbox: String, ticket: String, archive: ByteArray, run: Int): RelayState {
            events += "relay starts, work record on disk=${recordOnDisk(sandbox)}"
            return RelayState.Working
        }

        override fun read(sandbox: String, run: Int): RelayState? = RelayState.Working

        override fun close(sandbox: String, run: Int) {}
    }

    private fun archive(): ByteArray {
        val bytes = ByteArrayOutputStream()
        ZipOutputStream(bytes).use { zip ->
            zip.putNextEntry(ZipEntry("top/docs/note.md"))
            zip.closeEntry()
        }
        return bytes.toByteArray()
    }

    @Test
    fun `runs the before-start hook once, after the work record is written and before the relay starts the ticket`() {
        val work = StoredTicketWork(
            volume,
            TicketSources { TicketSource("Add the note", "Body text", BASE, archive()) },
            relay,
        ) { _, _ -> }

        work.call("sbx-1", 1234, false, false) {
            events += "hook, work record on disk=${recordOnDisk("sbx-1")}"
        }
        work.call("sbx-1", 1234, false, false) { events += "hook again" }

        assertEquals(listOf("hook, work record on disk=true", "relay starts, work record on disk=true"), events)
    }

    @Test
    fun `a before-start hook that raises an IO error leaves no work record, and the relay starts no ticket`() {
        val work = StoredTicketWork(
            volume,
            TicketSources { TicketSource("Add the note", "Body text", BASE, archive()) },
            relay,
        ) { _, _ -> }

        assertThrows<IOException> {
            work.call("sbx-1", 1234, false, false) { throw IOException("made-up write failure") }
        }

        assertFalse(recordOnDisk("sbx-1"), "The refused give left a work record on disk.")
        assertEquals(emptyList<String>(), events)
    }
}
