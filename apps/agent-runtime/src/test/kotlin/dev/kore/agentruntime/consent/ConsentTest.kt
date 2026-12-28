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
) = """
    {"number": 1, "person": "made-up-person", "sandbox": "sbx-1", "clients": $clients,
     "start": "$start", "end": "$end", "maxTickets": $maxTickets}
""".trimIndent()

class ConsentTest {
    @TempDir
    lateinit var directory: Path

    @Test
    fun `reads a consent with its number, person, sandbox, clients, window and highest number of tickets`() {
        val consent = Consent.parse(consentText())

        assertEquals(1, consent.number)
        assertEquals("made-up-person", consent.person)
        assertEquals("sbx-1", consent.sandbox)
        assertEquals(setOf("agent-nonprod-lane"), consent.clients)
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
    fun `refuses a consent that names no client`() {
        assertThrows(IllegalArgumentException::class.java) { Consent.parse(consentText(clients = "[]")) }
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
}
