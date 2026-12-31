package dev.kore.agentruntime.consent

import dev.kore.agentruntime.work.WorkRefused
import dev.kore.agentruntime.work.WorkStatus
import java.io.IOException
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.nio.file.attribute.BasicFileAttributes
import java.time.Clock
import java.time.Duration
import java.time.Instant
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper

private val FIRST_WINDOW: Duration = Duration.ofMinutes(60)

class ConsentLedger(
    private val directory: Path,
    private val consent: Consent,
    private val clock: Clock,
) {
    private val file = directory.resolve("${consent.number}.count.json")
    private val stopFile = directory.resolve("${consent.number}.stop.json")
    private val startedFile = directory.resolve("${consent.number}.started.json")
    private val mapper = JsonMapper.builder().build()
    private val giveLock = Any()
    private val countLock = Any()
    private val stopLock = Any()
    private val most = minOf(consent.maxTickets, Consent.MOST_TICKETS)

    fun stop() {
        synchronized(stopLock) {
            if (!stopFileExists()) {
                durably(stopFile, mapper.writeValueAsBytes(mapOf("number" to consent.number, "stoppedAt" to clock.instant().toString())))
            }
        }
        synchronized(giveLock) {
            synchronized(countLock) {
                if (Files.exists(file)) {
                    val before =
                        try {
                            read()
                        } catch (unreadable: CountUnreadable) {
                            throw StopWrittenCountUnreadable(consent.number)
                        }
                    if (!before.stopped) write(before.copy(stopped = true))
                } else if (clock.instant().isBefore(consent.start.plus(FIRST_WINDOW)) && !Files.exists(startedFile)) {
                    write(Count(0, emptyMap(), emptyList(), stopped = true))
                }
            }
        }
    }

    fun requireRunning() {
        if (stopFileExists()) throw ConsentStopped(consent.number)
        if (Files.exists(file) && read().stopped) throw ConsentStopped(consent.number)
    }

    private fun stopFileExists(): Boolean =
        try {
            if (Files.exists(directory) && !Files.isDirectory(directory)) throw ConsentStopUnreadable(consent.number, stopFile)
            Files.readAttributes(stopFile, BasicFileAttributes::class.java)
            true
        } catch (missing: NoSuchFileException) {
            false
        } catch (unreadable: IOException) {
            throw ConsentStopUnreadable(consent.number, stopFile)
        }

    fun holds(ticket: Int): Boolean {
        if (!Files.exists(file)) return false
        return read().requests.values.contains(ticket)
    }

    fun give(
        requestId: String,
        client: String,
        ticket: Int,
        sha256: String,
        work: (beforeStart: () -> Unit) -> WorkStatus,
    ): WorkStatus = synchronized(giveLock) { giveLocked(requestId, client, ticket, sha256, work) }

    private fun giveLocked(
        requestId: String,
        client: String,
        ticket: Int,
        sha256: String,
        work: (beforeStart: () -> Unit) -> WorkStatus,
    ): WorkStatus {
        requireRunning()
        val now = clock.instant()
        if (now.isBefore(consent.start)) throw ConsentNotStarted(consent.number, consent.start)
        if (!now.isBefore(consent.end)) throw ConsentEnded(consent.number, consent.end)
        val before = load(now)
        val known = before.requests[requestId]
        if (known != null && known != ticket) throw RequestIdUsed(requestId, known)
        val isNew = ticket !in before.requests.values
        if (isNew && before.count >= most) throw TicketLimit(consent.number, most)
        var charged = false
        val status =
            try {
                work {
                    requireRunning()
                    if (isNew && !charged) {
                        val give = Give(requestId, ticket, client, sha256, now.toString())
                        write(Count(before.count + 1, before.requests + (requestId to ticket), before.gives + give))
                        charged = true
                    }
                }
            } catch (refused: WorkRefused) {
                if (charged) write(before)
                throw refused
            }
        if (!charged && !before.requests.values.contains(ticket)) throw TicketHeldOutsideConsent(consent.number, ticket)
        return status
    }

    private fun load(now: Instant): Count {
        if (!Files.exists(file)) {
            if (Files.exists(startedFile) || !now.isBefore(consent.start.plus(FIRST_WINDOW))) {
                throw CountMissing(consent.number)
            }
            val fresh = Count(0, emptyMap(), emptyList())
            write(fresh)
            started()
            return fresh
        }
        val existing = read()
        if (!Files.exists(startedFile)) started()
        return existing
    }

    private fun started() {
        durably(startedFile, mapper.writeValueAsBytes(mapOf("number" to consent.number)))
    }

    private fun read(): Count {
        val text = try {
            Files.readString(file)
        } catch (unreadable: IOException) {
            throw CountUnreadable(consent.number, file, "cannot be read")
        }
        if (text.isBlank()) throw CountUnreadable(consent.number, file, "is empty")
        return parse(text)
    }

    private fun parse(text: String): Count {
        val node = try {
            mapper.readTree(text)
        } catch (invalid: JacksonException) {
            throw CountUnreadable(consent.number, file, "is not valid JSON")
        }
        val count = node.path("count")
        val requests = node.path("requests")
        val gives = node.path("gives")
        val ours = node.path("number").asInt() == consent.number
        if (!ours || !count.isInt || count.asInt() < 0 || !requests.isObject || !gives.isArray) {
            throw CountUnreadable(consent.number, file, "does not hold the count of this consent")
        }
        return Count(
            count = count.asInt(),
            stopped = node.path("stopped").asBoolean(false),
            requests = requests.properties().associate { (id, ticket) -> id to ticket.asInt() },
            gives = gives.values().map { give ->
                Give(
                    requestId = give.path("requestId").asString(),
                    ticket = give.path("ticket").asInt(),
                    client = give.path("client").asString(),
                    sha256 = give.path("sha256").asString(),
                    at = give.path("at").asString(),
                )
            },
        )
    }

    private fun write(count: Count) {
        synchronized(countLock) {
            durably(
                file,
                mapper.writeValueAsBytes(
                    mapOf(
                        "number" to consent.number,
                        "count" to count.count,
                        "stopped" to (count.stopped || Files.exists(stopFile)),
                        "requests" to count.requests,
                        "gives" to count.gives.map {
                            mapOf("requestId" to it.requestId, "ticket" to it.ticket, "client" to it.client, "sha256" to it.sha256, "at" to it.at)
                        },
                    ),
                ),
            )
        }
    }

    private fun durably(target: Path, bytes: ByteArray) {
        Files.createDirectories(directory)
        val temp = Files.createTempFile(directory, target.fileName.toString(), ".tmp")
        Files.write(temp, bytes)
        FileChannel.open(temp, StandardOpenOption.WRITE).use { it.force(true) }
        Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        FileChannel.open(directory, StandardOpenOption.READ).use { it.force(true) }
    }

    private data class Count(val count: Int, val requests: Map<String, Int>, val gives: List<Give>, val stopped: Boolean = false)

    private data class Give(val requestId: String, val ticket: Int, val client: String, val sha256: String, val at: String)
}
