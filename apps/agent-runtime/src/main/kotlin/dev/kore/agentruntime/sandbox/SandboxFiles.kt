package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.result.SecretForms
import dev.kore.agentruntime.result.WrittenFile

const val START_FILE_LIMIT = 32 * 1024

class StartFileRefused(val field: String, message: String) : RuntimeException(message)

class SandboxFilesNotWritten(val path: String, exitCode: Int) : RuntimeException(
    "The file $path of the new agent sandbox was not written: the command ended with exit code $exitCode. " +
        "The agent sandbox is ended. Send the start again with a new Idempotency-Key.",
)

class SandboxFiles(
    val ticket: String,
    val brief: String,
    val state: String,
) {
    init {
        checkText("ticket", ticket)
        checkText("brief", brief)
        checkText("state", state)
    }

    companion object {
        fun checkText(field: String, text: String) {
            val bytes = text.toByteArray(Charsets.UTF_8)
            if (bytes.size > START_FILE_LIMIT) {
                throw StartFileRefused(
                    field,
                    "The $field is ${bytes.size} bytes, over the limit of $START_FILE_LIMIT bytes. " +
                        "Send a shorter $field, then send the start again.",
                )
            }
            if (SecretForms.foundIn(WrittenFile(field, "100644", bytes))) {
                throw StartFileRefused(
                    field,
                    "The $field holds a secret-shaped text, so no agent sandbox starts. " +
                        "Remove the secret from the $field, then send the start again. No secret enters an agent sandbox.",
                )
            }
        }
    }
}
