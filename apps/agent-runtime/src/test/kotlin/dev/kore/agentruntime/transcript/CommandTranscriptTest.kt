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
    fun `writes an open key block above 64 KiB masked, before the end of the sandbox`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat key", "-----BEGIN RSA PRIVATE KEY-----\n" + MADE_UP_SECRET.repeat(40_000))

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().contains("*"))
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
    fun `writes the open-form line once, before the masked text of an open form`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store, heldTailBytes = 16, openFormBytes = 8)

        transcript.record("cat env", "password=\"" + MADE_UP_SECRET.repeat(4))
        transcript.record("cat env", "\" user=bob")
        transcript.finish()

        val text = store.text()
        assertEquals(1, text.split(OPEN_FORM_NOTICE).size - 1)
        assertTrue(text.indexOf(OPEN_FORM_NOTICE) < text.indexOf("*"))
        assertFalse(text.contains("Zk9w"))
        assertTrue(text.contains("user=bob"))
    }

    @Test
    fun `writes the open-form line for each open form, in each stream`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store, heldTailBytes = 16, openFormBytes = 8)

        transcript.record("cat env", "password=\"" + MADE_UP_SECRET.repeat(4))
        transcript.record("cat env", "\" user=bob password=\"" + MADE_UP_SECRET.repeat(4))
        transcript.record("cat env", "\" end", "token=\"" + MADE_UP_SECRET.repeat(4))
        transcript.finish()

        val text = store.text()
        assertEquals(3, text.split(OPEN_FORM_NOTICE).size - 1)
        assertFalse(text.contains("Zk9w"))
        assertTrue(text.contains("user=bob"))
    }

    @Test
    fun `releases the stderr behind a stdout piece before finish, and holds each stream to the open-form size`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat out", "x".repeat(100))
        repeat(40) { index ->
            transcript.record("cat err", "", "err $index\n" + "E".repeat(10 * 1024))
            assertTrue(transcript.heldBytes() <= 2 * OPEN_FORM_BYTES + 10 * 1024)
        }

        assertTrue(store.text().contains("err 0\n"))
        transcript.finish()
    }

    @Test
    fun `releases the stdout behind a stderr piece before finish, and holds each stream to the open-form size`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat err", "", "x".repeat(100))
        repeat(40) { index ->
            transcript.record("cat out", "out $index\n" + "E".repeat(10 * 1024))
            assertTrue(transcript.heldBytes() <= 2 * OPEN_FORM_BYTES + 10 * 1024)
        }

        assertTrue(store.text().contains("out 0\n"))
        transcript.finish()
    }

    @Test
    fun `keeps a secret cut over the forced stdout piece masked, when the rest comes on stdout`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat out", "x".repeat(100) + "password=Zk9w")
        repeat(7) { transcript.record("cat err", "", "E".repeat(10 * 1024)) }
        transcript.record("cat out", "Zk9wZk9w tail")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().contains("tail"))
    }

    @Test
    fun `keeps a secret cut over the forced stderr piece masked, when the rest comes on stderr`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat err", "", "x".repeat(100) + "password=Zk9w")
        repeat(7) { transcript.record("cat out", "E".repeat(10 * 1024)) }
        transcript.record("cat err", "", "Zk9wZk9w tail")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().contains("tail"))
    }

    @Test
    fun `keeps an open secret form masked across a forced stdout release, when the rest comes on stdout`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        transcript.record("cat out", "-----BEGIN RSA PRIVATE KEY-----\n" + MADE_UP_SECRET.repeat(5_000))
        repeat(7) { transcript.record("cat err", "", "E".repeat(10 * 1024)) }
        transcript.record("cat out", MADE_UP_SECRET.repeat(5_000))
        transcript.record("cat out", "\n-----END RSA PRIVATE KEY-----\nuser=bob")
        transcript.finish()

        assertFalse(store.text().contains("Zk9w"))
        assertTrue(store.text().contains(OPEN_FORM_NOTICE))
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
    fun `holds each sandbox to ten mebibytes, and ends the cut transcript with a line that says so`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)

        repeat(12) { transcript.record("step $it", "x".repeat(1024 * 1024)) }
        transcript.finish()

        assertEquals(10 * 1024 * 1024, TRANSCRIPT_LIMIT_BYTES)
        assertTrue(store.stored!!.size <= TRANSCRIPT_LIMIT_BYTES)
        assertTrue(store.text().endsWith(TRUNCATION_NOTICE))
    }

    @Test
    fun `cuts between two characters, never inside a multi-byte one`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store, limit = 201)

        transcript.record("echo", "é".repeat(100))
        transcript.finish()

        assertFalse(store.text().contains('\uFFFD'))
        assertTrue(store.text().endsWith(TRUNCATION_NOTICE))
    }

    @Test
    fun `a cut transcript is the start of the whole transcript, with the same masks, for a fixed seed`() {
        val random = java.util.Random(9228)
        val fields = listOf("password=$MADE_UP_SECRET", "token: $MADE_UP_SECRET", "x${"abc ".repeat(20)}")
        val commands = (1..60).map { index ->
            val filler = "ab ".repeat(random.nextInt(100))
            "cmd$index" to filler + fields[random.nextInt(fields.size)]
        }
        val whole = FakeTranscriptStore()
        val cut = FakeTranscriptStore()
        val full = CommandTranscript("sandbox-1", whole)
        val limited = CommandTranscript("sandbox-1", cut, limit = 2_000)
        commands.forEach { (command, output) ->
            full.record(command, output)
            limited.record(command, output)
        }
        full.finish()
        limited.finish()

        val body = cut.text().removeSuffix(TRUNCATION_NOTICE)
        assertTrue(cut.text().endsWith(TRUNCATION_NOTICE))
        assertTrue(cut.stored!!.size <= 2_000)
        assertTrue(whole.text().startsWith(body))
        assertFalse(whole.text().contains("Zk9w"))
        assertFalse(cut.text().contains("Zk9w"))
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

        assertThrows(TranscriptNotConfirmed::class.java) { transcript.confirmArchive() }
    }

    @Test
    fun `names the sandbox and the next step in the refusal to confirm`() {
        val store = FakeTranscriptStore()
        val transcript = CommandTranscript("sandbox-1", store)
        store.failing = true
        transcript.record("ls", "a.txt")

        val error = assertThrows(TranscriptNotConfirmed::class.java) { transcript.confirmArchive() }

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
