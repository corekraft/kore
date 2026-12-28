package dev.kore.agentruntime.consent

import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private val opens: Instant = Instant.parse("2027-01-10T09:00:00Z")

private fun work(directory: Path): ConsentWork {
    val consent = Consent(
        number = 1,
        person = "made-up-person",
        sandbox = "sbx-1",
        clients = setOf("agent-nonprod-lane"),
        start = opens,
        end = opens.plus(Duration.ofHours(24)),
        maxTickets = 25,
    )
    val clock: Clock = Clock.fixed(opens.plus(Duration.ofMinutes(5)), ZoneOffset.UTC)
    return ConsentWork(consent, ConsentLedger(directory, consent, clock))
}

class ConsentWorkTest {
    @TempDir
    lateinit var directory: Path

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
            consent.give("req-1", 1234) { hook -> hook(); WorkStatus(1234, WorkState.WORKING, null, null) }
        }
    }

    @Test
    fun `gives a ticket through the ledger and returns the answer of the work`() {
        val status = work(directory).give("req-1", 1234) { hook ->
            hook()
            WorkStatus(1234, WorkState.WORKING, null, null)
        }

        assertEquals(WorkState.WORKING, status.state)
    }
}
