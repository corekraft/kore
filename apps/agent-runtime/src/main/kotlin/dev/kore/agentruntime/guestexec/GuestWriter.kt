package dev.kore.agentruntime.guestexec

import dev.kore.agentruntime.Refusal
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.security.MessageDigest
import java.util.HexFormat
import java.util.UUID

class GuestWriteMismatch(
    val target: String,
    val expectedBytes: Long,
    val receivedBytes: Long,
    val expectedSha256: String,
    val receivedSha256: String,
) : RuntimeException(
        "Write to $target in the guest does not match: expected $expectedBytes bytes with sha256 $expectedSha256, " +
            "received $receivedBytes bytes with sha256 $receivedSha256. " +
            "${mismatchCause(expectedBytes, receivedBytes)} Do not retry this write in a loop. " +
            "Report the runtime class and the byte counts.",
    )

private fun mismatchCause(expectedBytes: Long, receivedBytes: Long): String =
    when {
        receivedBytes < expectedBytes -> "The guest received fewer bytes than the runtime sent."
        receivedBytes > expectedBytes -> "The guest received more bytes than the runtime sent."
        else -> "The guest received as many bytes as the runtime sent, but their content is different."
    }

private const val GUEST_OUTPUT_LIMIT = 300
private const val HIDDEN_OUTPUT = "Its output is not shown for a marked agent sandbox."

class GuestWriteFailed(val target: String, val exitCode: Int, val output: String, marked: Boolean) :
    RuntimeException(
        if (marked) {
            "Write to $target in the guest failed with exit code $exitCode. The name is " +
                "${Refusal.GUEST_WRITE_FAILED.word}. $HIDDEN_OUTPUT " +
                "The target is not changed. Make sure that the guest runs and has `sh`, `cp`, `cat`, `wc`, " +
                "`sha256sum` and `mv`, and that the target directory is writable, then write again."
        } else {
            "Write to $target in the guest failed with exit code $exitCode${failureDetail(output)}"
        },
    )

private fun failureDetail(output: String): String =
    if (output.isBlank()) {
        " and no output. The target is not changed. Make sure that the guest runs and has `sh`, `cp`, `cat`, " +
            "`wc`, `sha256sum` and `mv`, then write again."
    } else {
        ": ${output.trim().take(GUEST_OUTPUT_LIMIT)}. The target is not changed. " +
            "Correct the cause in the output before you write again."
    }

class GuestWriteCheckUnreadable(val target: String, val output: String, marked: Boolean) :
    RuntimeException(
        if (marked) {
            "Write to $target in the guest is not verified: the size and sha256 check gave output that cannot be " +
                "read. The name is ${Refusal.GUEST_CHECK_UNREADABLE.word}. $HIDDEN_OUTPUT The target is not changed. " +
                "Check that `wc -c` and " +
                "`sha256sum` run in the guest, then write again."
        } else {
            "Write to $target in the guest is not verified: the size and sha256 check gave output that cannot be " +
                "read. ${shownOutput(output)} The target is not changed. Make sure that `wc -c` and `sha256sum` run " +
                "in the guest and that the exec returns their output, then write again."
        },
    )

class GuestWriteLeftTemporaryFile(val temporaryFile: String, val exitCode: Int, val output: String, marked: Boolean) :
    RuntimeException(
        if (marked) {
            "The temporary file $temporaryFile can still be in the guest: `rm` failed with exit code $exitCode. " +
                "The name is ${Refusal.GUEST_TEMP_FILE_LEFT.word}. $HIDDEN_OUTPUT Make sure that the guest runs and " +
                "that the directory of the " +
                "file is writable, then run `rm -f` on that file in the guest."
        } else {
            "The temporary file $temporaryFile can still be in the guest: `rm` failed with exit code $exitCode. " +
                "${shownOutput(output)} ${removalFix(output)}, then run `rm -f` on that file in the guest."
        },
    )

private fun removalFix(output: String): String =
    if (output.isBlank()) {
        "Make sure that the guest runs and that the directory of the file is writable"
    } else {
        "Correct the cause in the output"
    }

private fun shownOutput(output: String): String =
    if (output.isBlank()) "The output is empty." else "The output is: ${output.trim().take(GUEST_OUTPUT_LIMIT)}."

class GuestWriter(
    private val exec: GuestExec,
    private val settings: AgentRuntimeSettings,
    private val marked: Boolean = true,
) {
    fun write(target: String, bytes: ByteArray) {
        val expectedSha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
        val chunkBytes = settings.guestExecStdinChunkBytes
        val staged = "$target.${UUID.randomUUID()}.part"

        try {
            run(target, NO_STDIN, CREATE, target, staged)
            for (start in bytes.indices step chunkBytes) {
                run(target, bytes.copyOfRange(start, minOf(start + chunkBytes, bytes.size)), APPEND, staged)
            }
            verify(target, staged, bytes.size.toLong(), expectedSha256)
            run(target, NO_STDIN, MOVE, staged, target)
        } catch (failure: Throwable) {
            runCatching { remove(staged) }.onFailure(failure::addSuppressed)
            throw failure
        }
    }

    private fun verify(target: String, staged: String, expectedBytes: Long, expectedSha256: String) {
        val result = run(target, NO_STDIN, MEASURE, staged)
        val fields = result.output.trim().split(WHITESPACE)
        val receivedBytes = fields.getOrNull(0)?.toLongOrNull()
        val receivedSha256 = fields.getOrNull(1)?.takeIf(SHA256::matches)
        if (receivedBytes == null || receivedSha256 == null) {
            throw GuestWriteCheckUnreadable(target, result.output, marked)
        }
        if (receivedBytes != expectedBytes || receivedSha256 != expectedSha256) {
            throw GuestWriteMismatch(target, expectedBytes, receivedBytes, expectedSha256, receivedSha256)
        }
    }

    private fun run(target: String, stdin: ByteArray, script: String, vararg paths: String): GuestExecResult {
        val result = shell(stdin, script, *paths)
        if (result.exitCode != 0) throw GuestWriteFailed(target, result.exitCode, result.output, marked)
        return result
    }

    private fun remove(staged: String) {
        val result = shell(NO_STDIN, REMOVE, staged)
        if (result.exitCode != 0) throw GuestWriteLeftTemporaryFile(staged, result.exitCode, result.output, marked)
    }

    private fun shell(stdin: ByteArray, script: String, vararg paths: String): GuestExecResult =
        exec.run(listOf("sh", "-c", script, "sh", *paths), stdin)

    private companion object {
        const val CREATE = "if [ -e \"\$1\" ]; then cp -p \"\$1\" \"\$2\"; fi && : > \"\$2\""
        const val APPEND = "cat >> \"\$1\""
        const val MEASURE = "wc -c < \"\$1\" && sha256sum < \"\$1\""
        const val MOVE = "mv -f \"\$1\" \"\$2\""
        const val REMOVE = "rm -f \"\$1\""
        val NO_STDIN = ByteArray(0)
        val WHITESPACE = Regex("\\s+")
        val SHA256 = Regex("[0-9a-f]{64}")
    }
}
