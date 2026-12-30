package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxState
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.nio.file.attribute.PosixFilePermission
import java.nio.file.attribute.PosixFilePermissions
import java.security.MessageDigest

const val RESTART_NOTICE: String = "[the service started again here; output just before this line can be missing]\n"

private val UUID_FORM = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

private val TEMPORARY_FORM = Regex("${UUID_FORM.pattern}\\.transcript(\\.confirmed)?\\.tmp")

private val OWNER_ONLY = PosixFilePermissions.asFileAttribute(
    setOf(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE),
)

private val RESTART_BYTES: ByteArray = RESTART_NOTICE.toByteArray(Charsets.UTF_8)

private val CUT_BYTES: ByteArray = TRUNCATION_NOTICE.toByteArray(Charsets.UTF_8)

private val NEWLINE: Byte = '\n'.code.toByte()

private const val CONTINUATION_MASK = 0xC0

private const val CONTINUATION_BITS = 0x80

private class ConfirmedReadBack(val size: Int, val digest: ByteArray)

private class OldText(val bytes: ByteArray, val closed: Boolean)

class TranscriptFileStore(
    private val directory: Path,
    private val transcriptBase: String,
    private val readBack: (Path) -> ByteArray = Files::readAllBytes,
) : TranscriptStore, ArchivePort {
    private val confirmed = HashMap<String, ConfirmedReadBack>()
    private val oldTexts = HashMap<String, OldText>()
    private val touched = HashSet<String>()

    init {
        removeLeftoverTemporaryFiles()
    }

    @Synchronized
    override fun write(sandbox: String, content: ByteArray) {
        val final = fileOf(sandbox)
        confirmed.remove(sandbox)
        touched.add(sandbox)
        val bytes = fit(oldTexts.getOrPut(sandbox) { oldTextOf(sandbox) }, content)
        replaceFile(final, directory.resolve("$sandbox.transcript.tmp"), bytes)
        val stored = readBack(final)
        val expected = ConfirmedReadBack(bytes.size, digest(bytes))
        if (!matches(stored, expected)) {
            throw IOException(
                "The transcript of the agent sandbox $sandbox is not confirmed. The file reads back " +
                    "${stored.size} bytes, but ${bytes.size} bytes were written, or its hash differs. " +
                    "Run the next command, which writes the transcript again, then confirm the archive.",
            )
        }
        replaceFile(confirmationOf(sandbox), directory.resolve("$sandbox.transcript.confirmed.tmp"), confirmationLine(expected))
        confirmed[sandbox] = expected
    }

    @Synchronized
    override fun archive(record: SandboxRecord): ArchiveResult {
        val sandbox = record.spec.id
        val expected = confirmed[sandbox] ?: persistedConfirmation(sandbox)
            ?: return ArchiveResult.Failed("no transcript of the agent sandbox $sandbox was written and confirmed")
        val stored = try {
            readBack(fileOf(sandbox))
        } catch (failure: IOException) {
            return ArchiveResult.Failed("the transcript of the agent sandbox $sandbox does not read back")
        }
        if (!matches(stored, expected)) {
            return ArchiveResult.Failed("the transcript of the agent sandbox $sandbox no longer matches its confirmed write")
        }
        val link = "${transcriptBase.trimEnd('/')}/${record.spec.suborg}/$sandbox"
        if (record.state != SandboxState.ARCHIVING) return ArchiveResult.Confirmed(link, null)
        return try {
            removeEntries(sandbox)
            ArchiveResult.Confirmed(link, null)
        } catch (failure: IOException) {
            ArchiveResult.Failed(
                "the transcript of the agent sandbox $sandbox is archived, but its files could not be removed " +
                    "from the volume. Check the store directory, then run the next sweep again, which removes them.",
            )
        }
    }

    private fun fit(old: OldText, content: ByteArray): ByteArray {
        if (old.closed) return old.bytes
        if (old.bytes.size + content.size <= TRANSCRIPT_LIMIT_BYTES) return old.bytes + content
        val room = TRANSCRIPT_LIMIT_BYTES - old.bytes.size - CUT_BYTES.size
        var end = room
        while (end > 0 && (content[end].toInt() and CONTINUATION_MASK) == CONTINUATION_BITS) end--
        return old.bytes + content.copyOf(end) + CUT_BYTES
    }

    private fun oldTextOf(sandbox: String): OldText {
        val path = fileOf(sandbox)
        if (!Files.exists(path)) return OldText(ByteArray(0), closed = false)
        val old = Files.readAllBytes(path)
        val confirmation = readConfirmation(sandbox)
        if (confirmation == null || !matches(old, confirmation)) {
            throw IOException(
                "The transcript of the agent sandbox $sandbox does not match its confirmation file, so the store " +
                    "refuses to append to it. Keep both files, and check them by hand before the next command.",
            )
        }
        if (old.isEmpty()) return OldText(old, closed = false)
        if (endsWithBytes(old, CUT_BYTES)) return OldText(old, closed = true)
        val restarted = old + (if (old.last() == NEWLINE) RESTART_BYTES else byteArrayOf(NEWLINE) + RESTART_BYTES)
        if (restarted.size + CUT_BYTES.size > TRANSCRIPT_LIMIT_BYTES) return OldText(old, closed = true)
        return OldText(restarted, closed = false)
    }

    private fun endsWithBytes(bytes: ByteArray, suffix: ByteArray): Boolean {
        if (bytes.size < suffix.size) return false
        val start = bytes.size - suffix.size
        return suffix.indices.all { bytes[start + it] == suffix[it] }
    }

    private fun persistedConfirmation(sandbox: String): ConfirmedReadBack? =
        if (sandbox in touched) null else readConfirmation(sandbox)

    private fun readConfirmation(sandbox: String): ConfirmedReadBack? {
        val path = confirmationOf(sandbox)
        if (!Files.exists(path)) return null
        val fields = try {
            Files.readString(path).trim().split(' ')
        } catch (failure: IOException) {
            return null
        }
        val size = fields.getOrNull(0)?.toIntOrNull() ?: return null
        val digest = fields.getOrNull(1)?.let(::unhex) ?: return null
        return ConfirmedReadBack(size, digest)
    }

    private fun removeEntries(sandbox: String) {
        Files.deleteIfExists(confirmationOf(sandbox))
        Files.deleteIfExists(fileOf(sandbox))
        confirmed.remove(sandbox)
        oldTexts.remove(sandbox)
    }

    private fun removeLeftoverTemporaryFiles() {
        if (!Files.isDirectory(directory)) return
        Files.list(directory).use { entries ->
            entries.filter { TEMPORARY_FORM.matches(it.fileName.toString()) }.forEach { Files.deleteIfExists(it) }
        }
    }

    private fun replaceFile(target: Path, temporary: Path, bytes: ByteArray) {
        Files.deleteIfExists(temporary)
        FileChannel.open(temporary, setOf(StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE), OWNER_ONLY).use { channel ->
            val buffer = ByteBuffer.wrap(bytes)
            while (buffer.hasRemaining()) channel.write(buffer)
            channel.force(true)
        }
        Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        syncDirectory()
    }

    private fun syncDirectory() {
        FileChannel.open(directory, StandardOpenOption.READ).use { it.force(true) }
    }

    private fun fileOf(sandbox: String): Path {
        require(UUID_FORM.matches(sandbox)) {
            "The agent sandbox id is not a UUID. Pass the id that the service gave the agent sandbox, a UUID of " +
                "lower-case hex digits and hyphens, such as 3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40."
        }
        return directory.resolve("$sandbox.transcript")
    }

    private fun confirmationOf(sandbox: String): Path = fileOf(sandbox).resolveSibling("$sandbox.transcript.confirmed")

    private fun confirmationLine(expected: ConfirmedReadBack): ByteArray =
        "${expected.size} ${hex(expected.digest)}\n".toByteArray(Charsets.UTF_8)

    private fun matches(stored: ByteArray, expected: ConfirmedReadBack): Boolean =
        stored.size == expected.size && digest(stored).contentEquals(expected.digest)

    private fun digest(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)

    private fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

    private fun unhex(text: String): ByteArray? {
        val values = text.chunked(2).map { it.toIntOrNull(16) ?: return null }
        return ByteArray(values.size) { values[it].toByte() }
    }
}
