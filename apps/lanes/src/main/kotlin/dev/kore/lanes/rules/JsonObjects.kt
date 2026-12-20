package dev.kore.lanes.rules

import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

internal fun readJsonObject(fileName: String, text: String): JsonNode {
    val root =
        try {
            JsonMapper.builder().build().readTree(text)
        } catch (failure: JacksonException) {
            throw IllegalArgumentException(
                "\"$fileName\" is not valid JSON. Write the file in JSON syntax, as flags.yaml does. The reader said: ${failure.message}",
                failure,
            )
        }
    require(root.isObject) {
        "\"$fileName\" must hold one JSON object. Write the file in JSON syntax, as flags.yaml does."
    }
    return root
}
