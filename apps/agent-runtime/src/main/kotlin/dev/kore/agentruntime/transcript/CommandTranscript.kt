package dev.kore.agentruntime.transcript

import java.io.ByteArrayOutputStream
import java.io.IOException

const val TRANSCRIPT_LIMIT_BYTES: Int = 10 * 1024 * 1024

const val TRUNCATION_NOTICE: String = "\n[output cut: the transcript reached its size limit]\n"

const val HELD_TAIL_BYTES: Int = 8 * 1024

const val OPEN_FORM_BYTES: Int = 64 * 1024

const val OPEN_FORM_NOTICE: String = "output masked from here: a secret form is open\n"

private const val KEY_TAIL_BYTES: Int = 64

private const val FORM_START_WINDOW_BYTES: Int = 64

private const val CONTINUATION_MASK = 0xC0

private const val CONTINUATION_BITS = 0x80

private val STAR: Byte = '*'.code.toByte()

private val BACKSLASH: Byte = '\\'.code.toByte()

private val DOUBLE_QUOTE: Byte = '"'.code.toByte()

private val SINGLE_QUOTE: Byte = '\''.code.toByte()

private val NOTICE_BYTES: ByteArray = TRUNCATION_NOTICE.toByteArray(Charsets.UTF_8)

private val OPEN_NOTICE_BYTES: ByteArray = OPEN_FORM_NOTICE.toByteArray(Charsets.UTF_8)

private val SEPARATOR: ByteArray = "\n".toByteArray(Charsets.UTF_8)

private val KEY_END = Regex("""-----END [A-Z ]*PRIVATE KEY-----""")

fun interface TranscriptStore {
    fun write(sandbox: String, content: ByteArray)
}

class TranscriptNotConfirmed(sandbox: String) : RuntimeException(
    "No archive confirmation for agent sandbox $sandbox: the last transcript write failed, so the archive " +
        "is not confirmed: record another command, which writes the transcript again, then confirm the archive.",
)

private class Scan(val decided: Int, val closedAt: Int)

private sealed class OpenForm {
    abstract fun scan(input: ByteArray): Scan
}

private class KeyForm : OpenForm() {
    override fun scan(input: ByteArray): Scan {
        val end = KEY_END.find(input.toString(Charsets.ISO_8859_1))?.let { it.range.last + 1 }
        if (end != null) return Scan(end, end)
        return Scan(maxOf(0, input.size - KEY_TAIL_BYTES), -1)
    }
}

private class OtherForm : OpenForm() {
    override fun scan(input: ByteArray): Scan = Scan(input.size, -1)
}

private class QuoteForm(private val quote: Byte, private val escaped: Boolean) : OpenForm() {
    private val quoteChar = quote.toInt().toChar()
    private val forms: List<ByteArray> = if (quote == DOUBLE_QUOTE) {
        emptyList()
    } else {
        TranscriptFilter.apostropheForms.map { form ->
            (if (escaped) layer(form) else form).toByteArray(Charsets.ISO_8859_1)
        }
    }
    private var backslashes = 0

    override fun scan(input: ByteArray): Scan {
        var index = 0
        var run = backslashes
        while (index < input.size) {
            val complete = forms.firstOrNull { input.agreedLength(index, it) == it.size }
            if (complete != null) {
                index += complete.size
                run = 0
                continue
            }
            if (forms.any { input.agreedLength(index, it) >= 0 }) break
            if (input[index] == quote && closes(run)) {
                if (index + 1 == input.size) break
                return Scan(index + 1, index + 1)
            }
            run = if (input[index] == BACKSLASH) run + 1 else 0
            index++
        }
        backslashes = run
        return Scan(index, -1)
    }

    private fun closes(run: Int): Boolean = if (escaped) run == 1 else run % 2 == 0

    private fun layer(form: String): String = form.map { character ->
        if (character == quoteChar || character == '\\') "\\$character" else character.toString()
    }.joinToString("")
}

private fun ByteArray.agreedLength(index: Int, form: ByteArray): Int {
    val available = minOf(form.size, size - index)
    for (offset in 0 until available) {
        if (this[index + offset] != form[offset]) return -1
    }
    return available
}

private class HeldOutput(private val heldTailBytes: Int, private val openFormBytes: Int) {
    var base = 0L
    var raw = ByteArray(0)
    var emitted = 0L
    private var form: OpenForm? = null
    private var undecided = 0
    private var noticesDue = 0

    val end: Long get() = base + raw.size

    fun append(bytes: ByteArray) {
        val open = form
        if (open == null) {
            raw += bytes
            return
        }
        val start = raw.size - undecided
        val input = raw.copyOfRange(start, raw.size) + bytes
        raw = raw.copyOfRange(0, start)
        val scan = open.scan(input)
        raw += ByteArray(scan.decided) { STAR }
        if (scan.closedAt < 0) {
            raw += input.copyOfRange(scan.decided, input.size)
            undecided = input.size - scan.decided
            return
        }
        form = null
        undecided = 0
        raw += input.copyOfRange(scan.closedAt, input.size)
    }

    fun openIfLong() {
        if (form != null) return
        val masked = TranscriptFilter.mask(raw)
        var start = raw.size
        while (start > 0 && masked[start - 1] == STAR) start--
        if (raw.size - start <= openFormBytes) return
        val candidate = openingForm(raw, start)
        val scan = candidate.scan(raw.copyOfRange(start, raw.size))
        if (scan.closedAt >= 0) return
        val decided = start + scan.decided
        raw = masked.copyOfRange(0, start) + ByteArray(scan.decided) { STAR } + raw.copyOfRange(decided, raw.size)
        undecided = raw.size - decided
        form = candidate
        noticesDue++
    }

    fun settle() {
        if (form == null) return
        raw = raw.copyOfRange(0, raw.size - undecided) + ByteArray(undecided) { STAR }
        undecided = 0
    }

    fun takeNotices(): Int {
        val due = noticesDue
        noticesDue = 0
        return due
    }

    fun unreleased(): Long = end - emitted

    fun holdsPastOpenForm(point: Long): Boolean = end - emitted > openFormBytes && end - point <= openFormBytes

    fun trim() = dropBefore(minOf(emitted - heldTailBytes - openFormBytes, end - undecided))

    fun releasePoint(): Long {
        if (form != null) return end - undecided
        var point = maxOf(emitted, end - heldTailBytes)
        val text = asciiLower(raw)
        val from = (maxOf(emitted, point - maxOf(openFormBytes, heldTailBytes, FORM_START_WINDOW_BYTES)) - base).toInt()
        val to = (point - base).toInt()
        for (formStart in TranscriptFilter.formStarts) {
            val at = text.indexOf(formStart, from)
            if (at in from until to) point = minOf(point, base + at)
        }
        val masked = masked()
        val pointAt = (point - base).toInt()
        if ((pointAt until masked.size).any { masked[it] == STAR }) {
            val opener = earliestFormStart(text, (emitted - base).toInt(), pointAt)
            if (opener >= 0) point = base + opener
        }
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

    private fun earliestFormStart(text: String, from: Int, to: Int): Int = TranscriptFilter.formStarts
        .map { text.indexOf(it, from) }
        .filter { it in from until to }
        .minOrNull() ?: -1

    private fun openingForm(bytes: ByteArray, start: Int): OpenForm {
        if (asciiLower(bytes).startsWith("-----begin", start)) return KeyForm()
        if (start == 0) return OtherForm()
        val quote = bytes[start - 1]
        if (quote != DOUBLE_QUOTE && quote != SINGLE_QUOTE) return OtherForm()
        return QuoteForm(quote, start >= 2 && bytes[start - 2] == BACKSLASH)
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
    heldTailBytes: Int = HELD_TAIL_BYTES,
    openFormBytes: Int = OPEN_FORM_BYTES,
) {
    private val kept = ByteArrayOutputStream()
    private val stdout = HeldOutput(heldTailBytes, openFormBytes)
    private val stderr = HeldOutput(heldTailBytes, openFormBytes)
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
        finish()
        if (lastWriteFailed) throw TranscriptNotConfirmed(sandbox)
    }

    private fun hold(output: HeldOutput, text: String) {
        val bytes = text.toByteArray(Charsets.UTF_8)
        if (bytes.isEmpty()) return
        output.append(bytes)
        pending += HeldPiece(output, output.end)
    }

    @Synchronized
    internal fun heldBytes(): Int = (stdout.unreleased() + stderr.unreleased()).toInt()

    private fun release(forceAll: Boolean) {
        val outputs = listOf(stdout, stderr)
        outputs.forEach { it.openIfLong() }
        if (forceAll) outputs.forEach { it.settle() }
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
                    if (piece.end > output.emitted) {
                        val upTo = minOf(piece.end, points.getValue(output))
                        if (upTo > output.emitted) {
                            val bytes = masked.getOrPut(output) { output.masked() }
                            writeNotices(output)
                            write(bytes, (output.emitted - output.base).toInt(), (upTo - output.base).toInt())
                            output.emitted = upTo
                        }
                        if (upTo < piece.end) {
                            if (!blocksOtherStream(output, points)) break
                            writeStars(output, piece.end)
                        }
                    }
                    pending.removeFirst()
                }
            }
        }
        if (cut) pending.clear()
        outputs.forEach { it.trim() }
    }

    private fun blocksOtherStream(output: HeldOutput, points: Map<HeldOutput, Long>): Boolean {
        val other = if (output === stdout) stderr else stdout
        return other.holdsPastOpenForm(points.getValue(other))
    }

    private fun writeStars(output: HeldOutput, to: Long) {
        val from = output.emitted
        if (to <= from) return
        writeNotices(output)
        val stars = ByteArray((to - from).toInt()) { STAR }
        write(stars, 0, stars.size)
        output.emitted = to
    }

    private fun writeNotices(output: HeldOutput) {
        repeat(output.takeNotices()) { write(OPEN_NOTICE_BYTES, 0, OPEN_NOTICE_BYTES.size) }
    }

    private fun write(bytes: ByteArray, from: Int, to: Int) {
        val room = limit - kept.size() - NOTICE_BYTES.size
        if (to - from <= room) {
            kept.write(bytes, from, to - from)
            return
        }
        val stop = characterBoundary(bytes, from, from + room)
        kept.write(bytes, from, stop - from)
        kept.write(NOTICE_BYTES)
        cut = true
    }

    private fun characterBoundary(bytes: ByteArray, from: Int, at: Int): Int {
        var end = at
        while (end > from && (bytes[end].toInt() and CONTINUATION_MASK) == CONTINUATION_BITS) end--
        return end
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
