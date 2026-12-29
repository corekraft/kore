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
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTimeoutPreemptively
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper

private val start: Instant = Instant.parse("2027-01-10T09:00:00Z")
private val consent = Consent(
    number = 1,
    person = "made-up-person",
    sandbox = "sbx-1",
    clients = setOf("agent-nonprod-lane"),
    queue = "made-up-queue",
    start = start,
    end = start.plus(Duration.ofHours(24)),
    maxTickets = 25,
)
private const val CLIENT = "agent-nonprod-lane"
private const val SHA = "0000000000000000000000000000000000000000000000000000000000000000"

private class MovingClock(var now: Instant) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now
}

private fun answered(ticket: Int) = WorkStatus(ticket, WorkState.WORKING, null, null)

private fun giveInBackground(
    ledger: ConsentLedger,
    requestId: String,
    ticket: Int,
    work: (beforeStart: () -> Unit) -> WorkStatus,
): FutureTask<WorkStatus> {
    val task = FutureTask(Callable { ledger.give(requestId, CLIENT, ticket, SHA, work) })
    thread(isDaemon = true) { task.run() }
    return task
}

class ConsentLedgerTest {
    @TempDir
    lateinit var directory: Path

    private val clock = MovingClock(start.plus(Duration.ofMinutes(10)))
    private val file get() = directory.resolve("1.count.json")
    private val json = JsonMapper.builder().build()

    private fun ledger(folder: Path = directory) = ConsentLedger(folder, consent, clock)

    private val live: ConsentLedger by lazy { ledger() }

    private fun countOnDisk(): Int = json.readTree(Files.readString(file)).path("count").asInt()

    private fun give(requestId: String, ticket: Int, client: String = CLIENT) =
        ledger().give(requestId, client, ticket, SHA) { hook -> hook(); answered(ticket) }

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
    fun `a repeat of the first key after a second key keeps the count and the newer ticket`() {
        give("req-1", 1234)
        give("req-2", 1235)

        give("req-1", 1234)

        assertEquals(2, countOnDisk(), "The repeat of the first key changed the count.")
        assertTrue(ledger().holds(1235), "The repeat of the first key lost the newer ticket.")
        assertTrue(ledger().holds(1234))
    }

    @Test
    fun `a new request id for a ticket that the consent already counted runs the before-start hook, and counts nothing`() {
        give("req-1", 1234)
        var started = 0

        ledger().give("req-2", CLIENT, 1234, SHA) { hook ->
            hook()
            started++
            answered(1234)
        }

        assertEquals(1, started, "The give did not reach the work of the sandbox.")
        assertEquals(1, countOnDisk(), "A ticket that the consent already counted was counted again.")
        assertTrue(ledger().holds(1234))
    }

    @Test
    fun `a new request id for a ticket that the consent already counted is not refused at the 25th ticket`() {
        repeat(25) { give("req-$it", 1000 + it) }

        assertEquals(WorkState.WORKING, give("req-new", 1000).state, "The held ticket was refused at the limit.")
        assertEquals(25, countOnDisk(), "The held ticket was counted at the limit.")
    }

    @Test
    fun `a stop whose count file cannot be read keeps the stop file, and says that the stop holds`() {
        give("req-1", 1234)
        Files.writeString(file, "")

        val failure = assertThrows(StopWrittenCountUnreadable::class.java) { ledger().stop() }

        val message = checkNotNull(failure.message)
        assertTrue(message.contains("stopped by its stop file"), "The message does not say that the stop file holds: $message")
        assertTrue(message.contains("repair the count file"), "The message does not say what the owner must do: $message")
        assertTrue(Files.exists(directory.resolve("1.stop.json")), "The stop file was not written.")
        assertThrows(ConsentStopped::class.java) { ledger().requireRunning() }
    }

    @Test
    fun `refuses a request id that is already used for another ticket`() {
        give("req-1", 1234)

        assertThrows(RequestIdUsed::class.java) { give("req-1", 5678) }
    }

    @Test
    fun `writes the count before the give goes on to the sandbox`() {
        var seenByTheSandbox = -1
        ledger().give("req-1", CLIENT, 1234, SHA) { hook ->
            hook()
            seenByTheSandbox = countOnDisk()
            answered(1234)
        }

        assertEquals(1, seenByTheSandbox)
    }

    @Test
    fun `takes the count back when the sandbox refuses the give before it starts`() {
        assertThrows(WorkRefused::class.java) {
            ledger().give("req-1", CLIENT, 1234, SHA) { hook ->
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
    fun `records each accepted give with its request id, ticket, client and sum`() {
        give("req-1", 1234, client = CLIENT)

        val gives = json.readTree(Files.readString(file)).path("gives")
        assertEquals(1, gives.size())
        assertEquals("req-1", gives[0].path("requestId").asString())
        assertEquals(1234, gives[0].path("ticket").asInt())
        assertEquals(CLIENT, gives[0].path("client").asString())
        assertEquals(SHA, gives[0].path("sha256").asString())
    }

    @Test
    fun `holds a ticket that a give of this consent counted, and no other`() {
        give("req-1", 1234)

        assertTrue(ledger().holds(1234))
        assertFalse(ledger().holds(1235))
    }

    @Test
    fun `holds no ticket and makes no count file when the consent has not counted a give yet`() {
        assertFalse(ledger().holds(1234))
        assertFalse(Files.exists(file), "Reading the holds made a count file.")
    }

    @Test
    fun `refuses each give after the stop, and a new ledger reads the stop from the volume`() {
        give("req-1", 1234)
        ledger().stop()

        assertThrows(ConsentStopped::class.java) { give("req-2", 1235) }
        assertThrows(ConsentStopped::class.java) { ledger().requireRunning() }
    }

    @Test
    fun `a second stop keeps the first stop file, and the consent stays stopped`() {
        give("req-1", 1234)
        ledger().stop()
        val first = Files.readString(directory.resolve("1.stop.json"))
        clock.now = clock.now.plusSeconds(60)

        ledger().stop()

        assertEquals(first, Files.readString(directory.resolve("1.stop.json")), "A second stop rewrote the stop file.")
        assertThrows(ConsentStopped::class.java) { ledger().requireRunning() }
    }

    @Test
    fun `a lost stop file alone does not open the consent again, because the count file keeps the stop`() {
        give("req-1", 1234)
        ledger().stop()
        Files.delete(directory.resolve("1.stop.json"))

        assertThrows(ConsentStopped::class.java) { give("req-2", 1235) }
        assertThrows(ConsentStopped::class.java) { ledger().requireRunning() }
    }

    @Test
    fun `a stop with no count file works, the stop makes the count file marked as stopped, and each give is refused`() {
        ledger().stop()

        assertTrue(json.readTree(Files.readString(file)).path("stopped").asBoolean(false), "The count file does not hold the stop.")
        assertThrows(ConsentStopped::class.java) { give("req-1", 1234) }
    }

    @Test
    fun `a stop whose count mark cannot be written still leaves the stop file first, so each call refuses`() {
        Files.createDirectory(file)

        assertThrows(StopWrittenCountUnreadable::class.java) { ledger().stop() }
        assertTrue(Files.exists(directory.resolve("1.stop.json")), "The stop file was not written before the count mark.")
        assertThrows(ConsentStopped::class.java) { ledger().requireRunning() }
    }

    @Test
    fun `refuses each give when the stop file cannot be checked, and names the file`() {
        val blocked = directory.resolve("blocked")
        Files.writeString(blocked, "made-up text")

        assertThrows(ConsentStopUnreadable::class.java) { ledger(blocked).requireRunning() }
    }

    @Test
    fun `a stop returns while a give is still in its ticket read`() {
        val reading = CountDownLatch(1)
        val release = CountDownLatch(1)
        val pending = giveInBackground(live, "req-1", 1234) { hook ->
            reading.countDown()
            release.await(5, TimeUnit.SECONDS)
            hook()
            answered(1234)
        }
        assertTrue(reading.await(5, TimeUnit.SECONDS), "The give did not reach its ticket read.")

        try {
            assertTimeoutPreemptively(Duration.ofSeconds(2), Executable { live.stop() })
        } finally {
            release.countDown()
            runCatching { pending.get(5, TimeUnit.SECONDS) }
        }
    }

    @Test
    fun `requireRunning does not wait for a give that is still in its ticket read`() {
        val reading = CountDownLatch(1)
        val release = CountDownLatch(1)
        val pending = giveInBackground(live, "req-1", 1234) { hook ->
            reading.countDown()
            release.await(5, TimeUnit.SECONDS)
            hook()
            answered(1234)
        }
        assertTrue(reading.await(5, TimeUnit.SECONDS), "The give did not reach its ticket read.")

        try {
            assertTimeoutPreemptively(Duration.ofSeconds(2), Executable { live.requireRunning() })
        } finally {
            release.countDown()
            runCatching { pending.get(5, TimeUnit.SECONDS) }
        }
    }

    @Test
    fun `a give that is still in its ticket read is refused at its start after a stop, and counts and starts nothing`() {
        val reading = CountDownLatch(1)
        val stopped = CountDownLatch(1)
        var started = false
        val pending = giveInBackground(live, "req-1", 1234) { hook ->
            reading.countDown()
            stopped.await(5, TimeUnit.SECONDS)
            hook()
            started = true
            answered(1234)
        }
        assertTrue(reading.await(5, TimeUnit.SECONDS), "The give did not reach its ticket read.")
        live.stop()
        stopped.countDown()

        val refused = assertThrows(ExecutionException::class.java) { pending.get(5, TimeUnit.SECONDS) }

        assertTrue(refused.cause is ConsentStopped, "The refusal was ${refused.cause}.")
        assertFalse(started, "The give started its work after the stop.")
        assertEquals(0, countOnDisk())
    }

    @Test
    fun `a second give of a ticket the consent already counted is refused at its start after a stop`() {
        give("req-1", 1234)
        val reading = CountDownLatch(1)
        val stopped = CountDownLatch(1)
        var started = false
        val pending = giveInBackground(live, "req-2", 1234) { hook ->
            reading.countDown()
            stopped.await(5, TimeUnit.SECONDS)
            hook()
            started = true
            answered(1234)
        }
        assertTrue(reading.await(5, TimeUnit.SECONDS), "The second give did not reach its start.")
        live.stop()
        stopped.countDown()

        val refused = assertThrows(ExecutionException::class.java) { pending.get(5, TimeUnit.SECONDS) }

        assertTrue(refused.cause is ConsentStopped, "The refusal was ${refused.cause}.")
        assertFalse(started, "The second give started its work after the stop.")
        assertEquals(1, countOnDisk())
    }

    @Test
    fun `a give that takes its count back after a stop keeps the stop in the count file`() {
        val reading = CountDownLatch(1)
        val stopped = CountDownLatch(1)
        val pending = giveInBackground(live, "req-1", 1234) { hook ->
            hook()
            reading.countDown()
            stopped.await(5, TimeUnit.SECONDS)
            throw WorkRefused(WorkRefusal.RELAY_NOT_STARTED)
        }
        assertTrue(reading.await(5, TimeUnit.SECONDS), "The give did not reach its start.")
        live.stop()
        stopped.countDown()
        assertThrows(ExecutionException::class.java) { pending.get(5, TimeUnit.SECONDS) }

        assertTrue(
            json.readTree(Files.readString(file)).path("stopped").asBoolean(false),
            "The count file says the consent is not stopped after the give took its count back.",
        )
    }
}
