package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

private val forbiddenFragments =
    listOf("ghp_", "github_pat_", "-----BEGIN", "/home/", "/Users/", "~/")

internal fun containsRedaction(text: String): Boolean = forbiddenFragments.any { text.contains(it) }

fun findSecrets(node: JsonNode): List<String> {
    val found = mutableListOf<String>()
    collectSecrets(node, "", found)
    return found
}

private fun collectSecrets(
    node: JsonNode,
    pointer: String,
    found: MutableList<String>,
) {
    when {
        node.isString -> {
            if (containsRedaction(node.asString())) found += pointer
        }

        node.isObject -> {
            for (property in node.properties()) {
                collectSecrets(
                    property.value,
                    pointer + "/" + escapePointerToken(property.key),
                    found,
                )
            }
        }

        node.isArray -> {
            node.forEachIndexed { index, child -> collectSecrets(child, "$pointer/$index", found) }
        }
    }
}

internal fun escapePointerToken(key: String): String = key.replace("~", "~0").replace("/", "~1")
