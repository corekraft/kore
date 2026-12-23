package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.SandboxEnd
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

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
    fun `a file that is not a record stops the list, and names the file and the next step`() {
        val files = SandboxRecordFiles(directory)
        files.put(record)
        Files.writeString(directory.resolve("8.json"), "not a record")

        val refused = assertThrows(SubstrateFailed::class.java) { files.all() }

        val named = "${directory.resolve("8.json")} is not a record of an agent sandbox. Restore the file"
        assertTrue(named in refused.message.orEmpty(), refused.message)
    }
}
