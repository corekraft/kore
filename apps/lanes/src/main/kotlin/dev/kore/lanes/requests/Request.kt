package dev.kore.lanes.requests

val REQUEST_STATES = listOf("received", "grilling", "specced", "delivering", "live", "closed")

val END_REASONS = listOf("duplicate", "does-not-fit", "vetoed", "superseded")

data class Request(
    val key: String,
    val title: String,
    val product: String,
    val sourceLink: String,
    val state: String,
    val stopTheLine: Boolean = false,
    val steer: Boolean = false,
    val endReason: String? = null,
    val briefLink: String? = null,
    val specIssue: Int? = null,
    val note: String? = null,
)
