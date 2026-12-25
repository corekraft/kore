package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.credentials.ClaudeCredentialForms
import java.io.ByteArrayOutputStream
import java.io.IOException

const val TRANSCRIPT_LIMIT_BYTES: Int = 262_144

const val TRUNCATION_NOTICE: String = "\n[output cut: the transcript reached its size limit]\n"

private val NOTICE_BYTES: ByteArray = TRUNCATION_NOTICE.toByteArray(Charsets.UTF_8)

fun interface TranscriptStore {
    fun write(sandbox: String, content: ByteArray)
}

class ArchiveNotConfirmed(sandbox: String) : RuntimeException(
    "No archive confirmation for agent sandbox $sandbox: the last transcript write failed, so the archive " +
        "is not confirmed: record another command, which writes the transcript again, then confirm the archive.",
)

class CommandTranscript(
    private val sandbox: String,
    private val store: TranscriptStore,
    private val limit: Int = TRANSCRIPT_LIMIT_BYTES,
) {
    private val kept = ByteArrayOutputStream()
    private var cut = false
    private var lastWriteFailed = false

    init {
        require(limit > NOTICE_BYTES.size) {
            "The transcript limit is $limit bytes, but it must be larger than the cut notice of " +
                "${NOTICE_BYTES.size} bytes. Set a limit that is larger than the cut notice."
        }
    }

    @Synchronized
    fun record(command: String, output: String) {
        if (cut) return
        val entry = ClaudeCredentialForms.redact("\$ $command\n$output\n".toByteArray(Charsets.UTF_8)).content
        val room = limit - kept.size() - NOTICE_BYTES.size
        if (entry.size <= room) {
            kept.write(entry)
        } else {
            kept.write(entry, 0, maxOf(room, 0))
            kept.write(NOTICE_BYTES)
            cut = true
        }
        persist()
    }

    @Synchronized
    fun confirmArchive() {
        if (lastWriteFailed) throw ArchiveNotConfirmed(sandbox)
    }

    private fun persist() {
        try {
            store.write(sandbox, kept.toByteArray())
            lastWriteFailed = false
        } catch (failure: IOException) {
            lastWriteFailed = true
        }
    }
}
