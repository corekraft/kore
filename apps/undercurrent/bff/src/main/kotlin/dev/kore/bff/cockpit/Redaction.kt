package dev.kore.bff.cockpit

import tools.jackson.databind.JsonNode

private val forbiddenFragments =
    listOf("ghp_", "github_pat_", "-----BEGIN", "/home/", "/Users/", "~/")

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
            if (forbiddenFragments.any { node.asString().contains(it) }) found += pointer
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

private fun escapePointerToken(key: String): String = key.replace("~", "~0").replace("/", "~1")
