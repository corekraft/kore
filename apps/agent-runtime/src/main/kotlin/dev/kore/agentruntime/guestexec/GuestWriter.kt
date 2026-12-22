package dev.kore.agentruntime.guestexec

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.security.MessageDigest
import java.util.HexFormat

class GuestWriteMismatch(
    val target: String,
    val expectedBytes: Long,
    val receivedBytes: Long,
    val expectedSha256: String,
    val receivedSha256: String,
) : RuntimeException(
        "Write to $target in the guest does not match: expected $expectedBytes bytes with sha256 $expectedSha256, " +
            "received $receivedBytes bytes with sha256 $receivedSha256. " +
            "The guest received fewer bytes than the runtime sent. Do not retry this write in a loop. " +
            "Report the runtime class and the byte counts.",
    )

class GuestWriteFailed(val target: String, val exitCode: Int, val output: String) :
    RuntimeException(
        "Write to $target in the guest failed with exit code $exitCode: ${output.trim()}. " +
            "The target is not verified. Correct the cause in the output before you write again.",
    )

class GuestWriter(private val exec: GuestExec, private val settings: AgentRuntimeSettings) {
    fun write(target: String, bytes: ByteArray) {
        val expectedSha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
        val chunkBytes = settings.guestExecStdinChunkBytes

        run(target, TRUNCATE, NO_STDIN)
        for (start in bytes.indices step chunkBytes) {
            run(target, APPEND, bytes.copyOfRange(start, minOf(start + chunkBytes, bytes.size)))
        }
        verify(target, bytes.size.toLong(), expectedSha256)
    }

    private fun verify(target: String, expectedBytes: Long, expectedSha256: String) {
        val result = run(target, MEASURE, NO_STDIN)
        val fields = result.output.trim().split(WHITESPACE)
        val receivedBytes = fields.getOrNull(0)?.toLongOrNull()
        val receivedSha256 = fields.getOrNull(1)
        if (receivedBytes == null || receivedSha256 == null) {
            throw GuestWriteFailed(target, result.exitCode, result.output)
        }
        if (receivedBytes != expectedBytes || receivedSha256 != expectedSha256) {
            throw GuestWriteMismatch(target, expectedBytes, receivedBytes, expectedSha256, receivedSha256)
        }
    }

    private fun run(target: String, script: String, stdin: ByteArray): GuestExecResult {
        val result = exec.run(listOf("sh", "-c", script, "sh", target), stdin)
        if (result.exitCode != 0) throw GuestWriteFailed(target, result.exitCode, result.output)
        return result
    }

    private companion object {
        const val TRUNCATE = ": > \"\$1\""
        const val APPEND = "cat >> \"\$1\""
        const val MEASURE = "wc -c < \"\$1\" && sha256sum < \"\$1\""
        val NO_STDIN = ByteArray(0)
        val WHITESPACE = Regex("\\s+")
    }
}
