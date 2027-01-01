package dev.kore.lanes.timeline

import java.util.concurrent.CopyOnWriteArrayList

interface TimelineStore {
    fun append(request: String, line: TimelineLine)

    fun lines(request: String): List<TimelineLine>
}

class InMemoryTimelineStore : TimelineStore {
    private val rows = CopyOnWriteArrayList<Pair<String, TimelineLine>>()

    override fun append(request: String, line: TimelineLine) {
        rows.add(request to line)
    }

    override fun lines(request: String): List<TimelineLine> =
        rows.filter { it.first == request }.map { it.second }
}
