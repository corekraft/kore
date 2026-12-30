package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.SandboxSize
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermission
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private const val TRANSCRIPT_BASE = "https://transcripts.example/"
private const val SANDBOX_ID = "3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40"
private const val FILE_NAME = "$SANDBOX_ID.transcript"

class TranscriptFileStoreTest {
    @TempDir
    lateinit var directory: Path

    private val transcript = "\$ ls\na.txt\n".toByteArray(Charsets.UTF_8)
    private val madeUpSecret = "Zk9w".repeat(4)

    private fun store(readBack: (Path) -> ByteArray = Files::readAllBytes): TranscriptFileStore =
        TranscriptFileStore(directory, TRANSCRIPT_BASE, readBack)

    private fun record(sandbox: String = SANDBOX_ID) = SandboxRecord(
        spec = SandboxSpec(
            id = sandbox,
            suborg = "factory",
            lane = "a6",
            product = "agent-runtime",
            idea = "trial",
            size = SandboxSize("small", 4, 4),
        ),
        state = SandboxState.HELD,
        holder = "session-1",
        startedAt = Instant.parse("2026-12-30T08:00:00Z"),
        lastActiveAt = Instant.parse("2026-12-30T08:00:00Z"),
    )

    private fun corrupted(path: Path): ByteArray = Files.readAllBytes(path).also { it[0] = (it[0] + 1).toByte() }

    @Test
    fun `confirms the archive once the file reads back the same size and hash`() {
        val store = store()

        store.write(SANDBOX_ID, transcript)

        assertEquals(
            ArchiveResult.Confirmed("${TRANSCRIPT_BASE}factory/$SANDBOX_ID", null),
            store.archive(record()),
        )
    }

    @Test
    fun `confirms with the transcript link of the service for the suborg and the id`() {
        val store = store()
        store.write(SANDBOX_ID, transcript)

        val confirmed = store.archive(record()) as ArchiveResult.Confirmed

        assertEquals("https://transcripts.example/factory/$SANDBOX_ID", confirmed.transcript)
    }

    @Test
    fun `confirms with no telemetry, because the service has no telemetry sender`() {
        val store = store()
        store.write(SANDBOX_ID, transcript)

        val confirmed = store.archive(record()) as ArchiveResult.Confirmed

        assertNull(confirmed.telemetry)
    }

    @Test
    fun `confirms nothing before a write reaches the store`() {
        val result = store().archive(record())

        assertTrue(result is ArchiveResult.Failed, result.toString())
    }

    @Test
    fun `confirms an empty transcript of an agent sandbox that ran no command`() {
        val store = store()

        store.write(SANDBOX_ID, ByteArray(0))

        assertTrue(store.archive(record()) is ArchiveResult.Confirmed)
    }

    @Test
    fun `a later write replaces the earlier transcript, and the archive confirms the new one`() {
        val store = store()
        store.write(SANDBOX_ID, "one\n".toByteArray(Charsets.UTF_8))
        val second = "two, longer than the first\n".toByteArray(Charsets.UTF_8)

        store.write(SANDBOX_ID, second)

        assertEquals(second.toList(), Files.readAllBytes(directory.resolve(FILE_NAME)).toList())
        assertTrue(store.archive(record()) is ArchiveResult.Confirmed)
    }

    @Test
    fun `refuses to confirm when the file reads back a different hash of the same size`() {
        val store = store(::corrupted)

        val error = assertThrows(IOException::class.java) { store.write(SANDBOX_ID, transcript) }

        assertTrue(error.message.orEmpty().contains("not confirmed"), error.message)
        assertTrue(store.archive(record()) is ArchiveResult.Failed)
    }

    @Test
    fun `refuses to confirm when the file reads back a different size`() {
        val store = store { path -> Files.readAllBytes(path).dropLast(1).toByteArray() }

        assertThrows(IOException::class.java) { store.write(SANDBOX_ID, transcript) }

        assertTrue(store.archive(record()) is ArchiveResult.Failed)
    }

    @Test
    fun `refuses to confirm when the read back fails`() {
        val store = store { throw IOException("the disk does not answer") }

        assertThrows(IOException::class.java) { store.write(SANDBOX_ID, transcript) }

        assertTrue(store.archive(record()) is ArchiveResult.Failed)
    }

    @Test
    fun `reads back the final file after the rename, not a temporary one`() {
        val read = mutableListOf<Path>()
        val store = store { path ->
            read.add(path)
            Files.readAllBytes(path)
        }

        store.write(SANDBOX_ID, transcript)

        assertEquals(listOf(directory.resolve(FILE_NAME)), read)
    }

    @Test
    fun `a failed write does not confirm the archive`() {
        val store = TranscriptFileStore(directory.resolve("missing"), TRANSCRIPT_BASE)

        assertThrows(IOException::class.java) { store.write(SANDBOX_ID, transcript) }

        assertTrue(store.archive(record()) is ArchiveResult.Failed)
    }

    @Test
    fun `a failed write after a confirmed one leaves the archive refused`() {
        var failing = false
        val store = store { path -> if (failing) throw IOException("the disk does not answer") else Files.readAllBytes(path) }
        store.write(SANDBOX_ID, transcript)
        failing = true

        assertThrows(IOException::class.java) { store.write(SANDBOX_ID, "second\n".toByteArray(Charsets.UTF_8)) }

        assertTrue(store.archive(record()) is ArchiveResult.Failed)
    }

    @Test
    fun `a command whose transcript write failed refuses to confirm the archive`() {
        val transcriptOfSandbox = CommandTranscript(
            SANDBOX_ID,
            TranscriptFileStore(directory.resolve("missing"), TRANSCRIPT_BASE),
        )

        transcriptOfSandbox.record("ls", "a.txt")

        assertThrows(ArchiveNotConfirmed::class.java) { transcriptOfSandbox.confirmArchive() }
    }

    @Test
    fun `writes the transcript under its name from the agent sandbox id and leaves no temporary file behind`() {
        store().write(SANDBOX_ID, transcript)

        val names = Files.list(directory).use { entries -> entries.map { it.fileName.toString() }.toList() }
        assertEquals(listOf(FILE_NAME), names)
    }

    @Test
    fun `the file of an agent sandbox has mode 600`() {
        assumeTrue(directory.fileSystem.supportedFileAttributeViews().contains("posix"))

        store().write(SANDBOX_ID, transcript)

        assertEquals(
            setOf(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE),
            Files.getPosixFilePermissions(directory.resolve(FILE_NAME)),
        )
    }

    @Test
    fun `refuses an agent sandbox id that is not a UUID, names the form, and writes nothing`() {
        val root = Files.createDirectory(directory.resolve("transcripts"))
        val store = TranscriptFileStore(root, TRANSCRIPT_BASE)

        val error = assertThrows(IllegalArgumentException::class.java) {
            store.write("../escape", transcript)
        }

        assertTrue(error.message.orEmpty().contains("UUID"), error.message)
        assertFalse(Files.exists(directory.resolve("escape.transcript")))
        assertEquals(0L, Files.list(root).use { it.count() })
    }

    @Test
    fun `a refused write names no transcript text in its error`() {
        val content = "password=$madeUpSecret\n".toByteArray(Charsets.UTF_8)
        val store = store(::corrupted)

        val error = assertThrows(IOException::class.java) { store.write(SANDBOX_ID, content) }

        assertFalse(error.message.orEmpty().contains(madeUpSecret), error.message)
    }
}
