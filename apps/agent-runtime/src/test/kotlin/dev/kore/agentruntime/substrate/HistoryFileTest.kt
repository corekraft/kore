package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.EndedSandbox
import dev.kore.agentruntime.sandbox.History
import dev.kore.agentruntime.sandbox.Notice
import dev.kore.agentruntime.sandbox.OpenRevoke
import dev.kore.agentruntime.sandbox.PendingEnd
import dev.kore.agentruntime.sandbox.SuborgNotice
import dev.kore.agentruntime.sandbox.TranscriptEnd
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import tools.jackson.module.kotlin.jacksonObjectMapper

private data class MainHistory(
    val notices: List<SuborgNotice> = emptyList(),
    val ended: List<EndedSandbox> = emptyList(),
    val pending: Map<String, PendingEnd> = emptyMap(),
    val endedKeys: Set<String> = emptySet(),
    val signedOut: Set<String> = emptySet(),
    val sawSignIn: Set<String> = emptySet(),
    val openRevokes: Map<String, OpenRevoke> = emptyMap(),
)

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
    fun `a save with the transcript volume flag off writes the bytes of main`() {
        HistoryFile(file).save(history)

        val saved = Files.readAllBytes(file)
        val main = MainHistory(
            history.notices,
            history.ended,
            history.pending,
            history.endedKeys,
            history.signedOut,
            history.sawSignIn,
            history.openRevokes,
        )
        assertFalse(jacksonObjectMapper().readTree(String(saved)).has("transcriptEnds"))
        assertTrue(saved.contentEquals(jacksonObjectMapper().writeValueAsString(main).toByteArray()))
    }

    @Test
    fun `a pending transcript end is saved until its transcript end is recorded`() {
        val end = TranscriptEnd("factory", Instant.parse("2026-12-23T10:00:00Z"), false)
        HistoryFile(file).save(History(pendingTranscriptEnds = mapOf("8" to end)))

        assertEquals(end, HistoryFile(file).load().pendingTranscriptEnds["8"])
    }

    @Test
    fun `an empty pending transcript map stays out of the saved JSON`() {
        HistoryFile(file).save(history)

        assertFalse(jacksonObjectMapper().readTree(Files.readString(file)).has("pendingTranscriptEnds"))
    }

    @Test
    fun `a pending end with no transcript mark is saved with no mark, as main saves it`() {
        val ended = EndedSandbox("8", "factory", null, "a6", Instant.parse("2026-12-23T10:00:00Z"), false)
        HistoryFile(file).save(History(pending = mapOf("8" to PendingEnd(ended, null, null))))

        val pending = jacksonObjectMapper().readTree(Files.readString(file)).path("pending").path("8")
        assertTrue(pending.has("ended"), pending.toString())
        assertFalse(pending.has("marked"), pending.toString())
    }

    @Test
    fun `a pending end keeps its transcript mark through a restart`() {
        val ended = EndedSandbox("9", "factory", null, "a6", Instant.parse("2026-12-23T10:00:00Z"), false)
        HistoryFile(file).save(History(pending = mapOf("9" to PendingEnd(ended, null, null, marked = false))))

        assertEquals(false, HistoryFile(file).load().pending["9"]?.marked)
    }

    @Test
    fun `a history file that does not parse is kept aside, is named in the log and counts as damaged`(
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
}
