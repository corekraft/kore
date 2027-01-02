package dev.kore.agentruntime.consent

import dev.kore.agentruntime.work.RelayRefused
import dev.kore.agentruntime.work.RelayState
import dev.kore.agentruntime.work.StoredTicketWork
import dev.kore.agentruntime.work.TicketSource
import dev.kore.agentruntime.work.TicketSources
import dev.kore.agentruntime.work.WorkRefused
import dev.kore.agentruntime.work.WorkRefusal
import dev.kore.agentruntime.work.WorkRelay
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.HexFormat
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper

private val opens: Instant = Instant.parse("2027-01-10T09:00:00Z")
private const val BASE = "0123456789abcdef0123456789abcdef01234567"
private const val QUEUE = "made-up-queue"
private const val TITLE = "Add a note"
private const val BODY = "Write the note."

private fun sha256Of(text: String): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))

private fun work(directory: Path): ConsentWork {
    val consent = Consent(
        number = 1,
        person = "made-up-person",
        sandbox = "sbx-1",
        clients = setOf("agent-nonprod-lane"),
        queue = QUEUE,
        start = opens,
        end = opens.plus(Duration.ofHours(24)),
        maxTickets = 25,
    )
    val clock: Clock = Clock.fixed(opens.plus(Duration.ofMinutes(5)), ZoneOffset.UTC)
    return ConsentWork(consent, ConsentLedger(directory, consent, clock))
}

private fun ticketOf(labels: List<String> = listOf(QUEUE)) = TicketSource(TITLE, BODY, BASE, ByteArray(0), labels)

private fun archive(): ByteArray {
    val bytes = ByteArrayOutputStream()
    ZipOutputStream(bytes).use { zip ->
        zip.putNextEntry(ZipEntry("top/docs/note.md"))
        zip.closeEntry()
    }
    return bytes.toByteArray()
}

private fun countOn(directory: Path): Int =
    JsonMapper.builder().build().readTree(Files.readString(directory.resolve("1.count.json"))).path("count").asInt()

private fun ConsentWork.giveWith(source: TicketSource, sum: String): WorkStatus =
    give("req-1", "agent-nonprod-lane", 1234, sum) { beforeStart, admit ->
        admit(source)
        beforeStart()
        WorkStatus(1234, WorkState.WORKING, null, null)
    }

private object RunningRelay : WorkRelay {
    override fun start(sandbox: String, ticket: String, archive: ByteArray, run: Int): RelayState = RelayState.Working

    override fun read(sandbox: String, run: Int): RelayState? = RelayState.Working

    override fun close(sandbox: String, run: Int) {}
}

private class RefusedOnceRelay : WorkRelay {
    private var refused = false
    var starts = 0

    override fun start(sandbox: String, ticket: String, archive: ByteArray, run: Int): RelayState {
        if (!refused) {
            refused = true
            throw RelayRefused(409)
        }
        starts += 1
        return RelayState.Working
    }

    override fun read(sandbox: String, run: Int): RelayState? = RelayState.Working

    override fun close(sandbox: String, run: Int) {}
}

class ConsentWorkTest {
    @TempDir
    lateinit var directory: Path

    @Test
    fun `refuses a give of a ticket that the sandbox holds and the consent did not give, with any key and sum, and counts nothing`() {
        val consent = work(directory)
        val sandbox = StoredTicketWork(directory, TicketSources { TicketSource(TITLE, BODY, BASE, archive(), listOf(QUEUE)) }, RunningRelay) { _, _ -> }
        sandbox.call("sbx-1", 1234)

        listOf(sha256Of("$TITLE\n$BODY"), "f".repeat(64)).forEachIndexed { index, sum ->
            val failure = assertThrows(TicketHeldOutsideConsent::class.java) {
                consent.give("req-${index + 1}", "agent-nonprod-lane", 1234, sum) { beforeStart, admit ->
                    sandbox.call("sbx-1", 1234, admit = admit, beforeStart = beforeStart)
                }
            }
            val message = checkNotNull(failure.message)
            assertTrue(message.contains("take its result or close it"), "The message names no step the client can take: $message")
            assertTrue(message.contains("agent-runtime.ticket-work-repeat"), "The message does not name the flag that a second ticket needs: $message")
            assertFalse(message.contains("Give the ticket under the consent first"), "The message repeats the give that is refused: $message")
        }

        assertEquals(0, countOn(directory), "A refused give made a count.")
        assertThrows(TicketNotGivenUnderConsent::class.java) { consent.requireGiven(1234) }
    }

    @Test
    fun `answers a give of a ticket that the consent already gave, with no second count`() {
        val consent = work(directory)
        consent.giveWith(ticketOf(), sha256Of("$TITLE\n$BODY"))

        val again = consent.give("req-2", "agent-nonprod-lane", 1234, "f".repeat(64)) { _, _ ->
            WorkStatus(1234, WorkState.CHECKED, null, "made-up-digest")
        }

        assertEquals(WorkState.CHECKED, again.state)
        assertEquals(1, countOn(directory), "A ticket the consent already gave was counted again.")
    }

    @Test
    fun `names only the clients that the consent names`() {
        val consent = work(directory)

        assertTrue(consent.names("agent-nonprod-lane"))
        assertFalse(consent.names("kore-terminal"))
    }

    @Test
    fun `refuses a sandbox that the consent does not name, and names the one it does`() {
        val failure = assertThrows(ConsentRefused::class.java) { work(directory).requireSandbox("sbx-2") }

        assertTrue(checkNotNull(failure.message).contains("sbx-1"), "The message does not name sbx-1: ${failure.message}")
    }

    @Test
    fun `refuses a sandbox that a person other than the person of the consent holds`() {
        assertThrows(ConsentRefused::class.java) { work(directory).requireHolder("sbx-1", "someone-else") }
    }

    @Test
    fun `refuses a sandbox that no person holds, and says so with the action to take`() {
        val failure = assertThrows(ConsentRefused::class.java) { work(directory).requireHolder("sbx-1", null) }

        val message = checkNotNull(failure.message)
        assertTrue(message.contains("not held by the person of the consent 1"), "The null case reads as held by another: $message")
        assertTrue(message.endsWith("then send the call again."), "The message ends with no action: $message")
    }

    @Test
    fun `ends the message of a sandbox held by another person with the action to take`() {
        val failure = assertThrows(ConsentRefused::class.java) { work(directory).requireHolder("sbx-1", "someone-else") }

        assertTrue(checkNotNull(failure.message).endsWith("then send the call again."), "The message ends with no action: ${failure.message}")
    }

    @Test
    fun `accepts the sandbox that the consent names, held by its person`() {
        val consent = work(directory)

        consent.requireSandbox("sbx-1")
        consent.requireHolder("sbx-1", "made-up-person")
    }

    @Test
    fun `refuses a stop with a number that the consent does not name`() {
        assertThrows(ConsentRefused::class.java) { work(directory).stop(2) }
    }

    @Test
    fun `refuses each give once the consent is stopped`() {
        val consent = work(directory)
        consent.stop(1)

        assertThrows(ConsentStopped::class.java) {
            consent.give("req-1", "agent-nonprod-lane", 1234, sha256Of("$TITLE\n$BODY")) { hook, _ ->
                hook()
                WorkStatus(1234, WorkState.WORKING, null, null)
            }
        }
    }

    @Test
    fun `gives a ticket through the ledger, returns the answer of the work, and writes the count to the file`() {
        val status = work(directory).giveWith(ticketOf(), sha256Of("$TITLE\n$BODY"))

        assertEquals(WorkState.WORKING, status.state)
        val count = JsonMapper.builder().build().readTree(Files.readString(directory.resolve("1.count.json")))
        assertEquals(1, count.path("count").asInt())
        assertEquals(1234, count.path("requests").path("req-1").asInt())
    }

    @Test
    fun `refuses a give whose ticket has no label of the queue, with its own code, and counts nothing`() {
        val failure = assertThrows(TicketNotInQueue::class.java) {
            work(directory).giveWith(ticketOf(labels = listOf("made-up-other")), sha256Of("$TITLE\n$BODY"))
        }

        assertEquals("TICKET_NOT_IN_QUEUE", failure.code)
        assertEquals(0, countOn(directory), "A refused give made a count.")
    }

    @Test
    fun `refuses a give whose sum differs from the text of the ticket, with its own code, and counts nothing`() {
        val failure = assertThrows(TicketTextChanged::class.java) {
            work(directory).giveWith(ticketOf(), sha256Of("the text before the pick"))
        }

        assertEquals("TICKET_TEXT_CHANGED", failure.code)
        assertEquals(0, countOn(directory), "A refused give made a count.")
    }

    @Test
    fun `a request id that starts no work is counted when a later give with it starts work`() {
        val consent = work(directory)
        assertThrows(TicketNotInQueue::class.java) {
            consent.giveWith(ticketOf(labels = listOf("made-up-other")), sha256Of("$TITLE\n$BODY"))
        }
        assertEquals(0, countOn(directory), "A give that starts no work made a count.")

        consent.giveWith(ticketOf(), sha256Of("$TITLE\n$BODY"))

        val count = JsonMapper.builder().build().readTree(Files.readString(directory.resolve("1.count.json")))
        assertEquals(1, count.path("count").asInt(), "The later start of the request id must count once.")
        assertEquals(1234, count.path("requests").path("req-1").asInt())
    }

    @Test
    fun `refused, then the same key and body again gives one work`() {
        val consent = work(directory)
        val relay = RefusedOnceRelay()
        val sandbox =
            StoredTicketWork(directory, TicketSources { TicketSource(TITLE, BODY, BASE, archive(), listOf(QUEUE)) }, relay) { _, _ -> }
        val sum = sha256Of("$TITLE\n$BODY")
        fun give(): WorkStatus =
            consent.give("req-1", "agent-nonprod-lane", 1234, sum) { beforeStart, admit ->
                sandbox.call("sbx-1", 1234, admit = admit, beforeStart = beforeStart)
            }

        assertEquals(WorkRefusal.CLAUDE_NOT_WAITING, assertThrows(WorkRefused::class.java) { give() }.reason)

        val status = give()

        assertEquals(WorkState.WORKING, status.state)
        assertEquals(1, relay.starts, "The same key and body must start the work once.")
        assertEquals(1, countOn(directory), "The same key and body must count the ticket once.")
    }

    @Test
    fun `refuses a ticket that the consent did not give, and accepts one it gave`() {
        val consent = work(directory)
        consent.giveWith(ticketOf(), sha256Of("$TITLE\n$BODY"))

        consent.requireGiven(1234)
        assertThrows(TicketNotGivenUnderConsent::class.java) { consent.requireGiven(1235) }
    }

    @Test
    fun `refuses a read of a ticket that the sandbox holds from outside the consent, with a step that can work`() {
        val consent = work(directory)

        val failure = assertThrows(TicketHeldOutsideConsent::class.java) { consent.requireGiven(1235, heldBySandbox = true) }

        val message = checkNotNull(failure.message)
        assertTrue(message.contains("take its result or close it"), "The message names no step that can work: $message")
        assertTrue(message.contains("agent-runtime.ticket-work-repeat"), "The message does not name the flag that a second ticket needs: $message")
        assertFalse(message.contains("Give the ticket under the consent first"), "The message repeats the give that is refused: $message")
    }
}
