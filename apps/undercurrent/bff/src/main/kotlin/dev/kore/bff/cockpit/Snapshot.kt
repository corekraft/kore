package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

data class Snapshot(val json: JsonNode)

data class Source(
    val file: String,
    val version: String,
)
