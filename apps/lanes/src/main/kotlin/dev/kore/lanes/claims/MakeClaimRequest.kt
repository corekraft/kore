package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class MakeClaimRequest(val leaf: Int, val sandbox: String, val role: Role)

class ClaimRequestRefused(val error: ErrorBody) : RuntimeException(error.message)

private val json = JsonMapper.builder().build()

fun parseMakeClaimRequest(body: String?): MakeClaimRequest {
    val node = objectOf(body)
    return MakeClaimRequest(
        leaf = node.leaf(),
        sandbox = node.text("sandbox"),
        role = node.role(),
    )
}

private fun objectOf(body: String?): JsonNode {
    val node = try {
        body?.takeIf { it.isNotBlank() }?.let { json.readTree(it) }
    } catch (failure: JacksonException) {
        null
    }
    if (node == null || !node.isObject) {
        refuse(
            "The body is not a JSON object.",
            "Send a JSON object with the fields leaf, sandbox and role.",
        )
    }
    return node
}

private fun JsonNode.leaf(): Int {
    val value = get("leaf")
    if (value == null || !value.isIntegralNumber || !value.canConvertToInt() || value.asInt() < 1) {
        refuseField("leaf", "a whole number from 1 to ${Int.MAX_VALUE}")
    }
    return value.asInt()
}

private fun JsonNode.text(name: String): String {
    val value = get(name)
    if (value == null || !value.isString || value.asString().isBlank()) refuseField(name, "a text that is not empty")
    return value.asString()
}

private fun JsonNode.role(): Role {
    val wire = text("role")
    return Role.entries.firstOrNull { it.wire == wire }
        ?: refuse(
            "The role `$wire` is not one of the roles of Lanes.",
            "Send the role as one of ${Role.entries.joinToString(", ") { it.wire }}.",
        )
}

private fun refuseField(name: String, kind: String): Nothing =
    refuse("The field `$name` is missing or is not $kind.", "Send the call again with `$name` as $kind.")

private fun refuse(message: String, next: String): Nothing =
    throw ClaimRequestRefused(ErrorBody(code = "bad-request", message = message, next = next))
