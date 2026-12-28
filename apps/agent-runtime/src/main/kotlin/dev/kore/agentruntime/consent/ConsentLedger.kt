package dev.kore.agentruntime.consent

import dev.kore.agentruntime.work.WorkRefused
import dev.kore.agentruntime.work.WorkStatus
import java.io.IOException
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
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
    private val mapper = JsonMapper.builder().build()

    @Synchronized
    fun stop() {
        if (Files.exists(stopFile)) return
        durably(stopFile, mapper.writeValueAsBytes(mapOf("number" to consent.number, "stoppedAt" to clock.instant().toString())))
    }

    @Synchronized
    fun requireRunning() {
        if (Files.exists(stopFile)) throw ConsentStopped(consent.number)
    }

    @Synchronized
    fun give(requestId: String, ticket: Int, work: (beforeStart: () -> Unit) -> WorkStatus): WorkStatus {
        requireRunning()
        val now = clock.instant()
        if (now.isBefore(consent.start)) throw ConsentNotStarted(consent.number, consent.start)
        if (!now.isBefore(consent.end)) throw ConsentEnded(consent.number, consent.end)
        val before = load(now)
        val known = before.requests[requestId]
        if (known != null && known != ticket) throw RequestIdUsed(requestId, known)
        val isNew = ticket !in before.requests.values
        if (isNew && before.count >= consent.maxTickets) throw TicketLimit(consent.number, consent.maxTickets)
        var charged = false
        try {
            return work {
                if (isNew && !charged) {
                    write(Count(before.count + 1, before.requests + (requestId to ticket)))
                    charged = true
                }
            }
        } catch (refused: WorkRefused) {
            if (charged) write(before)
            throw refused
        }
    }

    private fun load(now: Instant): Count {
        if (!Files.exists(file)) {
            if (!now.isBefore(consent.start.plus(FIRST_WINDOW))) throw CountMissing(consent.number)
            return Count(0, emptyMap()).also(::write)
        }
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
        val ours = node.path("number").asInt() == consent.number
        if (!ours || !count.isInt || count.asInt() < 0 || !requests.isObject) {
            throw CountUnreadable(consent.number, file, "does not hold the count of this consent")
        }
        return Count(count.asInt(), requests.properties().associate { (id, ticket) -> id to ticket.asInt() })
    }

    private fun write(count: Count) {
        durably(file, mapper.writeValueAsBytes(mapOf("number" to consent.number, "count" to count.count, "requests" to count.requests)))
    }

    private fun durably(target: Path, bytes: ByteArray) {
        Files.createDirectories(directory)
        val temp = Files.createTempFile(directory, target.fileName.toString(), ".tmp")
        Files.write(temp, bytes)
        FileChannel.open(temp, StandardOpenOption.WRITE).use { it.force(true) }
        Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        FileChannel.open(directory, StandardOpenOption.READ).use { it.force(true) }
    }

    private data class Count(val count: Int, val requests: Map<String, Int>)
}
