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

    fun text(): String = stored?.decodeToString().orEmpty()
}

private const val MADE_UP_SECRET = "Zk9wZk9wZk9wZk9w"

class CommandTranscriptTest {
    @Test
    fun `keeps each command and its output in the order they ran`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("ls", "a.txt")
        transcript.record("pwd", "/work")
        transcript.finish()

        assertEquals("\$ ls\na.txt\n\$ pwd\n/work\n", store.text())
    }

    @Test
    fun `masks a Claude credential in a command before the store keeps it`() {
        val store = FakeTranscriptStore()
        val value = madeUpCredential()

        val transcript = CommandTranscript("sandbox-1", store)
        transcript.record("export KEY=$value", "done")
        transcript.finish()

        assertTrue(store.text().contains("export KEY="))
        assertFalse(store.text().contains(value))
    }

    @Test
    fun `masks a password of any form before the store keeps it, and keeps the field after it`() {
        val store = FakeTranscriptStore()

        val transcript = CommandTranscript("sandbox-1", store)
        transcript.record("PASSWORD=$MADE_UP_SECRET user=bob", "done")
        transcript.finish()

        assertTrue(store.text().contains("user=bob"))
        assertFalse(store.text().contains("Zk9w"))
    }

    @Test
    fun `masks a secret in the output before a cut that falls inside the secret`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store, limit = 200)
        val secret = "Zk9w".repeat(10)

        transcript.record("echo", "x".repeat(100) + "password=" + secret)
        transcript.finish()

        val text = store.text()
        assertTrue(text.contains("password="))
        assertFalse(text.contains("Zk9w"))
        assertTrue(text.endsWith(TRUNCATION_NOTICE))
    }

    @Test
    fun `cuts the transcript at its size limit and says so once`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store, limit = 200)

        repeat(10) { transcript.record("step $it", "x".repeat(40)) }
        transcript.finish()

        val text = store.text()
        assertTrue(text.toByteArray().size <= 200)
        assertEquals(1, text.split(TRUNCATION_NOTICE).size - 1)
        assertFalse(text.contains("step 9"))
    }

    @Test
    fun `masks a made-up secret split over two commands`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat a", "password=$MADE_UP_SECRET")
        transcript.record("cat b", "$MADE_UP_SECRET tail")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().contains("tail"))
    }

    @Test
    fun `masks a made-up secret split over three commands`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat a", "token=Zk9wZk9w")
        transcript.record("cat b", "Zk9wZk9w")
        transcript.record("cat c", "Zk9wZk9w end")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().contains("end"))
    }

    @Test
    fun `masks a secret that the release point cuts across`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat a", "A".repeat(10_000) + "password=Zk9wZk9w")
        transcript.record("cat b", "Zk9wZk9w" + "B".repeat(8172))
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
    }

    @Test
    fun `masks a secret that the size limit cuts, when the secret runs over two commands`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store, limit = 200)

        transcript.record("z", "x".repeat(110))
        transcript.record("a", "password=Zk9wZk9w")
        transcript.record("b", "Zk9w".repeat(10))
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().endsWith(TRUNCATION_NOTICE))
    }

    @Test
    fun `masks a key block that runs over two commands`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat key", "-----BEGIN RSA PRIVATE KEY-----\n" + MADE_UP_SECRET.repeat(4))
        transcript.record("cat key", MADE_UP_SECRET.repeat(4) + "\n-----END RSA PRIVATE KEY-----")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
    }

    @Test
    fun `keeps an open key block masked across the release point however far back it started`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat key", "-----BEGIN RSA PRIVATE KEY-----\n" + MADE_UP_SECRET.repeat(40_000))
        transcript.record("cat key", "x".repeat(100_000))
        transcript.record("cat key", "\n-----END RSA PRIVATE KEY-----\n")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertFalse(store.text().contains("RSA PRIVATE KEY"))
        assertTrue(store.text().endsWith("\n"))
    }

    @Test
    fun `keeps an open quote masked across the release point however far back it started`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat env", "password=\"" + MADE_UP_SECRET.repeat(40_000))
        transcript.record("cat env", "x".repeat(100_000))
        transcript.record("cat env", "\" user=bob")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().contains("user=bob"))
    }

    @Test
    fun `does not start the quote scanner inside an open quote at the release point`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat env", "password=\"" + MADE_UP_SECRET.repeat(500))
        transcript.record("cat env", "x".repeat(20_000) + "\" user=bob")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().contains("user=bob"))
    }

    @Test
    fun `masks a secret in the error stream on its own, and keeps the order of the lines`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("make", "ok", "token=$MADE_UP_SECRET")
        transcript.finish()

        assertEquals("\$ make\nok\ntoken=" + "*".repeat(16) + "\n", store.text())
    }

    @Test
    fun `keeps no unmasked part on disk when the service stops before the end`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat", "password=$MADE_UP_SECRET")

        assertFalse(store.text().contains("Zk9w"))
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
        transcript.finish()

        transcript.confirmArchive()
        assertTrue(store.text().contains("/work"))
    }
}
