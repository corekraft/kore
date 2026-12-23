package dev.kore.lanes.line

import java.time.Instant

data class SourceRequest(
    val product: String,
    val key: String,
    val title: String,
    val link: String,
    val station: Station,
    val enteredAt: Instant?,
)
