package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.EndedSandbox
import dev.kore.agentruntime.sandbox.History
import dev.kore.agentruntime.sandbox.Notice
import dev.kore.agentruntime.sandbox.SuborgNotice
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class HistoryFileTest {
    @TempDir
    lateinit var directory: Path

    private val history = History(
        listOf(SuborgNotice("factory", Notice("id-1", "7", "End its session."))),
        listOf(EndedSandbox("7", "factory", "session-1", "a6", Instant.parse("2026-12-23T10:00:00Z"), false)),
    )

    private val file get() = directory.resolve("history").resolve("history.json")

    @Test
    fun `the history that one service saves, the next service reads`() {
        assertEquals(History(), HistoryFile(file).load())

        HistoryFile(file).save(history)

        assertEquals(history, HistoryFile(file).load())
    }

    @Test
    fun `a history file that does not parse stops no start, is kept aside and is named in the log`(
        output: CapturedOutput,
    ) {
        HistoryFile(file).save(history)
        Files.writeString(file, "not a history")

        assertEquals(History(), HistoryFile(file).load())

        assertEquals("not a history", Files.readString(file.resolveSibling("history.json.unreadable")))
        assertTrue("$file does not parse" in output.out, output.out)
        val aside = file.resolveSibling("history.json.unreadable")
        val fix = "Stop the service, add the repaired entries of $aside to $file, delete $aside, " +
            "and start the service again."
        assertTrue(fix in HistoryFile(file).damaged().orEmpty(), HistoryFile(file).damaged())
        Files.delete(aside)
        assertEquals(null, HistoryFile(file).damaged())
    }

    @Test
    fun `a history file that cannot be read stops the start, and the error says how to fix it`() {
        Files.createDirectories(file)

        val refused = assertThrows(IllegalStateException::class.java) { HistoryFile(file).load() }

        assertEquals(
            "The history file $file cannot be read, so the service does not start. Make the file and the " +
                "directory of agent-runtime.substrate.records readable, and start the service again.",
            refused.message,
        )
    }

    @Test
    fun `an aside file that cannot be checked counts as a damaged history`() {
        val aside = file.resolveSibling("history.json.unreadable")
        Files.createDirectories(file.parent)
        Files.createSymbolicLink(aside, aside)

        assertTrue("$aside" in HistoryFile(file).damaged().orEmpty(), HistoryFile(file).damaged())
    }

    @Test
    fun `a history that cannot be saved stops no end, and the log says how to fix it`(output: CapturedOutput) {
        Files.writeString(directory.resolve("history"), "a file where the directory belongs")

        HistoryFile(file).save(history)

        val fix = "Make the directory of agent-runtime.substrate.records writable, with free space."
        assertTrue(fix in output.out, output.out)
    }

    @Test
    fun `a save that fails leaves the history unsaved until one succeeds`() {
        val blocking = file.parent
        Files.writeString(blocking, "a file where the directory belongs")
        val store = HistoryFile(file)

        store.save(history)

        assertEquals(true, store.unsaved())
        Files.delete(blocking)
        store.save(history)
        assertEquals(false, store.unsaved())
        assertEquals(history, HistoryFile(file).load())
    }
}
