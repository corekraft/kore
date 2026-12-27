package dev.kore.bff.cockpit

import java.security.MessageDigest
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val DIGEST_MAPPER = JsonMapper.builder().build()

internal fun digestOf(body: JsonNode): String {
    val text = DIGEST_MAPPER.writeValueAsString(sortedKeys(body))
    return MessageDigest.getInstance("SHA-256")
        .digest(text.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
}

private fun sortedKeys(node: JsonNode): JsonNode =
    when {
        node.isObject -> {
            DIGEST_MAPPER.createObjectNode().also { sorted ->
                node
                    .properties()
                    .sortedBy { it.key }
                    .forEach { (name, value) -> sorted.set(name, sortedKeys(value)) }
            }
        }

        node.isArray -> {
            DIGEST_MAPPER.createArrayNode().also { sorted ->
                node.forEach { sorted.add(sortedKeys(it)) }
            }
        }

        else -> {
            node
        }
    }
