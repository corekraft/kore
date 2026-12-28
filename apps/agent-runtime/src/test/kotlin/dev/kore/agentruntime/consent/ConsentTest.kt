package dev.kore.agentruntime.consent

import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private fun consentText(
    maxTickets: Int = 25,
    start: String = "2027-01-10T09:00:00Z",
    end: String = "2027-01-11T09:00:00Z",
    clients: String = "[\"agent-nonprod-lane\"]",
    queue: String = "made-up-queue",
) = """
    {"number": 1, "person": "made-up-person", "sandbox": "sbx-1", "clients": $clients, "queue": "$queue",
     "start": "$start", "end": "$end", "maxTickets": $maxTickets}
""".trimIndent()

class ConsentTest {
    @TempDir
    lateinit var directory: Path

    @Test
    fun `reads a consent with its number, person, sandbox, clients, queue, window and highest number of tickets`() {
        val consent = Consent.parse(consentText())

        assertEquals(1, consent.number)
        assertEquals("made-up-person", consent.person)
        assertEquals("sbx-1", consent.sandbox)
        assertEquals(setOf("agent-nonprod-lane"), consent.clients)
        assertEquals("made-up-queue", consent.queue)
        assertEquals(Instant.parse("2027-01-10T09:00:00Z"), consent.start)
        assertEquals(Instant.parse("2027-01-11T09:00:00Z"), consent.end)
        assertEquals(25, consent.maxTickets)
    }

    @Test
    fun `refuses a consent that allows more than 25 tickets, and names 25 as the most`() {
        val failure = assertThrows(IllegalArgumentException::class.java) { Consent.parse(consentText(maxTickets = 26)) }

        assertTrue(checkNotNull(failure.message).contains("25"), "The message does not name 25: ${failure.message}")
    }

    @Test
    fun `refuses a consent whose end is not after its start`() {
        assertThrows(IllegalArgumentException::class.java) {
            Consent.parse(consentText(start = "2027-01-11T09:00:00Z", end = "2027-01-10T09:00:00Z"))
        }
    }

    @Test
    fun `refuses a consent whose end is more than 7 days after its start, and names the 7 days`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            Consent.parse(consentText(start = "2027-01-10T09:00:00Z", end = "2027-01-18T09:00:01Z"))
        }

        assertTrue(checkNotNull(failure.message).contains("7 days"), "The message does not name 7 days: ${failure.message}")
    }

    @Test
    fun `accepts a consent whose end is exactly 7 days after its start`() {
        val consent = Consent.parse(consentText(start = "2027-01-10T09:00:00Z", end = "2027-01-17T09:00:00Z"))

        assertEquals(Instant.parse("2027-01-17T09:00:00Z"), consent.end)
    }

    @Test
    fun `refuses a consent that names no client`() {
        assertThrows(IllegalArgumentException::class.java) { Consent.parse(consentText(clients = "[]")) }
    }

    @Test
    fun `refuses a consent with no queue, and names the field`() {
        val failure = assertThrows(IllegalArgumentException::class.java) {
            Consent.parse(consentText(queue = "").replace("\"queue\": \"\", ", ""))
        }

        assertTrue(checkNotNull(failure.message).contains("queue"), "The message does not name the field queue: ${failure.message}")
    }

    @Test
    fun `names the UTC time example in the message of a start that is not a time`() {
        val failure = assertThrows(IllegalArgumentException::class.java) { Consent.parse(consentText(start = "tomorrow")) }

        assertTrue(
            checkNotNull(failure.message).contains("2027-01-10T09:00:00Z"),
            "The message does not give the UTC example: ${failure.message}",
        )
    }

    @Test
    fun `names the UTC time example in the message of an end that is missing`() {
        val text = consentText().replace(Regex("\"end\": \"[^\"]*\", "), "")

        val failure = assertThrows(IllegalArgumentException::class.java) { Consent.parse(text) }

        assertTrue(
            checkNotNull(failure.message).contains("2027-01-10T09:00:00Z"),
            "The message does not give the UTC example: ${failure.message}",
        )
    }

    @Test
    fun `reads no consent when no consent file is set or the file is missing`() {
        assertNull(Consent.read(""))
        assertNull(Consent.read(directory.resolve("missing.json").toString()))
    }

    @Test
    fun `refuses an empty consent file and names the file`() {
        val file = directory.resolve("consent.json")
        Files.writeString(file, "")

        val failure = assertThrows(IllegalStateException::class.java) { Consent.read(file.toString()) }

        assertTrue(checkNotNull(failure.message).contains(file.toString()), "The message does not name the file: ${failure.message}")
    }

    @Test
    fun `names the setting agent-runtime consent-file when the file cannot be read`() {
        val failure = assertThrows(IllegalStateException::class.java) { Consent.read(directory.toString()) }

        assertTrue(
            checkNotNull(failure.message).contains("agent-runtime.consent-file"),
            "The message does not name the setting: ${failure.message}",
        )
    }
}
