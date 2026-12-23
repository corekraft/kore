package dev.kore.lanes.admission

import dev.kore.lanes.api.ErrorBody
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

data class AdmitRequest(
    val suborg: String,
    val product: String,
    val lane: String,
    val cpuMillis: Int,
    val memoryMiB: Int,
    val services: List<String>,
    val attempt: Int,
)

class AdmissionRefused(val error: ErrorBody) : RuntimeException(error.message)

private val json = JsonMapper.builder().build()

fun parseAdmitRequest(body: String?): AdmitRequest {
    val node = objectOf(body)
    return AdmitRequest(
        suborg = node.text("suborg"),
        product = node.text("product"),
        lane = node.text("lane"),
        cpuMillis = node.positive("cpuMillis"),
        memoryMiB = node.positive("memoryMiB"),
        services = node.names("services"),
        attempt = node.positive("attempt"),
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
            "Send a JSON object with the fields suborg, product, lane, cpuMillis, memoryMiB, services and attempt.",
        )
    }
    return node
}

private fun JsonNode.text(name: String): String {
    val value = get(name)
    if (value == null || !value.isString || value.asString().isBlank()) refuseField(name, "a text that is not empty")
    return value.asString()
}

private fun JsonNode.positive(name: String): Int {
    val value = get(name)
    if (value == null || !value.isIntegralNumber || !value.canConvertToInt() || value.asInt() < 1) {
        refuseField(name, "a whole number from 1 to ${Int.MAX_VALUE}")
    }
    return value.asInt()
}

private fun JsonNode.names(name: String): List<String> {
    val value = get(name)
    if (value == null || !value.isArray || !value.all { it.isString }) {
        refuseField(name, "a list of texts, which can be empty")
    }
    return value.values().map { it.asString() }
}

private fun refuseField(name: String, kind: String): Nothing =
    refuse("The field `$name` is missing or is not $kind.", "Send the call again with `$name` as $kind.")

private fun refuse(message: String, next: String): Nothing =
    throw AdmissionRefused(ErrorBody(code = "bad-request", message = message, next = next))
