package dev.kore.lanes.consent

import java.time.Instant

data class ConsentConfig(
    val consentNumber: String,
    val clientIds: List<String>,
    val highest: Int,
    val endTime: Instant,
    val startTime: Instant
)
