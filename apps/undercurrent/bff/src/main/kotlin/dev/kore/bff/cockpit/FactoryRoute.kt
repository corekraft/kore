package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

data class FactoryPost(val json: JsonNode)

interface FactoryAppender {
    fun append(post: FactoryPost): AppendResult
}
