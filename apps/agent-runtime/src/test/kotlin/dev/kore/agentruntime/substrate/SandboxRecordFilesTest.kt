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
        spec = SandboxSpec(
            "7", "factory", "agent-runtime", "agent-runtime", "sandboxes", SandboxSize("standard", 2, 1),
            requestKey = "key-a",
            services = listOf("postgresql"),
            workerIdentityId = "worker-7",
        ),
        state = SandboxState.ARCHIVING,
        holder = "session-1",
        startedAt = Instant.parse("2026-12-23T08:00:00.123456Z"),
        lastActiveAt = Instant.parse("2026-12-23T09:00:00Z"),
        endedBy = SandboxEnd.EXPIRY,
        transcriptUrl = "https://transcripts.example/factory/7",
        telemetryUrl = "https://telemetry.example/factory/7",
    )

    @Test
    fun `a record is read back with every field`() {
        SandboxRecordFiles(directory).put(record)

        assertEquals(record, SandboxRecordFiles(directory).get("7"))
        assertEquals(listOf(record), SandboxRecordFiles(directory).all())
    }

    @Test
    fun `an id that is a path reaches no file outside the directory`() {
        val inner = Files.createDirectory(directory.resolve("records"))
        SandboxRecordFiles(directory).put(record)
        val files = SandboxRecordFiles(inner)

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

        assertTrue(directory.resolve("8.json").toString() in refused.message.orEmpty(), refused.message)
        assertTrue("Restore the file" in refused.message.orEmpty(), refused.message)
    }

    @Test
    fun `a directory that is gone says which setting to fix`() {
        val files = SandboxRecordFiles(directory.resolve("gone"))

        val refused = assertThrows(SubstrateFailed::class.java) { files.put(record) }

        assertTrue("agent-runtime.substrate.records" in refused.message.orEmpty(), refused.message)
    }
}
