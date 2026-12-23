package dev.kore.lanes.view

data class TimelineLine(
    val at: String,
    val rule: String,
    val event: String,
    val before: String?,
    val after: String?,
    val result: String,
)

fun interface TimelineSource {
    fun linesOf(key: String): List<TimelineLine>
}

object NoTimeline : TimelineSource {
    override fun linesOf(key: String): List<TimelineLine> = emptyList()
}
