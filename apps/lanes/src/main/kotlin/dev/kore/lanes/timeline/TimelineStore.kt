package dev.kore.lanes.timeline

import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

interface TimelineStore {
    fun add(request: String, line: TimelineLine): AddLineResult

    fun lines(request: String): List<TimelineLine>
}

class InMemoryTimelineStore : TimelineStore {
    private val lock = ReentrantLock()
    private val rows = mutableListOf<Pair<String, TimelineLine>>()

    override fun add(request: String, line: TimelineLine): AddLineResult =
        lock.withLock {
            val existing = rows.firstOrNull { it.first == request && it.second.lineId == line.lineId }?.second
            when {
                existing == null -> {
                    rows.add(request to line)
                    AddLineResult.Stored
                }
                existing.sameLineAs(line) -> AddLineResult.Repeated
                else -> AddLineResult.Conflict
            }
        }

    override fun lines(request: String): List<TimelineLine> =
        lock.withLock { rows.filter { it.first == request }.map { it.second } }

    private fun TimelineLine.sameLineAs(other: TimelineLine): Boolean =
        rule == other.rule &&
            event == other.event &&
            before == other.before &&
            after == other.after &&
            result == other.result
}
