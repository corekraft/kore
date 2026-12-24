package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

private const val COMMIT_FIELD = "commit"
private const val SLUG_RULE = "slug"

private val commitShape = Regex("[0-9a-f]{40}")

internal data class Finding(
    val pointer: String,
    val rule: String,
)

internal fun findingsIn(
    json: JsonNode,
    record: String,
): List<Finding> = TextScan(record).apply { scan(json, "", "", "") }.findings

private class TextScan(private val record: String) {
    private val slugPlaces = TextRules.slugPlaces(record)
    val findings = mutableListOf<Finding>()

    fun scan(
        node: JsonNode,
        pointer: String,
        place: String,
        field: String,
    ) {
        when {
            node.isString -> {
                val commit = field == COMMIT_FIELD && commitShape.matches(node.asString())
                if (!commit) {
                    findings += rulesOf(node.asString(), place).map { Finding(pointer, it) }
                }
            }

            node.isObject -> {
                properties(node, pointer, place)
            }

            node.isArray -> {
                node.forEachIndexed { index, child ->
                    scan(child, "$pointer/$index", "$place/*", field)
                }
            }
        }
    }

    private fun properties(
        node: JsonNode,
        pointer: String,
        place: String,
    ) {
        node.properties().forEachIndexed { index, (key, value) ->
            val refused = rulesOf(key, "$place/@key")
            val hidden = "$pointer/<key ${index + 1}>"
            findings += refused.map { Finding(hidden, it) }
            val step = if (refused.isEmpty()) "$pointer/${escapePointerToken(key)}" else hidden
            scan(value, step, "$place/$key", key)
        }
    }

    private fun rulesOf(
        text: String,
        place: String,
    ): List<String> {
        val slug = SLUG_RULE.takeIf { place in slugPlaces && !TextRules.isSlug(text) }
        return TextRules.brokenRulesOf(text, record) + listOfNotNull(slug)
    }
}
