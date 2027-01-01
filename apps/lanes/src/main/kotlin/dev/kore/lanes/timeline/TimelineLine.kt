package dev.kore.lanes.timeline

data class TimelineLine(
    val at: String,
    val rule: String,
    val event: String,
    val before: String?,
    val after: String?,
    val result: String,
    val text: String,
)
