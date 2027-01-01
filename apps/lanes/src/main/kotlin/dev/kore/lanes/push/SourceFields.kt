package dev.kore.lanes.push

import java.time.Instant

data class SourceFields(
    val currentWork: List<SourceItem>? = null,
    val blockers: List<SourceBlocker>? = null,
    val asks: List<SourceItem>? = null,
    val pullRequests: List<SourceItem>? = null,
    val fieldsReadAt: Instant? = null,
)

data class SourceItem(
    val title: String,
    val link: String,
)

data class SourceBlocker(
    val title: String,
    val link: String,
    val blockerLink: String,
    val blockerProduct: String,
)
