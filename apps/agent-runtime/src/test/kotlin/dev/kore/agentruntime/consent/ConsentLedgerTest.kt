package dev.kore.agentruntime.consent

import dev.kore.agentruntime.work.WorkRefusal
import dev.kore.agentruntime.work.WorkRefused
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper

private val start: Instant = Instant.parse("2027-01-10T09:00:00Z")
private val consent = Consent(
    number = 1,
    person = "made-up-person",
    sandbox = "sbx-1",
    clients = setOf("agent-nonprod-lane"),
    start = start,
    end = start.plus(Duration.ofHours(24)),
    maxTickets = 25,
)

private class MovingClock(var now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private fun answered(ticket: Int) = WorkStatus(ticket, WorkState.WORKING, null, null)

class ConsentLedgerTest {
    @TempDir
    lateinit var directory: Path

    private val clock = MovingClock(start.plus(Duration.ofMinutes(10)))
    private val file get() = directory.resolve("1.count.json")

    private fun ledger() = ConsentLedger(directory, consent, clock)

    private fun countOnDisk(): Int = JsonMapper.builder().build().readTree(Files.readString(file)).path("count").asInt()

    private fun give(requestId: String, ticket: Int) =
        ledger().give(requestId, ticket) { hook -> hook(); answered(ticket) }

    @Test
    fun `makes the count file in the first 60 minutes after the start, and counts each give once`() {
        give("req-1", 1234)

        assertEquals(1, countOnDisk())
    }

    @Test
    fun `refuses a give with CountMissing when the count file is missing after the first 60 minutes`() {
        clock.now = start.plus(Duration.ofMinutes(61))

        assertThrows(CountMissing::class.java) { give("req-1", 1234) }
        assertEquals(false, Files.exists(file), "The count file was made after the first 60 minutes.")
    }

    @Test
    fun `refuses a give before the start and a give at or after the end`() {
        clock.now = start.minusSeconds(1)
        assertThrows(ConsentNotStarted::class.java) { give("req-1", 1234) }

        clock.now = consent.end
        assertThrows(ConsentEnded::class.java) { give("req-2", 1235) }
    }

    @Test
    fun `refuses a give with CountUnreadable when the count file is empty or is not a count`() {
        give("req-1", 1234)
        Files.writeString(file, "")
        assertThrows(CountUnreadable::class.java) { give("req-2", 1235) }

        Files.writeString(file, "not a count")
        assertThrows(CountUnreadable::class.java) { give("req-3", 1236) }
    }

    @Test
    fun `refuses the give after the 25th ticket of the consent, whatever the request`() {
        repeat(25) { give("req-$it", 1000 + it) }

        assertThrows(TicketLimit::class.java) { give("req-26", 2000) }
        assertEquals(25, countOnDisk())
    }

    @Test
    fun `counts a repeated request id once`() {
        give("req-1", 1234)
        give("req-1", 1234)

        assertEquals(1, countOnDisk())
    }

    @Test
    fun `refuses a request id that is already used for another ticket`() {
        give("req-1", 1234)

        assertThrows(RequestIdUsed::class.java) { give("req-1", 5678) }
    }

    @Test
    fun `writes the count before the give goes on to the sandbox`() {
        var seenByTheSandbox = -1
        ledger().give("req-1", 1234) { hook ->
            hook()
            seenByTheSandbox = countOnDisk()
            answered(1234)
        }

        assertEquals(1, seenByTheSandbox)
    }

    @Test
    fun `takes the count back when the sandbox refuses the give before it starts`() {
        assertThrows(WorkRefused::class.java) {
            ledger().give("req-1", 1234) { hook ->
                hook()
                throw WorkRefused(WorkRefusal.RELAY_NOT_STARTED)
            }
        }

        assertEquals(0, countOnDisk())
    }

    @Test
    fun `a new ledger after a restart goes on from the count of the first, and no restart starts it again from 0`() {
        give("req-1", 1234)
        give("req-2", 1235)

        clock.now = start.plus(Duration.ofHours(2))
        give("req-3", 1236)
        assertEquals(3, countOnDisk())

        Files.delete(file)
        assertThrows(CountMissing::class.java) { give("req-4", 1237) }
    }

    @Test
    fun `refuses each give after the stop, and a new ledger reads the stop from the volume`() {
        give("req-1", 1234)
        ledger().stop()

        assertThrows(ConsentStopped::class.java) { give("req-2", 1235) }
        assertThrows(ConsentStopped::class.java) { ledger().requireRunning() }
    }
}
