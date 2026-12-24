package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxEnd
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import kotlin.concurrent.thread
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class SandboxRecordFilesTest {
    @TempDir
    lateinit var directory: Path

    private val record = SandboxRecord(
        SandboxSpec(
            "7", "factory", "agent-runtime", "agent-runtime", "sandboxes", SandboxSize("standard", 2, 1),
            "key-a", listOf("postgresql"), "worker-7", signIn = true,
        ),
        SandboxState.ARCHIVING, "session-1",
        Instant.parse("2026-12-23T08:00:00.123456Z"), Instant.parse("2026-12-23T09:00:00Z"),
        SandboxEnd.EXPIRY, "https://transcripts.example/factory/7", "https://telemetry.example/factory/7",
        ArchiveResult.Confirmed("https://transcripts.example/early/7", "https://telemetry.example/early/7"),
    )

    @Test
    fun `a record is read back with every field`() {
        SandboxRecordFiles(directory).put(record)

        assertEquals(record, SandboxRecordFiles(directory).get("7"))
        assertEquals(listOf(record), SandboxRecordFiles(directory).all())
    }

    @Test
    fun `a record file that cannot be checked is not read as absent`() {
        val file = directory.resolve("7.json")
        Files.createSymbolicLink(file, file)

        val refused = assertThrows(SubstrateFailed::class.java) { SandboxRecordFiles(directory).get("7") }

        assertTrue("$file" in refused.message.orEmpty(), refused.message)
    }

    @Test
    fun `an id that is a path reaches no file outside the directory`() {
        val inner = Files.createDirectory(directory.resolve("records"))
        val files = SandboxRecordFiles(inner).also { SandboxRecordFiles(directory).put(record) }

        assertNull(files.get("../7"))
        files.remove("../7")

        assertEquals(record, SandboxRecordFiles(directory).get("7"))
    }

    @Test
    fun `a file that is not a record does not stop the list, and is named as unreadable`() {
        val files = SandboxRecordFiles(directory)
        files.put(record)
        Files.writeString(directory.resolve("8.json"), "not a record")

        assertEquals(listOf(record), files.all())
        assertEquals(listOf("8"), files.unreadable())
        val refused = assertThrows(SubstrateFailed::class.java) { files.get("8") }
        val named = "${directory.resolve("8.json")} is not a record of an agent sandbox. Restore the file. " +
            "If you cannot, stop and ask agent-runtime."
        assertTrue(named in refused.message.orEmpty(), refused.message)
        assertTrue("The parser says: Unrecognized token 'not'" in refused.message.orEmpty(), refused.message)
    }

    @Test
    fun `a file that is read again and then fails again is logged again`(output: CapturedOutput) {
        val files = SandboxRecordFiles(directory)
        val file = directory.resolve("7.json")
        Files.writeString(file, "{")
        files.all()
        Files.delete(file)
        files.put(record)
        files.all()
        Files.writeString(file, "{")

        files.all()

        assertEquals(2, output.out.lines().count { "$file is not a record" in it }, output.out)
    }

    @Test
    fun `a file that the list skips is logged once, with the cause`(output: CapturedOutput) {
        val files = SandboxRecordFiles(directory)
        Files.writeString(directory.resolve("8.json"), "not a record")

        repeat(3) { files.all() }

        val cause = "${directory.resolve("8.json")} is not a record of an agent sandbox."
        assertEquals(1, output.out.lines().count { cause in it }, output.out)
    }

    @Test
    fun `a change to a record waits while a new record of that id is written, and is not lost`() {
        val files = SandboxRecordFiles(directory)
        files.put(record.copy(state = SandboxState.HELD))
        lateinit var stop: Thread

        files.write("7") { before ->
            stop = thread { files.update("7") { it.copy(state = SandboxState.ARCHIVING) } }
            stop.join(200)
            checkNotNull(before)
        }
        stop.join()

        assertEquals(SandboxState.ARCHIVING, files.get("7")?.state)
    }

    @Test
    fun `a rewrite keeps the unfinished mark and the archive of the warning of a record`() {
        val written = record.copy(unfinished = true)
        SandboxRecordFiles(directory).put(written)

        SandboxRecordFiles(directory).update("7") { it.copy(state = SandboxState.HELD) }

        assertEquals(written.copy(state = SandboxState.HELD), SandboxRecordFiles(directory).get("7"))
    }
}
