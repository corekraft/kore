package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.credentials.madeUpCredential
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.IOException

private class FakeTranscriptStore : TranscriptStore {
    var stored: ByteArray? = null
    var failing = false

    override fun write(sandbox: String, content: ByteArray) {
        if (failing) throw IOException("the store refused the write")
        stored = content
    }

    fun text(): String = stored!!.decodeToString()
}

class CommandTranscriptTest {
    @Test
    fun `keeps each command and its output in the order they ran`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("ls", "a.txt")
        transcript.record("pwd", "/work")

        assertEquals("\$ ls\na.txt\n\$ pwd\n/work\n", store.text())
    }

    @Test
    fun `masks a Claude credential in a command before the store keeps it`() {
        val store = FakeTranscriptStore()
        val value = madeUpCredential()

        CommandTranscript("sandbox-1", store).record("export KEY=$value", "done")

        assertTrue(store.text().contains("export KEY="))
        assertFalse(store.text().contains(value))
    }

    @Test
    fun `cuts the transcript at its size limit and says so once`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store, limit = 200)

        repeat(10) { transcript.record("step $it", "x".repeat(40)) }

        val text = store.text()
        assertTrue(text.toByteArray().size <= 200)
        assertEquals(1, text.split(TRUNCATION_NOTICE).size - 1)
        assertFalse(text.contains("step 9"))
    }

    @Test
    fun `refuses a limit too small to hold the cut notice`() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            CommandTranscript("sandbox-1", FakeTranscriptStore(), limit = 10)
        }

        assertTrue(error.message!!.contains("larger than the cut notice"))
    }

    @Test
    fun `refuses to confirm the archive after a failed write`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)
        store.failing = true

        transcript.record("ls", "a.txt")

        assertThrows(ArchiveNotConfirmed::class.java) { transcript.confirmArchive() }
    }

    @Test
    fun `names the sandbox and the next step in the refusal to confirm`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)
        store.failing = true
        transcript.record("ls", "a.txt")

        val error = assertThrows(ArchiveNotConfirmed::class.java) { transcript.confirmArchive() }

        assertTrue(error.message!!.contains("sandbox-1"))
        assertTrue(error.message!!.contains("record another command"))
    }

    @Test
    fun `confirms the archive once a later write succeeds`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)
        store.failing = true
        transcript.record("ls", "a.txt")
        store.failing = false

        transcript.record("pwd", "/work")

        transcript.confirmArchive()
        assertTrue(store.text().contains("/work"))
    }
}
