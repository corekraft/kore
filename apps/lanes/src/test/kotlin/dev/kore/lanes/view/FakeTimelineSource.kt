package dev.kore.lanes.view

class FakeTimelineSource : TimelineSource {
    private val held = mutableMapOf<String, List<TimelineLine>>()

    fun hold(key: String, lines: List<TimelineLine>) {
        held[key] = lines
    }

    override fun linesOf(key: String): List<TimelineLine> = held[key] ?: emptyList()
}
