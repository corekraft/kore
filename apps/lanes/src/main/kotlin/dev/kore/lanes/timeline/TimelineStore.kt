package dev.kore.lanes.timeline

import java.security.MessageDigest
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

interface TimelineStore {
    fun add(request: String, raw: TimelineLine, stored: TimelineLine): AddLineResult

    fun lines(request: String): List<TimelineLine>
}

class InMemoryTimelineStore : TimelineStore {
    private val lock = ReentrantLock()
    private val rows = mutableListOf<Row>()

    override fun add(request: String, raw: TimelineLine, stored: TimelineLine): AddLineResult =
        lock.withLock {
            val digest = digestOf(raw)
            val existing = rows.firstOrNull { it.request == request && it.lineId == stored.lineId }
            when {
                existing == null -> {
                    rows.add(Row(request, stored.lineId, digest, stored))
                    AddLineResult.Stored
                }
                existing.digest == digest -> AddLineResult.Repeated
                else -> AddLineResult.Conflict
            }
        }

    override fun lines(request: String): List<TimelineLine> =
        lock.withLock { rows.filter { it.request == request }.map { it.line } }

    private data class Row(
        val request: String,
        val lineId: String,
        val digest: String,
        val line: TimelineLine,
    )

    private fun digestOf(line: TimelineLine): String {
        val canonical =
            buildString {
                appendField(line.rule)
                appendField(line.event)
                appendField(line.before)
                appendField(line.after)
                appendField(line.result.name)
            }
        val digest = MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
    }

    private fun StringBuilder.appendField(value: String?) {
        if (value == null) {
            append("-1:")
        } else {
            append(value.length).append(':').append(value)
        }
    }
}
