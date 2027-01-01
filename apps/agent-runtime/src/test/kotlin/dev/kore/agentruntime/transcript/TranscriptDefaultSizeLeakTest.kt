package dev.kore.agentruntime.transcript

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test

private class StoredTranscript : TranscriptStore {
    var stored: ByteArray = ByteArray(0)

    override fun write(sandbox: String, content: ByteArray) {
        stored = content
    }

    fun text(): String = stored.decodeToString()
}

private const val MADE_UP_INNER_SECRET = "Zk9wZk9wZk9wZk9w"

private const val MADE_UP_PAIR_SECRET = "Qm1uQm1uQm1uQm1u"

private const val OPEN_VALUE_BYTES = 70 * 1024

private const val CARRY_TAIL_AFTER_ESCAPED_QUOTE = 1022

private const val BACKSLASH = "\\"

private const val QUOTE = "\""

private const val ESCAPED_QUOTE = BACKSLASH + QUOTE

class TranscriptDefaultSizeLeakTest {
    @Test
    fun `masks an inner JSON secret when the open value carries an escaped quote`() {
        val store = StoredTranscript()
        val transcript = CommandTranscript("sandbox-1", store)
        val openValue = "x".repeat(OPEN_VALUE_BYTES)
        val firstOutput = "{" + ESCAPED_QUOTE + "password" + ESCAPED_QUOTE + ":" + ESCAPED_QUOTE +
            openValue + BACKSLASH + ESCAPED_QUOTE + "x".repeat(CARRY_TAIL_AFTER_ESCAPED_QUOTE)
        val secondOutput = MADE_UP_INNER_SECRET + ESCAPED_QUOTE + "}"

        transcript.record("cat payload.json", firstOutput)
        transcript.record("cat payload.json", secondOutput)
        transcript.finish()

        assertFalse(store.text().contains(MADE_UP_INNER_SECRET))
    }

    @Test
    fun `masks a secret that follows a single quote pair cut between two commands`() {
        val store = StoredTranscript()
        val transcript = CommandTranscript("sandbox-1", store)
        val openValue = "x".repeat(OPEN_VALUE_BYTES)

        transcript.record("cat env", "password='" + openValue)
        transcript.record("cat env", "tail'")
        transcript.record("cat env", "'" + MADE_UP_PAIR_SECRET + "'")
        transcript.finish()

        assertFalse(store.text().contains(MADE_UP_PAIR_SECRET))
    }
}
