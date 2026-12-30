package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRecord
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

private val UUID_FORM = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

private val OWNER_ONLY = PosixFilePermissions.asFileAttribute(
    setOf(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE),
)

private class ConfirmedReadBack(val size: Int, val digest: ByteArray)

class TranscriptFileStore(
    private val directory: Path,
    private val transcriptBase: String,
    private val readBack: (Path) -> ByteArray = Files::readAllBytes,
) : TranscriptStore, ArchivePort {
    private val confirmed = HashMap<String, ConfirmedReadBack>()

    @Synchronized
    override fun write(sandbox: String, content: ByteArray) {
        val final = fileOf(sandbox)
        confirmed.remove(sandbox)
        val temporary = directory.resolve("$sandbox.transcript.tmp")
        Files.deleteIfExists(temporary)
        FileChannel.open(temporary, setOf(StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE), OWNER_ONLY).use { channel ->
            val buffer = ByteBuffer.wrap(content)
            while (buffer.hasRemaining()) channel.write(buffer)
            channel.force(true)
        }
        Files.move(temporary, final, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        val stored = readBack(final)
        if (!matches(stored, ConfirmedReadBack(content.size, digest(content)))) {
            throw IOException(
                "The transcript of the agent sandbox $sandbox is not confirmed. The file reads back " +
                    "${stored.size} bytes, but ${content.size} bytes were written, or its hash differs. " +
                    "Run the next command, which writes the transcript again, then confirm the archive.",
            )
        }
        confirmed[sandbox] = ConfirmedReadBack(content.size, digest(content))
    }

    @Synchronized
    override fun archive(record: SandboxRecord): ArchiveResult {
        val sandbox = record.spec.id
        val expected = confirmed[sandbox]
            ?: return ArchiveResult.Failed("no transcript of the agent sandbox $sandbox was written and confirmed")
        val stored = try {
            readBack(fileOf(sandbox))
        } catch (failure: IOException) {
            return ArchiveResult.Failed("the transcript of the agent sandbox $sandbox does not read back")
        }
        if (!matches(stored, expected)) {
            return ArchiveResult.Failed("the transcript of the agent sandbox $sandbox no longer matches its confirmed write")
        }
        return ArchiveResult.Confirmed("${transcriptBase.trimEnd('/')}/${record.spec.suborg}/$sandbox", null)
    }

    private fun fileOf(sandbox: String): Path {
        require(UUID_FORM.matches(sandbox)) {
            "The agent sandbox id is not a UUID. Pass the id that the service gave the agent sandbox, a UUID of " +
                "lower-case hex digits and hyphens, such as 3f0c6a1e-9b1d-4c52-8f7e-2a6d5b9c1e40."
        }
        return directory.resolve("$sandbox.transcript")
    }

    private fun matches(stored: ByteArray, expected: ConfirmedReadBack): Boolean =
        stored.size == expected.size && digest(stored).contentEquals(expected.digest)

    private fun digest(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)
}
