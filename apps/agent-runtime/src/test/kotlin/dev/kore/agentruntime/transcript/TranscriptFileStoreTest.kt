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
import java.security.MessageDigest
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
private const val CONFIRMATION_NAME = "$SANDBOX_ID.transcript.confirmed"

class TranscriptFileStoreTest {
    @TempDir
    lateinit var directory: Path

    private val transcript = "\$ ls\na.txt\n".toByteArray(Charsets.UTF_8)
    private val madeUpSecret = "Zk9w".repeat(4)

    private fun store(readBack: (Path) -> ByteArray = Files::readAllBytes): TranscriptFileStore =
        TranscriptFileStore(directory, TRANSCRIPT_BASE, readBack)

    private fun record(sandbox: String = SANDBOX_ID, state: SandboxState = SandboxState.HELD) = SandboxRecord(
        spec = SandboxSpec(
            id = sandbox,
            suborg = "factory",
            lane = "a6",
            product = "agent-runtime",
            idea = "trial",
            size = SandboxSize("small", 4, 4),
        ),
        state = state,
        holder = "session-1",
        startedAt = Instant.parse("2026-12-30T08:00:00Z"),
        lastActiveAt = Instant.parse("2026-12-30T08:00:00Z"),
    )

    private fun corrupted(path: Path): ByteArray = Files.readAllBytes(path).also { it[0] = (it[0] + 1).toByte() }

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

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

        assertThrows(TranscriptNotConfirmed::class.java) { transcriptOfSandbox.confirmArchive() }
    }

    @Test
    fun `writes the transcript and its confirmation under names from the agent sandbox id, and leaves no temporary file`() {
        store().write(SANDBOX_ID, transcript)

        val names = Files.list(directory).use { entries -> entries.map { it.fileName.toString() }.toList() }
        assertEquals(setOf(FILE_NAME, CONFIRMATION_NAME), names.toSet())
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

    @Test
    fun `a restarted store keeps the old text and appends the new text after it`() {
        store().write(SANDBOX_ID, "old\n".toByteArray(Charsets.UTF_8))

        store().write(SANDBOX_ID, "new\n".toByteArray(Charsets.UTF_8))

        val text = Files.readString(directory.resolve(FILE_NAME))
        assertTrue(text.startsWith("old\n"), text)
        assertTrue(text.endsWith("new\n"), text)
    }

    @Test
    fun `a restarted store adds the restart line once, before the new text`() {
        store().write(SANDBOX_ID, "old\n".toByteArray(Charsets.UTF_8))
        val restarted = store()

        restarted.write(SANDBOX_ID, "one\n".toByteArray(Charsets.UTF_8))
        restarted.write(SANDBOX_ID, "one\ntwo\n".toByteArray(Charsets.UTF_8))

        assertEquals("old\n$RESTART_NOTICE" + "one\ntwo\n", Files.readString(directory.resolve(FILE_NAME)))
    }

    @Test
    fun `a restarted store confirms the old file by its confirmation file`() {
        store().write(SANDBOX_ID, transcript)

        assertTrue(store().archive(record()) is ArchiveResult.Confirmed)
    }

    @Test
    fun `a restarted store refuses a file whose digest differs from its confirmation file`() {
        store().write(SANDBOX_ID, transcript)
        val path = directory.resolve(FILE_NAME)
        Files.write(path, corrupted(path))
        val restarted = store()

        assertTrue(restarted.archive(record()) is ArchiveResult.Failed)
        assertThrows(IOException::class.java) { restarted.write(SANDBOX_ID, "next\n".toByteArray(Charsets.UTF_8)) }
    }

    @Test
    fun `a file with no confirmation file is refused, because a file that exists confirms nothing`() {
        Files.write(directory.resolve(FILE_NAME), transcript)

        assertTrue(store().archive(record()) is ArchiveResult.Failed)
    }

    @Test
    fun `refuses a missing transcript file whose confirmation names bytes, and names the sandbox and the next step`() {
        val writing = store()
        writing.write(SANDBOX_ID, "one\n".toByteArray(Charsets.UTF_8))
        writing.write(SANDBOX_ID, "one\ntwo\n".toByteArray(Charsets.UTF_8))
        Files.delete(directory.resolve(FILE_NAME))
        val restarted = store()

        val error = assertThrows(IOException::class.java) {
            restarted.write(SANDBOX_ID, "next\n".toByteArray(Charsets.UTF_8))
        }

        assertTrue(error.message.orEmpty().contains(SANDBOX_ID), error.message)
        assertTrue(error.message.orEmpty().contains("before the next command"), error.message)
        assertFalse(Files.exists(directory.resolve(FILE_NAME)))
        assertTrue(Files.exists(directory.resolve(CONFIRMATION_NAME)))
    }

    @Test
    fun `starts a missing transcript file empty when its confirmation names size 0, as after a stop in the first write`() {
        store().write(SANDBOX_ID, transcript)
        Files.delete(directory.resolve(FILE_NAME))
        val restarted = store()
        val next = "next\n".toByteArray(Charsets.UTF_8)

        restarted.write(SANDBOX_ID, next)

        assertEquals(next.toList(), Files.readAllBytes(directory.resolve(FILE_NAME)).toList())
        assertTrue(restarted.archive(record()) is ArchiveResult.Confirmed)
    }

    @Test
    fun `a transcript that was cut stays cut after the restart`() {
        val cutting = CommandTranscript(SANDBOX_ID, store(), limit = 200)
        repeat(10) { cutting.record("step $it", "x".repeat(40)) }
        cutting.finish()
        val cut = Files.readAllBytes(directory.resolve(FILE_NAME))
        assertTrue(String(cut, Charsets.UTF_8).endsWith(TRUNCATION_NOTICE))

        val restarted = CommandTranscript(SANDBOX_ID, store())
        restarted.record("after", "more output")
        restarted.finish()

        assertEquals(cut.toList(), Files.readAllBytes(directory.resolve(FILE_NAME)).toList())
        assertTrue(store().archive(record()) is ArchiveResult.Confirmed)
    }

    @Test
    fun `the size limit counts the old text, so a restarted file stays within ten MiB`() {
        store().write(SANDBOX_ID, ByteArray(TRANSCRIPT_LIMIT_BYTES - 1000) { 'a'.code.toByte() })

        store().write(SANDBOX_ID, ByteArray(5000) { 'b'.code.toByte() })

        val stored = Files.readAllBytes(directory.resolve(FILE_NAME))
        assertTrue(stored.size <= TRANSCRIPT_LIMIT_BYTES, stored.size.toString())
        assertTrue(String(stored, Charsets.UTF_8).endsWith(TRUNCATION_NOTICE))
    }

    @Test
    fun `a confirmed archive of an ended agent sandbox keeps its transcript and confirmation`() {
        store().write(SANDBOX_ID, transcript)

        assertTrue(store().archive(record(state = SandboxState.ARCHIVING)) is ArchiveResult.Confirmed)
        assertTrue(Files.exists(directory.resolve(FILE_NAME)))
        assertTrue(Files.exists(directory.resolve(CONFIRMATION_NAME)))
    }

    @Test
    fun `a repeated archive of an ended agent sandbox confirms again`() {
        val store = store()
        store.write(SANDBOX_ID, transcript)
        store.archive(record(state = SandboxState.ARCHIVING))

        assertTrue(store.archive(record(state = SandboxState.ARCHIVING)) is ArchiveResult.Confirmed)
    }

    @Test
    fun `a new store confirms an ended agent sandbox over the same directory`() {
        store().write(SANDBOX_ID, transcript)
        store().archive(record(state = SandboxState.ARCHIVING))

        assertTrue(store().archive(record(state = SandboxState.ARCHIVING)) is ArchiveResult.Confirmed)
    }

    @Test
    fun `the confirmation file holds the new size and digest, then the size and digest before the write`() {
        val store = store()
        val before = "one\n".toByteArray(Charsets.UTF_8)
        val after = "one\ntwo\n".toByteArray(Charsets.UTF_8)
        store.write(SANDBOX_ID, before)

        store.write(SANDBOX_ID, after)

        assertEquals(
            listOf("${after.size} ${sha256Hex(after)}", "${before.size} ${sha256Hex(before)}"),
            Files.readAllLines(directory.resolve(CONFIRMATION_NAME)),
        )
    }

    @Test
    fun `a restarted store confirms the file after a stop between the two renames`() {
        store().write(SANDBOX_ID, transcript)
        val restarted = store()
        val blocker = Files.createDirectory(directory.resolve("$SANDBOX_ID.transcript.tmp"))
        Files.createFile(blocker.resolve("held"))
        assertThrows(IOException::class.java) { restarted.write(SANDBOX_ID, "next\n".toByteArray(Charsets.UTF_8)) }
        Files.delete(blocker.resolve("held"))
        Files.delete(blocker)

        assertEquals(transcript.toList(), Files.readAllBytes(directory.resolve(FILE_NAME)).toList())
        assertTrue(store().archive(record()) is ArchiveResult.Confirmed)
    }

    @Test
    fun `a restarted store confirms the new file after a stop after the second rename`() {
        store().write(SANDBOX_ID, transcript)
        val failing = store { throw IOException("the process stopped") }

        assertThrows(IOException::class.java) { failing.write(SANDBOX_ID, "next\n".toByteArray(Charsets.UTF_8)) }

        assertTrue(store().archive(record()) is ArchiveResult.Confirmed)
    }

    @Test
    fun `a restarted store writes its restart line into a file that filled the room it keeps`() {
        val reserved = RESTART_NOTICE.toByteArray(Charsets.UTF_8).size +
            "\n".toByteArray(Charsets.UTF_8).size +
            TRUNCATION_NOTICE.toByteArray(Charsets.UTF_8).size
        store().write(SANDBOX_ID, ByteArray(TRANSCRIPT_LIMIT_BYTES - reserved) { 'a'.code.toByte() })

        store().write(SANDBOX_ID, "b\n".toByteArray(Charsets.UTF_8))

        val text = Files.readString(directory.resolve(FILE_NAME))
        assertTrue(text.contains(RESTART_NOTICE), "the restart line is missing")
        assertTrue(text.endsWith(TRUNCATION_NOTICE), "the file does not end with the cut notice")
    }

    @Test
    fun `an archive while the agent sandbox runs keeps its transcript`() {
        store().write(SANDBOX_ID, transcript)

        assertTrue(store().archive(record()) is ArchiveResult.Confirmed)
        assertTrue(Files.exists(directory.resolve(FILE_NAME)))
    }

    @Test
    fun `a new store removes the temporary files that an earlier service left behind`() {
        val leftover = directory.resolve("$SANDBOX_ID.transcript.tmp")
        Files.write(leftover, "half a transcript".toByteArray(Charsets.UTF_8))

        store()

        assertFalse(Files.exists(leftover))
    }

    @Test
    fun `confirms the archive only after finish writes the held output`() {
        var failing = false
        val store = store { path -> if (failing) throw IOException("the disk does not answer") else Files.readAllBytes(path) }
        val transcriptOfSandbox = CommandTranscript(SANDBOX_ID, store)
        transcriptOfSandbox.record("ls", "a.txt")
        failing = true

        assertThrows(TranscriptNotConfirmed::class.java) { transcriptOfSandbox.confirmArchive() }
    }

    @Test
    fun `the archive calls finish() before it confirms`() {
        val store = store()
        store.transcriptOf(SANDBOX_ID).record("ls", "a.txt")

        assertEquals(
            ArchiveResult.Confirmed("${TRANSCRIPT_BASE}factory/$SANDBOX_ID", null),
            store.archive(record()),
        )
        assertEquals("\$ ls\na.txt\n", Files.readString(directory.resolve(FILE_NAME)))
    }
}
