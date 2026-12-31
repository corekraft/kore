package dev.kore.agentruntime.transcript

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.util.Random

private const val SMALL_HELD_TAIL = 16
private const val SMALL_OPEN_FORM = 8
private const val SEED = 9228L
private val STAR_BYTE: Byte = '*'.code.toByte()

private class CapturedStore : TranscriptStore {
    var stored = ByteArray(0)

    override fun write(sandbox: String, content: ByteArray) {
        stored = content
    }
}

private val handMadeSamples: List<String> = listOf(
    "{\"config\": \"{\\\"password\\\": \\\"Zk9wZk9wZk9wZk9w\\\"}\"}",
    "password='Zk9wZk9wZk9wZk9w''Zk9wZk9w' user=bob",
    "password=\"Zk9wZk9wZk9w\" user=bob",
    "-----BEGIN RSA PRIVATE KEY-----\nZk9wZk9wZk9wZk9w\n-----END RSA PRIVATE KEY-----\n",
    "token=Zk9wZk9wZk9wZk9wZk9w end",
)

private val samples: List<String> = handMadeSamples + formTable.map { entry ->
    "step one: " + entry.sample + " step two done"
}

private fun outputBytes(parts: List<String>, heldTailBytes: Int, openFormBytes: Int): ByteArray {
    val store = CapturedStore()
    val transcript = CommandTranscript(
        "sandbox-1",
        store,
        heldTailBytes = heldTailBytes,
        openFormBytes = openFormBytes,
    )
    parts.forEachIndexed { index, part -> transcript.record("cmd$index", part) }
    transcript.finish()
    return stripLayout(store.stored, parts)
}

private fun stripLayout(stored: ByteArray, parts: List<String>): ByteArray {
    val output = ByteArrayOutputStream()
    val shown = String(stored, Charsets.ISO_8859_1).replace(OPEN_FORM_NOTICE, "").toByteArray(Charsets.ISO_8859_1)
    var cursor = 0
    parts.forEachIndexed { index, part ->
        val header = "\$ cmd$index\n".toByteArray(Charsets.UTF_8)
        check(shown.copyOfRange(cursor, cursor + header.size).contentEquals(header)) {
            "The stored transcript has no command line for part $index at byte $cursor."
        }
        cursor += header.size
        val length = part.toByteArray(Charsets.UTF_8).size
        output.write(shown, cursor, length)
        cursor += length + 1
    }
    return output.toByteArray()
}

private fun assertMasksEverythingTheFilterMasks(text: String, parts: List<String>, heldTailBytes: Int, openFormBytes: Int) {
    val whole = text.toByteArray(Charsets.UTF_8)
    val filtered = TranscriptFilter.mask(whole)
    val shown = outputBytes(parts, heldTailBytes, openFormBytes)
    assertEquals(whole.size, shown.size, "The parts keep ${shown.size} bytes, but the text has ${whole.size} bytes.")
    for (index in whole.indices) {
        if (filtered[index] == STAR_BYTE && whole[index] != STAR_BYTE) {
            assertEquals(
                STAR_BYTE,
                shown[index],
                "Byte $index is masked by the filter, but the transcript shows it, in a cut of ${parts.size} parts.",
            )
        }
    }
}

class TranscriptMaskComparisonTest {
    @Test
    fun `masks every byte the filter masks when the text is cut in two at every position`() {
        samples.forEach { sample ->
            for (cut in 0..sample.length) {
                val parts = listOf(sample.substring(0, cut), sample.substring(cut))
                assertMasksEverythingTheFilterMasks(sample, parts, SMALL_HELD_TAIL, SMALL_OPEN_FORM)
            }
        }
    }

    @Test
    fun `masks every byte the filter masks when the text is cut at random positions, for a fixed seed`() {
        val random = Random(SEED)
        samples.forEach { sample ->
            repeat(20) {
                val cuts = List(random.nextInt(11) + 1) { random.nextInt(sample.length + 1) }.sorted()
                val bounds = listOf(0) + cuts + sample.length
                val parts = bounds.zipWithNext { from, to -> sample.substring(from, to) }
                assertMasksEverythingTheFilterMasks(sample, parts, SMALL_HELD_TAIL, SMALL_OPEN_FORM)
            }
        }
    }

    @Test
    fun `keeps JSON inside JSON masked when the cut falls on an escaped quote above the open-form size`() {
        val text = "{\"config\": \"{\\\"password\\\": \\\"" + "Zk9w".repeat(17_000) + "\\\"}\"}"

        assertMasksAtCutsNear(text)
    }

    @Test
    fun `keeps a single-quote pair masked when the command ends on its first quote above the open-form size`() {
        val text = "password='" + "Zk9w".repeat(17_000) + "''Zk9w' user=bob"

        assertMasksAtCutsNear(text)
    }

    private fun assertMasksAtCutsNear(text: String) {
        for (cut in text.length - 1_100 until text.length step 11) {
            val parts = listOf(text.substring(0, cut), text.substring(cut))
            assertMasksEverythingTheFilterMasks(text, parts, HELD_TAIL_BYTES, OPEN_FORM_BYTES)
        }
    }
}
