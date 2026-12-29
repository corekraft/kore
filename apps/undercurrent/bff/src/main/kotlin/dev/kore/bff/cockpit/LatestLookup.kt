package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

data class LatestIdeaRecord(
    val recordId: Long,
    val subjectKey: String,
    val kind: String,
    val body: JsonNode,
    val observedAt: String,
)

interface LatestLookup {
    fun byAlias(
        service: String,
        kind: String,
        name: String,
    ): LatestIdeaRecord?

    fun hasChangeSet(source: Source): Boolean
}
