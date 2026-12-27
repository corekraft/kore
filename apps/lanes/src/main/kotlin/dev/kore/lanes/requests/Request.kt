package dev.kore.lanes.requests

val REQUEST_STATES = listOf("received", "grilling", "specced", "delivering", "live", "closed")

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
)
