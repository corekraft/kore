package dev.kore.agentruntime.transcript

import java.io.ByteArrayOutputStream
import java.io.IOException

const val TRANSCRIPT_LIMIT_BYTES: Int = 10 * 1024 * 1024

const val TRUNCATION_NOTICE: String = "\n[output cut: the transcript reached its size limit]\n"

const val HELD_TAIL_BYTES: Int = 8 * 1024

const val OPEN_FORM_BYTES: Int = 64 * 1024

private val NOTICE_BYTES: ByteArray = TRUNCATION_NOTICE.toByteArray(Charsets.UTF_8)

private val SEPARATOR: ByteArray = "\n".toByteArray(Charsets.UTF_8)

private const val CONTINUATION_MASK = 0xC0

private const val CONTINUATION_BITS = 0x80

private val STAR: Byte = '*'.code.toByte()

private val FORM_STARTS: List<String> = listOf(
    "eyj", "bearer", "basic", "ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_",
    "akia", "asia", "aiza", "xox", "sk_live", "sk_test", "-----begin", "age-secret-key-1",
    "cookie", "://", "password", "passwd", "passphrase", "secret", "token", "key", "credential",
    "sk-ant", "claudeaioauth", "accesstoken", "refreshtoken",
)

fun interface TranscriptStore {
    fun write(sandbox: String, content: ByteArray)
}

class ArchiveNotConfirmed(sandbox: String) : RuntimeException(
    "No archive confirmation for agent sandbox $sandbox: the last transcript write failed, so the archive " +
        "is not confirmed: record another command, which writes the transcript again, then confirm the archive.",
)

private class HeldOutput {
    var base = 0L
    var raw = ByteArray(0)
    var emitted = 0L

    val end: Long get() = base + raw.size

    fun append(bytes: ByteArray) {
        raw += bytes
    }

    fun releasePoint(): Long {
        var point = maxOf(emitted, end - HELD_TAIL_BYTES)
        val text = asciiLower(raw)
        val from = (maxOf(emitted, point - OPEN_FORM_BYTES) - base).toInt()
        val to = (point - base).toInt()
        for (form in FORM_STARTS) {
            val at = text.indexOf(form, from)
            if (at in from until to) point = minOf(point, base + at)
        }
        val open = openFormStart(text)
        if (open != null) point = maxOf(emitted, minOf(point, base + open))
        while (point > emitted && point < end && (raw[(point - base).toInt()].toInt() and CONTINUATION_MASK) == CONTINUATION_BITS) {
            point--
        }
        return point
    }

    fun masked(): ByteArray = TranscriptFilter.mask(raw)

    fun dropBefore(position: Long) {
        if (position <= base) return
        raw = raw.copyOfRange((position - base).toInt(), raw.size)
        base = position
    }

    private fun openFormStart(text: String): Int? {
        val bytes = masked()
        var run = bytes.size
        while (run > 0 && bytes[run - 1] == STAR) run--
        if (run == bytes.size) return null
        val opener = FORM_STARTS.maxOf { text.lastIndexOf(it, run) }
        return if (opener >= 0) opener else run
    }

    private fun asciiLower(bytes: ByteArray): String = String(
        CharArray(bytes.size) { index ->
            val character = bytes[index].toInt().toChar()
            if (character in 'A'..'Z') character + 32 else character
        },
    )
}

private sealed interface Piece

private class FixedText(val bytes: ByteArray) : Piece

private class HeldPiece(val output: HeldOutput, val end: Long) : Piece

class CommandTranscript(
    private val sandbox: String,
    private val store: TranscriptStore,
    private val limit: Int = TRANSCRIPT_LIMIT_BYTES,
) {
    private val kept = ByteArrayOutputStream()
    private val stdout = HeldOutput()
    private val stderr = HeldOutput()
    private val pending = ArrayDeque<Piece>()
    private var cut = false
    private var lastWriteFailed = false

    init {
        require(limit > NOTICE_BYTES.size) {
            "The transcript limit is $limit bytes, but it must be larger than the cut notice of " +
                "${NOTICE_BYTES.size} bytes. Set a limit that is larger than the cut notice."
        }
    }

    @Synchronized
    fun record(command: String, output: String, error: String = "") {
        if (cut) return
        pending += FixedText(TranscriptFilter.mask("\$ $command\n".toByteArray(Charsets.UTF_8)))
        hold(stdout, output)
        pending += FixedText(SEPARATOR)
        if (error.isNotEmpty()) {
            hold(stderr, error)
            pending += FixedText(SEPARATOR)
        }
        release(forceAll = false)
        persist()
    }

    @Synchronized
    fun finish() {
        release(forceAll = true)
        persist()
    }

    @Synchronized
    fun confirmArchive() {
        if (lastWriteFailed) throw ArchiveNotConfirmed(sandbox)
    }

    private fun hold(output: HeldOutput, text: String) {
        val bytes = text.toByteArray(Charsets.UTF_8)
        if (bytes.isEmpty()) return
        output.append(bytes)
        pending += HeldPiece(output, output.end)
    }

    private fun release(forceAll: Boolean) {
        val outputs = listOf(stdout, stderr)
        val points = outputs.associateWith { if (forceAll) it.end else it.releasePoint() }
        val masked = HashMap<HeldOutput, ByteArray>()
        while (!cut && pending.isNotEmpty()) {
            when (val piece = pending.first()) {
                is FixedText -> {
                    write(piece.bytes, 0, piece.bytes.size)
                    pending.removeFirst()
                }
                is HeldPiece -> {
                    val output = piece.output
                    val upTo = minOf(piece.end, points.getValue(output))
                    if (upTo > output.emitted) {
                        val bytes = masked.getOrPut(output) { output.masked() }
                        write(bytes, (output.emitted - output.base).toInt(), (upTo - output.base).toInt())
                        output.emitted = upTo
                    }
                    if (upTo < piece.end) break
                    pending.removeFirst()
                }
            }
        }
        if (cut) pending.clear()
        outputs.forEach { it.dropBefore(it.emitted) }
    }

    private fun write(bytes: ByteArray, from: Int, to: Int) {
        val room = limit - kept.size() - NOTICE_BYTES.size
        if (to - from <= room) {
            kept.write(bytes, from, to - from)
            return
        }
        kept.write(bytes, from, room)
        kept.write(NOTICE_BYTES)
        cut = true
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
