package dev.kore.lanes.lane_records

import java.time.Instant

data class LaneRecord(
    val product: String,
    val brief: String?,
    val state: String?,
    val recordedAt: Instant,
    val version: Long = 0,
)
