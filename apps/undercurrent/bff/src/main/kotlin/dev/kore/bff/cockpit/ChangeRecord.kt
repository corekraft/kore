package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.NullNode
import tools.jackson.databind.node.ObjectNode

internal val CHANGE_MAPPER = JsonMapper.builder().build()

data class ChangeRecord(
    val subjectKey: String,
    val kind: String,
    val before: JsonNode?,
    val after: JsonNode?,
    val source: Source,
    val successorKey: String?,
    val sourceLink: String,
    val observedAt: String,
) {
    fun body(): ObjectNode =
        CHANGE_MAPPER.createObjectNode().apply {
            put("kind", kind)
            put("subjectKey", subjectKey)
            put("successorKey", successorKey)
            set("before", before ?: NullNode.instance)
            set("after", after ?: NullNode.instance)
            put("sourceLink", sourceLink)
            put("observedAt", observedAt)
        }
}
